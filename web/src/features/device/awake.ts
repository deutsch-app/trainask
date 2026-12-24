// Keep the screen on while a trip runs. The phone takes that away whenever the page is hidden: asked for again when it comes back.

let wanted = false, asking = false, lock: WakeLockSentinel | null = null;
const wantedNow = () => wanted && !document.hidden;
const letGo = (it: WakeLockSentinel | null | undefined) => { it?.release().catch(() => {}); };

async function ask(): Promise<void> {
  if (!wantedNow() || asking || (lock && !lock.released)) return;
  asking = true;
  try {
    const got = await (navigator as { wakeLock?: WakeLock }).wakeLock?.request("screen");
    if (wantedNow()) lock = got ?? null; else letGo(got); // the trip ended while the phone was thinking
  } catch { /* battery saver */ } finally { asking = false; }
}
const back = () => { void ask(); };

export async function stayAwake(on: boolean): Promise<void> {
  wanted = on;
  if (on) {
    document.addEventListener("visibilitychange", back);
    return ask();
  }
  document.removeEventListener("visibilitychange", back);
  letGo(lock);
  lock = null;
}
