import { useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { MemberDto } from "@stellwall/shared";
import { api, ApiError } from "../api.ts";
import { Button, Notice } from "../components/ui.tsx";
import { useMe } from "../session.ts";
import { de } from "../text/de.ts";
import { useMembers } from "../shopping-api.ts";
import { parseYmd } from "../calendar-api.ts";
import {
  EVENING_BEFORE,
  useWaste,
  useWasteFractions,
  useWastePlaces,
  useWasteStreets,
  type WasteCalendar,
  type WastePreview,
} from "../waste-api.ts";
import { Header } from "./Home.tsx";

const t = de.waste;
const errorText = (e: unknown) => (e instanceof ApiError ? (t.errors[e.code] ?? de.errors.generic) : de.errors.generic);
const shortDate = (s: string) => parseYmd(s).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" });
const Dot = ({ color }: { color: string }) => <span className="wastedot" style={{ background: color }} aria-hidden="true" />;

/** The family's waste calendar: set up from the district's address list, then changed as a whole. */
export function Waste() {
  const w = useWaste();
  const [moving, setMoving] = useState(false);
  if (!w.data) return <div className="shop"><Header sub={de.calendar.page} title={t.page} /></div>;
  const cal = w.data.calendar;
  return (
    <div className="shop">
      <Header sub={de.calendar.page} title={t.page} />
      {cal && !moving ? <Settings cal={cal} onMove={() => setMoving(true)} /> : <Setup onCancel={cal ? () => setMoving(false) : null} onDone={() => setMoving(false)} />}
    </div>
  );
}

/** Who it is for: everyone, or the people picked. */
function ForWhom({ value, members, onChange }: { value: string[]; members: MemberDto[]; onChange: (v: string[]) => void }) {
  const flip = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <fieldset className="field plain">
      <legend className="legend">{t.forWhom}</legend>
      <div className="catchips">
        <button type="button" className="catchip" aria-pressed={value.length === 0} onClick={() => onChange([])}>{t.everyone}</button>
        {members.map((m) => (
          <button key={m.id} type="button" className="catchip" aria-pressed={value.includes(m.id)} onClick={() => flip(m.id)}>
            <span className="wastedot" style={{ background: `var(--${m.color})` }} aria-hidden="true" />
            {m.displayName}
          </button>
        ))}
      </div>
      <small>{t.forWhomHint}</small>
    </fieldset>
  );
}

