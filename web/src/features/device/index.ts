// Everything the phone can do: location, motion, sound, voice, screen on, notifications, sharing.
// Location is written to app/stores/me.ts. What needs a tap (sound, motion, permissions) is called directly in the click handler.
// Each part works on its own and says "no" quietly where a browser can't do it. Vibration: buzz() in ui/toast.ts.

import type { Fix } from "../../../../shared/contracts.ts";
import type { Movement } from "../../core/where.ts";
import { stayAwake } from "./awake.ts";
import { fakeGps, locate, locationAllowed, takeFix, watchLocation, type Located } from "./location.ts";
import { fakeMovement, movement, onMovement, startMotion, stopMotion } from "./motion.ts";
import { clearNotes, notesOn, notify, switchNotes, type NoteKind, type NoteState } from "./notes.ts";
import { share, type Shared } from "./share.ts";
import { chime, hush, say, sleepSound, unlockSound, type Tune } from "./sound.ts";

export type { Located, NoteKind, NoteState, Shared, Tune };
export interface Device {
  /** Follow the location (the browser asks the first time). Returns a function that stops. ask: you tapped for it, so a refusal is said ("denied"). */
  watchLocation: (options?: { ask?: boolean }) => () => void;
  /** You tapped "location": ask for it now. "slow": no answer yet, it may still come. */
  locate: () => Promise<Located>;
  /** Already allowed, so the first position comes by itself in a moment? */
  locationAllowed: () => Promise<boolean>;
  /** Motion sensor: walking, running, standing, in a vehicle. Call the first time inside a tap (iPhone asks). */
  startMotion: () => Promise<boolean>;
  stopMotion: () => void;
  /** null: the sensor is off or has gone quiet. */
  movement: () => Movement | null;
  /** Run `fn` when the movement changes. Returns a function that stops it. */
  onMovement: (fn: (movement: Movement | null) => void) => () => void;
  /** "Start trip" (inside the tap): sound may be used from now on. Without a tap (after a reload) it waits for the next one. */
  unlockSound: () => void;
  /** The trip is over: no sound until the next unlockSound(). */
  sleepSound: () => void;
  /** False: it can't sound yet (no tap so far, a call): try again. True also on devices without any sound. */
  chime: (kind: Tune, volume?: number) => boolean;
  /** Speak, in the app's language. */
  say: (text: string) => void;
  /** Stop speaking. */
  hush: () => void;
  /** Keep the screen on, also after the page was away for a while. */
  stayAwake: (on: boolean) => Promise<void>;
  /** The only two notifications. True: it was shown (switched on, page in the background, not said before for this ride). */
  notify: (kind: NoteKind, ride: string, text: string) => Promise<boolean>;
  /** Coming back to the page takes them away by itself. over: the trip has ended, the same news may come again. */
  clearNotes: (over?: boolean) => Promise<void>;
  /** The switch. Call it inside the tap. */
  switchNotes: () => Promise<NoteState>;
  /** Switched on, and the browser still allows it. */
  notesOn: () => boolean;
  /** copied: there was no share menu. cancelled: you closed it, say nothing. */
  share: (text: string, url?: string) => Promise<Shared>;
  /** The practice mode (?demo) instead of the real phone. */
  fake: {
    /** On: the real GPS is ignored and your position is forgotten. */
    gps: (on: boolean) => void;
    fix: (fix: Fix) => void;
    /** undefined: back to the real sensor */
    movement: (movement: Movement | null | undefined) => void;
  };
}
export const device: Device = {
  watchLocation, locate, locationAllowed, startMotion, stopMotion, movement, onMovement, unlockSound, sleepSound, chime, say, hush,
  stayAwake, notify, clearNotes, switchNotes, notesOn, share, fake: { gps: fakeGps, fix: takeFix, movement: fakeMovement },
};
