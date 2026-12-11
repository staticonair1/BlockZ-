/**
 * input2d.ts — input for the top-down 2D shooter.
 *
 * Conventions (synced with scripts/verify-game.mjs direction assertions):
 *   W / ArrowUp = up (screen y decreases), S / ArrowDown = down, A / ArrowLeft = left, D / ArrowRight = right.
 *
 * Desktop: mouse aims, LMB hold = fire.
 * Touch:   one half of the screen = floating move stick, the other half = aim stick + auto-fire
 *          (halves swap in left-handed mode). Canvas-drawn HUD buttons never become sticks.
 * Menus:   `menuMode` = true → touches become taps (fired on release) or scroll drags.
 */

export interface StickState {
  active: boolean;
  id: number;
  ox: number; oy: number;   // origin (px, CSS)
  x: number; y: number;     // current (px, CSS)
}

export class Input2D {
  moveX = 0;
  moveY = 0;
  mouseX: number | null = null;
  mouseY: number | null = null;
  mouseDown = false;
  readonly actions = new Set<string>();
  stick: StickState = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  aim: StickState = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  uiHitTest: ((x: number, y: number) => boolean) | null = null;
  /** gameplay: immediate button taps (down). */
  onPointerDown: ((x: number, y: number) => void) | null = null;
  /** menus: tap on release (not dragged). */
  onTapUp: ((x: number, y: number) => void) | null = null;
  /** menus: vertical drag delta / wheel delta (px, CSS). */
  onScroll: ((dy: number) => void) | null = null;
  menuMode = false;
  leftHanded = false;
  captureText = false;
  readonly textEvents: string[] = [];
  isTouchDevice = typeof navigator !== "undefined" && (navigator.maxTouchPoints > 0 || "ontouchstart" in window);
  stickRadius = 56;

  private held = new Set<string>();
  private unsubscribe: Array<() => void> = [];
  private press: { id: number; sx: number; sy: number; ly: number; moved: boolean } | null = null;

  constructor(private target: HTMLElement) {
    const on = <T extends Event>(
      el: Window | Document | HTMLElement,
      type: string,
      fn: (e: T) => void,
      opts?: AddEventListenerOptions,
    ) => {
      const handler = fn as EventListener;
      el.addEventListener(type, handler, opts);
      this.unsubscribe.push(() => el.removeEventListener(type, handler, opts));
    };

    on<KeyboardEvent>(window, "keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
      if (this.captureText) {
        if (e.key === "Backspace") this.textEvents.push("\b");
        else if (e.key === "Enter") this.textEvents.push("\n");
        else if (e.key === "Escape") this.actions.add("Escape");
        else if (e.key.length === 1) this.textEvents.push(e.key);
        return;
      }
      if (e.repeat) return;
      this.held.add(e.code);
      this.actions.add(e.code);
      this.recomputeAxes();
    });
    on<KeyboardEvent>(window, "keyup", (e) => {
      this.held.delete(e.code);
      this.recomputeAxes();
    });
    on(window, "blur", () => this.resetAll());
    on(document, "visibilitychange", () => { if (document.hidden) this.resetAll(); });

