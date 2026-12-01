import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { MemberDto } from "@stellwall/shared";
import { api, ApiError } from "../api.ts";
import { Button, Dialog, Notice } from "../components/ui.tsx";
import { Icon } from "../icons.ts";
import { de } from "../text/de.ts";
import { useMembers } from "../shopping-api.ts";
import { addDays, parseYmd, todayYmd, weekStart } from "../calendar-api.ts";
import { recipeImage, useMeals, useRecipeSearch, type Meal, type RecipeRef, type ShopPreview } from "../meals-api.ts";
import { Header } from "./Home.tsx";

const errorText = (e: unknown, table: Record<string, string>) => (e instanceof ApiError ? (table[e.code] ?? de.errors.generic) : de.errors.generic);
/** A picture that does not load leaves no broken-image sign behind. */
const hideImage = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.display = "none"; };
export const dayName = (d: string) => parseYmd(d).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "numeric" });

export function Meals() {
  const qc = useQueryClient();
  const members = useMembers().data ?? [];
  const [week, setWeek] = useState(() => weekStart(todayYmd()));
  const meals = useMeals(week);
  const [edit, setEdit] = useState<string | null>(null);
  const [shop, setShop] = useState<string[] | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const byDate = new Map((meals.data ?? []).map((m) => [m.date, m]));
  const today = todayYmd();
  const [undo, setUndo] = useState<{ text: string; from: string; to: string } | null>(null);
  const shortDay = (d: string) => parseYmd(d).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" });
  const label = (m: Meal) => m.recipe?.name ?? m.text ?? "";

  /** Moves the meal of one day to another; a planned day there swaps with it. The note offers to put it back. */
  const move = async (from: string, to: string, again = false) => {
    try {
      const r = await api<{ swapped: boolean; meals: Meal[] }>("/api/meals/move", { method: "POST", body: { from, to } });
      await qc.invalidateQueries({ queryKey: ["meals"] });
      if (again) return setUndo(null);
      const a = r.meals.find((m) => m.date === to);
      const b = r.meals.find((m) => m.date === from);
      setUndo({ text: r.swapped && a && b ? de.meals.swapped(label(a), label(b)) : de.meals.moved(a ? label(a) : "", shortDay(to)), from, to });
    } catch {
      setUndo(null);
    }
  };
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(t);
  }, [undo]);
  const drag = useDayDrag((from, to) => void move(from, to));
  const range = `${parseYmd(week).toLocaleDateString("de-DE", { day: "numeric", month: "short" })} – ${parseYmd(addDays(week, 6)).toLocaleDateString("de-DE", { day: "numeric", month: "short" })}`;

  return (
    <div className="shop">
      <Header sub={de.meals.page} title={de.meals.title} />
      <div className="caltop">
        <span className="weekrange">{range}</span>
        <span className="calnav">
          <button type="button" className="iconbtn" aria-label={de.meals.prev} onClick={() => setWeek(addDays(week, -7))}><Chevron dir="left" /></button>
          <button type="button" className="pill" onClick={() => setWeek(weekStart(today))}>{de.meals.thisWeek}</button>
          <button type="button" className="iconbtn" aria-label={de.meals.next} onClick={() => setWeek(addDays(week, 7))}><Chevron dir="right" /></button>
        </span>
      </div>
      <ul className="box mealweek">
        {days.map((d) => {
          const m = byDate.get(d);
          const cook = m?.cookId ? members.find((x) => x.id === m.cookId) : null;
          const cls = "mealday" + (d === today ? " is-today" : "") + (drag.state?.from === d ? " is-lifted" : "") + (drag.state && drag.state.over === d && drag.state.from !== d ? " is-target" : "");
          return (
            <li key={d} className={cls} data-drop={d} {...(m ? drag.handlers(d) : {})}>
              <button type="button" className="mealday-main" onClick={() => { if (!drag.consumeClick()) setEdit(d); }} aria-label={`${dayName(d)}, ${de.meals.lunch}: ${m ? (m.recipe?.name ?? m.text) : de.meals.nothing}`}>
                <span className="mday">{parseYmd(d).toLocaleDateString("de-DE", { weekday: "short" })}<small>{Number(d.slice(8))}.</small></span>
                {m?.recipe && <img className="mthumb" src={recipeImage(m.recipe.id)} alt="" loading="lazy" onError={hideImage} />}
                <span className="ctext">
                  <span className={"n" + (m ? "" : " soft")}>{m ? (m.recipe?.name ?? m.text) : de.meals.nothing}</span>
                  {cook && <small>{de.meals.cooks(cook.displayName)}</small>}
                </span>
              </button>
              {m?.recipe && (
                <Link className="iconbtn mealopen" to={`/essen/rezept/${m.recipe.slug}?portionen=${m.servings}&tag=${d}`} aria-label={`${de.meals.showRecipe}: ${m.recipe.name}`} title={de.meals.showRecipe}><Icon.Recipe className="ico" aria-hidden="true" /></Link>
              )}
            </li>
          );
        })}
      </ul>
      {(meals.data ?? []).length > 0 && <p className="mealhint">{de.meals.dragHint}</p>}
      {drag.state && (
        <>
          <div className={"mealdrop" + (drag.state.over === addDays(week, 7) ? " is-target" : "")} data-drop={addDays(week, 7)}>{de.meals.dropNextWeek} ›</div>
          <div className="mealghost" style={{ left: drag.state.x, top: drag.state.y }} aria-hidden="true">{byDate.get(drag.state.from) ? label(byDate.get(drag.state.from)!) : ""}</div>
        </>
      )}
      {undo && (
        <div className="mealundo" role="status">
          <span>{undo.text}</span>
          <button type="button" onClick={() => void move(undo.to, undo.from, true)}>{de.meals.undo}</button>
        </div>
      )}
      <div className="caltools" style={{ marginTop: 14 }}>
        <Button onClick={() => setShop(days)}>{de.meals.shopWeek}</Button>
        <Link to="/essen/rezepte" className="pill">{de.meals.recipes}</Link>
        <Link to="/essen/grundvorrat" className="pill">{de.meals.staples}</Link>
      </div>
      {edit && (
        <MealSheet
          date={edit}
          meal={byDate.get(edit) ?? null}
          members={members}
          onClose={() => setEdit(null)}
          onMove={async (to) => { const from = edit; setEdit(null); await move(from, to); }}
          onDone={async () => {
            await qc.invalidateQueries({ queryKey: ["meals"] });
            setEdit(null);
          }}
        />
      )}
      {shop && <ShopSheet dates={shop} onClose={() => setShop(null)} />}
    </div>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={dir === "left" ? "m14.5 6-6 6 6 6" : "m9.5 6 6 6-6 6"} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Dragging a planned day onto another: a long press on touch screens (so scrolling stays free), a short pull with the mouse.
 * Days and the drop field carry `data-drop`; the day under the finger is found from the point.
 */
function useDayDrag(onDrop: (from: string, to: string) => void) {
  const [state, setState] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const live = useRef(state);
  live.current = state;
  const swallow = useRef(false);
  const overAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-drop]") as HTMLElement | null)?.dataset.drop ?? null;

  const active = state !== null;
  useEffect(() => {
    if (!active) return;
    // While a meal is lifted the page does not scroll under the finger.
    const stop = (e: TouchEvent) => e.preventDefault();
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, [active]);

  const handlers = (from: string) => ({
    onContextMenu: (e: React.MouseEvent) => { if (live.current) e.preventDefault(); },
    onPointerDown: (e: React.PointerEvent<HTMLLIElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("a")) return;
      const x0 = e.clientX;
      const y0 = e.clientY;
      const touch = e.pointerType !== "mouse";
      let timer: ReturnType<typeof setTimeout> | undefined;
      const lift = (x: number, y: number) => {
        clearTimeout(timer);
        setState({ from, x, y, over: from });
        navigator.vibrate?.(15);
      };
      if (touch) timer = setTimeout(() => lift(x0, y0), 380);
      const moveH = (ev: PointerEvent) => {
        if (!live.current) {
          const far = Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8;
          if (far && touch) return end();
          if (far) lift(ev.clientX, ev.clientY);
          return;
        }
        setState({ ...live.current, x: ev.clientX, y: ev.clientY, over: overAt(ev.clientX, ev.clientY) });
      };
      const upH = (ev: PointerEvent) => {
        const cur = live.current;
        if (cur) {
          // The click that follows ends here; later taps open days again.
          swallow.current = true;
          setTimeout(() => { swallow.current = false; }, 400);
          const to = overAt(ev.clientX, ev.clientY);
          if (to && to !== cur.from) onDrop(cur.from, to);
        }
        end();
      };
      const end = () => {
        clearTimeout(timer);
        setState(null);
        window.removeEventListener("pointermove", moveH);
        window.removeEventListener("pointerup", upH);
        window.removeEventListener("pointercancel", end);
      };
      window.addEventListener("pointermove", moveH);
      window.addEventListener("pointerup", upH);
      window.addEventListener("pointercancel", end);
    },
  });
  // The click that ends a drag does not open the day.
  const consumeClick = () => {
    const was = swallow.current;
    swallow.current = false;
    return was;
  };
  return { state, handlers, consumeClick };
}

