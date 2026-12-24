// "My route": the way you go every day, with its next connections. What it shows is loaded by routeLoader.ts.

import { useEffect } from "react";
import type { RefreshAnswer, Trip } from "../../../../shared/contracts.ts";
import { isLive, useRide } from "../../app/stores/ride.ts";
import { now } from "../../core/clock.ts";
import { short } from "../../core/format.ts";
import type { MyRoute } from "../../core/storage.ts";
import { hm } from "../../core/time.ts";
import { isRide, stopWord, trackMoved, trackText } from "../../core/transport.ts";
import { countdown, firstRide, leaveText, tripKey } from "../../core/trip.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useMyRoute } from "../../ui/myRoute.ts";
import { Clock, LineBadge } from "../../ui/signs.tsx";
import { useT } from "../../ui/T.tsx";
import { useTick } from "../../ui/Ticking.tsx";
import { KeepFocus } from "./KeepFocus.tsx";
import { openRoute } from "./openRoute.ts";
import { endsOf, upcoming, type Row } from "./route.ts";
import { keyNow, loadRoute, rideComing, swapRoute, useRouteLoader, watchRoute, wayNow } from "./routeLoader.ts";
import css from "./RouteCard.module.css";

export function RouteCard() {
  const { route } = useMyRoute(), live = useRide(isLive), coming = useTick(rideComing);
  return route && !live && !coming ? <Card route={route} /> : null;
}

const rowKey = ({ at, trip, gone }: Row) => (trip ? `${tripKey(trip)}|${trip.start}` : `${gone.line}|${at}`);

function Card({ route }: { route: MyRoute }) {
  const t = useT(), key = useTick(keyNow), dir = useTick(wayNow), { kept, loading } = useRouteLoader();
  const mine = kept?.key === key ? kept : null; // an answer for the other direction never shows here
  useTick(() => upcoming(mine?.data ?? null, now()).map(rowKey).join()); // departed ones vanish
  useEffect(() => watchRoute(), []);

  const [from, to] = endsOf(route, dir).map((p) => short(p.name)) as [string, string], rows = upcoming(mine?.data ?? null, now());
  const open = (trip: Trip | null = null) => openRoute(route, dir, mine?.data ?? null, trip);
  return (
    <section className={css.route} aria-labelledby="my-route">
      <KeepFocus>
        <h2 className="sr" id="my-route">{t("rt.title")}</h2>
        <div className={css.head}>
          <button type="button" className={css.way} data-main aria-label={t("rt.all", { from, to })} onClick={() => open()}><span>{from}</span><Icon name="go" size={18} /><span>{to}</span></button>
          <IconButton icon="swap" size={22} label={t("rt.swap")} onClick={swapRoute} />
        </div>
        {rows.length > 0 ? (
          <>
            <ol>{rows.map((row) => <li key={rowKey(row)}>{row.trip ? <TripRow trip={row.trip} onOpen={open} /> : <p className={css.gone}><Icon name="alert" size={18} /><span>{t("rt.gone", { line: row.gone.line, time: hm(row.gone.planned) })}</span></p>}</li>)}</ol>
            {mine?.failed && <p className={css.old}>{t("rt.offline", { time: hm((mine.data as RefreshAnswer).checked) })}</p>}
          </>
        ) : !mine || loading === key ? <p className={css.wait} role="status">{t("rt.loading")}</p> : (
          <>
            <p className={css.note}>{t(mine.failed ? "rt.failed" : "rt.none")}</p>
            <Button look="link" className={css.again} onClick={() => void loadRoute({ force: true })}>{t("rt.again")}</Button>
          </>
        )}
      </KeepFocus>
    </section>
  );
}

function TripRow({ trip, onOpen }: { trip: Trip; onOpen: (trip: Trip) => void }) {
  const t = useT(), first = firstRide(trip), rides = trip.legs.filter(isRide), shown = rides.length > 2 ? rides.slice(0, 1) : rides;
  const soon = useTick(() => countdown(trip) !== ""), leave = useTick(() => leaveText(trip));
  return (
    <button type="button" className={css.row} data-row onClick={() => onOpen(trip)}>
      <span className={css.lines}>
        {shown.length ? shown.map((l, i) => <LineBadge key={i} line={l.line} mode={l.mode} />) : <Icon name="walk" size={20} />}
        {rides.length > 2 && <small>+{rides.length - 1}</small>}
      </span>
      <span className={css.dep}>
        <b><Clock at={first.dep} planned={first.depPlanned} /></b>
        {isRide(first) && first.track && <small className={trackMoved(first) ? css.moved : css.plat}>{stopWord(first)} {trackText(first.track)}</small>}
      </span>
      <span className={css.in}>{soon ? <b>{leave}</b> : leave}<small>{t("rt.arr", { time: hm(trip.end) })}</small></span>
    </button>
  );
}
