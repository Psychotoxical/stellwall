import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { nudge, rowAt, stepRow, tableLines, type Band } from "@stellwall/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api.ts";
import { Button, Dialog, Notice, PersonChip } from "../components/ui.tsx";
import { useMembers } from "../shopping-api.ts";
import { useMe } from "../session.ts";
import { de } from "../text/de.ts";
import { Header } from "./Home.tsx";

type ShiftType = { code: string; label: string; short: string; start: string | null; end: string | null };
type ShiftDay = { date: string; code: string; start?: string; end?: string };
type ShiftsDto = { types: ShiftType[]; days: ShiftDay[]; reader: boolean };
type Rect = { x: number; y: number; w: number; h: number };

const OTHER = "dienst";
const pad = (n: number) => String(n).padStart(2, "0");
const monthOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const shiftMonth = (m: string, by: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1);
  return monthOf(d);
};
const hm = (t: string) => (t.endsWith(":00") ? String(Number(t.slice(0, 2))) : `${Number(t.slice(0, 2))}:${t.slice(3)}`);

/** The colour family of a shift: early, late, night, school or a day off. */
export function shiftKind(code: string): "early" | "late" | "night" | "school" | "off" | "other" {
  if (code.startsWith("F")) return "early";
  if (code.startsWith("S")) return "late";
  if (code.startsWith("N")) return "night";
  if (code === "hq") return "school";
  if (code === OTHER) return "other";
  return "off";
}

/** What a day cell shows: "6–13", "Nacht", "Schule", "frei", "Urlaub". */
export function shiftTag(d: ShiftDay, types: ShiftType[]): string {
  const t = types.find((x) => x.code === d.code);
  const start = t?.start ?? d.start;
  const end = t?.end ?? d.end;
  if (d.code === "hq") return de.shifts.school;
  // The times of a night are too long for a cell on a phone.
  if (shiftKind(d.code) === "night") return de.shifts.night;
  if (start && end) return `${hm(start)}–${hm(end)}`;
  if (d.code === "u") return de.shifts.holiday;
  return de.shifts.off;
}

