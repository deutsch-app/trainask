// "Where do you start?": the question names no start and there is no location. "Where do you want to go?": it names no
// destination; what was understood (start, time) stays. One tap goes on with the same question.

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Picks, Place, StopHint } from "../../../../shared/contracts.ts";
import { useMe } from "../../app/stores/me.ts";
import { useSearch } from "../../app/stores/search.ts";
import { short } from "../../core/format.ts";
import { storage } from "../../core/storage.ts";
import { Button, Chip, IconButton } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { useMyPlaces } from "../../ui/myPlaces.ts";
import { useT } from "../../ui/T.tsx";
import { isPhone } from "../../ui/useMedia.ts";
import { device } from "../device/index.ts";
import { goOnWith } from "./ask.ts";
import { withPlaces } from "./places.ts";
import { SuggestList } from "./SuggestList.tsx";
import { useRows } from "./useRows.ts";
import { useSuggestions } from "./useSuggestions.ts";
import css from "./Questions.module.css";

interface Quick { place?: "home" | "work"; name: string; icon?: IconName; picks: Picks }
/** Where you started (or went) lately, each place once. */
function recentPlaces(end: "from" | "to"): Place[] {
  const seen = new Set<string>();
  return storage.get("recent").flatMap((r) => { const p = r[end]; if (!p?.place || seen.has(short(p.name))) return []; seen.add(short(p.name)); return [p]; }).slice(0, 3);
}
const firstPart = (name = "") => name.split(",")[0]!.trim().toLowerCase();

/** One tap instead of typing: your places and where you were lately, without the other end of this trip. */
export function quickChoices(end: "from" | "to"): Quick[] {
  const saved = useMyPlaces.getState().places, { understood, text } = useSearch.getState();
  const mine = (place: "home" | "work"): Quick[] => (saved[place] ? [{ place, name: saved[place], icon: place, picks: { [`${end}Text`]: saved[place] } }] : []);
  const lately = (other: string, skip = "") => recentPlaces(end).filter((p) => short(p.name) !== other && firstPart(p.name) !== skip).map((p): Quick => ({ name: short(p.name), picks: { [`${end}Pick`]: p } }));
  if (end === "to") return [...mine("home"), ...mine("work"), ...lately(short(understood?.from?.name) || "?")];
  const goesHome = !!saved.home && withPlaces(text, saved).text.includes(saved.home);
  return [...(goesHome ? [] : mine("home")), ...lately(short(understood?.to?.name) || "?", firstPart(saved.home) || "?")];
}

export function MissingEnd({ end }: { end: "from" | "to" }) {
  const t = useT(), [typed, setTyped] = useState(""), near = useMe((s) => s.pos), box = useRef<HTMLInputElement>(null);
  const answer = (stop: StopHint) => void goOnWith(stop.lat == null ? { [`${end}Text`]: stop.name } : { [`${end}Pick`]: { name: short(stop.name), place: `${stop.lat},${stop.lon}`, kind: "station" } });
  const stops = useSuggestions({ text: typed, near, most: useRows(), onPick: answer }), chips = quickChoices(end);
  useEffect(() => { if (!isPhone()) box.current?.focus({ preventScroll: true }); }, []); // on a phone the keyboard would cover the quick choices

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = typed.trim(), stop = text ? stops.best(true) : null;
    if (!text) return box.current?.focus();
    answer(stop?.lat != null ? stop : { name: text, rail: false });
  }
  return (
    <section className={css.question} aria-labelledby="missing-end">
      <h2 id="missing-end">{t(end === "to" ? "sw.to" : "sw.title")}</h2>
      <form onSubmit={submit}>
        <div className={css.box}>
          <input
            ref={box} type="text" value={typed} enterKeyHint="go" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={t(end === "to" ? "sw.toPh" : "sw.ph")} aria-labelledby="missing-end"
            onChange={(e) => { setTyped(e.target.value); stops.typed(e.target.value); }} {...stops.input}
          />
          <IconButton icon="go" label={t("sw.go")} submit className={css.go} />
        </div>
        <SuggestList of={stops} label={t("hs.label")} className={css.stops} />
      </form>
      {chips.length > 0 && <div className={css.chips}>{chips.map((c) => <Chip key={c.place ?? c.name} onClick={() => void goOnWith(c.picks)}>{c.icon && <Icon name={c.icon} size={18} />}{c.place ? t(`place.${c.place}`) : c.name}</Chip>)}</div>}
      {end === "from" && "geolocation" in navigator && <Here />}
    </section>
  );
}

/** "Use my location" as the start. */
function Here() {
  const t = useT(), [state, setState] = useState<"" | "asking" | "blocked">(""), here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  async function use() {
    setState("asking");
    const how = await device.locate();
    if (!here.current) return; // another start was chosen meanwhile
    setState(how === "blocked" ? "blocked" : "");
    if (how === "ok") void goOnWith({});
  }
  return (
    <>
      <Button wide icon="pin" className={css.here} disabled={state === "asking"} onClick={() => void use()}>{t(state === "asking" ? "loc.finding" : "sw.here")}</Button>
      <p className={css.note} role="status">{state === "blocked" ? t("loc.blocked") : ""}</p>
    </>
  );
}
