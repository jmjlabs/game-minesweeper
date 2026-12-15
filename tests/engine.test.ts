import { describe, expect, test } from "bun:test";
import { MinesweeperEngine } from "../src/engine";
import { DIFFICULTY_PRESETS } from "../src/presets";

describe("MinesweeperEngine Functional Specification Suite", () => {
  test("supports canonical Beginner (9x9/10), Intermediate (16x16/40), and Expert (30x16/99) presets", () => {
    const engine = new MinesweeperEngine();

    engine.setPreset("beginner");
    expect(engine.getSnapshot().cols).toBe(9);
    expect(engine.getSnapshot().rows).toBe(9);
    expect(engine.getSnapshot().totalMines).toBe(10);

    engine.setPreset("intermediate");
    expect(engine.getSnapshot().cols).toBe(16);
    expect(engine.getSnapshot().rows).toBe(16);
    expect(engine.getSnapshot().totalMines).toBe(40);

    engine.setPreset("expert");
    expect(engine.getSnapshot().cols).toBe(30);
    expect(engine.getSnapshot().rows).toBe(16);
    expect(engine.getSnapshot().totalMines).toBe(99);
  });

  test("guarantees zero-mine 3x3 safe opening neighborhood on first click across arbitrary seeds", () => {
    let seed = 99;
    const rng = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let trial = 0; trial < 25; trial++) {
      const engine = new MinesweeperEngine(DIFFICULTY_PRESETS.expert, rng);
      const revealed = engine.revealOrChord(10, 8);
      const snap = engine.getSnapshot();
      expect(snap.status).not.toBe("LOST");
      // Because all 8 neighbors of (10,8) are also mine-free, (10,8) has adjacentMines === 0 and cascades >= 9 cells
      expect(revealed).toBeGreaterThanOrEqual(9);
      const centerCell = snap.cells[8 * 30 + 10]!;
      expect(centerCell.adjacentMines).toBe(0);
    }
  });

  test("computes exact 8-neighbor mine counts and performs iterative BFS zero-cascade flood-fill", () => {
    const engine = new MinesweeperEngine();
    // 5x5 board with 2 mines at (0,0) and (1,0)
    engine.loadCustomMinefieldForTest(5, 5, [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
    ]);

    // Clicking bottom-right corner (4,4) has 0 adjacent mines -> floods all 23 safe cells (only the 2 mines remain hidden)
    const count = engine.revealOrChord(4, 4);
    expect(count).toBe(23);
    const snap = engine.getSnapshot();
    // Cell (1, 1) touches both (0,0) and (1,0) -> adjacentMines === 2
    expect(snap.cells[1 * 5 + 1]!.state).toBe("REVEALED");
    expect(snap.cells[1 * 5 + 1]!.adjacentMines).toBe(2);
    // Cell (2, 0) touches (1,0) -> adjacentMines === 1
    expect(snap.cells[0 * 5 + 2]!.adjacentMines).toBe(1);
  });

  test("protects flagged cells from left-click detonation, updates remaining mine counter, and supports chording", () => {
    const engine = new MinesweeperEngine();
    engine.loadCustomMinefieldForTest(4, 4, [{ col: 0, row: 0 }]);

    expect(engine.toggleFlag(0, 0)).toBe(true);
    expect(engine.getSnapshot().remainingMines).toBe(0);

    // Left-clicking flagged mine (0,0) must NOT detonate
    expect(engine.revealOrChord(0, 0)).toBe(0);
    expect(engine.getSnapshot().status).toBe("PLAYING");

    // Reveal (1, 1) which has clue = 1; since (0,0) is flagged, chording (1, 1) reveals its remaining hidden neighbors
    engine.revealOrChord(1, 1);
    const chorded = engine.revealOrChord(1, 1);
    expect(chorded).toBeGreaterThan(0);
  });

  test("transitions to WON when all safe cells are revealed and LOST when a mine is clicked", () => {
    // Victory test
    const winEngine = new MinesweeperEngine();
    winEngine.loadCustomMinefieldForTest(3, 3, [{ col: 0, row: 0 }]);
    // Reveal all 8 safe cells
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (c === 0 && r === 0) continue;
        winEngine.revealOrChord(c, r);
      }
    }
    expect(winEngine.getSnapshot().status).toBe("WON");
    // Remaining mine is auto-flagged upon victory
    expect(winEngine.getSnapshot().remainingMines).toBe(0);

    // Loss & misflag reporting test
    const loseEngine = new MinesweeperEngine();
    loseEngine.loadCustomMinefieldForTest(3, 3, [{ col: 0, row: 0 }]);
    loseEngine.toggleFlag(2, 2); // Wrong flag
    loseEngine.revealOrChord(0, 0); // Trigger mine

    const lostSnap = loseEngine.getSnapshot();
    expect(lostSnap.status).toBe("LOST");
    expect(lostSnap.cells[0]!.exploded).toBe(true);
    expect(lostSnap.cells[2 * 3 + 2]!.misflagged).toBe(true);
  });

  test("logical constraint solver deduces both direct and pairwise subset-difference safe/mine moves", () => {
    const engine = new MinesweeperEngine();
    // Classic 1-2 frontier along top edge:
    // Row 0 hidden: (0,0)=SAFE, (1,0)=SAFE, (2,0)=MINE
    // Row 1 revealed: (0,1)=0? Let's place mines at (2,0) only, reveal (1,1)=1 and (2,1)=1 while blocking others,
    // or specifically: Mines at (0,0) and (2,0) -> (0,1)=1, (1,1)=2, (2,1)=1
    engine.loadCustomMinefieldForTest(3, 3, [
      { col: 0, row: 0 },
      { col: 2, row: 0 },
    ]);
    // Reveal bottom two rows:
    // Row 2 has 0 mines adjacent -> cascades Row 2 and Row 1!
    engine.revealOrChord(1, 2);
    // Now Row 1 is revealed: (0,1)=1 [unknowns: (0,0),(1,0)], (1,1)=2 [unknowns: (0,0),(1,0),(2,0)]
    // Subset difference: {(0,0),(1,0),(2,0)} \ {(0,0),(1,0)} = {(2,0)} with 2 - 1 = 1 mine -> (2,0) MUST BE FLAGGED!
    const hint1 = engine.applyLogicalHint();
    expect(hint1).not.toBeNull();
    expect(hint1!.action).toBe("FLAG");
    expect(hint1!.col).toBe(2);
    expect(hint1!.row).toBe(0);
  });
});
