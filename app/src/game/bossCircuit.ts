/** Wave-100 encounter objectives. WeakMap state is owned by a single pooled boss lifetime. */
import { drawPeriodicBoss, periodicBossDamage } from "./periodicBoss";
import type { Game } from "./game";
import type { Zombie } from "./types";
import type { BossAttack } from "./data";

type Kind = "city" | "foundry" | "lab";
type Node = { x: number; y: number; charge: number; off: boolean };
type Circuit = {
  kind: Kind; nodes: Node[]; clock: number; facing: number; facingHold: number;
  cadence: number; warn: number; vent: number; cooling: number; active: number[];
  labOrder: number[]; cycle: number; line?: {angle:number;gap:number;half:number};
};
const circuits = new WeakMap<Zombie, Circuit>();
const TAU = Math.PI * 2;
export const isFinalCircuitBoss = (z: Zombie) => circuitKind(z) !== undefined;
export const circuitVentBusy = (z: Zombie) => {const s=circuits.get(z);return !!s && (s.warn>0||s.vent>0);};
export const wallGeometry = (z: Zombie) => circuits.get(z)?.line;
export function prepareCircuitWall(g:Game,z:Zombie,angle:number):void {
  const s=circuits.get(z);if(!s)return;
  const half=g.campaignPath==="grid"?92:118;
  const rx=g.px-z.x,ry=g.py-z.y;
  const lateral=-Math.sin(angle)*rx+Math.cos(angle)*ry;
  const bias=g.campaignPath==="grid"?150:90;
  const gap=Math.max(-380,Math.min(380,lateral+(g.waveRandom()<0.5?-bias:bias)));
  s.line={angle,gap,half};
}
const nodeRadius = 62;
const activation = 1.05;
const ventRadius = 126;

function circuitKind(z: Zombie): Kind | undefined {
  switch (z.boss?.id) {
    case "circuit-ghost": return "city";
    case "circuit-furnace": return "foundry";
    case "circuit-core": return "lab";
    default: return undefined;
  }
}

export function forgetBossCircuit(z: Zombie): void { circuits.delete(z); }

function placeNodes(g: Game, n: number): Node[] {
  const mx = g.aw / 2, my = g.ah / 2;
  const nodes: Node[] = [];
  for (let i = 0; i < n; i++) {
    const target = TAU * i / n + 0.36;
    let spot: Node | undefined;
    for (const radius of [345, 420, 270, 495, 575]) {
      for (const deviation of [0, 0.42, -0.42, 0.85, -0.85, 1.3, -1.3]) {
        const a = target + deviation;
        const x = Math.max(175, Math.min(g.aw - 175, mx + Math.cos(a) * radius));
        const y = Math.max(175, Math.min(g.ah - 175, my + Math.sin(a) * radius));
        if (g.hitObstacle(x, y, nodeRadius + 14) || nodes.some(p => Math.hypot(p.x - x, p.y - y) < 280)) continue;
        spot = { x, y, charge: 0, off: false };
        break;
      }
      if (spot) break;
    }
    // A heavily obstructed custom arena must never get an unreachable objective.
    if (spot) nodes.push(spot);
  }
  return nodes;
}

function acquire(g: Game, z: Zombie, kind: Kind): Circuit {
  const old = circuits.get(z);
  if (old) return old;
  const state: Circuit = { kind, nodes: placeNodes(g, kind === "foundry" ? 4 : 2), clock: 0,
    facing: Math.atan2(g.py-z.y, g.px-z.x), facingHold: 3, cadence: 4.5, warn: 0, vent: 0,
    cooling: 0, active: [], labOrder: [], cycle: 0 };
  circuits.set(z, state);
  if (g.campaignPath === "shelter" && kind === "city" && state.nodes[0]) state.nodes[0].off = true;
  if (g.campaignPath === "shelter" && kind === "foundry") state.cadence += 2;
  if (g.campaignPath === "grid" && kind === "lab") state.facingHold = 2.4;
  const hint = kind === "city" ? "از کنار سپر شلیک کن یا کنار رله بایست." :
    kind === "foundry" ? "از دایرهٔ دریچه بیرون برو؛ کوره بعدش آسیب‌پذیر است." :
      "ترتیب خاموش‌کردن تثبیت‌کننده‌ها فاز نهایی را تغییر می‌دهد.";
  g.toast(hint, z.boss!.colors.glow);
  return state;
}

