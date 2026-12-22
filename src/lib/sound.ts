// Zero-asset Web Audio API synthesizer for Tron Light-Cycle engine, combat & UI feedback
class SoundEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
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
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // Continuous Tron Light-Cycle hum scaled by speed & boost
  updateEngine(speedRatio: number, boosting: boolean) {
    if (this.muted) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      return;
    }
    const ctx = this.getCtx();
    if (!ctx) return;

    if (!this.engineOsc || !this.engineGain) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = 65;
      filter.type = "lowpass";
      filter.frequency.value = 260;
      gain.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.engineOsc = osc;
      this.engineGain = gain;
    }

    const clamped = Math.max(0, Math.min(1.4, Math.abs(speedRatio)));
    const targetFreq = 62 + clamped * 95 + (boosting ? 45 : 0);
    const targetGain = clamped > 0.05 ? 0.025 + clamped * 0.025 : 0.006;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.06);
    this.engineGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
  }

  stopEngine() {
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
  }

  playAlert() {
    this.tone(520, 0.09, "triangle", 0.07, 0);
    this.tone(680, 0.12, "triangle", 0.07, 0.08);
  }

  playStandoffEnter() {
    this.tone(880, 0.28, "sine", 0.08, 0, 220);
  }

  playChaiGrab() {
    this.tone(587.33, 0.08, "sine", 0.065, 0);
    this.tone(880, 0.14, "sine", 0.07, 0.06);
  }

  playRampLaunch() {
    this.tone(240, 0.24, "sawtooth", 0.05, 0, 720);
  }

  playBikeDestroy() {
    // Punchy sci-fi explosion + downward laser sweep
    this.tone(360, 0.28, "sawtooth", 0.09, 0, 55);
    this.tone(180, 0.35, "square", 0.07, 0.04, 42);
    this.tone(920, 0.12, "triangle", 0.06, 0.02, 260);
  }

  playDeflectSuccess() {
    this.tone(523.25, 0.09, "sine", 0.07, 0);
    this.tone(659.25, 0.1, "sine", 0.07, 0.07);
    this.tone(783.99, 0.16, "sine", 0.08, 0.14);
  }

  playDeflectFail() {
    this.tone(290, 0.14, "sawtooth", 0.07, 0, 140);
    this.tone(190, 0.2, "triangle", 0.07, 0.09, 95);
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
    this.tone(1046.5, 0.28, "sine", 0.08, 0.24);
  }
}

export const sfx = new SoundEngine();
