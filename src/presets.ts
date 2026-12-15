import type { BoardSpec, DifficultyPreset } from "./types";

export const DIFFICULTY_PRESETS: Record<DifficultyPreset, BoardSpec> = {
  beginner: { cols: 9, rows: 9, mines: 10 },
  intermediate: { cols: 16, rows: 16, mines: 40 },
  expert: { cols: 30, rows: 16, mines: 99 },
};

export function validateBoardSpec(spec: BoardSpec): BoardSpec {
  const cols = Math.max(4, Math.min(50, Math.floor(spec.cols)));
  const rows = Math.max(4, Math.min(40, Math.floor(spec.rows)));
  const maxMines = cols * rows - 1;
  const mines = Math.max(1, Math.min(maxMines, Math.floor(spec.mines)));
  return { cols, rows, mines };
}

export function getNeighbors(
  col: number,
  row: number,
  cols: number,
  rows: number
): number[] {
  const indices: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    const nr = row + dr;
    if (nr < 0 || nr >= rows) continue;
    for (let dc = -1; dc <= 1; dc++) {
      if (dc === 0 && dr === 0) continue;
      const nc = col + dc;
      if (nc < 0 || nc >= cols) continue;
      indices.push(nr * cols + nc);
    }
  }
  return indices;
}