/** Where a planned meal can go from the sheet: tomorrow first (left-overs), the other days of its week, or the next week. */
function MoveChoices({ date, onMove }: { date: string; onMove: (to: string) => void }) {
  const [later, setLater] = useState(false);
  const start = weekStart(date);
  const tomorrow = addDays(date, 1);
  const short = (d: string) => parseYmd(d).toLocaleDateString("de-DE", { weekday: "short", day: "numeric" }).replace(/\.$/, "") + ".";
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d !== date && d !== tomorrow);
  const next = Array.from({ length: 7 }, (_, i) => addDays(start, 7 + i)).filter((d) => d !== tomorrow);
  return (
    <fieldset className="field plain">
      <legend className="legend">{de.meals.moveTo}</legend>
      <div className="catchips">
        <button type="button" className="catchip" aria-pressed="true" onClick={() => onMove(tomorrow)}>{de.meals.tomorrow}</button>
        {week.map((d) => <button key={d} type="button" className="catchip" onClick={() => onMove(d)}>{short(d)}</button>)}
        {!later && <button type="button" className="catchip" onClick={() => setLater(true)}>{de.meals.nextWeek}</button>}
        {later && next.map((d) => <button key={d} type="button" className="catchip" onClick={() => onMove(d)}>{short(d)}</button>)}
      </div>
      <small>{de.meals.moveHint}</small>
    </fieldset>
  );
}

