import { getNeighbors } from "./presets";
import type { CellState, SolverHint } from "./types";

interface FrontierConstraint {
  unknowns: Set<number>;
  minesNeeded: number;
}

/**
 * Deterministic single-cell & pairwise subset-difference constraint solver.
 * Operates strictly on visible player information (revealed adjacency numbers
 * and placed flags) without peeking at hidden mine bitmasks.
 */
export function deduceLogicalHint(
  cols: number,
  rows: number,
  states: ReadonlyArray<CellState>,
  adjacentCounts: Uint8Array
): SolverHint | null {
  const constraints: FrontierConstraint[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (states[idx] !== "REVEALED") continue;

      const clue = adjacentCounts[idx] ?? 0;
      if (clue === 0) continue;

      const neighbors = getNeighbors(c, r, cols, rows);
      let flagged = 0;
      const hidden: number[] = [];

      for (const nIdx of neighbors) {
        if (states[nIdx] === "FLAGGED") {
          flagged += 1;
        } else if (states[nIdx] === "HIDDEN") {
          hidden.push(nIdx);
        }
      }

      if (hidden.length === 0) continue;
      const needed = clue - flagged;

      // 1. Direct All-Safe rule: all mines around this clue are already flagged
      if (needed === 0) {
        const target = hidden[0]!;
        return {
          action: "REVEAL",
          col: target % cols,
          row: Math.floor(target / cols),
          reason: `Clue (${c},${r})=${clue} satisfied by flags`,
        };
      }

      // 2. Direct All-Mine rule: remaining hidden neighbors equal remaining unflagged mines
      if (needed === hidden.length) {
        const target = hidden[0]!;
        return {
          action: "FLAG",
          col: target % cols,
          row: Math.floor(target / cols),
          reason: `Clue (${c},${r})=${clue} saturates hidden neighbors`,
        };
      }

      if (needed > 0 && needed < hidden.length) {
        constraints.push({
          unknowns: new Set(hidden),
          minesNeeded: needed,
        });
      }
    }
  }

  // 3. Pairwise Subset-Difference Deduction:
  // If A is a strict subset of B:
  //   - (B \ A) has (B.minesNeeded - A.minesNeeded) mines.
  //   - If difference == 0 -> all cells in (B \ A) are provably SAFE.
  //   - If difference == |B \ A| -> all cells in (B \ A) are provably MINES.
  for (let i = 0; i < constraints.length; i++) {
    const a = constraints[i]!;
    for (let j = 0; j < constraints.length; j++) {
      if (i === j) continue;
      const b = constraints[j]!;
      if (a.unknowns.size >= b.unknowns.size) continue;

      let isSubset = true;
      for (const cell of a.unknowns) {
        if (!b.unknowns.has(cell)) {
          isSubset = false;
          break;
        }
      }
      if (!isSubset) continue;

      const diff: number[] = [];
      for (const cell of b.unknowns) {
        if (!a.unknowns.has(cell)) {
          diff.push(cell);
        }
      }

      const diffMines = b.minesNeeded - a.minesNeeded;
      if (diff.length > 0 && diffMines === 0) {
        const target = diff[0]!;
        return {
          action: "REVEAL",
          col: target % cols,
          row: Math.floor(target / cols),
          reason: "Pairwise subset-difference safe deduction",
        };
      }
      if (diff.length > 0 && diffMines === diff.length) {
        const target = diff[0]!;
        return {
          action: "FLAG",
          col: target % cols,
          row: Math.floor(target / cols),
          reason: "Pairwise subset-difference mine deduction",
        };
      }
    }
  }

  return null;
}
