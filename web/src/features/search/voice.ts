// Speak your question (Chrome, Edge, Safari).

import { useEffect, useRef, useState } from "react";
import { getLang, t } from "../../core/i18n/index.ts";
import { toast } from "../../ui/toast.ts";

/** The part of the browser's speech recognition we use. */
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void; abort(): void;
}
type Maker = new () => Recognition;
const maker = (): Maker | undefined => {
  const w = window as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as Maker | undefined;
};
const QUIET = 2500; // ms of silence until it counts as finished: not the first pause

/** heard: every new version of the text. done: you stopped speaking. */
export function useVoice(heard: (text: string) => void, done: () => void) {
  const [on, setOn] = useState(false), running = useRef<Recognition | null>(null);
  const latest = useRef({ heard, done });
  useEffect(() => { latest.current = { heard, done }; });
  useEffect(() => () => { const rec = running.current; running.current = null; rec?.abort(); }, []); // another screen: nobody is asking any more

  function toggle(): void {
    if (running.current) return running.current.stop();
    const Make = maker();
    if (!Make) return;
    const rec = running.current = new Make();
    rec.lang = getLang() === "de" ? "de-DE" : "en-US";
    rec.interimResults = rec.continuous = true;
    let quiet: ReturnType<typeof setTimeout> | undefined, text = "";
    const over = () => { clearTimeout(quiet); const mine = running.current === rec; if (mine) { running.current = null; setOn(false); } return mine; };
    rec.onresult = (e) => {
      if (running.current !== rec) return;
      text = Array.from(e.results, (r) => r[0]?.transcript ?? "").join("").trim();
      latest.current.heard(text);
      clearTimeout(quiet);
      quiet = setTimeout(() => rec.stop(), QUIET);
    };
    rec.onend = () => { if (over() && text) latest.current.done(); };
    rec.onerror = ({ error }) => { // it always says why; silence and "I tapped it off" are no trouble
      if (!over()) return;
      if (error.includes("not-allowed")) toast(t("mic.blocked"), "warn"); // also "service-not-allowed"
      else if (error !== "no-speech" && error !== "aborted") toast(t("mic.none"), "warn");
    };
    setOn(true);
    try { rec.start(); } catch { over(); toast(t("mic.none"), "warn"); }
  }
  return { can: !!maker(), on, toggle };
}
