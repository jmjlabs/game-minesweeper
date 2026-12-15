import { DIFFICULTY_PRESETS, getNeighbors, validateBoardSpec } from "./presets";
import { deduceLogicalHint } from "./solver";
import type {
  BoardSpec,
  BoardStatus,
  CellState,
  CellView,
  DifficultyPreset,
  GridCoord,
  MinesweeperEvent,
  MinesweeperSnapshot,
  SolverHint,
} from "./types";

const BEST_KEY_PREFIX = "jmjlabs.game-minesweeper.best.";

export class MinesweeperEngine {
  private spec: BoardSpec;
  private presetKey: string = "intermediate";
  private readonly rng: () => number;

  private status: BoardStatus = "READY";
  private minesGenerated = false;
  private mineMask: Uint8Array;
  private adjacentCounts: Uint8Array;
  private states: CellState[];
  private explodedIndex = -1;

  private flagsPlaced = 0;
  private revealedCount = 0;
  private elapsedSec = 0;
  private lastHint: SolverHint | null = null;

  private readonly listeners: Array<(ev: MinesweeperEvent) => void> = [];

  constructor(
    initialSpec: BoardSpec = DIFFICULTY_PRESETS.intermediate,
    rng: () => number = Math.random
  ) {
    this.spec = validateBoardSpec(initialSpec);
    this.rng = rng;
    const total = this.spec.cols * this.spec.rows;
    this.mineMask = new Uint8Array(total);
    this.adjacentCounts = new Uint8Array(total);
    this.states = new Array<CellState>(total).fill("HIDDEN");
    this.reset();
  }

  public onEvent(listener: (ev: MinesweeperEvent) => void): void {
    this.listeners.push(listener);
  }

  public setPreset(preset: DifficultyPreset): void {
    this.presetKey = preset;
    this.spec = validateBoardSpec(DIFFICULTY_PRESETS[preset]);
    this.reset();
  }

  public setCustomSpec(spec: BoardSpec): void {
    this.presetKey = `custom_${spec.cols}x${spec.rows}_${spec.mines}`;
    this.spec = validateBoardSpec(spec);
    this.reset();
  }

  public reset(): void {
    const total = this.spec.cols * this.spec.rows;
    this.mineMask = new Uint8Array(total);
    this.adjacentCounts = new Uint8Array(total);
    this.states = new Array<CellState>(total).fill("HIDDEN");
    this.status = "READY";
    this.minesGenerated = false;
    this.explodedIndex = -1;
    this.flagsPlaced = 0;
    this.revealedCount = 0;
    this.elapsedSec = 0;
    this.lastHint = null;
  }

  public tickTimer(dtSec: number): void {
    if (this.status === "PLAYING" && dtSec > 0) {
      this.elapsedSec = Math.min(999, this.elapsedSec + dtSec);
    }
  }

  /**
   * Toggle flag on a hidden cell. Flagged cells are immune to accidental left-click detonation.
   */
  public toggleFlag(col: number, row: number): boolean {
    if (!this.inBounds(col, row)) return false;
    if (this.status === "WON" || this.status === "LOST") return false;

    const idx = this.index(col, row);
    const current = this.states[idx];
    if (current === "REVEALED") return false;

    this.lastHint = null;
    if (current === "HIDDEN") {
      this.states[idx] = "FLAGGED";
      this.flagsPlaced += 1;
      this.emit({ type: "FLAG", flagged: true });
    } else {
      this.states[idx] = "HIDDEN";
      this.flagsPlaced -= 1;
      this.emit({ type: "FLAG", flagged: false });
    }
    return true;
  }

  /**
   * Left-click action:
   * - On HIDDEN cell: generates mines on first click (guaranteeing a 3x3 zero-mine neighborhood
   *   around `(col, row)` whenever board capacity permits), then reveals cell (or BFS flood-fills 0s).
   * - On REVEALED numbered cell: executes Chord Reveal if surrounding flag count matches clue.
   */
  public revealOrChord(col: number, row: number): number {
    if (!this.inBounds(col, row)) return 0;
    if (this.status === "WON" || this.status === "LOST") return 0;

    const idx = this.index(col, row);
    const cellState = this.states[idx];

    if (cellState === "FLAGGED") {
      return 0;
    }

    this.lastHint = null;

    if (cellState === "REVEALED") {
      return this.chordRevealedCell(col, row);
    }

    if (!this.minesGenerated) {
      this.populateMinesSafeFirstClick(col, row);
      this.minesGenerated = true;
      this.status = "PLAYING";
    }

    return this.revealSingleOrCascade(idx);
  }