function Reminder({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const on = value.length > 0;
  return (
    <fieldset className="field plain">
      <legend className="legend">{t.reminder}</legend>
      <div className="catchips">
        <button type="button" className="catchip" aria-pressed={on} onClick={() => onChange([EVENING_BEFORE])}>{t.eveningBefore}</button>
        <button type="button" className="catchip" aria-pressed={!on} onClick={() => onChange([])}>{t.noReminder}</button>
      </div>
    </fieldset>
  );
}

function Setup({ onCancel, onDone }: { onCancel: (() => void) | null; onDone: () => void }) {
  const me = useMe().data!;
  const members = useMembers().data ?? [];
  const qc = useQueryClient();
  const ids = useId();
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [streetId, setStreetId] = useState<number | null>(null);
  const [houseId, setHouseId] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [preview, setPreview] = useState<WastePreview | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [replaceOld, setReplaceOld] = useState(true);
  const [forWhom, setForWhom] = useState<string[]>([]);
  const [reminders, setReminders] = useState<number[]>([EVENING_BEFORE]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const places = useWastePlaces(true);
  const streets = useWasteStreets(placeId);
  const street = streets.data?.find((s) => s.id === streetId) ?? null;
  const addressDone = !!street && (street.houses.length === 0 || houseId !== null);
  const fractions = useWasteFractions(streetId, houseId, addressDone);
  // Nothing chosen to start with: most addresses list bins a household does not have.
  const picked = chosen ?? [];
  const step = preview ? 3 : addressDone ? 2 : 1;

  const hits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !streets.data) return [];
    return streets.data.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 8);
  }, [search, streets.data]);

  const load = async () => {
    setError(null);
    setBusy(true);
    try {
      setPreview(await api<WastePreview>("/api/waste/preview", { method: "POST", body: { placeId, streetId, houseId, fractions: picked } }));
      setSkipped([]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const keys = (g: WastePreview["groups"][number]) => g.dates.map((d) => `${g.fraction.id}:${d}`);
  const count = preview ? preview.groups.flatMap(keys).filter((k) => !skipped.includes(k)).length : 0;
  const flipGroup = (g: WastePreview["groups"][number]) => {
    const ks = keys(g);
    const allOut = ks.every((k) => skipped.includes(k));
    setSkipped(allOut ? skipped.filter((k) => !ks.includes(k)) : [...new Set([...skipped, ...ks])]);
  };
  const flipDate = (k: string) => setSkipped(skipped.includes(k) ? skipped.filter((x) => x !== k) : [...skipped, k]);

  const save = async () => {
    setError(null);
    setBusy(true);
    try {
      const taken = preview!.groups.filter((g) => keys(g).some((k) => !skipped.includes(k))).map((g) => g.fraction.id);
      await api("/api/waste", { method: "PUT", body: { placeId, streetId, houseId, fractions: taken, skipped, forWhom, reminders, replaceOld: replaceOld && preview!.old.length > 0 } });
      await qc.invalidateQueries({ queryKey: ["waste"] });
      await qc.invalidateQueries({ queryKey: ["calendar"] });
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    setStreetId(null);
    setHouseId(null);
    setChosen(null);
    setPreview(null);
    setError(null);
  };

  return (
    <>
      <p className="lead">{t.lead}</p>
      <ol className="steps">
        <li className={step === 1 ? "now" : "past"}>
          <h2>{t.step1}</h2>
          {step === 1 && (
            <div className="form">
              <div className="field">
                <label htmlFor={ids + "p"}>{t.place}</label>
                <select id={ids + "p"} value={placeId ?? ""} onChange={(e) => { setPlaceId(e.target.value ? Number(e.target.value) : null); restart(); setSearch(""); }}>
                  <option value="">{places.isLoading ? t.loading : t.pickPlace}</option>
                  {places.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              {placeId !== null && !street && (
                <div className="field">
                  <label htmlFor={ids + "s"}>{t.street}</label>
                  <input id={ids + "s"} type="search" value={search} autoComplete="off" placeholder={t.streetHint} onChange={(e) => setSearch(e.target.value)} />
                  {hits.length > 0 && (
                    <ul className="box wastehits" aria-label={t.street}>
                      {hits.map((s) => (
                        <li key={s.id}><button type="button" onClick={() => { setStreetId(s.id); setHouseId(null); }}>{s.name}</button></li>
                      ))}
                    </ul>
                  )}
                  {search.trim() && streets.data && hits.length === 0 && <small>{t.noStreet}</small>}
                </div>
              )}
              {street && (
                <>
                  <p className="found"><b>{street.name}</b> <button type="button" className="linkbtn" onClick={restart}>{t.otherStreet}</button></p>
                  {street.houses.length > 0 && (
                    <div className="field">
                      <label htmlFor={ids + "h"}>{t.house}</label>
                      <select id={ids + "h"} value={houseId ?? ""} onChange={(e) => setHouseId(e.target.value ? Number(e.target.value) : null)}>
                        <option value="">{t.pickHouse}</option>
                        {street.houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                      </select>
                    </div>
                  )}
                </>
              )}
              {(places.error || streets.error) && <Notice>{errorText(places.error ?? streets.error)}</Notice>}
              {onCancel && <div className="actions" style={{ justifyContent: "flex-start" }}><Button type="button" variant="ghost" onClick={onCancel}>{de.members.cancel}</Button></div>}
            </div>
          )}
          {step > 1 && street && <p className="muted">{[street.name, street.houses.find((h) => h.id === houseId)?.name].filter(Boolean).join(" ")}</p>}
        </li>
        <li className={step === 2 ? "now" : step > 2 ? "past" : "later"}>
          <h2>{t.step2}</h2>
          {step === 2 && (
            <div className="form">
              {fractions.data && (
                <div className="catchips">
                  {fractions.data.map((f) => (
                    <button key={f.id} type="button" className="catchip" aria-pressed={picked.includes(f.id)} onClick={() => setChosen(picked.includes(f.id) ? picked.filter((x) => x !== f.id) : [...picked, f.id])}>
                      <Dot color={f.color} />{f.name}
                    </button>
                  ))}
                </div>
              )}
              {fractions.isLoading && <p className="muted">{t.loading}</p>}
              <small className="hint">{t.binsHint}</small>
              {(error || fractions.error) && <Notice>{error ?? errorText(fractions.error)}</Notice>}
              <div className="actions" style={{ justifyContent: "flex-start" }}>
                <Button type="button" disabled={busy || picked.length === 0} onClick={load}>{busy ? t.loading : t.toReview}</Button>
                <Button type="button" variant="ghost" onClick={restart}>{t.back}</Button>
              </div>
            </div>
          )}
        </li>
        <li className={step === 3 ? "now" : "later"}>
          <h2>{t.step3}</h2>
          {step === 3 && preview && (
            <div className="form">
              {preview.groups.length === 0 && <Notice>{t.nothingAhead}</Notice>}
              <ul className="box wastegroups">
                {preview.groups.map((g) => {
                  const ks = keys(g);
                  const inCount = ks.filter((k) => !skipped.includes(k)).length;
                  return (
                    <li key={g.fraction.id}>
                      <label className="wastegroup">
                        <input type="checkbox" checked={inCount > 0} onChange={() => flipGroup(g)} />
                        <Dot color={g.fraction.color} />
                        <b>{g.fraction.title}</b>
                        <span className="muted">{inCount}</span>
                      </label>
                      <details>
                        <summary>{g.dates.slice(0, 3).map(shortDate).join(" · ")}{g.dates.length > 3 && " …"}</summary>
                        <div className="wastedates">
                          {g.dates.map((d) => {
                            const k = `${g.fraction.id}:${d}`;
                            return (
                              <label key={k} className="swatch">
                                <input type="checkbox" checked={!skipped.includes(k)} onChange={() => flipDate(k)} />
                                {shortDate(d)}
                              </label>
                            );
                          })}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
              {preview.old.length > 0 && (
                <label className={"opt" + (replaceOld ? " on" : "")}>
                  <input type="checkbox" checked={replaceOld} onChange={(e) => setReplaceOld(e.target.checked)} />
                  <span><b>{t.replaceOld(preview.old.length)}</b><small>{t.replaceOldSub}</small></span>
                </label>
              )}
              <ForWhom value={forWhom} members={members} onChange={setForWhom} />
              <Reminder value={reminders} onChange={setReminders} />
              {error && <Notice>{error}</Notice>}
              <div className="actions" style={{ justifyContent: "flex-start" }}>
                <Button type="button" disabled={busy || count === 0} onClick={save}>{busy ? t.saving : t.take(count)}</Button>
                <Button type="button" variant="ghost" onClick={() => setPreview(null)}>{t.back}</Button>
              </div>
              {forWhom.length > 0 && !forWhom.includes(me.id) && <small className="hint">{t.notForMe}</small>}
            </div>
          )}
        </li>
      </ol>
    </>
  );
}

function Settings({ cal, onMove }: { cal: WasteCalendar; onMove: () => void }) {
  const members = useMembers().data ?? [];
  const qc = useQueryClient();
  const fractions = useWasteFractions(cal.streetId, cal.houseId, true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const change = async (body: object, url = "/api/waste", method: "PATCH" | "POST" = "PATCH") => {
    setError(null);
    setBusy(true);
    try {
      await api(url, { method, body });
      await qc.invalidateQueries({ queryKey: ["waste"] });
      await qc.invalidateQueries({ queryKey: ["calendar"] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api("/api/waste", { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["waste"] });
      await qc.invalidateQueries({ queryKey: ["calendar"] });
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const have = cal.fractions.map((f) => f.id);
  const offered = fractions.data ?? cal.fractions;
  const fetched = cal.fetchedAt ? new Date(cal.fetchedAt).toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className="form wastesettings">
      <div className="box wastecard">
        <b>{[cal.street, cal.house].filter(Boolean).join(" ")}</b>
        <span className="muted">{cal.place}</span>
        <small className="muted">{t.status(cal.count, fetched)}</small>
        {cal.error && <Notice>{t.errors[cal.error] ?? de.errors.generic}</Notice>}
      </div>
      <fieldset className="field plain">
        <legend className="legend">{t.bins}</legend>
        <div className="catchips">
          {offered.map((f) => (
            <button
              key={f.id}
              type="button"
              className="catchip"
              aria-pressed={have.includes(f.id)}
              disabled={busy || (have.length === 1 && have.includes(f.id))}
              onClick={() => change({ fractions: have.includes(f.id) ? have.filter((x) => x !== f.id) : [...have, f.id] })}
            >
              <Dot color={f.color} />{f.name}
            </button>
          ))}
        </div>
      </fieldset>
      <ForWhom value={cal.forWhom} members={members} onChange={(v) => change({ forWhom: v })} />
      <Reminder value={cal.reminders} onChange={(v) => change({ reminders: v })} />
      <small className="hint">{t.allAtOnce}</small>
      {error && <Notice>{error}</Notice>}
      <div className="actions" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => change({}, "/api/waste/refresh", "POST")}>{busy ? t.loading : t.refresh}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onMove}>{t.move}</Button>
        <Link to="/kalender" className="btn btn-ghost btnlink">{t.toCalendar}</Link>
      </div>
      {asking ? (
        <div className="box wasteremove" role="alert">
          <p>{t.removeAsk(cal.count)}</p>
          <div className="actions" style={{ justifyContent: "flex-start" }}>
            <Button type="button" variant="danger" disabled={busy} onClick={remove}>{t.remove}</Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(false)}>{de.members.cancel}</Button>
          </div>
        </div>
      ) : (
        <button type="button" className="linkbtn danger" onClick={() => setAsking(true)}>{t.remove}</button>
      )}
    </div>
  );
}
