// Subtle, zero-asset Web Audio API synthesizer for tactile game feedback
class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainPeak = 0.06,
    delay = 0
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playAlert() {
    this.tone(520, 0.09, "triangle", 0.07, 0);
    this.tone(660, 0.11, "triangle", 0.07, 0.08);
  }

  playChaiGrab() {
    this.tone(587.33, 0.09, "sine", 0.06, 0);
    this.tone(880, 0.14, "sine", 0.06, 0.07);
  }

  playDeflectSuccess() {
    this.tone(523.25, 0.09, "sine", 0.07, 0);
    this.tone(659.25, 0.1, "sine", 0.07, 0.07);
    this.tone(783.99, 0.16, "sine", 0.07, 0.14);
  }

  playDeflectFail() {
    this.tone(310, 0.12, "triangle", 0.07, 0);
    this.tone(240, 0.18, "triangle", 0.07, 0.1);
  }

  playDoorUnlock() {
    this.tone(440, 0.12, "sine", 0.06, 0);
    this.tone(554.37, 0.12, "sine", 0.06, 0.09);
    this.tone(659.25, 0.22, "sine", 0.07, 0.18);
  }

  playWin() {
    this.tone(523.25, 0.1, "sine", 0.07, 0);
    this.tone(659.25, 0.1, "sine", 0.07, 0.08);
    this.tone(783.99, 0.1, "sine", 0.07, 0.16);
    this.tone(1046.5, 0.26, "sine", 0.08, 0.24);
  }
}

export const sfx = new SoundEngine();