  /**
   * Executes a chord reveal around an already-revealed numbered cell when its
   * adjacent flag count equals its adjacency number.
   */
  public chordRevealedCell(col: number, row: number): number {
    if (!this.inBounds(col, row) || this.status !== "PLAYING") return 0;
    const idx = this.index(col, row);
    if (this.states[idx] !== "REVEALED") return 0;

    const clue = this.adjacentCounts[idx] ?? 0;
    if (clue === 0) return 0;

    const neighbors = getNeighbors(col, row, this.spec.cols, this.spec.rows);
    let flagCount = 0;
    const hiddenNeighbors: number[] = [];

    for (const nIdx of neighbors) {
      if (this.states[nIdx] === "FLAGGED") {
        flagCount += 1;
      } else if (this.states[nIdx] === "HIDDEN") {
        hiddenNeighbors.push(nIdx);
      }
    }

    if (flagCount !== clue || hiddenNeighbors.length === 0) {
      return 0;
    }

    let totalRevealed = 0;
    for (const hIdx of hiddenNeighbors) {
      if (this.states[hIdx] !== "HIDDEN") continue;
      totalRevealed += this.revealSingleOrCascade(hIdx);
      if (this.status !== "PLAYING") break;
    }
    return totalRevealed;
  }

  /**
   * Computes and applies one provably logical safe reveal or mine flag if deducible.
   */
  public applyLogicalHint(): SolverHint | null {
    if (this.status === "READY") {
      const cx = Math.floor(this.spec.cols / 2);
      const cy = Math.floor(this.spec.rows / 2);
      const opening: SolverHint = {
        action: "REVEAL",
        col: cx,
        row: cy,
        reason: "Guaranteed safe opening click",
      };
      this.revealOrChord(cx, cy);
      this.lastHint = opening;
      this.emit({ type: "HINT", hint: opening });
      return opening;
    }

    if (this.status !== "PLAYING") return null;

    const hint = deduceLogicalHint(
      this.spec.cols,
      this.spec.rows,
      this.states,
      this.adjacentCounts
    );
    if (!hint) {
      this.lastHint = null;
      return null;
    }

    if (hint.action === "REVEAL") {
      this.revealOrChord(hint.col, hint.row);
    } else if (this.states[this.index(hint.col, hint.row)] === "HIDDEN") {
      this.toggleFlag(hint.col, hint.row);
    }

    this.lastHint = hint;
    this.emit({ type: "HINT", hint });
    return hint;
  }

  /** Deterministic fixture loader for unit testing exact mine configurations */
  public loadCustomMinefieldForTest(
    cols: number,
    rows: number,
    mineCoords: ReadonlyArray<GridCoord>
  ): void {
    this.spec = { cols, rows, mines: mineCoords.length };
    const total = cols * rows;
    this.mineMask = new Uint8Array(total);
    this.adjacentCounts = new Uint8Array(total);
    this.states = new Array<CellState>(total).fill("HIDDEN");
    this.explodedIndex = -1;
    this.flagsPlaced = 0;
    this.revealedCount = 0;
    this.elapsedSec = 0;
    this.lastHint = null;

    for (const m of mineCoords) {
      this.mineMask[m.row * cols + m.col] = 1;
    }
    this.recomputeAdjacencyCounts();
    this.minesGenerated = true;
    this.status = "PLAYING";
  }

  private populateMinesSafeFirstClick(clickCol: number, clickRow: number): void {
    const { cols, rows, mines } = this.spec;
    const total = cols * rows;
    const clickIdx = this.index(clickCol, clickRow);

    // Exclude 3x3 neighborhood when enough candidate cells exist; otherwise exclude clicked cell
    const neighborSet = new Set<number>([
      clickIdx,
      ...getNeighbors(clickCol, clickRow, cols, rows),
    ]);
    const useFullNeighborhood = total - neighborSet.size >= mines;

    const candidates: number[] = [];
    for (let idx = 0; idx < total; idx++) {
      if (useFullNeighborhood) {
        if (!neighborSet.has(idx)) candidates.push(idx);
      } else if (idx !== clickIdx) {
        candidates.push(idx);
      }
    }

    // Partial Fisher-Yates shuffle to pick exact `mines` distinct positions in O(N)
    for (let i = 0; i < mines; i++) {
      const swapIdx = i + Math.floor(this.rng() * (candidates.length - i));
      const chosen = candidates[swapIdx]!;
      candidates[swapIdx] = candidates[i]!;
      candidates[i] = chosen;
      this.mineMask[chosen] = 1;
    }

    this.recomputeAdjacencyCounts();
  }

