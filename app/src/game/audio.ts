/**
 * audio.ts — Web Audio synthesized SFX + continuous adaptive music layers.
 * Offline-safe (zero external audio files). Separate Music & SFX volumes,
 * mute state, multi-kill sound aggregation, and alert-ducking persist locally.
 */

export type SfxId =
  | "shoot_pistol" | "shoot_shotgun" | "shoot_smg" | "shoot_railgun" | "shoot_plasma"
  | "shoot_flame" | "shoot_minigun" | "shoot_crossbow" | "shoot_grenade" | "shoot_tesla" | "shoot_laser"
  | "shoot_frost" | "shoot_crescent" | "shoot_pulse_ram" | "shoot_ricochet" | "shoot_vortex"
  | "zombie_hit" | "zombie_die" | "player_hurt" | "reload" | "empty"
  | "coin" | "gem" | "powerup" | "heal" | "xp"
  | "upgrade" | "ui" | "wave" | "boss" | "dash" | "crate"
  | "win" | "lose" | "levelup" | "talent" | "perk" | "nuke" | "explode" | "beam" | "charge"
  | "chain_pop" | "relay_lock" | "alert" | "screech" | "gate_warn";

const MUTE_KEY = "game.muted";
const MUSIC_VOL_KEY = "game.musicVol";
const SFX_VOL_KEY = "game.sfxVol";

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch { return fallback; }
}
function readVol(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  } catch { return fallback; }
}
function writeVal(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* in-memory fallback */ }
}

interface Tone { type: OscillatorType; f0: number; f1: number; dur: number; gain: number; delay?: number }

