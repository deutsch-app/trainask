// The box you type in, with the places lit behind the words, and its buttons.

import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";
import { IconButton } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { askBox } from "./ask.ts";
import { boxText, clearBox, lightsIn, piecesOf, putText, startBox, typeText, useBox } from "./box.ts";
import { typedStop } from "./phrase.ts";
import { isComposing, type Suggestions } from "./useSuggestions.ts";
import { useVoice } from "./voice.ts";
import css from "./QuestionBox.module.css";

export function QuestionBox({ box, stops, onOpen }: { box: RefObject<HTMLTextAreaElement | null>; stops: Suggestions; onOpen: () => void }) {
  const t = useT(), text = useBox(boxText), spots = useBox((s) => s.spots), layer = useRef<HTMLDivElement>(null);
  const voice = useVoice(putText, submit), lights = lightsIn(text, spots);

  function submit() {
    if (!boxText().trim()) return box.current?.focus();
    box.current?.blur(); // the keyboard closes
    stops.shut();
    askBox();
  }
  /** Exactly as tall as the text, up to a few lines, then it scrolls. */
  function fit() {
    const q = box.current;
    if (!q) return;
    q.style.height = "auto";
    q.style.height = `${q.scrollHeight}px`;
    follow();
  }
  const follow = () => { if (layer.current && box.current) layer.current.scrollTop = box.current.scrollTop; };
  useLayoutEffect(startBox, []);
  useLayoutEffect(fit); // after every change of the text; cheap, and never a frame too late
  const refit = useEffectEvent(fit);
  useEffect(() => {
    const again = () => refit();
    addEventListener("resize", again);
    document.fonts?.addEventListener?.("loadingdone", again); // the web font changes the text width
    return () => { removeEventListener("resize", again); document.fonts?.removeEventListener?.("loadingdone", again); };
  }, []);
  // "Change the question": the cursor behind it, once the screen itself has had the focus
  useEffect(() => {
    const q = box.current;
    if (!q || !useBox.getState().edit) return;
    useBox.setState({ edit: false });
    q.focus({ preventScroll: true });
    q.setSelectionRange(q.value.length, q.value.length);
  }, [box]);

  return (
    <form className={css.search} role="search" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className={css.words}>
        <div ref={layer} className={css.lights} aria-hidden="true">
          {lights.length > 0 && <>{piecesOf(text, lights).map((x, i) => (x.lit ? <mark key={i}>{x.text}</mark> : x.text))}{"\u200b"}</>}
        </div>
        <textarea
          ref={box} rows={1} value={text} placeholder={t("q.ph")} aria-label={t("q.ph")} autoComplete="off" enterKeyHint="search" spellCheck={false} aria-autocomplete="list" {...stops.aria}
          onFocus={() => { onOpen(); stops.load(); }} onClick={onOpen} onScroll={follow}
          onChange={(e) => { onOpen(); typeText(e.target.value); stops.typed(typedStop(e.target.value, useBox.getState().tapped)); }}
          onKeyDown={(e) => {
            if (stops.onKey(e) || e.key !== "Enter" || e.shiftKey || isComposing(e)) return; // a chosen row takes Enter first
            e.preventDefault();
            submit();
          }}
        />
      </div>
      {text && <IconButton icon="x" label={t("q.clear")} onClick={() => { clearBox(); stops.shut(); box.current?.focus(); }} />}
      {voice.can && <IconButton icon="mic" label={t("q.mic")} aria-pressed={voice.on} className={cx(voice.on && css.on)} onClick={() => { stops.shut(); voice.toggle(); }} />}
      <IconButton icon="go" label={t("q.go")} submit className={css.go} />
    </form>
  );
}