export function tickBossCircuit(g: Game, z: Zombie, dt: number): void {
  const kind = circuitKind(z); if (!kind || !z.alive) return;
  const s = acquire(g,z,kind);
  s.clock += dt;
  if (kind === "city") {
    s.facingHold -= dt;
    if (s.facingHold <= 0) {
      s.facing = Math.atan2(g.py-z.y, g.px-z.x);
      s.facingHold = z.bphase === 3 ? 2.35 : 3.25;
    }
  }
  if (kind !== "foundry") {
    for (const [i,node] of s.nodes.entries()) {
      if (node.off) continue;
      const near = Math.hypot(g.px-node.x, g.py-node.y) <= nodeRadius;
      node.charge = Math.max(0, Math.min(activation, node.charge + (near ? dt : -dt * 1.6)));
      if (node.charge < activation) continue;
      node.off = true;
      s.labOrder.push(i);
      if (kind === "city") {
        g.toast(s.nodes.every(n=>n.off) ? "هر دو رله قطع شدند؛ سپر اصلی از کار افتاد." : "رله قطع شد؛ پهنای سپر کم شد.", "#7de3ff");
      } else {
        const label = i === 0 ? "تثبیت‌کنندهٔ گرداب" : "تثبیت‌کنندهٔ قرنطینه";
        g.toast(label + " خاموش شد.", "#b46bff");
      }
      g.audio.sfx("powerup");
    }
    return;
  }

  if (s.vent > 0) {
    s.vent = Math.max(0,s.vent-dt);
    if (!s.vent) {
      s.cooling = (z.bphase === 3 ? 3.4 : 4.1) + (g.campaignPath === "shelter" ? 0.8 : 0);
      g.toast("کوره باز است؛ حالا ضدحمله بزن!", "#6ee7a0");
    }
    return;
  }
  if (s.warn > 0) {
    s.warn = Math.max(0,s.warn-dt);
    if (!s.warn) {
      s.vent = 2.3;
      for (const i of s.active) {
        const node = s.nodes[i];
        g.addZone(node.x, node.y, ventRadius, 13 + z.bphase * 2, s.vent, false, "#ff7a3d", "fire");
      }
      g.audio.sfx("fuse");
    }
    return;
  }
  if (s.cooling > 0) { s.cooling = Math.max(0,s.cooling-dt); return; }
  s.cadence -= dt;
  if (s.cadence > 0 || !s.nodes.length) return;
  // Do not stack a newly warned floor hazard during active boss execution.
  if (z.phaseT > 0 || z.atk) return;
  const nearest = s.nodes.map((node,i)=>({i,d:Math.hypot(g.px-node.x,g.py-node.y)})).sort((a,b)=>a.d-b.d);
  s.active = [nearest[0].i];
  if ((z.bphase === 3 || g.campaignPath === "grid" && z.bphase === 2) && nearest.length >= 3) {
    const second = nearest.find((p,j)=>j>0 && Math.hypot(s.nodes[p.i].x-s.nodes[s.active[0]].x,s.nodes[p.i].y-s.nodes[s.active[0]].y)>ventRadius*2.35);
    if (second && g.campaignPath !== "shelter") s.active.push(second.i);
  }
  s.warn = g.campaignPath === "grid" ? 1.25 : 1.45;
  s.cadence = z.bphase === 3 ? 3 : 4.5;
  s.cycle++;
  g.toast("هشدار: دریچه دارد باز می‌شود.", "#ffbb62");
  g.audio.sfx("fuse");
}

export function bossCircuitDamage(g: Game, z: Zombie, kbx: number, kby: number): number {
  const s = circuits.get(z);
  if (!s) return periodicBossDamage(g,z,kbx,kby);
  if (s.kind === "foundry") return s.cooling > 0 ? 1.55 : 0.86;
  if (s.kind !== "city") return 1;
  const active = s.nodes.filter(n=>!n.off).length;
  if (!active) return 1.12;
  const from = kbx || kby ? Math.atan2(-kby,-kbx) : Math.atan2(g.py-z.y,g.px-z.x);
  const angle = Math.atan2(Math.sin(from-s.facing), Math.cos(from-s.facing));
  return Math.abs(angle) < (active > 1 ? 1.1 : 0.64) ? (active > 1 ? 0.32 : 0.55) : 1;
}

export function circuitAttacks(z: Zombie, pool: BossAttack[]): BossAttack[] {
  const s = circuits.get(z);
  if (!s || s.kind !== "lab") return pool;
  const allowed = pool.filter(a=>!(a === "vortex" && s.nodes[0]?.off) &&
    !((a === "wall" || a === "spikes") && s.nodes[1]?.off));
  if (z.bphase >= 3 && s.labOrder.length) {
    // Choice of first shutdown changes the persistent last-phase fallback pattern.
    allowed.push(s.labOrder[0] === 0 ? "beam" : "summon");
  }
  return allowed.length ? allowed : ["volley"];
}

