import type { CellView, MinesweeperSnapshot } from "./types";

const PALETTE = {
  charcoal: "#111312",
  hiddenCap: "#232725",
  hiddenHighlight: "#343A37",
  revealedPaper: "#FAF9F6",
  gridLine: "#D4D1C7",
  emeraldDeep: "#1B634B",
  emeraldBright: "#56C29C",
  dangerCoral: "#E06C75",
};

const CLUE_COLORS: ReadonlyArray<string> = [
  "transparent",
  "#1B634B", // 1: Forest Emerald
  "#24578E", // 2: Slate Navy
  "#B03A2E", // 3: Brick Crimson
  "#5B2C6F", // 4: Deep Plum
  "#7E5109", // 5: Ochre
  "#117864", // 6: Teal
  "#111312", // 7: Charcoal
  "#566573", // 8: Iron
];

export class MinesweeperRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cellPx = 30;
  private currentCols = 0;
  private currentRows = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Failed to initialize 2D canvas context");
    }
    this.canvas = canvas;
    this.ctx = ctx;
  }

  private ensureDimensions(cols: number, rows: number): void {
    if (cols === this.currentCols && rows === this.currentRows) return;
    this.currentCols = cols;
    this.currentRows = rows;

    const logicalW = cols * this.cellPx;
    const logicalH = rows * this.cellPx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = logicalW * dpr;
    this.canvas.height = logicalH * dpr;
    this.canvas.style.width = `${logicalW}px`;
    this.canvas.style.height = `${logicalH}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public clientToCell(clientX: number, clientY: number): { col: number; row: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * (this.currentCols * this.cellPx);
    const y = ((clientY - rect.top) / rect.height) * (this.currentRows * this.cellPx);
    const col = Math.floor(x / this.cellPx);
    const row = Math.floor(y / this.cellPx);
    if (col < 0 || col >= this.currentCols || row < 0 || row >= this.currentRows) {
      return null;
    }
    return { col, row };
  }

  public render(snap: MinesweeperSnapshot): void {
    this.ensureDimensions(snap.cols, snap.rows);
    const { ctx, cellPx } = this;

    ctx.fillStyle = PALETTE.charcoal;
    ctx.fillRect(0, 0, snap.cols * cellPx, snap.rows * cellPx);

    for (const cell of snap.cells) {
      this.drawCell(cell, snap);
    }
  }

  private drawCell(cell: CellView, snap: MinesweeperSnapshot): void {
    const { ctx, cellPx } = this;
    const x = cell.col * cellPx;
    const y = cell.row * cellPx;

    const isHinted =
      snap.lastHint !== null &&
      snap.lastHint.col === cell.col &&
      snap.lastHint.row === cell.row;

    if (cell.state === "REVEALED") {
      ctx.fillStyle = cell.exploded ? PALETTE.dangerCoral : PALETTE.revealedPaper;
      ctx.fillRect(x, y, cellPx, cellPx);

      ctx.strokeStyle = PALETTE.gridLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cellPx - 1, cellPx - 1);

      if (cell.hasMine) {
        this.drawMineGlyph(x + cellPx / 2, y + cellPx / 2);
      } else if (cell.adjacentMines > 0) {
        ctx.fillStyle = CLUE_COLORS[cell.adjacentMines] ?? PALETTE.charcoal;
        ctx.font = '700 15px ui-monospace, "SFMono-Regular", Menlo, monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(cell.adjacentMines), x + cellPx / 2, y + cellPx / 2 + 1);
      }
    } else {
      // Hidden or Flagged tactile charcoal tile
      ctx.fillStyle = PALETTE.hiddenCap;
      ctx.fillRect(x + 1, y + 1, cellPx - 2, cellPx - 2);
      ctx.strokeStyle = PALETTE.hiddenHighlight;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1.5, y + 1.5, cellPx - 3, cellPx - 3);

      if (cell.state === "FLAGGED") {
        this.drawFlagGlyph(x + cellPx / 2, y + cellPx / 2, cell.misflagged);
      } else if (snap.status === "LOST" && cell.hasMine) {
        this.drawMineGlyph(x + cellPx / 2, y + cellPx / 2, true);
      }
    }

    if (isHinted) {
      ctx.strokeStyle = PALETTE.emeraldBright;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
    }
  }

  private drawFlagGlyph(cx: number, cy: number, misflagged: boolean): void {
    const { ctx } = this;
    // Mast + base
    ctx.strokeStyle = PALETTE.revealedPaper;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy + 7);
    ctx.lineTo(cx - 2, cy - 7);
    ctx.moveTo(cx - 6, cy + 7);
    ctx.lineTo(cx + 4, cy + 7);
    ctx.stroke();

    // Pennant
    ctx.fillStyle = PALETTE.emeraldBright;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 7);
    ctx.lineTo(cx + 7, cy - 3);
    ctx.lineTo(cx - 2, cy + 1);
    ctx.closePath();
    ctx.fill();

    if (misflagged) {
      ctx.strokeStyle = PALETTE.dangerCoral;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 8);
      ctx.lineTo(cx + 8, cy + 8);
      ctx.moveTo(cx + 8, cy - 8);
      ctx.lineTo(cx - 8, cy + 8);
      ctx.stroke();
    }
  }

  private drawMineGlyph(cx: number, cy: number, onDarkTile = false): void {
    const { ctx } = this;
    const color = onDarkTile ? PALETTE.dangerCoral : PALETTE.charcoal;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;

    ctx.beginPath();
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx, cy + 7);
    ctx.moveTo(cx - 5, cy - 5);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.moveTo(cx + 5, cy - 5);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
