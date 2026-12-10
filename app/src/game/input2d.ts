/**
 * input2d.ts — input for the top-down 2D shooter.
 *
 * Conventions (synced with scripts/verify-game.mjs direction assertions):
 *   W / ArrowUp    = move up    (screen y decreases)
 *   S / ArrowDown  = move down  (screen y increases)
 *   A / ArrowLeft  = move left  (screen x decreases)
 *   D / ArrowRight = move right (screen x increases)
 *
 * Desktop: mouse position aims (game converts to world), LMB hold = fire.
 * Touch:   left-half drag = virtual joystick (move), right-half drag = aim + auto-fire.
 * UI:      canvas-drawn buttons register rects; touches inside a rect never become
 *          move/aim sticks (see uiButtons).
 */

export interface StickState {
  active: boolean;
  id: number;
  ox: number; oy: number;   // origin (px, CSS)
  x: number; y: number;     // current (px, CSS)
  dragged?: boolean;        // aim touch passed drag threshold
}

export const AIM_DRAG_THRESHOLD = 10;

export class Input2D {
  moveX = 0;
  moveY = 0;               // screen-space: +y = down
  /** Mouse position in CSS px (null until first move). */
  mouseX: number | null = null;
  mouseY: number | null = null;
  mouseDown = false;
  /** Instant actions, consumed by the game each step. */
  readonly actions = new Set<string>();
  /** Left virtual stick (touch). */
  stick: StickState = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  /** Right-side aim touch (fires while active). */
  aim: StickState = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, dragged: false };
  /** Returns true if (x,y) in CSS px hits a UI button — those touches never become sticks. */
  uiHitTest: ((x: number, y: number) => boolean) | null = null;
  /** Raw pointerdown callbacks for UI buttons (CSS px). */
  onPointerDown: ((x: number, y: number) => void) | null = null;
  /** Text-entry mode (profile name input): keydown feeds textEvents instead of actions. */
  captureText = false;
  /** Chars typed while captureText is on. "\b" = backspace, "\n" = enter. */
  readonly textEvents: string[] = [];
  isTouchDevice = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0 &&
    (typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)")?.matches || "ontouchstart" in window));
  profileField: HTMLInputElement | null = null;
  canUseSticks = () => true;
  private stickX = 0;
  private stickY = 0;
  get stickRadius(): number {
    return Math.min(52, Math.max(32, Math.min(window.innerWidth, window.innerHeight) / 8));
  }

  private held = new Set<string>();
  private unsubscribe: Array<() => void> = [];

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
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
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
    on(window, "pagehide", () => this.resetAll());
    on(document, "visibilitychange", () => { if (document.hidden) this.resetAll(); });

    on<PointerEvent>(target, "pointerdown", (e) => this.onPointerDownEvt(e));
    on<PointerEvent>(window, "pointermove", (e) => this.onPointerMoveEvt(e));
    on<PointerEvent>(window, "pointerup", (e) => this.onPointerUpEvt(e));
    on<PointerEvent>(window, "pointercancel", (e) => this.onPointerUpEvt(e));
    on<PointerEvent>(target, "lostpointercapture", (e) => this.onPointerUpEvt(e));
    on(window, "resize", () => this.resetAll());
    on(window, "orientationchange", () => this.resetAll());
    on<MouseEvent>(target, "contextmenu", (e) => { e.preventDefault(); this.clearPointers(); });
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
    // Keyboard has priority; releasing keys restores the current touch vector.
    this.moveX = x || y ? x : this.stickX;
    this.moveY = x || y ? y : this.stickY;
  }

  private onPointerDownEvt(e: PointerEvent): void {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "touch" || e.pointerType === "pen") this.isTouchDevice = true;
    const uiHit = this.uiHitTest?.(e.clientX, e.clientY);
    if (uiHit) {
      // UI touches (Pause, Shop, Reload, Dash, Swap) never become sticks or trigger shots.
      this.onPointerDown?.(e.clientX, e.clientY);
      return;
    }
    if (!this.canUseSticks()) return;
    if (e.pointerType === "mouse") {
      this.isTouchDevice = false;
      this.mouseDown = true;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      return;
    }
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    const w = window.innerWidth;
    if (e.clientX < w / 2 && !this.stick.active) {
      this.stick = { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    } else if (e.clientX >= w / 2 && !this.aim.active) {
      this.aim = { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, dragged: false };
    } else return;
    // Keep virtual sticks alive when a thumb crosses halves or leaves the canvas edge.
    try { this.target.setPointerCapture(e.pointerId); } catch { /* synthetic events have no real capture */ }
  }

  clearPointers(): void {
    this.mouseDown = false;
    this.stick.active = false;
    this.stick.id = -1;
    this.aim.active = false;
    this.aim.id = -1;
    this.aim.dragged = false;
    this.stickX = 0;
    this.stickY = 0;
    this.recomputeAxes();
  }

  private onPointerMoveEvt(e: PointerEvent): void {
    if (e.pointerType === "mouse") {
      if (this.mouseDown && (e.buttons & 1) === 0) this.mouseDown = false;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      return;
    }
    if (e.pointerId === this.stick.id) {
      this.stick.x = e.clientX;
      this.stick.y = e.clientY;
      const R = this.stickRadius;
      let dx = (this.stick.x - this.stick.ox) / R;
      let dy = (this.stick.y - this.stick.oy) / R;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      this.stickX = dx;
      this.stickY = dy;
      this.recomputeAxes();
    } else if (e.pointerId === this.aim.id) {
      this.aim.x = e.clientX;
      this.aim.y = e.clientY;
      if (!this.aim.dragged && Math.hypot(this.aim.x - this.aim.ox, this.aim.y - this.aim.oy) > AIM_DRAG_THRESHOLD) {
        this.aim.dragged = true;
      }
    }
  }

  private onPointerUpEvt(e: PointerEvent): void {
    if (e.pointerType === "mouse" && (e.button === 0 || e.type !== "pointerup")) this.mouseDown = false;
    if (e.pointerId === this.stick.id) {
      this.stick.active = false;
      this.stick.id = -1;
      this.stickX = 0;
      this.stickY = 0;
      this.recomputeAxes();
    }
    if (e.pointerId === this.aim.id) {
      this.aim.active = false;
      this.aim.id = -1;
      this.aim.dragged = false;
    }
  }

  private resetAll(): void {
    this.held.clear();
    this.clearPointers();
  }

  /** True once on the step the action key was pressed. */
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
