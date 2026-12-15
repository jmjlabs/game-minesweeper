import { MinesweeperAudio } from "./audio";
import { MinesweeperEngine } from "./engine";
import { MinesweeperRenderer } from "./renderer";
import type { DifficultyPreset } from "./types";

function bootstrap(): void {
  const canvas = document.getElementById(
    "minesweeper-canvas"
  ) as HTMLCanvasElement | null;
  const presetSelect = document.getElementById(
    "preset-select"
  ) as HTMLSelectElement | null;
  const flagModeBtn = document.getElementById(
    "flag-mode-btn"
  ) as HTMLButtonElement | null;
  const hintBtn = document.getElementById("hint-btn") as HTMLButtonElement | null;
  const soundBtn = document.getElementById("sound-btn") as HTMLButtonElement | null;
  const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement | null;

  const minesVal = document.getElementById("mines-val");
  const statusVal = document.getElementById("status-val");
  const timerVal = document.getElementById("timer-val");
  const bestVal = document.getElementById("best-val");
  const telemetry = document.getElementById("telemetry");

  if (!canvas) {
    throw new Error("Missing #minesweeper-canvas element");
  }

  const engine = new MinesweeperEngine();
  const audio = new MinesweeperAudio();
  const renderer = new MinesweeperRenderer(canvas);
  let flagMode = false;

  engine.onEvent((ev) => {
    switch (ev.type) {
      case "REVEAL":
        audio.playReveal(ev.count);
        break;
      case "FLAG":
        audio.playFlag(ev.flagged);
        break;
      case "LOST":
        audio.playExplosion();
        break;
      case "WON":
        audio.playWin();
        break;
    }
  });

  const syncUi = (): void => {
    const snap = engine.getSnapshot();
    renderer.render(snap);

    if (minesVal) minesVal.textContent = String(snap.remainingMines);
    if (statusVal) statusVal.textContent = snap.status;
    if (timerVal) timerVal.textContent = `${String(snap.elapsedSec).padStart(3, "0")}s`;
    if (bestVal) {
      bestVal.textContent = snap.bestSec !== null ? `${snap.bestSec}s` : "--";
    }
    if (telemetry) {
      if (snap.lastHint) {
        telemetry.textContent = `Hint: ${snap.lastHint.action} (${snap.lastHint.col},${snap.lastHint.row}) — ${snap.lastHint.reason}`;
      } else if (snap.status === "WON") {
        telemetry.textContent = `Field Cleared in ${snap.elapsedSec}s`;
      } else if (snap.status === "LOST") {
        telemetry.textContent = "Detonation Detected — Click New Board or Press R";
      } else {
        telemetry.textContent = `Safe Cleared: ${snap.revealedCount}/${snap.safeCellsTotal}`;
      }
    }
  };

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });

  canvas.addEventListener("mousedown", (e) => {
    const cell = renderer.clientToCell(e.clientX, e.clientY);
    if (!cell) return;

    if (e.button === 2 || (e.button === 0 && flagMode)) {
      e.preventDefault();
      engine.toggleFlag(cell.col, cell.row);
      syncUi();
      return;
    }

    if (e.button === 0 || e.button === 1) {
      e.preventDefault();
      engine.revealOrChord(cell.col, cell.row);
      syncUi();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyR" && !e.repeat) {
      engine.reset();
      syncUi();
    } else if (e.code === "KeyH" && !e.repeat) {
      const hint = engine.applyLogicalHint();
      if (!hint && telemetry) {
        telemetry.textContent = "No deterministic deduction available on current frontier";
      }
      syncUi();
    }
  });

  presetSelect?.addEventListener("change", () => {
    engine.setPreset(presetSelect.value as DifficultyPreset);
    syncUi();
  });

  flagModeBtn?.addEventListener("click", () => {
    flagMode = !flagMode;
    flagModeBtn.textContent = `Input: ${flagMode ? "Flag" : "Reveal"}`;
    flagModeBtn.classList.toggle("btn-active", flagMode);
  });

  hintBtn?.addEventListener("click", () => {
    const hint = engine.applyLogicalHint();
    syncUi();
    if (!hint && telemetry) {
      telemetry.textContent = "No deterministic deduction available on current frontier";
    }
  });

  soundBtn?.addEventListener("click", () => {
    const active = audio.toggle();
    soundBtn.textContent = `Audio: ${active ? "On" : "Off"}`;
  });

  resetBtn?.addEventListener("click", () => {
    engine.reset();
    syncUi();
  });

  let prev = performance.now();
  const loop = (now: number): void => {
    const dt = (now - prev) / 1000;
    prev = now;
    const prevElapsed = engine.getSnapshot().elapsedSec;
    engine.tickTimer(dt);
    if (engine.getSnapshot().elapsedSec !== prevElapsed) {
      syncUi();
    }
    requestAnimationFrame(loop);
  };

  syncUi();
  requestAnimationFrame(loop);
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  bootstrap();
}
