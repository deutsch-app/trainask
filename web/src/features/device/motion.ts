// The motion sensor: listens while a trip runs, and says when the way you move has changed.

import type { Movement } from "../../core/where.ts";
import { classify, type Shake } from "./gait.ts";

const WINDOW = 2400, CHECK_EVERY = 400, QUIET = 5000; // ms: movement looked at, between two looks, until it counts as silent

let samples: Shake[] = [], lastCheck = 0;
let current: { activity: Movement | null; at: number } = { activity: null, at: 0 };
let pending: Movement | null | undefined;        // a new activity must show up twice in a row
let fake: Movement | null | undefined;           // set by the demo; undefined = the real sensor
let wanted = false, listening = false;
const listeners = new Set<(movement: Movement | null) => void>();

function set(activity: Movement | null, at: number): void {
  const changed = activity !== current.activity;
  current = { activity, at };
  if (changed) for (const fn of [...listeners]) fn(activity);
}

function onDeviceMotion(e: DeviceMotionEvent): void {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null || fake !== undefined) return;
  const t = Date.now();
  samples.push({ t, m: Math.hypot(a.x, a.y ?? 0, a.z ?? 0) });
  if (t - lastCheck < CHECK_EVERY) return;
  lastCheck = t;
  samples = samples.filter((s) => t - s.t <= WINDOW);
  const { activity } = classify(samples);
  if (activity === current.activity || activity === pending) { pending = undefined; set(activity, t); } else pending = activity;
}

/** iPhones ask, and only inside a tap. */
type Asking = { requestPermission?: () => Promise<PermissionState> };

export async function startMotion(): Promise<boolean> {
  wanted = true;
  if (listening) return true;
  const Motion = globalThis.DeviceMotionEvent as (typeof DeviceMotionEvent & Asking) | undefined;
  if (!Motion) return false;
  if (typeof Motion.requestPermission === "function") {
    try { if ((await Motion.requestPermission()) !== "granted") return false; } catch { return false; }
  }
  if (!wanted) return false;                     // the trip ended while the phone was asking
  if (!listening) addEventListener("devicemotion", onDeviceMotion);
  return (listening = true);
}

export function stopMotion(): void {
  wanted = false;
  if (listening) removeEventListener("devicemotion", onDeviceMotion);
  listening = false;
  samples = []; lastCheck = 0;
  pending = undefined;
  if (fake === undefined) set(null, 0);
}

export const movement = (): Movement | null => (fake === undefined && Date.now() - current.at > QUIET ? null : current.activity);

export function onMovement(fn: (movement: Movement | null) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function fakeMovement(activity: Movement | null | undefined): void {
  fake = activity;
  samples = []; lastCheck = 0;
  pending = undefined;
  set(activity ?? null, Date.now());
}