/** The duty plan: pick a shift, tap the days; or read a photo of the printed plan. */
export function Shifts() {
  const qc = useQueryClient();
  const me = useMe().data!;
  const members = useMembers().data ?? [];
  const [who, setWho] = useState(me.id);
  const [month, setMonth] = useState(() => monthOf(new Date(Date.now() + 5 * 86_400_000)));
  const key = ["shifts", month, who];
  const q = useQuery({ queryKey: key, queryFn: () => api<ShiftsDto>(`/api/shifts?month=${month}&memberId=${who}`) });
  const [brush, setBrush] = useState("F1");
  // A day that already has a shift asks before it changes; emptying a month asks too.
  const [ask, setAsk] = useState<ShiftDay | null>(null);
  const [askClear, setAskClear] = useState(false);
  const whoName = members.find((m) => m.id === who)?.displayName ?? me.displayName;
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [found, setFound] = useState<ShiftDay[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const types = q.data?.types ?? [];
  const byDate = useMemo(() => new Map((q.data?.days ?? []).map((d) => [d.date, d])), [q.data]);

  const save = async (days: { date: string; code: string | null; start?: string; end?: string }[]) => {
    setError(null);
    try {
      await api("/api/shifts", { method: "PUT", body: { memberId: who, days } });
    } catch {
      setError(de.errors.generic);
    }
    await qc.invalidateQueries({ queryKey: key });
    await qc.invalidateQueries({ queryKey: ["calendar"] });
  };

  const put = (date: string, code: string | null) => {
    qc.setQueryData<ShiftsDto>(key, (old) => old && { ...old, days: [...old.days.filter((d) => d.date !== date), ...(code ? [{ date, code }] : [])] });
    void save([{ date, code }]);
  };
  // A tap on an empty day gives it the chosen shift; a day with a shift asks first, so nothing goes by accident.
  const tap = (date: string) => {
    const now = byDate.get(date);
    if (now) setAsk(now);
    else put(date, brush);
  };
  const brushShort = types.find((t) => t.code === brush)?.short ?? "";

  const first = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const title = first.toLocaleDateString("de-DE", { month: "long", year: "numeric" });

  const pick = (f: File | undefined) => {
    if (!f) return;
    const img = new Image();
    img.onload = () => setPhoto(img);
    img.src = URL.createObjectURL(f);
  };

  return (
    <div className="shop">
      <Header sub={de.calendar.page} title={de.shifts.page} />
      <div className="caltop">
        <h2 className="shiftmonthname">{title}</h2>
        <span className="calnav">
          <button type="button" className="iconbtn" aria-label={de.calendar.prev} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <button type="button" className="iconbtn" aria-label={de.calendar.next} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </span>
      </div>
      {members.length > 1 && (
        <fieldset className="field plain">
          <legend className="legend">{de.shifts.forWhom}</legend>
          <div className="people">
            {members.map((m) => (
              <label key={m.id} className="person">
                <input type="radio" name="shift-who" checked={who === m.id} onChange={() => setWho(m.id)} />
                <PersonChip name={m.displayName} color={m.color} />
                {m.displayName}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="lead">{de.shifts.lead}</p>
      <div className="catchips" role="group" aria-label={de.shifts.pick}>
        {types.map((t) => (
          <button key={t.code} type="button" className={"catchip shift-" + shiftKind(t.code)} aria-pressed={brush === t.code} onClick={() => setBrush(t.code)}>{t.short}</button>
        ))}
      </div>
      {error && <Notice>{error}</Notice>}
      <div className="month shiftmonth" role="grid" aria-label={title}>
        {de.calendar.weekdays.map((w) => <div key={w} className="wdh">{w}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={"e" + i} />)}
        {Array.from({ length: count }, (_, i) => {
          const date = `${month}-${pad(i + 1)}`;
          const s = byDate.get(date);
          return (
            <button key={date} type="button" className={"mcell shiftcell" + (s ? " shift-" + shiftKind(s.code) : "")} onClick={() => tap(date)} aria-label={`${i + 1}. ${s ? shiftTag(s, types) : de.shifts.none}`}>
              <span className="num">{i + 1}</span>
              <span className="stag">{s ? shiftTag(s, types) : ""}</span>
            </button>
          );
        })}
      </div>

      <div className="actions" style={{ justifyContent: "flex-start", marginTop: 16 }}>
        {q.data?.reader && <Button type="button" variant="ghost" onClick={() => fileRef.current?.click()}>{de.shifts.photo}</Button>}
        {byDate.size > 0 && <Button type="button" variant="ghost" onClick={() => setAskClear(true)}>{de.shifts.clearMonth}</Button>}
      </div>
      {ask && (
        <Dialog open title={de.shifts.dayTitle(new Date(ask.date + "T12:00:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }), shiftTag(ask, types))} onClose={() => setAsk(null)}>
          <div className="toolist">
            {ask.code !== brush && <Button type="button" onClick={() => { put(ask.date, brush); setAsk(null); }}>{de.shifts.changeTo(brushShort)}</Button>}
            <Button type="button" variant="danger" onClick={() => { put(ask.date, null); setAsk(null); }}>{de.shifts.remove}</Button>
            <Button type="button" variant="ghost" onClick={() => setAsk(null)}>{de.members.cancel}</Button>
          </div>
        </Dialog>
      )}
      {askClear && (
        <Dialog open title={de.shifts.clearAsk(whoName, title)} onClose={() => setAskClear(false)}>
          <p>{de.shifts.clearHint}</p>
          <div className="actions">
            <Button type="button" variant="ghost" onClick={() => setAskClear(false)}>{de.members.cancel}</Button>
            <Button type="button" variant="danger" onClick={() => { setAskClear(false); void save([...byDate.keys()].map((date) => ({ date, code: null }))); }}>{de.shifts.clearMonth}</Button>
          </div>
        </Dialog>
      )}

      {q.data?.reader && (
        <div hidden>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      )}

      {photo && !found && (
        <PhotoStep
          img={photo}
          month={month}
          onCancel={() => setPhoto(null)}
          onRead={(days) => setFound(days)}
          onError={(msg) => { setPhoto(null); setError(msg); }}
        />
      )}
      {found && (
        <FoundStep
          days={found}
          types={types}
          onCancel={() => { setFound(null); setPhoto(null); }}
          onSave={async (days) => { await save(days); setFound(null); setPhoto(null); }}
        />
      )}
    </div>
  );
}

/**
 * Two bands across the photo: the row with the days, then one's own row. A tap snaps a band to the table row
 * under it; a large copy of the band shows what will be read. Only these bands go to the reader.
 */
export function PhotoStep({ img, month, onCancel, onRead, onError }: { img: HTMLImageElement; month: string; onCancel: () => void; onRead: (d: ShiftDay[]) => void; onError: (m: string) => void }) {
  const lines = useMemo(() => tableLines(darkness(img)), [img]);
  const [bands, setBands] = useState<(Band | null)[]>([null, null]);
  const [step, setStep] = useState<0 | 1>(0);
  const [zoom, setZoom] = useState(() => (typeof window !== "undefined" && window.innerWidth < 700 ? 2 : 1));
  const [busy, setBusy] = useState(false);
  const cur = bands[step] ?? null;
  const setCur = (b: Band) => setBands((all) => all.map((x, i) => (i === step ? b : x)));

  const tapPhoto = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.height <= 0) return;
    setCur(rowAt(lines, Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))));
  };

  const read = async () => {
    const [days, row] = bands;
    if (!days || !row) return;
    setBusy(true);
    try {
      const data = stack(img, [days, row].map((b) => ({ x: 0, y: b.top, w: 1, h: b.bottom - b.top })));
      const r = await api<{ days: ShiftDay[] }>("/api/shifts/read", { method: "POST", body: { month, image: { data, type: "image/jpeg" } } });
      onRead(r.days);
    } catch (e) {
      onError(e instanceof ApiError && e.status === 503 ? de.shifts.noReader : de.shifts.readFailed);
    } finally {
      setBusy(false);
    }
  };

  const band = (b: Band, i: number) => (
    <div key={i} className={"cropband " + (i === 0 ? "days" : "row")} style={{ top: `${b.top * 100}%`, height: `${(b.bottom - b.top) * 100}%` }}>
      <span className="cropname">{i === 0 ? de.shifts.boxDays : de.shifts.boxRow}</span>
    </div>
  );
  // The two steps in the order they are done: done ones ticked, the next one stands out.
  const steps = [de.shifts.markDays, de.shifts.markRow];
  return (
    <section className="shiftphoto" aria-label={de.shifts.photo}>
      <ol className="cropsteps">
        {steps.map((t, i) => (
          <li key={t} className={i < step ? "done" : i === step ? "now" : undefined} aria-current={i === step ? "step" : undefined}>
            <span className="mark" aria-hidden="true">{i < step ? "✓" : i + 1}</span>
            {t}
          </li>
        ))}
      </ol>
      <p className="lead">{de.shifts.markHint}</p>
      <div className="cropzoom">
        <button type="button" className="iconbtn" aria-label={de.shifts.zoomOut} disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 1))}>−</button>
        <span>{zoom}×</span>
        <button type="button" className="iconbtn" aria-label={de.shifts.zoomIn} disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z + 1))}>+</button>
      </div>
      <div className="cropscroll">
        <div className="cropwrap" style={{ width: `${zoom * 100}%` }} onClick={tapPhoto} data-testid="shift-photo">
          <img src={img.src} alt="" draggable={false} />
          {bands.map((b, i) => (b ? band(b, i) : null))}
        </div>
      </div>
      {!cur && <div className={"cropnow " + (step === 0 ? "days" : "row")}>{step === 0 ? de.shifts.nowDays : de.shifts.nowRow}</div>}
      {cur && (
        <div className={"croppreview " + (step === 0 ? "days" : "row")}>
          <strong>{de.shifts.preview}</strong>
          <Strip img={img} band={cur} />
          <p className="cropneed">{step === 0 ? de.shifts.previewDays : de.shifts.previewRow}</p>
          <div className="cropnudge">
            <button type="button" className="catchip" onClick={() => setCur(stepRow(lines, cur, -1))}>▲ {de.shifts.rowUp}</button>
            <button type="button" className="catchip" onClick={() => setCur(stepRow(lines, cur, 1))}>▼ {de.shifts.rowDown}</button>
            <button type="button" className="iconbtn" aria-label={de.shifts.bitUp} onClick={() => setCur(nudge(cur, -1))}>↑</button>
            <button type="button" className="iconbtn" aria-label={de.shifts.bitDown} onClick={() => setCur(nudge(cur, 1))}>↓</button>
          </div>
        </div>
      )}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        {step === 1 && <Button type="button" variant="ghost" onClick={() => setStep(0)}>{de.shifts.backToDays}</Button>}
        <Button type="button" variant="ghost" onClick={onCancel}>{de.members.cancel}</Button>
        {step === 0 ? (
          <Button type="button" disabled={!cur} onClick={() => setStep(1)}>{de.shifts.next}</Button>
        ) : (
          <Button type="button" disabled={!cur || busy} onClick={() => void read()}>{busy ? de.shifts.reading : de.shifts.read}</Button>
        )}
      </div>
      {!cur && <p className="cropneed">{step === 0 ? de.shifts.needDays : de.shifts.needRow}</p>}
    </section>
  );
}

