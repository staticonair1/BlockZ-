/**
 * storage.ts — localStorage persistence (high score/progress/settings).
 * Browser-local storage: doesn't sync across devices, and clearing browser data loses it — state this to the user on delivery.
 */

const PREFIX = "game.";

export const storage = {
  read<T>(key: string): { state: "ok"; value: T } | { state: "missing" | "corrupt" | "blocked" } {
    let raw: string | null;
    try { raw = localStorage.getItem(PREFIX + key); }
    catch { return { state: "blocked" }; }
    if (raw === null) return { state: "missing" };
    try { return { state: "ok", value: JSON.parse(raw) as T }; }
    catch { return { state: "corrupt" }; }
  },
  get<T>(key: string, fallback: T): T {
    const read = this.read<T>(key);
    return read.state === "ok" ? read.value : fallback;
  },
  set<T>(key: string, value: T): boolean {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; }
    catch { return false; }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      // same as set(): storage unavailable is not a game error
    }
  },
};

export const highScore = {
  get: () => storage.get<number>("highScore", 0),
  set: (v: number) => storage.set("highScore", v),
};
