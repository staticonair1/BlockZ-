import assert from "node:assert/strict";
import { AudioSystem } from "../src/game/audio";
import { loadSettings, saveSettings } from "../src/game/profiles";

class Param {
  value=0;
  setValueAtTime(v:number){this.value=v}
  setTargetAtTime(v:number){this.value=v}
  exponentialRampToValueAtTime(v:number){this.value=v}
}
class Node {
  gain=new Param();
  frequency=new Param();
  connected: Node|null=null;
  connect(x:Node){this.connected=x;return x;}
  disconnect(){this.connected=null;}
  start(){}
  stop(){}
}
const nodes: Node[]=[];
class FakeContext {
  state="running";
  currentTime=1;
  destination=new Node();
  createGain(){const node=new Node();nodes.push(node);return node;}
  createOscillator(){return new Node();}
  async close(){this.state="closed";}
  async resume(){this.state="running";}
}
const kv=new Map<string,string>([["game.settings",JSON.stringify({sfx:false,music:true,hudScale:1.2})]]);
Object.assign(globalThis,{
 localStorage:{getItem:(k:string)=>kv.get(k)??null,setItem:(k:string,v:string)=>kv.set(k,v)},
 window:{addEventListener(){},removeEventListener(){},setTimeout(){return 1}},
 AudioContext:FakeContext,
});
const initial=loadSettings();
assert.equal(initial.sfxVolume,1);assert.equal(initial.musicVolume,1);assert.equal(initial.sfx,false);assert.equal(initial.hudScale,1.2);
saveSettings({...initial,sfxVolume:.25,musicVolume:.75});
const settings=loadSettings();assert.equal(settings.sfxVolume,.25);assert.equal(settings.musicVolume,.75);
saveSettings({...settings,musicVolume:99,sfxVolume:-21});
assert.equal(loadSettings().musicVolume,1);assert.equal(loadSettings().sfxVolume,0);
const audio=new AudioSystem();
audio.setFlags(true,true,.25,.75);audio.startMusic(1);
const [master,sfx,music]=nodes;
assert.equal(sfx.gain.value,.25);assert.equal(music.gain.value,.375);assert.equal(master.gain.value,.5);
assert.equal(sfx.connected,master);assert.equal(music.connected,master);
audio.setFlags(true,true,.50,.75);
assert.equal(sfx.gain.value,.5);assert.equal(music.gain.value,.375);
audio.setFlags(true,true,.50,0);
assert.equal(sfx.gain.value,.5);assert.equal(music.gain.value,0);
audio.setFlags(false,true,.50,.75);
assert.equal(sfx.gain.value,0);assert.equal(music.gain.value,.375);
audio.dispose();
console.log("PASS compatible volume migration, clamp, separate persistent prefs, independent synthesized audio output buses");
