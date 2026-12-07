export type SoundType =
  | 'move'
  | 'capture'
  | 'castle'
  | 'promote'
  | 'check'
  | 'gameStart'
  | 'gameEnd'
  | 'illegal';

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('garbo_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem('garbo_muted', m ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private woodTap(ctx: AudioContext, time: number, freq: number, gainPeak: number, dur: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, time + dur);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(gainPeak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private noiseSnap(ctx: AudioContext, time: number, gainPeak: number, dur: number): void {
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(time);
  }

  play(type: SoundType): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (type) {
      case 'move':
        this.woodTap(ctx, now, 260, 0.24, 0.065);
        this.noiseSnap(ctx, now, 0.07, 0.04);
        break;
      case 'capture':
        this.woodTap(ctx, now, 195, 0.32, 0.085);
        this.noiseSnap(ctx, now, 0.19, 0.075);
        break;
      case 'castle':
        this.woodTap(ctx, now, 260, 0.22, 0.06);
        this.woodTap(ctx, now + 0.075, 225, 0.24, 0.065);
        break;
      case 'promote':
        this.woodTap(ctx, now, 330, 0.22, 0.08);
        this.woodTap(ctx, now + 0.07, 495, 0.24, 0.12);
        break;
      case 'check':
        this.woodTap(ctx, now, 240, 0.25, 0.06);
        this.woodTap(ctx, now + 0.03, 587, 0.18, 0.16);
        break;
      case 'gameStart':
        this.woodTap(ctx, now, 330, 0.16, 0.1);
        this.woodTap(ctx, now + 0.08, 440, 0.18, 0.14);
        break;
      case 'gameEnd':
        this.woodTap(ctx, now, 440, 0.18, 0.12);
        this.woodTap(ctx, now + 0.1, 330, 0.18, 0.14);
        this.woodTap(ctx, now + 0.2, 262, 0.2, 0.22);
        break;
      case 'illegal':
        this.woodTap(ctx, now, 120, 0.2, 0.09);
        break;
    }
  }
}

export const sounds = new SoundManager();
