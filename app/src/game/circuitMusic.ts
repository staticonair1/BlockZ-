/** Original procedural score. Each sector has its own meter, pitch sequence and texture. */
export type MusicSector = "city" | "foundry" | "lab";
export type MusicTheme = MusicSector | "free";
export interface ScorePattern {
  texture: OscillatorType; bassMidi: readonly number[]; melodyMidi: readonly number[]; tempo: number; steps: number;
}
const scores: Record<MusicTheme, ScorePattern> = {
  city: { texture: "triangle", bassMidi: [38,38,34,36,33,33,34,37], melodyMidi: [62,69,65,57,60,67,65,61], tempo: 104, steps: 16 },
  foundry: { texture: "sawtooth", bassMidi: [40,40,41,38,40,43,41,38], melodyMidi:[64,65,70,62,64,67,73,65], tempo: 120, steps: 16 },
  lab: { texture: "sine", bassMidi: [35,42,37,44,32,39,34,41], melodyMidi:[71,66,73,80,68,75,70,77], tempo: 112, steps: 12 },
  free: { texture: "triangle", bassMidi: [33,33,34,31,33,41,34,31], melodyMidi:[57,64,65,67,69,64,62,59], tempo: 116, steps: 16 },
};
export const scoreFor = (sector?: MusicSector | null): ScorePattern => scores[sector ?? "free"];
export const pitchHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
