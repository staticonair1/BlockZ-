/**
 * audio.ts — Web Audio synthesized SFX + adaptive music. No audio files; everything
 * is synthesized at runtime. Mute state persists in localStorage.
 */

import { pitchHz, scoreFor, type MusicSector } from "./circuitMusic";
import { RADIO_CLIPS, type RadioBeat, type RadioClip } from "./circuitRadio";

export type SfxId =
  | "shoot_pistol" | "shoot_shotgun" | "shoot_smg" | "shoot_railgun" | "shoot_plasma"
  | "shoot_flame" | "shoot_minigun" | "shoot_crossbow" | "shoot_grenade" | "shoot_tesla" | "shoot_laser"
  | "shoot_revolver" | "shoot_void" | "shoot_saw" | "shoot_cryo" | "shoot_toxin"
  | "shield_hit" | "crit_hit" | "low_hp" | "boss_phase" | "boss_grid" | "boss_forge" | "boss_lab"
  | "radio_chirp" | "variant_cut" | "variant_ash" | "variant_echo" | "variant_frost" | "variant_lock"
  | "zombie_hit" | "zombie_die" | "player_hurt" | "reload" | "empty"
  | "coin" | "gem" | "powerup" | "heal" | "xp"
  | "upgrade" | "ui" | "wave" | "boss" | "dash" | "crate"
  | "win" | "lose" | "levelup" | "talent" | "perk" | "nuke" | "explode" | "beam" | "charge" | "fuse";

export function audioVolume(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
}

const MUTE_KEY = "game.muted";

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}
function writeMuted(v: boolean): void {
  try { localStorage.setItem(MUTE_KEY, v ? "1" : "0"); } catch { /* in-memory only */ }
}

interface Tone { type: OscillatorType; f0: number; f1: number; dur: number; gain: number; delay?: number }

