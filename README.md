# game-minesweeper

Deterministic HTML5 Canvas Minesweeper deduction engine written in strict TypeScript, featuring deferred $3 	imes 3$ safe-opening mine generation, iterative BFS zero-cascade flood-fill, chord reveals, and a pairwise subset-difference constraint solver.

Live Demo: `https://jmjlabs.github.io/game-minesweeper/`

---

## System Intention & Functional Specification

The engineering goal of `game-minesweeper` is to implement a responsive, stack-safe grid deduction game engine supporting canonical difficulty configurations, ergonomic chording, and formal logical solvability hints:

1. **Standard Difficulty Tiers & Adaptive Grid Sizing:** Supports **Beginner** ($9 	imes 9$, 10 mines), **Intermediate** ($16 	imes 16$, 40 mines), **Expert** ($30 	imes 16$, 99 mines), and validated custom dimensions on a dynamically scaled HiDPI 2D Canvas.
2. **Guaranteed $3 	imes 3$ Safe Opening Click:** Defers random mine placement until the player's first reveal, excluding the clicked coordinate and its 8 immediate neighbors via partial Fisher-Yates sampling so every game opens into an actionable zero-adjacency cavity.
3. **8-Neighbor Adjacency & Iterative Zero-Cascade Flood-Fill:** Computes exact surrounding mine counts (`0..8`) and expands `0`-count cells iteratively across contiguous safe basins, halting cleanly along numbered perimeter walls.
4. **Flagging, Mine Counter & Chord Reveals:** Supports right-click (and single-tap toggle mode) flag placement that decrements the live remaining mine counter, protects flagged tiles from accidental detonation, and enables single-click **Chording** on satisfied numbered clues.
5. **Win/Loss Adjudication & Pairwise Subset-Difference Hint Solver:** Transitions to `WON` (auto-flagging remaining mines and persisting best times per tier) once all non-mine tiles are uncovered, transitions to `LOST` (exposing unflagged mines and marking misflagged safe cells) on detonation, and provides a non-cheating logical deduction solver.

---

## Architecture & Data Flow

```text
+--------------------------+     +-------------------------------+
|  Canvas Pointer / Keys   |     |   Logical Constraint Solver   |
| (Left: Reveal/Chord,     |     | - Direct All-Safe / All-Mine  |
|  Right: Flag, H: Hint)   |     | - Pairwise Subset-Difference  |
+------------+-------------+     +---------------+---------------+
             |                                   |
             +-----------------+-----------------+
                               |
                               v
+---------------------------------------------------------------------------+
|                         MinesweeperEngine (FSM)                           |
|  [Status: READY -> PLAYING -> WON | LOST]                                 |
|  - Deferred Fisher-Yates mine sampler (3x3 opening exclusion mask)        |
|  - Flat Uint8Array mineMask & adjacentCounts                              |
|  - Iterative FIFO BFS flood-fill & neighbor-flag chord evaluator          |
+--------------------+----------------------------------+-------------------+
                     |                                  |
                     v                                  v
      +------------------------------+   +------------------------------+
      |   MinesweeperRenderer (2D)   |   |   MinesweeperAudio (Synth)   |
      | - Dynamic DPR canvas resize  |   | - Procedural Web Audio cues  |
      | - Tactile tiles & X-misflags |   +------------------------------+
      +------------------------------+
```

---

## Module Responsibilities

| Module | Path | Responsibility |
| :--- | :--- | :--- |
| **Types & Contracts** | `src/types.ts` | Board specifications, cell states (`HIDDEN`, `REVEALED`, `FLAGGED`), solver deduction hints, and snapshot schemas. |
| **Presets & Topology** | `src/presets.ts` | Canonical Beginner/Intermediate/Expert presets, dimension clamping, and 8-connected neighbor index generation. |
| **Constraint Solver** | `src/solver.ts` | Purely observational frontier deduction engine implementing single-clue saturation and pairwise set-subtraction rules ($B \setminus A$). |
| **Simulation Engine** | `src/engine.ts` | Deferred safe-zone mine placement, iterative BFS flood-fill, chording logic, timer/best-score persistence, and win/loss state transitions. |
| **Canvas Renderer** | `src/renderer.ts` | Dynamic-resolution HiDPI Canvas 2D renderer with color-coded adjacency numerals, vector flag/mine glyphs, and misflag cross-outs. |
| **UI & Audio** | `src/main.ts`, `src/audio.ts` | Mouse button routing, mobile reveal/flag mode toggle, keyboard shortcuts (`H`, `R`), and procedural Web Audio synthesizer. |