function MealSheet({ date, meal, members, onClose, onDone, onMove }: { date: string; meal: Meal | null; members: MemberDto[]; onClose: () => void; onDone: () => Promise<void>; onMove: (to: string) => void }) {
  const ids = useId();
  const [mode, setMode] = useState<"recipe" | "text">(meal && !meal.recipe ? "text" : "recipe");
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [recipe, setRecipe] = useState<RecipeRef | null>(meal?.recipe ?? null);
  const [text, setText] = useState(meal?.text ?? "");
  const [cookId, setCookId] = useState<string | null>(meal?.cookId ?? null);
  const [servings, setServings] = useState(meal?.servings ?? 4);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const search = useRecipeSearch(debounced, true);
  const mealieDown = search.error ? errorText(search.error, de.meals.errors) : null;
  // With Mealie away a planned recipe stays as it is; only days without one switch to free text.
  const showText = mode === "text" || (!!mealieDown && !recipe);
  const keepRecipe = !!mealieDown && !!recipe && mode !== "text";

  const [servingsTouched, setServingsTouched] = useState(false);
  const save = async (picked?: { recipe: RecipeRef; servings: number }) => {
    setError(null);
    const useRecipe = picked?.recipe ?? (!showText && recipe);
    const n = picked?.servings ?? servings;
    if (!useRecipe && !text.trim()) return setError(de.errors.invalidInput);
    try {
      await api(`/api/meals/${date}`, { method: "PUT", body: useRecipe ? { recipe: useRecipe, text: null, cookId, servings: n } : { text: text.trim(), recipe: null, cookId, servings: n } });
      await onDone();
    } catch {
      setError(de.errors.generic);
    }
  };

  return (
    <Dialog open title={de.meals.plan(dayName(date))} onClose={onClose}>
      <div className="form todoform">
        {/* At the top: the recipe list below can be long, and this is what people come to change. */}
        {meal && <Button type="button" variant="danger" onClick={async () => { await api(`/api/meals/${date}`, { method: "DELETE" }); await onDone(); }}>{de.meals.remove}</Button>}
        {meal && <MoveChoices date={date} onMove={onMove} />}
        <nav className="seg" aria-label={de.meals.lunch}>
          {(["recipe", "text"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={(m === "text") === showText} onClick={() => setMode(m)}>{de.meals.modes[m]}</button>
          ))}
        </nav>
        {/* Who cooks and how many first: the recipe list below can be long. */}
        <div className="row2">
          <div className="field">
            <label htmlFor={ids + "c"}>{de.meals.cook}</label>
            <select id={ids + "c"} value={cookId ?? ""} onChange={(e) => setCookId(e.target.value || null)}>
              <option value="">{de.meals.nobody}</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          </div>
          <Servings value={servings} onChange={(n) => { setServings(n); setServingsTouched(true); }} />
        </div>
        {mealieDown && <Notice>{mealieDown}</Notice>}
        {keepRecipe && <p className="keptrecipe">{recipe!.name}</p>}
        {!showText && !keepRecipe && (
          <>
            <div className="field">
              <label htmlFor={ids + "q"}>{de.meals.search}</label>
              <input id={ids + "q"} type="search" value={q} autoComplete="off" enterKeyHint="search" onChange={(e) => setQ(e.target.value)} />
            </div>
            <ul className="recipes" aria-label={de.meals.results}>
              {(search.data ?? []).map((r) => (
                <li key={r.id}>
                  <button type="button" className={"recipe" + (recipe?.id === r.id ? " on" : "")} aria-pressed={recipe?.id === r.id} onClick={() => {
                    // A tap plans the recipe right away; the list can be long and Save sits below it.
                    const picked = { id: r.id, slug: r.slug, name: r.name };
                    const n = servingsTouched || meal?.recipe?.id === r.id ? servings : r.servings;
                    setRecipe(picked);
                    setServings(n);
                    void save({ recipe: picked, servings: n });
                  }}>
                    {r.hasImage ? <img src={recipeImage(r.id)} alt="" loading="lazy" onError={hideImage} /> : <span className="noimg" aria-hidden="true"><Icon.Essensplan className="ico" /></span>}
                    <span>{r.name}</span>
                  </button>
                </li>
              ))}
              {search.data && search.data.length === 0 && <li className="empty">{de.meals.searchEmpty}</li>}
            </ul>
          </>
        )}
        {showText && (
          <div className="field">
            <label htmlFor={ids + "t"}>{de.meals.text}</label>
            <input id={ids + "t"} value={text} maxLength={120} autoComplete="off" onChange={(e) => setText(e.target.value)} />
            <small>{de.meals.textHint}</small>
          </div>
        )}
        {error && <Notice>{error}</Notice>}
        <div className="actions">
          <Button type="button" variant="ghost" onClick={onClose}>{de.members.cancel}</Button>
          <Button type="button" onClick={() => void save()}>{de.members.save}</Button>
        </div>
      </div>
    </Dialog>
  );
}

