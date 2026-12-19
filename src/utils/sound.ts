// Procedural Web Audio API sound effects for tactile wooden chess feedback
// 100% client-side and offline — no external MP3 files needed.

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

function getContext(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playWoodTap(
  ctx: AudioContext,
  startTime: number,
  freq: number,
  gainPeak: number,
  duration: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, startTime);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.42, startTime + duration);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

export function playMoveSound(): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const pitchJitter = 0.96 + Math.random() * 0.08;
  playWoodTap(ctx, now, 310 * pitchJitter, 0.22, 0.075);
}

export function playCaptureSound(): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  playWoodTap(ctx, now, 210, 0.28, 0.09);
  playWoodTap(ctx, now + 0.028, 460, 0.16, 0.06);
}

export function playCastleSound(): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  playWoodTap(ctx, now, 290, 0.2, 0.065);
  playWoodTap(ctx, now + 0.09, 340, 0.2, 0.065);
}

export function playCheckSound(): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  playWoodTap(ctx, now, 260, 0.22, 0.07);

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(660, now + 0.01);
  osc.frequency.exponentialRampToValueAtTime(520, now + 0.22);
  gain.gain.setValueAtTime(0.0001, now + 0.01);
  gain.gain.linearRampToValueAtTime(0.14, now + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now + 0.01);
  osc.stop(now + 0.26);
}

export function playGameOverSound(outcome: 'win' | 'loss' | 'draw'): void {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes =
    outcome === 'win'
      ? [392, 493.88, 587.33]
      : outcome === 'loss'
      ? [349.23, 311.13, 261.63]
      : [392, 392, 349.23];

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.12;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.32);
  });
}
