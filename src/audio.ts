export class MinesweeperAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public toggle(): boolean {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playReveal(cascadeSize: number): void {
    const freq = cascadeSize > 4 ? 540 : 410;
    this.tone(freq, 0.04, "triangle", 0.06);
  }

  public playFlag(flagged: boolean): void {
    this.tone(flagged ? 620 : 340, 0.045, "sine", 0.06);
  }

  public playExplosion(): void {
    this.tone(110, 0.24, "sawtooth", 0.11);
  }

  public playWin(): void {
    this.tone(780, 0.18, "triangle", 0.09);
  }

  private tone(freq: number, dur: number, type: OscillatorType, peak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }
}