export function Servings({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="field">
      <span className="legend" id="servings-l">{de.meals.servings}</span>
      <div className="stepper" role="group" aria-labelledby="servings-l">
        <button type="button" className="iconbtn" aria-label={de.meals.fewer} disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}>−</button>
        <output aria-live="polite">{value}</output>
        <button type="button" className="iconbtn" aria-label={de.meals.more} disabled={value >= 50} onClick={() => onChange(Math.min(50, value + 1))}>+</button>
      </div>
    </div>
  );
}

/** One line of the shopping sheet: the same food in two units is two lines. */
const keyOf = (prefix: string, l: { food: string; quantity: string }) => `${prefix}${l.food}|${l.quantity}`;

/** Ingredients for the chosen days: what is needed ticked, the pantry asked about. */
export function ShopSheet({ dates, servings, recipe, onClose }: { dates: string[]; servings?: number; recipe?: { slug: string; servings: number }; onClose: () => void }) {
  const [preview, setPreview] = useState<ShopPreview | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ n: number; list: string; id: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // A recipe from the recipe book shops on its own; planned days shop as planned.
    const body = recipe ? { recipe } : servings ? { dates, servings } : { dates };
    api<ShopPreview>("/api/meals/shopping/preview", { method: "POST", body })
      .then((p) => {
        setPreview(p);
        setPicked(new Set(p.special.map((l) => keyOf("s:", l))));
      })
      .catch((e) => setError(errorText(e, de.meals.errors)));
  }, [dates, servings, recipe?.slug, recipe?.servings]);

  const lines = preview ? [...preview.special.map((l) => [keyOf("s:", l), l] as const), ...preview.pantry.map((l) => [keyOf("p:", l), l] as const)].filter(([k]) => picked.has(k)).map(([, l]) => ({ food: l.food, quantity: l.quantity })) : [];
  const commit = async () => {
    setBusy(true);
    try {
      const r = await api<{ added: number; listName: string; listId: string }>("/api/meals/shopping/commit", { method: "POST", body: { lines } });
      setDone({ n: r.added, list: r.listName, id: r.listId });
    } catch (e) {
      setError(errorText(e, de.meals.errors));
    } finally {
      setBusy(false);
    }
  };
  const toggle = (k: string) => {
    const next = new Set(picked);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setPicked(next);
  };
  const group = (title: string, hint: string | null, prefix: string, list: ShopPreview["special"]) =>
    list.length > 0 && (
      <fieldset className="field plain">
        <legend className="legend">{title}</legend>
        {hint && <small>{hint}</small>}
        <div className="opts">
          {list.map((l) => (
            <label key={keyOf(prefix, l)} className="person shopline">
              <input type="checkbox" checked={picked.has(keyOf(prefix, l))} onChange={() => toggle(keyOf(prefix, l))} />
              <span className="n">{l.food}</span>
              {l.display && <span className="q">{l.display}</span>}
            </label>
          ))}
        </div>
      </fieldset>
    );

  return (
    <Dialog open title={de.meals.shopTitle} onClose={onClose}>
      <div className="form todoform">
        {error && <Notice>{error}</Notice>}
        {done ? (
          <>
            <Notice kind="ok">{de.meals.done(done.n, done.list)}</Notice>
            <div className="actions">
              <Link className="btn btn-ghost btnlink" to={`/einkauf?liste=${done.id}`}>{de.meals.toList}</Link>
              <Button type="button" onClick={onClose}>{de.meals.finished}</Button>
            </div>
          </>
        ) : (
          preview && (
            <>
              {preview.missing.length > 0 && <Notice>{de.meals.missing(preview.missing.join(", "))}</Notice>}
              {preview.special.length + preview.pantry.length === 0 && <p className="empty">{de.meals.nothingToBuy}</p>}
              {group(de.meals.special, null, "s:", preview.special)}
              {group(de.meals.pantry, de.meals.pantryHint, "p:", preview.pantry)}
              <div className="actions">
                <Button type="button" variant="ghost" onClick={onClose}>{de.members.cancel}</Button>
                <Button type="button" disabled={busy || lines.length === 0} onClick={commit}>{de.meals.putOn(lines.length, preview.listName)}</Button>
              </div>
            </>
          )
        )}
      </div>
    </Dialog>
  );
}

