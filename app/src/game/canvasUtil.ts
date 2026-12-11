/** Canvas factory (overridable so headless tests can inject a node canvas). */
type Factory = (w: number, h: number) => HTMLCanvasElement;
let factory: Factory = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
};
export function setCanvasFactory(f: Factory): void { factory = f; }
export function makeCanvas(w: number, h: number): HTMLCanvasElement { return factory(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h))); }
