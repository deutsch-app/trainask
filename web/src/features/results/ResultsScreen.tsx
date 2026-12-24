// The second screen: what was understood, then either what the search has to say (loading, trouble, a question back) or the list.

import { useEffect } from "react";
import { goBack } from "../../app/stores/view.ts";
import { useSearch } from "../../app/stores/search.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Panels } from "../../ui/Panels.tsx";
import { useT } from "../../ui/T.tsx";
import { SearchState, useAsking } from "../search/index.ts";
import { Connections } from "./Connections.tsx";
import { keepFresh, lookAhead } from "./fresh.ts";
import { Asked, Doubts } from "./Head.tsx";
import "./tokens.css";
import css from "./results.module.css";

export function ResultsScreen() {
  const t = useT(), busy = useAsking((s) => s.busy), query = useSearch((s) => s.query), any = useSearch((s) => s.trips.length > 0);
  const list = any && !busy;
  useEffect(() => { if (list) void lookAhead(); }, [list, query]); // a tram you just missed may be caught further on
  useEffect(() => (list ? keepFresh() : undefined), [list]);
  return (
    <>
      <header className={css.bar}>
        <IconButton icon="back" label={t("back")} className={css.back} onClick={goBack} />
        <div><Asked /><Doubts /></div>
      </header>
      <SearchState />
      {list && <Connections />}
      <Panels />
    </>
  );
}