const SFX: Record<SfxId, Tone[]> = {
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
  shoot_frost: [
    { type: "sine", f0: 1600, f1: 720, dur: 0.13, gain: 0.18 },
    { type: "triangle", f0: 2400, f1: 1180, dur: 0.11, gain: 0.12, delay: 0.02 },
  ],
  shoot_crescent: [
    { type: "triangle", f0: 760, f1: 1220, dur: 0.09, gain: 0.18 },
    { type: "sine", f0: 1140, f1: 520, dur: 0.1, gain: 0.1, delay: 0.03 },
  ],
  shoot_pulse_ram: [
    { type: "sawtooth", f0: 190, f1: 46, dur: 0.22, gain: 0.34 },
    { type: "triangle", f0: 420, f1: 110, dur: 0.16, gain: 0.22, delay: 0.01 },
  ],
  shoot_ricochet: [
    { type: "sawtooth", f0: 980, f1: 1640, dur: 0.08, gain: 0.18 },
    { type: "triangle", f0: 1480, f1: 620, dur: 0.1, gain: 0.14, delay: 0.03 },
  ],
  shoot_vortex: [
    { type: "sine", f0: 180, f1: 620, dur: 0.24, gain: 0.24 },
    { type: "triangle", f0: 360, f1: 130, dur: 0.22, gain: 0.16, delay: 0.04 },
  ],
  zombie_hit: [{ type: "triangle", f0: 200, f1: 90, dur: 0.07, gain: 0.18 }],
  zombie_die: [
    { type: "sawtooth", f0: 160, f1: 42, dur: 0.22, gain: 0.22 },
    { type: "square", f0: 84, f1: 34, dur: 0.16, gain: 0.16, delay: 0.03 },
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
    { type: "sine", f0: 880, f1: 880, dur: 0.06, gain: 0.15 },
    { type: "sine", f0: 1320, f1: 1320, dur: 0.08, gain: 0.13, delay: 0.05 },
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
  heal: [{ type: "sine", f0: 520, f1: 1040, dur: 0.28, gain: 0.2 }],
  upgrade: [
    { type: "triangle", f0: 440, f1: 554, dur: 0.08, gain: 0.17 },
    { type: "sine", f0: 659, f1: 880, dur: 0.13, gain: 0.18, delay: 0.07 },
    { type: "sine", f0: 1175, f1: 1175, dur: 0.14, gain: 0.12, delay: 0.15 },
  ],
  ui: [{ type: "sine", f0: 620, f1: 760, dur: 0.045, gain: 0.12 }],
  wave: [
    { type: "sawtooth", f0: 110, f1: 220, dur: 0.36, gain: 0.18 },
    { type: "triangle", f0: 220, f1: 330, dur: 0.28, gain: 0.12, delay: 0.14 },
  ],
  boss: [
    { type: "sawtooth", f0: 92, f1: 42, dur: 0.65, gain: 0.36 },
    { type: "square", f0: 62, f1: 36, dur: 0.55, gain: 0.28, delay: 0.08 },
    { type: "triangle", f0: 440, f1: 293, dur: 0.28, gain: 0.16, delay: 0.16 },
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
  xp: [{ type: "sine", f0: 660, f1: 990, dur: 0.06, gain: 0.09 }],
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
    { type: "sawtooth", f0: 90, f1: 260, dur: 0.45, gain: 0.28 },
    { type: "sawtooth", f0: 260, f1: 60, dur: 0.28, gain: 0.32, delay: 0.45 },
  ],
  chain_pop: [
    { type: "sine", f0: 540, f1: 1080, dur: 0.11, gain: 0.18 },
    { type: "triangle", f0: 810, f1: 1420, dur: 0.13, gain: 0.15, delay: 0.04 },
  ],
  relay_lock: [
    { type: "triangle", f0: 293, f1: 440, dur: 0.16, gain: 0.18 },
    { type: "sine", f0: 587, f1: 880, dur: 0.22, gain: 0.2, delay: 0.08 },
    { type: "sine", f0: 1175, f1: 1175, dur: 0.2, gain: 0.14, delay: 0.16 },
  ],
  alert: [
    { type: "triangle", f0: 980, f1: 720, dur: 0.09, gain: 0.22 },
  ],
  screech: [
    { type: "sawtooth", f0: 620, f1: 1380, dur: 0.26, gain: 0.22 },
    { type: "triangle", f0: 1180, f1: 490, dur: 0.24, gain: 0.16, delay: 0.08 },
  ],
  gate_warn: [
    { type: "square", f0: 310, f1: 220, dur: 0.12, gain: 0.2 },
    { type: "triangle", f0: 620, f1: 410, dur: 0.12, gain: 0.15, delay: 0.1 },
  ],
};

const COALESCED_MS: Partial<Record<SfxId, number>> = {
  zombie_hit: 45,
  zombie_die: 65,
  xp: 55,
  coin: 50,
  chain_pop: 70,
};

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicIntensity: number | null = null;
  private musicMapIndex = 0;
  private smoothIntensity = 0;
  private musicDuckUntil = 0;
  private lastPlayedAt = new Map<SfxId, number>();
  private recentKills = 0;
  private recentKillWindowEnd = 0;
  private disposed = false;

  muted = false;
  musicVol = 0.7;
  sfxVol = 0.85;

  private readonly unlock = () => {
    if (this.disposed) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (ctx.state === "running") {
      this.detachUnlock();
      if (this.musicIntensity !== null && this.musicTimer === null) {
        this.startMusic(this.musicIntensity, this.musicMapIndex);
      }
    } else if (ctx.state === "suspended") {
      try {
        const res = ctx.resume();
        if (res && typeof res.then === "function") {
          void res
            .then(() => {
              if (!this.disposed && this.ctx === ctx && ctx.state === "running") {
                this.detachUnlock();
                if (this.musicIntensity !== null && this.musicTimer === null) {
                  this.startMusic(this.musicIntensity, this.musicMapIndex);
                }
              }
            })
            .catch(() => {});
        }
      } catch {
        /* ignore resume errors before user activation */
      }
    }
  };

  constructor() {
    this.muted = readBool(MUTE_KEY, false);
    this.musicVol = readVol(MUSIC_VOL_KEY, 0.7);
    this.sfxVol = readVol(SFX_VOL_KEY, 0.85);
    if (typeof window !== "undefined") {
      window.addEventListener("pointerdown", this.unlock, true);
      window.addEventListener("keydown", this.unlock, true);
    }
  }

  private detachUnlock(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("pointerdown", this.unlock, true);
      window.removeEventListener("keydown", this.unlock, true);
    }
  }

  private syncGains(): void {
    try {
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.65;
      if (this.sfxGain) this.sfxGain.gain.value = this.sfxVol;
      if (this.musicGain) {
        const duck = Date.now() < this.musicDuckUntil ? 0.42 : 1;
        this.musicGain.gain.value = this.musicVol * 0.45 * duck;
      }
    } catch { /* ignore */ }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.musicIntensity = null;
    this.detachUnlock();
    this.stopMusic();
    try { this.sfxGain?.disconnect(); } catch { /* ignore */ }
    try { this.master?.disconnect(); } catch { /* ignore already-disconnected */ }
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") {
      try {
        const res = ctx.close();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch {
        /* ignore close errors during teardown / StrictMode unmount */
      }
    }
  }

  private ensureCtx(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      const Ctor =
        typeof window !== "undefined"
          ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : typeof AudioContext !== "undefined"
            ? AudioContext
            : undefined;
      if (!Ctor) return null;
      try {
        const ctx = new Ctor();
        const master = ctx.createGain();
        const sfxGain = ctx.createGain();
        master.gain.value = this.muted ? 0 : 0.65;
        sfxGain.gain.value = this.sfxVol;
        sfxGain.connect(master);
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
        this.sfxGain = sfxGain;
      } catch {
        this.ctx = null;
        this.master = null;
        this.sfxGain = null;
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      try {
        const res = this.ctx.resume();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch {
        /* ignore resume errors before user gesture */
      }
    }
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeVal(MUTE_KEY, this.muted ? "1" : "0");
    this.syncGains();
    return this.muted;
  }

  setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, Math.round(v * 20) / 20));
    writeVal(MUSIC_VOL_KEY, String(this.musicVol));
    this.syncGains();
  }

  setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, Math.round(v * 20) / 20));
    writeVal(SFX_VOL_KEY, String(this.sfxVol));
    this.syncGains();
  }

  resetSettings(): void {
    this.muted = false;
    this.musicVol = 0.7;
    this.sfxVol = 0.85;
    writeVal(MUTE_KEY, "0");
    writeVal(MUSIC_VOL_KEY, "0.7");
    writeVal(SFX_VOL_KEY, "0.85");
    this.syncGains();
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted || this.sfxVol <= 0.01) return;
    const now = Date.now();
    // Aggregate bursts of rapid kills into a single crisp chain-pop chime rather than clipping
    if (id === "zombie_die") {
      if (now < this.recentKillWindowEnd) {
        this.recentKills++;
        if (this.recentKills === 3) {
          this.playTones("chain_pop");
          return;
        }
        if (this.recentKills > 3) return;
      } else {
        this.recentKills = 1;
        this.recentKillWindowEnd = now + 130;
      }
    }
    const minGap = COALESCED_MS[id];
    if (minGap) {
      const prev = this.lastPlayedAt.get(id) ?? 0;
      if (now - prev < minGap) return;
    }
    this.lastPlayedAt.set(id, now);
    if (id === "boss" || id === "charge" || id === "alert" || id === "player_hurt") {
      this.musicDuckUntil = now + 620;
      this.syncGains();
    }
    this.playTones(id);
  }

  private playTones(id: SfxId): void {
    const ctx = this.ensureCtx();
    const out = this.sfxGain ?? this.master;
    if (!ctx || ctx.state === "closed" || !out) return;
    try {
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
        osc.connect(env).connect(out);
        osc.start(t);
        osc.stop(t + tone.dur + 0.02);
      }
    } catch {
      /* ignore WebAudio scheduling failure */
    }
  }

  /**
   * Adaptive layered soundtrack (0 = Control Room menu, 1 = normal wave,
   * 1.5 = busy/rush layer, 2 = Wave 5+ boss). Changing intensity blends layers
   * smoothly in-place without restarting the loop on every wave boundary.
   */
  startMusic(intensity: number, mapIndex?: number): void {
    if (this.disposed) return;
    this.musicIntensity = intensity;
    if (typeof mapIndex === "number" && Number.isFinite(mapIndex)) {
      this.musicMapIndex = Math.max(0, Math.min(2, Math.floor(mapIndex)));
    } else if (intensity <= 0) {
      this.musicMapIndex = 0;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || !this.master) return;
    if (this.musicTimer !== null && this.musicGain) {
      // Smoothly transition layers without cutting or restarting beat phase
      this.syncGains();
      return;
    }
    this.stopMusic();
    try {
      this.musicGain = ctx.createGain();
      this.musicGain.connect(this.master);
      this.syncGains();
    } catch {
      this.musicGain = null;
      return;
    }
    this.musicStep = 0;
    this.smoothIntensity = intensity;
    const tick = () => {
      if (this.disposed || !this.ctx || this.ctx.state !== "running" || !this.musicGain) {
        this.musicTimer = null;
        return;
      }
      try {
        const target = this.musicIntensity ?? 0;
        this.smoothIntensity += (target - this.smoothIntensity) * 0.25;
        this.syncGains();
        if (this.musicVol <= 0.01 || this.muted) {
          this.musicTimer = window.setTimeout(tick, 220);
          return;
        }
        const t = this.ctx.currentTime;
        const s = this.musicStep++;
        const inten = this.smoothIntensity;
        const mIdx = this.musicMapIndex;
        const bpm = (inten >= 1.8 ? 136 : inten >= 1.3 ? 124 : inten >= 0.6 ? 116 : 92) + (mIdx === 1 ? 4 : mIdx === 2 ? -2 : 0);
        const stepDur = 60 / bpm / 2;
        const bassPattern = mIdx === 1
          ? (inten >= 1.8 ? [49, 49, 55, 41.2, 49, 58.3, 61.7, 46.2] : [49, 49, 55, 43.7])
          : mIdx === 2
            ? (inten >= 1.8 ? [58.3, 55, 61.7, 51.9, 58.3, 65.4, 61.7, 55] : [58.3, 55, 61.7, 51.9])
            : (inten >= 1.8
              ? [55, 55, 65.4, 49, 55, 58.3, 65.4, 73.4]
              : inten >= 0.6
                ? [55, 55, 61.7, 49]
                : [55, 49, 55, 43.7]);

        // Calm foundation bass pulse (present across menu & waves)
        if (s % 2 === 0) {
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          osc.type = mIdx === 1 && inten >= 0.6 ? "sawtooth" : "triangle";
          osc.frequency.value = bassPattern[(s / 2) % bassPattern.length];
          const g = inten < 0.5 ? 0.09 : mIdx === 1 ? 0.11 : 0.13;
          env.gain.setValueAtTime(g, t);
          env.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.85);
          osc.connect(env).connect(this.musicGain);
          osc.start(t);
          osc.stop(t + stepDur * 2);
        }

        // Control room gentle atmospheric pad chime on menu
        if (inten < 0.5 && s % 8 === 0) {
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = s % 16 === 0 ? 329.6 : 293.7;
          env.gain.setValueAtTime(0.038, t);
          env.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 4);
          osc.connect(env).connect(this.musicGain);
          osc.start(t);
          osc.stop(t + stepDur * 4.1);
        }

        // Wave rhythmic off-beat pulse (smoothly introduced past intensity 0.55)
        if (inten >= 0.55 && s % 2 === 1) {
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          osc.type = mIdx === 2 ? "triangle" : "square";
          osc.frequency.value = mIdx === 1 ? (inten >= 1.3 ? 3400 : 2800) : mIdx === 2 ? 1760 : (inten >= 1.3 ? 5200 : 4200);
          const pulseGain = Math.min(0.04, 0.018 + (inten - 0.5) * 0.02);
          env.gain.setValueAtTime(pulseGain, t);
          env.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
          osc.connect(env).connect(this.musicGain);
          osc.start(t);
          osc.stop(t + 0.045);
        }

        // Busy-wave & Boss tension motif (distinct per-map scales)
        if ((inten >= 1.3 || (mIdx > 0 && inten >= 0.85)) && s % 4 === 2) {
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          osc.type = inten >= 1.8 ? "sawtooth" : mIdx === 2 ? "sine" : "triangle";
          const scale = mIdx === 1
            ? [196, 220, 233.1, 293.7, 220, 196, 174.6, 196]
            : mIdx === 2
              ? [246.9, 261.6, 311.1, 329.6, 261.6, 246.9, 220, 233.1]
              : [220, 261.6, 293.7, 329.6, 246.9, 220, 196, 220];
          osc.frequency.value = scale[(s / 4) % scale.length];
          env.gain.setValueAtTime(inten >= 1.8 ? 0.052 : 0.026, t);
          env.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 2.6);
          osc.connect(env).connect(this.musicGain);
          osc.start(t);
          osc.stop(t + stepDur * 2.7);
        }

        this.musicTimer = window.setTimeout(tick, stepDur * 1000);
      } catch {
        this.stopMusic();
      }
    };
    tick();
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    try { this.musicGain?.disconnect(); } catch { /* ignore already-disconnected */ }
    this.musicGain = null;
  }
}
