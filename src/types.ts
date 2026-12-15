export type DifficultyPreset = "beginner" | "intermediate" | "expert";
export type CellState = "HIDDEN" | "REVEALED" | "FLAGGED";
export type BoardStatus = "READY" | "PLAYING" | "WON" | "LOST";

export interface BoardSpec {
  cols: number;
  rows: number;
  mines: number;
}

export interface GridCoord {
  col: number;
  row: number;
}

export interface CellView {
  col: number;
  row: number;
  state: CellState;
  hasMine: boolean;
  adjacentMines: number;
  exploded: boolean;
  misflagged: boolean;
}

export interface SolverHint {
  action: "REVEAL" | "FLAG";
  col: number;
  row: number;
  reason: string;
}

export type MinesweeperEvent =
  | { type: "REVEAL"; count: number }
  | { type: "FLAG"; flagged: boolean }
  | { type: "HINT"; hint: SolverHint }
  | { type: "WON"; elapsedSec: number }
  | { type: "LOST"; col: number; row: number };

export interface MinesweeperSnapshot {
  status: BoardStatus;
  cols: number;
  rows: number;
  totalMines: number;
  flagsPlaced: number;
  remainingMines: number;
  revealedCount: number;
  safeCellsTotal: number;
  elapsedSec: number;
  bestSec: number | null;
  lastHint: SolverHint | null;
  cells: ReadonlyArray<CellView>;
}
