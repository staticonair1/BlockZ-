import assert from "node:assert/strict";
import { AudioSystem } from "../src/game/audio";
import { radioCaption } from "../src/game/circuitRadioCaptions";
import { DIRECTIVES, sectorDef } from "../src/game/campaign";
import { chapterMessage } from "../src/game/sectorObjectives";
import { RADIO_CLIPS } from "../src/game/circuitRadio";
import { pitchHz, scoreFor, type MusicSector } from "../src/game/circuitMusic";

const sectors = ["city", "foundry", "lab"] as const;
for (const key of ["tempo", "texture", "bassMidi", "melodyMidi"] as const) {
  assert.equal(new Set(sectors.map(s => JSON.stringify(scoreFor(s)[key]))).size, 3);
}
assert.equal(pitchHz(69), 440);
for (const sector of sectors) {
  assert.equal(radioCaption(sector, "intro"),sectorDef(sector).radio);
  assert.equal(radioCaption(sector, "brief"),DIRECTIVES[sector].signal.replace(/^رادیو: /, ""));
  assert.equal(radioCaption(sector, "chapter2"),chapterMessage(sector, 21));
  assert.equal(radioCaption(sector, "chapter5"),chapterMessage(sector, 81));
}

const clips = Object.values(RADIO_CLIPS).flatMap(Object.entries);
for (const [name,data] of clips) {
  assert.ok(data.length > 2000, name);
  assert.ok(atob(data).substring(0,3) === "ID3", name);
}
assert.equal(new Set(clips.map(([, data]) => data)).size, 12);

class Param {
  value = 0;
  setValueAtTime(v:number) { this.value = v; }
  setTargetAtTime(v:number) { this.value = v; }
  exponentialRampToValueAtTime() {}
}
class Node {
  gain = new Param();
  frequency = new Param();
  connected: Node | null = null;
  type = "";
  onended: (()=>void) | null = null;
  connect(x:Node) { this.connected=x; return x; }
  disconnect() { this.connected = null; }
  start() {}
  stop() {}
}
class FakeContext {
  state = "running";
  currentTime = 1;
  gains: Node[] = [];
  osc: Node[] = [];
  voices: Node[] = [];
  decode: Array<() => void> = [];
  destination = new Node();
  createGain() { const n=new Node();this.gains.push(n);return n; }
  createOscillator() { const n=new Node();this.osc.push(n);return n; }
  createBufferSource() { const n=new Node();this.voices.push(n);return n; }
  decodeAudioData() { return new Promise(resolve => this.decode.push(()=>resolve({}))); }
  async close() { this.state="closed"; }
  async resume() { this.state="running"; }
}
Object.assign(globalThis,{
 window:{addEventListener(){},removeEventListener(){},setTimeout(){return 1}},
 AudioContext:FakeContext,
});
const audio=new AudioSystem();
const inspect = audio as unknown as { ctx: FakeContext; musicGain: Node };
audio.setFlags(true,true,.65,.8);
audio.startMusic(1,"city");
const first = inspect.musicGain, ctx = inspect.ctx;
audio.startMusic(1,"city");
assert.equal(inspect.musicGain, first,"ordinary waves must not restart the music");
audio.startMusic(1,"foundry");
assert.notEqual(inspect.musicGain,first);
assert.equal(ctx.osc[1].frequency.value,pitchHz(scoreFor("foundry").bassMidi[0]));

audio.radio("foundry","intro");
audio.stopRadio();
ctx.decode.shift()?.();
await Promise.resolve();
assert.equal(ctx.voices.length,0,"cancelled async decode must not play after exit");
audio.radio("lab","brief");
ctx.decode.shift()?.();
await Promise.resolve();
assert.equal(ctx.voices.length,1);
assert.equal(ctx.voices[0].connected,ctx.gains[1]);
assert.ok(Math.abs(inspect.musicGain.gain.value-.144)<.00001);
audio.stopRadio();
assert.equal(ctx.voices[0].connected,null);
assert.equal(inspect.musicGain.gain.value,.4);

const variants=["pursuer","ashkeeper","echo","cold-seal","last-lock"];
const sounds=variants.map(id=>{const before=ctx.osc.length;audio.variantNotice(id);return ctx.osc[before]?.frequency.value;});
assert.ok(sounds.every(n=>n>0));
assert.equal(new Set(sounds).size,5);
audio.dispose();
console.log("PASS sector score profiles/continuous waves, 12 independent clips, async cancellation, radio routing/ducking, 5 variant notices");