/** The band of the photo, drawn large: a fixed height, as wide as it needs, scrolls sideways. */
function Strip({ img, band }: { img: HTMLImageElement; band: Band }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    if (!c || !W || !H) return;
    const sy = band.top * H;
    const sh = Math.max(1, (band.bottom - band.top) * H);
    const cssH = 52;
    const cssW = Math.round((W * cssH) / sh);
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.min(8000, Math.round(cssW * dpr));
    c.height = Math.round(cssH * dpr);
    c.style.width = `${cssW}px`;
    c.style.height = `${cssH}px`;
    const g = c.getContext("2d");
    if (!g) return;
    g.drawImage(img, 0, sy, W, sh, 0, 0, c.width, c.height);
  }, [img, band]);
  return (
    <div className="cropstrip">
      <canvas ref={ref} aria-hidden="true" />
    </div>
  );
}

/** How dark each pixel row of the photo is across the middle half, 0 white to 1 black; empty where the browser cannot tell. */
function darkness(img: HTMLImageElement): number[] {
  const H0 = img.naturalHeight;
  const W0 = img.naturalWidth;
  if (!H0 || !W0) return [];
  const h = Math.min(1600, H0);
  const w = Math.max(1, Math.round((W0 * h) / H0));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  let data: Uint8ClampedArray;
  try {
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return [];
    g.drawImage(img, 0, 0, w, h);
    data = g.getImageData(0, 0, w, h).data;
  } catch {
    return [];
  }
  const x0 = Math.floor(w * 0.25);
  const x1 = Math.max(x0 + 1, Math.ceil(w * 0.75));
  const out: number[] = [];
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      sum += 1 - (0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!) / 255;
    }
    out.push(sum / (x1 - x0));
  }
  return out;
}

