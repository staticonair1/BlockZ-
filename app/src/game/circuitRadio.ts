/**
 * Original Persian script pre-rendered with eSpeak NG 1.52.0 (fa).
 * Bundled audio output only; no synthesizer, voice data, or network access at runtime.
 * Filtered as radio speech; the campaign always includes the original Persian captions.
 * Generator: https://github.com/espeak-ng/espeak-ng (GPL-3.0-or-later; not bundled).
 * Source text: campaign.ts / sectorObjectives.ts. MP3 CBR 16 kb/s, mono 16 kHz.
 */
import type { MusicSector } from "./circuitMusic";
import { cityRadio } from "./radioCity";
import { foundryRadio } from "./radioFoundry";
import { labRadio } from "./radioLab";

export type RadioBeat = "intro" | "brief" | "chapter2" | "chapter5";
export type RadioSectorClips = Record<RadioBeat, string>;
export type RadioClip = `${MusicSector}_${RadioBeat}`;
export const RADIO_CLIPS: Record<MusicSector, RadioSectorClips> = {
  city: cityRadio, foundry: foundryRadio, lab: labRadio,
};