    on<PointerEvent>(target, "pointerdown", (e) => this.onPointerDownEvt(e));
    on<PointerEvent>(window, "pointermove", (e) => this.onPointerMoveEvt(e));
    on<PointerEvent>(window, "pointerup", (e) => this.onPointerUpEvt(e));
    on<PointerEvent>(window, "pointercancel", (e) => this.onPointerUpEvt(e));
    on<WheelEvent>(target, "wheel", (e) => { if (this.menuMode) { this.onScroll?.(e.deltaY); e.preventDefault(); } }, { passive: false });
    on<MouseEvent>(target, "contextmenu", (e) => e.preventDefault());
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this.actions.clear();
    this.resetAll();
  }

  private recomputeAxes(): void {
    const x = (this.held.has("KeyD") || this.held.has("ArrowRight") ? 1 : 0) -
              (this.held.has("KeyA") || this.held.has("ArrowLeft") ? 1 : 0);
    const y = (this.held.has("KeyS") || this.held.has("ArrowDown") ? 1 : 0) -
              (this.held.has("KeyW") || this.held.has("ArrowUp") ? 1 : 0);
    if (x !== 0 || y !== 0 || !this.stick.active) {
      this.moveX = x;
      this.moveY = y;
    }
  }

  private onPointerDownEvt(e: PointerEvent): void {
    if (e.pointerType === "touch") this.isTouchDevice = true;
    if (e.pointerType === "mouse") { this.mouseX = e.clientX; this.mouseY = e.clientY; }

    if (this.menuMode) {
      if (!this.press) this.press = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ly: e.clientY, moved: false };
      return;
    }
    const onUi = this.uiHitTest?.(e.clientX, e.clientY) ?? false;
    if (e.button === 0 && e.pointerType === "mouse" && !onUi) this.mouseDown = true;
    this.onPointerDown?.(e.clientX, e.clientY);
    if (onUi) return;
    if (e.pointerType !== "touch") return;
    const w = window.innerWidth;
    const moveSide = this.leftHanded ? e.clientX >= w / 2 : e.clientX < w / 2;
    if (moveSide && !this.stick.active) {
      this.stick = { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    } else if (!moveSide && !this.aim.active) {
      this.aim = { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    }
  }

  private onPointerMoveEvt(e: PointerEvent): void {
    if (e.pointerType === "mouse") { this.mouseX = e.clientX; this.mouseY = e.clientY; }
    if (this.press && e.pointerId === this.press.id) {
      if (!this.press.moved && Math.hypot(e.clientX - this.press.sx, e.clientY - this.press.sy) > 9) this.press.moved = true;
      if (this.press.moved) { this.onScroll?.(this.press.ly - e.clientY); }
      this.press.ly = e.clientY;
      return;
    }
    if (e.pointerType === "mouse") return;
    if (e.pointerId === this.stick.id) {
      this.stick.x = e.clientX;
      this.stick.y = e.clientY;
      const R = this.stickRadius;
      let dx = (this.stick.x - this.stick.ox) / R;
      let dy = (this.stick.y - this.stick.oy) / R;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        // floating stick: drag the origin along so the thumb never gets "stuck" at the edge
        const f = 1 - 1 / len;
        this.stick.ox += (this.stick.x - this.stick.ox) * f;
        this.stick.oy += (this.stick.y - this.stick.oy) * f;
        dx /= len; dy /= len;
      }
      const dead = 0.12;
      const l2 = Math.hypot(dx, dy);
      if (l2 < dead) { dx = 0; dy = 0; }
      this.moveX = dx;
      this.moveY = dy;
    } else if (e.pointerId === this.aim.id) {
      this.aim.x = e.clientX;
      this.aim.y = e.clientY;
    }
  }

  private onPointerUpEvt(e: PointerEvent): void {
    if (this.press && e.pointerId === this.press.id) {
      const p = this.press;
      this.press = null;
      if (!p.moved && e.type === "pointerup") this.onTapUp?.(e.clientX, e.clientY);
      return;
    }
    if (e.pointerType === "mouse" && e.button === 0) this.mouseDown = false;
    if (e.pointerId === this.stick.id) {
      this.stick.active = false;
      this.stick.id = -1;
      this.moveX = 0;
      this.moveY = 0;
      this.recomputeAxes();
    }
    if (e.pointerId === this.aim.id) {
      this.aim.active = false;
      this.aim.id = -1;
    }
  }

  /** Called when entering/leaving menu mode so no stale sticks remain. */
  setMenuMode(on: boolean): void {
    if (this.menuMode === on) return;
    this.menuMode = on;
    this.press = null;
    if (on) this.resetAll();
  }

  private resetAll(): void {
    this.held.clear();
    this.moveX = 0;
    this.moveY = 0;
    this.mouseDown = false;
    this.stick.active = false;
    this.stick.id = -1;
    this.aim.active = false;
    this.aim.id = -1;
  }

  consume(code: string): boolean {
    if (this.actions.has(code)) {
      this.actions.delete(code);
      return true;
    }
    return false;
  }

  endStep(): void {
    this.actions.clear();
  }
}