const SFX: Record<SfxId, Tone[]> = {
  fuse: [{ type: "square", f0: 900, f1: 1500, dur: 0.18, gain: 0.12 }, { type: "square", f0: 900, f1: 1500, dur: 0.18, gain: 0.1, delay: 0.2 }],
  radio_chirp: [
    { type: "triangle", f0: 620, f1: 660, dur: 0.06, gain: 0.12 },
    { type: "triangle", f0: 850, f1: 880, dur: 0.07, delay: 0.07, gain: 0.12 },
  ],
  variant_cut: [{ type: "triangle", f0: 240, f1: 680, dur: 0.18, gain: 0.18 }],
  variant_ash: [{ type: "sawtooth", f0: 210, f1: 72, dur: 0.28, gain: 0.13 }],
  variant_echo: [
    { type: "sine", f0: 690, f1: 300, dur: 0.21, gain: 0.15 },
    { type: "sine", f0: 460, f1: 220, dur: 0.13, gain: 0.09, delay: 0.14 },
  ],
  variant_frost: [{ type: "triangle", f0: 1220, f1: 630, dur: 0.17, gain: 0.15 }],
  variant_lock: [
    { type: "square", f0: 192, f1: 96, dur: 0.15, gain: 0.13 },
    { type: "square", f0: 192, f1: 84, dur: 0.17, gain: 0.11, delay: 0.17 },
  ],
  shoot_revolver: [
    { type: "sawtooth", f0: 380, f1: 85, dur: 0.13, gain: 0.25 },
    { type: "triangle", f0: 100, f1: 55, dur: 0.17, gain: 0.19, delay: 0.012 },
  ],
  shoot_void: [
    { type: "sine", f0: 180, f1: 44, dur: 0.24, gain: 0.20 },
    { type: "triangle", f0: 690, f1: 180, dur: 0.16, gain: 0.12, delay: 0.03 },
  ],
  shoot_saw: [
    { type: "sawtooth", f0: 230, f1: 490, dur: 0.09, gain: 0.18 },
    { type: "triangle", f0: 1150, f1: 590, dur: 0.14, gain: 0.12, delay: 0.025 },
  ],
  shoot_cryo: [
    { type: "triangle", f0: 1260, f1: 720, dur: 0.08, gain: 0.15 },
    { type: "sine", f0: 1840, f1: 1350, dur: 0.13, gain: 0.11, delay: 0.035 },
  ],
  shoot_toxin: [
    { type: "triangle", f0: 410, f1: 145, dur: 0.11, gain: 0.16 },
    { type: "sine", f0: 140, f1: 210, dur: 0.18, gain: 0.13, delay: 0.045 },
  ],
  shield_hit: [{ type: "triangle", f0: 1580, f1: 655, dur: 0.075, gain: 0.17 }],
  crit_hit: [
    { type: "triangle", f0: 490, f1: 150, dur: 0.08, gain: 0.15 },
    { type: "sine", f0: 1440, f1: 1020, dur: 0.09, gain: 0.11, delay: 0.012 },
  ],
  low_hp: [
    { type: "sine", f0: 106, f1: 55, dur: 0.12, gain: 0.24 },
    { type: "sine", f0: 100, f1: 50, dur: 0.15, gain: 0.20, delay: 0.14 },
  ],
  boss_phase: [
    { type: "triangle", f0: 320, f1: 85, dur: 0.31, gain: 0.26 },
    { type: "square", f0: 210, f1: 74, dur: 0.29, gain: 0.14, delay: 0.08 },
  ],
  boss_grid: [
    { type: "sawtooth", f0: 100, f1: 70, dur: 0.6, gain: 0.22 },
    { type: "triangle", f0: 680, f1: 165, dur: 0.2, gain: 0.16, delay: 0.16 },
  ],
  boss_forge: [
    { type: "sine", f0: 96, f1: 35, dur: 0.7, gain: 0.3 },
    { type: "sawtooth", f0: 220, f1: 50, dur: 0.5, gain: 0.20, delay: 0.06 },
  ],
  boss_lab: [
    { type: "triangle", f0: 220, f1: 440, dur: 0.3, gain: 0.18 },
    { type: "triangle", f0: 262, f1: 520, dur: 0.36, gain: 0.16, delay: 0.16 },
  ],
  shoot_pistol: [{ type: "square", f0: 520, f1: 120, dur: 0.09, gain: 0.22 }],
  shoot_shotgun: [
    { type: "sawtooth", f0: 240, f1: 50, dur: 0.18, gain: 0.34 },
    { type: "square", f0: 90, f1: 40, dur: 0.12, gain: 0.3, delay: 0.01 },
  ],
  shoot_smg: [{ type: "square", f0: 700, f1: 180, dur: 0.05, gain: 0.16 }],
  shoot_railgun: [
    { type: "sawtooth", f0: 1400, f1: 200, dur: 0.22, gain: 0.28 },
    { type: "sine", f0: 2200, f1: 500, dur: 0.15, gain: 0.14, delay: 0.02 },
  ],
  shoot_plasma: [
    { type: "sine", f0: 300, f1: 900, dur: 0.14, gain: 0.24 },
    { type: "sawtooth", f0: 140, f1: 60, dur: 0.18, gain: 0.2, delay: 0.03 },
  ],
  shoot_flame: [{ type: "sawtooth", f0: 180, f1: 90, dur: 0.12, gain: 0.12 }],
  shoot_minigun: [{ type: "square", f0: 820, f1: 220, dur: 0.04, gain: 0.13 }],
  shoot_crossbow: [
    { type: "triangle", f0: 900, f1: 300, dur: 0.08, gain: 0.2 },
    { type: "sine", f0: 1400, f1: 700, dur: 0.1, gain: 0.1, delay: 0.02 },
  ],
  shoot_grenade: [{ type: "sine", f0: 220, f1: 90, dur: 0.14, gain: 0.22 }],
  shoot_tesla: [
    { type: "sawtooth", f0: 2200, f1: 300, dur: 0.12, gain: 0.2 },
    { type: "square", f0: 3200, f1: 800, dur: 0.08, gain: 0.1, delay: 0.02 },
  ],
  shoot_laser: [
    { type: "sawtooth", f0: 1800, f1: 400, dur: 0.18, gain: 0.24 },
    { type: "sine", f0: 2600, f1: 600, dur: 0.12, gain: 0.12, delay: 0.03 },
  ],
  zombie_hit: [{ type: "triangle", f0: 200, f1: 90, dur: 0.07, gain: 0.2 }],
  zombie_die: [
    { type: "sawtooth", f0: 160, f1: 40, dur: 0.28, gain: 0.26 },
    { type: "square", f0: 80, f1: 30, dur: 0.2, gain: 0.2, delay: 0.04 },
  ],
  player_hurt: [
    { type: "sawtooth", f0: 300, f1: 80, dur: 0.25, gain: 0.3 },
    { type: "square", f0: 150, f1: 60, dur: 0.2, gain: 0.22, delay: 0.03 },
  ],
  reload: [
    { type: "square", f0: 320, f1: 320, dur: 0.05, gain: 0.14 },
    { type: "square", f0: 480, f1: 480, dur: 0.05, gain: 0.14, delay: 0.12 },
  ],
  empty: [{ type: "square", f0: 220, f1: 180, dur: 0.05, gain: 0.12 }],
  coin: [
    { type: "sine", f0: 880, f1: 880, dur: 0.06, gain: 0.16 },
    { type: "sine", f0: 1320, f1: 1320, dur: 0.09, gain: 0.14, delay: 0.06 },
  ],
  gem: [
    { type: "sine", f0: 1046, f1: 1046, dur: 0.07, gain: 0.16 },
    { type: "sine", f0: 1568, f1: 1568, dur: 0.09, gain: 0.15, delay: 0.07 },
    { type: "sine", f0: 2093, f1: 2093, dur: 0.12, gain: 0.12, delay: 0.14 },
  ],
  powerup: [
    { type: "triangle", f0: 440, f1: 880, dur: 0.16, gain: 0.2 },
    { type: "triangle", f0: 660, f1: 1320, dur: 0.16, gain: 0.16, delay: 0.1 },
  ],
  heal: [{ type: "sine", f0: 520, f1: 1040, dur: 0.3, gain: 0.2 }],
  upgrade: [
    { type: "square", f0: 523, f1: 523, dur: 0.08, gain: 0.16 },
    { type: "square", f0: 659, f1: 659, dur: 0.08, gain: 0.16, delay: 0.08 },
    { type: "square", f0: 784, f1: 784, dur: 0.12, gain: 0.18, delay: 0.16 },
  ],
  ui: [{ type: "sine", f0: 600, f1: 720, dur: 0.05, gain: 0.12 }],
  wave: [
    { type: "sawtooth", f0: 110, f1: 220, dur: 0.4, gain: 0.18 },
    { type: "square", f0: 220, f1: 440, dur: 0.3, gain: 0.12, delay: 0.15 },
  ],
  boss: [
    { type: "sawtooth", f0: 80, f1: 45, dur: 0.7, gain: 0.34 },
    { type: "square", f0: 55, f1: 35, dur: 0.6, gain: 0.26, delay: 0.1 },
  ],
  dash: [{ type: "sine", f0: 300, f1: 900, dur: 0.14, gain: 0.18 }],
  crate: [
    { type: "square", f0: 392, f1: 392, dur: 0.07, gain: 0.16 },
    { type: "square", f0: 523, f1: 523, dur: 0.1, gain: 0.16, delay: 0.08 },
  ],
  win: [
    { type: "sine", f0: 523, f1: 523, dur: 0.12, gain: 0.2 },
    { type: "sine", f0: 659, f1: 659, dur: 0.12, gain: 0.2, delay: 0.12 },
    { type: "sine", f0: 784, f1: 784, dur: 0.12, gain: 0.2, delay: 0.24 },
    { type: "sine", f0: 1046, f1: 1046, dur: 0.25, gain: 0.22, delay: 0.36 },
  ],
  lose: [
    { type: "sawtooth", f0: 220, f1: 110, dur: 0.4, gain: 0.24 },
    { type: "sawtooth", f0: 165, f1: 82, dur: 0.5, gain: 0.24, delay: 0.3 },
  ],
  xp: [{ type: "sine", f0: 660, f1: 990, dur: 0.07, gain: 0.1 }],
  levelup: [
    { type: "sine", f0: 523, f1: 523, dur: 0.1, gain: 0.2 },
    { type: "sine", f0: 659, f1: 659, dur: 0.1, gain: 0.2, delay: 0.09 },
    { type: "sine", f0: 784, f1: 784, dur: 0.1, gain: 0.2, delay: 0.18 },
    { type: "sine", f0: 1046, f1: 1046, dur: 0.22, gain: 0.22, delay: 0.27 },
  ],
  talent: [
    { type: "triangle", f0: 440, f1: 880, dur: 0.18, gain: 0.2 },
    { type: "triangle", f0: 554, f1: 1108, dur: 0.2, gain: 0.18, delay: 0.12 },
  ],
  perk: [
    { type: "square", f0: 392, f1: 392, dur: 0.08, gain: 0.16 },
    { type: "square", f0: 587, f1: 587, dur: 0.14, gain: 0.16, delay: 0.08 },
  ],
  nuke: [
    { type: "sawtooth", f0: 120, f1: 30, dur: 0.8, gain: 0.4 },
    { type: "sine", f0: 60, f1: 24, dur: 0.9, gain: 0.34, delay: 0.05 },
  ],
  explode: [
    { type: "sawtooth", f0: 200, f1: 40, dur: 0.35, gain: 0.3 },
    { type: "square", f0: 90, f1: 30, dur: 0.3, gain: 0.26, delay: 0.04 },
  ],
  beam: [
    { type: "sawtooth", f0: 1600, f1: 200, dur: 0.4, gain: 0.26 },
    { type: "sine", f0: 90, f1: 45, dur: 0.4, gain: 0.2, delay: 0.05 },
  ],
  charge: [
    { type: "sawtooth", f0: 90, f1: 260, dur: 0.5, gain: 0.26 },
    { type: "sawtooth", f0: 260, f1: 60, dur: 0.3, gain: 0.3, delay: 0.5 },
  ],
};

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sfxVolume = 1;
  private musicVolume = 1;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private disposed = false;
  muted = false;
  sfxOn = true;
  musicOn = true;
  private lastPlay: Partial<Record<SfxId, number>> = {};
  private wantMusic = -1;
  private wantSector: MusicSector | null = null;
  private playingMusic = "";
  private radioToken = 0;
  private voice: AudioBufferSourceNode | null = null;
  private readonly radioCache = new Map<RadioClip, AudioBuffer>();

  setFlags(sfx: boolean, music: boolean, sfxVolume = this.sfxVolume, musicVolume = this.musicVolume): void {
    this.sfxOn = sfx;
    this.sfxVolume = audioVolume(sfxVolume);
    this.musicVolume = audioVolume(musicVolume);
    if (this.ctx && this.sfxGain) this.sfxGain.gain.setTargetAtTime(sfx ? this.sfxVolume : 0, this.ctx.currentTime, 0.02);
    if (this.ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(this.musicBusLevel(), this.ctx.currentTime, 0.02);
    if (!sfx || this.sfxVolume === 0) this.stopRadio();
    const was = this.musicOn;
    this.musicOn = music;
    if (!music) this.stopMusic();
    else if (!was && this.wantMusic >= 0) this.startMusic(this.wantMusic, this.wantSector);
  }

  private readonly unlock = () => { this.ensureCtx(); this.detachUnlock(); };

  constructor() {
    this.muted = readMuted();
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }

  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachUnlock();
    this.stopMusic();
    this.stopRadio();
    this.radioCache.clear();
    this.sfxGain?.disconnect();
    this.sfxGain = null;
    this.master?.disconnect();
    this.master = null;
    this.musicGain = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined);
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxOn ? this.sfxVolume : 0;
      this.sfxGain.connect(this.master);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.muted) this.stopRadio();
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted || !this.sfxOn || this.sfxVolume === 0) return;
    const now = performance.now();
    const last = this.lastPlay[id] ?? -Infinity;
    if (now - last < (id === "low_hp" ? 3500 : 28)) return;
    this.lastPlay[id] = now;
    const ctx = this.ensureCtx();
    if (!this.sfxGain) return;
    const t0 = ctx.currentTime;
    for (const tone of SFX[id]) {
      const t = t0 + (tone.delay ?? 0);
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = tone.type;
      osc.frequency.setValueAtTime(tone.f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.f1), t + tone.dur);
      env.gain.setValueAtTime(tone.gain, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + tone.dur);
      osc.connect(env).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + tone.dur + 0.02);
    }
  }

  variantNotice(id: string): void {
    const cue: SfxId | undefined = ({
      pursuer: "variant_cut", ashkeeper: "variant_ash", echo: "variant_echo",
      "cold-seal": "variant_frost", "last-lock": "variant_lock",
    } as Record<string, SfxId>)[id];
    if (cue) this.sfx(cue);
  }

  private musicBusLevel(): number { return this.musicVolume * (this.voice ? 0.18 : 0.5); }

  /** Queued decode is invalidated on pause/leave or whenever a newer message starts. */
  stopRadio(): void {
    this.radioToken++;
    if (this.voice) {
      this.voice.onended = null;
      try { this.voice.stop(); } catch { /* the clip already finished */ }
      this.voice.disconnect();
      this.voice = null;
    }
    if (this.ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(this.musicBusLevel(), this.ctx.currentTime, 0.075);
  }

  radio(sector: MusicSector, beat: RadioBeat): void {
    if (this.disposed || this.muted || !this.sfxOn || this.sfxVolume === 0) return;
    this.stopRadio();
    const key: RadioClip = `${sector}_${beat}`;
    const token = this.radioToken;
    const ctx = this.ensureCtx();
    this.sfx("radio_chirp");
    const play = (buffer: AudioBuffer) => {
      if (token !== this.radioToken || this.disposed || !this.sfxGain || ctx.state === "closed") return;
      const voice = ctx.createBufferSource();
      voice.buffer = buffer;
      voice.connect(this.sfxGain);
      this.voice = voice;
      voice.onended = () => { if (this.voice === voice) this.stopRadio(); };
      if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.musicBusLevel(), ctx.currentTime, 0.04);
      voice.start(ctx.currentTime + 0.16);
    };
    const cached = this.radioCache.get(key);
    if (cached) { play(cached); return; }
    const bytes = Uint8Array.from(atob(RADIO_CLIPS[sector][beat]), x => x.charCodeAt(0));
    // Captions remain the fallback when the browser cannot unlock/decode audio.
    void ctx.decodeAudioData(bytes.buffer).then(buffer => {
      if (token !== this.radioToken || this.disposed) return;
      this.radioCache.set(key, buffer);
      play(buffer);
    }).catch(() => undefined);
  }

  /**
   * Source-only score. Sector, pace, melody and meter vary; the pulse continues
   * across ordinary waves instead of restarting on every spawn.
   */
  startMusic(intensity: number, sector: MusicSector | null = null): void {
    this.wantMusic = intensity;
    this.wantSector = sector;
    if (intensity === 0) this.stopRadio();
    if (this.disposed || !this.musicOn) return;
    const score = scoreFor(sector);
    const key = `${sector ?? "free"}/${intensity}`;
    if (this.playingMusic === key && this.musicGain) return;
    const ctx = this.ensureCtx();
    if (!this.master) return;
    this.stopMusic();
    this.playingMusic = key;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.musicBusLevel();
    this.musicGain.connect(this.master);
    this.musicStep = 0;
    const bpm = intensity >= 2 ? score.tempo + 18 : intensity === 1 ? score.tempo : 86;
    const stepDur = 60 / bpm / 2;
    const note = (type: OscillatorType, hz: number, gain: number, dur: number, slide?: number) => {
      if (!this.musicGain) return;
      const t = ctx.currentTime, osc = ctx.createOscillator(), env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(hz, t);
      if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
      env.gain.setValueAtTime(gain, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(env).connect(this.musicGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };
    const tick = () => {
      if (this.disposed || !this.ctx || !this.musicGain) return;
      const step = this.musicStep++, pos = step % score.steps;
      const beat = Math.floor(step / 2), i = beat % score.bassMidi.length;
      const bass = pitchHz(score.bassMidi[i]);
      const lead = pitchHz(score.melodyMidi[(Math.floor(step / 3) + Math.floor(step / score.steps)) % score.melodyMidi.length]);
      if (pos % 2 === 0) note("triangle", bass, intensity ? 0.13 : 0.085, stepDur * 1.65);
      if (intensity > 0) {
        if (sector === "foundry" && (pos % 4 === 0 || pos % 8 === 5)) note("square", 157, 0.027, 0.08, 70);
        if (sector === "lab" && pos % 3 === 1) note("sine", lead * 2, 0.037, stepDur * 2.7);
        if (sector === "city" && (pos === 2 || pos === 10)) note("sine", lead, 0.072, stepDur * 2.5);
        if (pos % 2 === 1 && (sector !== "city" || intensity === 2)) note("square", sector === "foundry" ? 3400 : 5500, 0.021, 0.035);
      }
      if (intensity >= 2 && pos % 3 === 0) note(score.texture, lead, 0.052, stepDur * 1.8);
      this.musicTimer = window.setTimeout(tick, stepDur * 1000);
    };
    tick();
  }

  stopMusic(): void {
    this.playingMusic = "";
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    this.musicGain?.disconnect();
    this.musicGain = null;
  }
}