  private recomputeAdjacencyCounts(): void {
    const { cols, rows } = this.spec;
    this.adjacentCounts.fill(0);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (this.mineMask[idx] === 1) continue;
        let count = 0;
        for (const nIdx of getNeighbors(c, r, cols, rows)) {
          if (this.mineMask[nIdx] === 1) count += 1;
        }
        this.adjacentCounts[idx] = count;
      }
    }
  }

  /**
   * Iterative queue-based BFS cascade reveal: prevents call-stack overflow on large
   * open boards and never uncovers FLAGGED cells during flood expansion.
   */
  private revealSingleOrCascade(startIdx: number): number {
    if (this.states[startIdx] !== "HIDDEN") return 0;

    if (this.mineMask[startIdx] === 1) {
      this.states[startIdx] = "REVEALED";
      this.explodedIndex = startIdx;
      this.status = "LOST";
      const col = startIdx % this.spec.cols;
      const row = Math.floor(startIdx / this.spec.cols);
      this.emit({ type: "LOST", col, row });
      return 0;
    }

    const queue: number[] = [startIdx];
    let head = 0;
    let newlyRevealed = 0;

    while (head < queue.length) {
      const curr = queue[head++]!;
      if (this.states[curr] !== "HIDDEN") continue;
      if (this.mineMask[curr] === 1) continue;

      this.states[curr] = "REVEALED";
      this.revealedCount += 1;
      newlyRevealed += 1;

      if (this.adjacentCounts[curr] === 0) {
        const c = curr % this.spec.cols;
        const r = Math.floor(curr / this.spec.cols);
        for (const nIdx of getNeighbors(c, r, this.spec.cols, this.spec.rows)) {
          if (this.states[nIdx] === "HIDDEN" && this.mineMask[nIdx] === 0) {
            queue.push(nIdx);
          }
        }
      }
    }

    if (newlyRevealed > 0) {
      this.emit({ type: "REVEAL", count: newlyRevealed });
    }

    const safeTotal = this.spec.cols * this.spec.rows - this.spec.mines;
    if (this.revealedCount === safeTotal) {
      this.handleVictory();
    }

    return newlyRevealed;
  }

  private handleVictory(): void {
    this.status = "WON";
    // Auto-flag any unflagged remaining mines on victory
    const total = this.spec.cols * this.spec.rows;
    for (let i = 0; i < total; i++) {
      if (this.mineMask[i] === 1 && this.states[i] === "HIDDEN") {
        this.states[i] = "FLAGGED";
        this.flagsPlaced += 1;
      }
    }

    const roundedSec = Math.max(1, Math.floor(this.elapsedSec));
    this.recordBestTime(roundedSec);
    this.emit({ type: "WON", elapsedSec: roundedSec });
  }

  public getSnapshot(): MinesweeperSnapshot {
    const { cols, rows, mines } = this.spec;
    const total = cols * rows;
    const revealAllMines = this.status === "LOST" || this.status === "WON";

    const cells: CellView[] = new Array(total);
    for (let i = 0; i < total; i++) {
      const state = this.states[i]!;
      const isMine = this.mineMask[i] === 1;
      cells[i] = {
        col: i % cols,
        row: Math.floor(i / cols),
        state,
        hasMine: revealAllMines ? isMine : false,
        adjacentMines: state === "REVEALED" ? (this.adjacentCounts[i] ?? 0) : 0,
        exploded: i === this.explodedIndex,
        misflagged: this.status === "LOST" && state === "FLAGGED" && !isMine,
      };
    }

    return {
      status: this.status,
      cols,
      rows,
      totalMines: mines,
      flagsPlaced: this.flagsPlaced,
      remainingMines: mines - this.flagsPlaced,
      revealedCount: this.revealedCount,
      safeCellsTotal: total - mines,
      elapsedSec: Math.floor(this.elapsedSec),
      bestSec: this.loadBestTime(),
      lastHint: this.lastHint ? { ...this.lastHint } : null,
      cells,
    };
  }

  private inBounds(col: number, row: number): boolean {
    return col >= 0 && col < this.spec.cols && row >= 0 && row < this.spec.rows;
  }

  private index(col: number, row: number): number {
    return row * this.spec.cols + col;
  }

  private loadBestTime(): number | null {
    try {
      if (typeof localStorage === "undefined") return null;
      const raw = localStorage.getItem(BEST_KEY_PREFIX + this.presetKey);
      const parsed = raw ? Number.parseInt(raw, 10) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  private recordBestTime(sec: number): void {
    try {
      if (typeof localStorage === "undefined") return;
      const current = this.loadBestTime();
      if (current === null || sec < current) {
        localStorage.setItem(BEST_KEY_PREFIX + this.presetKey, String(sec));
      }
    } catch {
      // Ignore restricted storage errors
    }
  }

  private emit(ev: MinesweeperEvent): void {
    for (const fn of this.listeners) {
      fn(ev);
    }
  }
}