---

## Design Decisions & Trade-offs

1. **Deferred Partial Fisher-Yates Sampling vs. Pre-Click Board Generation**
   - *Decision:* Delay populating `mineMask` until `revealOrChord` receives the initial coordinate, filtering out the $3 	imes 3$ opening neighborhood and performing $M$ Fisher-Yates swaps over the remaining candidate indices.
   - *Trade-off:* Guarantees zero instant-loss first clicks and an immediate multi-cell cascade without biased rejection-retry loops, completing in exact $O(W \cdot H)$ time even on high-density custom boards.
2. **Iterative Queue BFS vs. Recursive Flood-Fill**
   - *Decision:* Expand zero-adjacency basins using a flat index queue (`queue[head++]`) rather than recursive function calls.
   - *Trade-off:* Eliminates `RangeError: Maximum call stack size exceeded` risks on large $50 	imes 40$ sparse boards while ensuring each cell is enqueued and revealed in bounded $O(1)$ amortized work.
3. **Observational Subset-Difference Hint Solver vs. Hidden-Mask Peeking**
   - *Decision:* Compute player hints strictly from visible revealed numbers and placed flags—combining direct saturation with pairwise constraint subtraction ($A \subset B \implies |B \setminus A|_{	ext{mines}} = m_B - m_A$).
   - *Trade-off:* Faithfully explains *why* a square is provably safe or mined (e.g., classic `1–2–1` and `1–2–X` wall patterns) and refuses to guess when a position genuinely requires probability, serving as an authentic tactical tutor.

---

## Time & Space Complexity

| Operation | Time Complexity | Space Complexity | Notes |
| :--- | :---: | :---: | :--- |
| Deferred Mine Generation | $O(N)$ | $O(N)$ | $N = W \cdot H$ cells (`480` on Expert); partial shuffle does $M$ swaps. |
| BFS Zero-Cascade Reveal | $O(N)$ | $O(N)$ | Each safe cell enters the FIFO queue at most once. |
| Chord Reveal Check | $O(1)$ | $O(1)$ | Inspects at most 8 immediate neighbors. |
| Logical Hint Deduction | $O(F^2)$ | $O(F)$ | $F \le N$ active numbered frontier clues ($F pprox 30$ typical). |
| Canvas Frame Render | $O(N)$ | $O(1)$ | Redraws strictly on input events or 1 Hz timer increments. |

---

## Edge Cases Handled

- **Tiny High-Density Custom Grids (`total - 9 < mines`):** When a custom board is too dense to exclude all 9 cells of the $3 	imes 3$ opening zone (e.g., $4 	imes 4$ with 14 mines), the generator gracefully degrades to excluding the single clicked cell so mine count invariants never underflow.
- **Flagged Cells Inside Zero-Cascade Flood:** If a player places speculative flags before triggering an adjacent zero-cascade, BFS expansion skips `FLAGGED` tiles rather than silently overwriting user flags.
- **Misflagged Chord Detonation:** Chording a numbered cell whose flag count matches the clue *with an incorrectly placed flag* faithfully reveals the unflagged neighboring mine and highlights both the triggered mine and the misflagged tile (`X`).
- **Event-Driven Rendering Battery Efficiency:** Unlike arcade loops that redraw 60 times per second, `syncUi()` renders only on pointer/keyboard actions and once per elapsed integer second while `PLAYING`.

---

## Usage & Verification Commands

```bash
# Install dependencies
bun install

# Typecheck strict TypeScript (zero emit)
make lint

# Run unit & integration test suite
make test

# Build production static bundle into ./dist
make build

# Preview production bundle locally
make serve
```

---

## Key Engineering Learnings

- **Pairwise Set Subtraction Solves Most Non-Trivial Minesweeper Frontiers:** While full Minesweeper consistency is NP-complete, testing $A \subset B$ across local 8-neighbor constraint sets resolves the vast majority of human tactical patterns (`1–1` edges, `1–2` corners) in microseconds.
- **Separating Revealed State from Underlying `Uint8Array` Masks:** Storing `mineMask` and `adjacentCounts` in compact typed arrays while projecting `hasMine` into snapshots *only* when `status` is `WON` or `LOST` keeps UI rendering completely decoupled from hidden game secrets.

---

## License

MIT License © 2026 Jinto Josan / jmjlabs