/** The two marked bands, one under the other, as a JPEG: the days on top, the row below. */
function stack(img: HTMLImageElement, boxes: Rect[]): string {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const parts = boxes.map((b) => ({ sx: b.x * W, sy: b.y * H, sw: b.w * W, sh: b.h * H }));
  const width = Math.max(...parts.map((p) => p.sw));
  const scale = Math.min(1, 2400 / width);
  const c = document.createElement("canvas");
  c.width = Math.round(width * scale);
  c.height = Math.round(parts.reduce((s, p) => s + p.sh, 0) * scale);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  let y = 0;
  for (const p of parts) {
    g.drawImage(img, p.sx, p.sy, p.sw, p.sh, 0, y, p.sw * scale, p.sh * scale);
    y += p.sh * scale;
  }
  return c.toDataURL("image/jpeg", 0.9).split(",")[1]!;
}

/** What the photo gave, to check: each day can be changed or left out before it is saved. */
function FoundStep({ days, types, onCancel, onSave }: { days: ShiftDay[]; types: ShiftType[]; onCancel: () => void; onSave: (d: ShiftDay[]) => Promise<void> }) {
  const [rows, setRows] = useState(days.map((d) => ({ ...d, keep: true })));
  const label = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" });
  return (
    <section className="shiftphoto" aria-label={de.shifts.found}>
      <h3>{de.shifts.found}</h3>
      {rows.length === 0 ? <p className="lead">{de.shifts.foundNone}</p> : <p className="lead">{de.shifts.foundHint}</p>}
      <ul className="learned">
        {rows.map((r, i) => (
          <li key={r.date}>
            <input type="checkbox" checked={r.keep} aria-label={de.shifts.keep(label(r.date))} onChange={() => setRows((all) => all.map((x, j) => (j === i ? { ...x, keep: !x.keep } : x)))} />
            <span className="n">{label(r.date)}</span>
            <select
              aria-label={de.shifts.shiftOf(label(r.date))}
              value={r.code}
              onChange={(e) => setRows((all) => all.map((x, j) => (j === i ? { date: x.date, keep: x.keep, code: e.target.value } : x)))}
            >
              {r.code === OTHER && <option value={OTHER}>{`${de.shifts.other} ${hm(r.start!)}–${hm(r.end!)}`}</option>}
              {types.map((t) => <option key={t.code} value={t.code}>{t.short}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <Button type="button" variant="ghost" onClick={onCancel}>{de.members.cancel}</Button>
        <Button type="button" disabled={!rows.some((r) => r.keep)} onClick={() => void onSave(rows.filter((r) => r.keep).map(({ keep: _keep, ...d }) => d))}>{de.shifts.take}</Button>
      </div>
    </section>
  );
}