export function drawBossCircuit(ctx: CanvasRenderingContext2D, g: Game): void {
  const z = g.bossRef; if (!z?.alive) return;
  if (drawPeriodicBoss(ctx,g,z)) return;
  const s = circuits.get(z); if (!s) return;
  ctx.save();
  ctx.lineWidth = 2.5;
  ctx.font = "bold 15px sans-serif";
  ctx.textAlign = "center"; ctx.direction = "rtl";
  for (const [i,n] of s.nodes.entries()) {
    if (n.x < g.camX-160 || n.y < g.camY-160 || n.x > g.camX+g.viewW+160 || n.y > g.camY+g.viewH+160) continue;
    const vent = s.kind === "foundry";
    const warning = vent && s.warn > 0 && s.active.includes(i);
    const color = n.off ? "#8293a5" : s.kind === "city" ? "#7de3ff" : vent ? "#ff9b43" : "#c998ff";
    ctx.strokeStyle = ctx.fillStyle = color;
    const r = warning ? ventRadius : vent ? 32 : nodeRadius;
    ctx.globalAlpha = n.off ? 0.3 : 0.85;
    ctx.setLineDash(warning ? [13,7] : n.off || vent ? [] : [4,5]);
    ctx.beginPath(); ctx.arc(n.x,n.y,r,0,TAU); ctx.stroke();
    ctx.setLineDash([]);
    if (warning) {
      ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.arc(n.x,n.y,ventRadius*Math.max(0.08,s.warn/1.45),0,TAU); ctx.stroke();
    } else if (n.charge > 0 && !n.off) {
      ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(n.x,n.y,r, -Math.PI/2, -Math.PI/2+TAU*n.charge/activation); ctx.stroke(); ctx.lineWidth=2.5;
    }
    ctx.globalAlpha = n.off ? 0.55 : 1;
    ctx.fillRect(n.x-8,n.y-8,16,16);
    const label = warning ? "خطر دریچه" : vent ? "دریچهٔ کوره" : n.off ? "خاموش" :
      s.kind === "city" ? "رله · داخل دایره بمان" : i === 0 ? "تثبیت‌کنندهٔ گرداب" : "تثبیت‌کنندهٔ قرنطینه";
    ctx.strokeStyle = "#10121e"; ctx.lineWidth=4; ctx.strokeText(label,n.x,n.y-18);
    ctx.lineWidth=2.5; ctx.fillText(label,n.x,n.y-18);
  }
  if (z.atk === "wall" && z.atkStage === 0 && s.line) {
    const {angle,gap,half}=s.line;
    const px=-Math.sin(angle),py=Math.cos(angle);
    const line=(from:number,to:number)=>{
      ctx.beginPath();ctx.moveTo(z.x+px*from,z.y+py*from);ctx.lineTo(z.x+px*to,z.y+py*to);ctx.stroke();
    };
    ctx.globalAlpha=0.9;ctx.lineWidth=7;ctx.setLineDash([12,7]);ctx.strokeStyle=z.boss!.colors.glow;
    line(-560,gap-half);line(gap+half,560);
    ctx.setLineDash([3,5]);ctx.strokeStyle="#baffcc";ctx.lineWidth=4;line(gap-half,gap+half);
    ctx.setLineDash([]);
    ctx.fillStyle="#baffcc";ctx.strokeStyle="#10121e";
    ctx.strokeText("شکاف امن",z.x+px*gap,z.y+py*gap-16);
    ctx.fillText("شکاف امن",z.x+px*gap,z.y+py*gap-16);
  }
  if (z.atk === "vortex" && z.atkStage === 0) {
    ctx.strokeStyle=z.boss!.colors.glow;ctx.globalAlpha=0.83;ctx.lineWidth=3;
    ctx.setLineDash([7,9]);ctx.beginPath();ctx.arc(z.x,z.y,330,0,TAU);ctx.stroke();ctx.setLineDash([]);
  }
  if (s.kind === "city" && s.nodes.some(n=>!n.off)) {
    const half = s.nodes.filter(n=>!n.off).length > 1 ? 1.1 : 0.64;
    ctx.globalAlpha = 0.9; ctx.strokeStyle = "#7de3ff"; ctx.lineWidth=5;
    ctx.beginPath(); ctx.arc(z.x,z.y-6,z.def.radius+18,s.facing-half,s.facing+half); ctx.stroke();
  }
  if (s.kind === "foundry" && s.cooling > 0) {
    ctx.globalAlpha = 0.85; ctx.strokeStyle = "#6ee7a0"; ctx.lineWidth=4;
    ctx.setLineDash([6,6]); ctx.beginPath(); ctx.arc(z.x,z.y-6,z.def.radius+12,0,TAU); ctx.stroke();
  }
  ctx.restore();
}
