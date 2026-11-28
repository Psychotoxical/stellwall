import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api.ts";
import { monthName, useChallenge } from "../challenge-api.ts";
import { useMembers } from "../shopping-api.ts";
import { Button, Notice, PersonChip, TextField } from "../components/ui.tsx";
import { de } from "../text/de.ts";
import { Header } from "./Home.tsx";

/** For admins: set up the challenge, its prize and who plays; change or end it. */
export function ChallengeSettings() {
  const qc = useQueryClient();
  const data = useChallenge().data;
  const members = useMembers().data ?? [];
  const c = data?.current ?? null;
  const [prize, setPrize] = useState("");
  const [code, setCode] = useState("");
  const [link, setLink] = useState("");
  const [players, setPlayers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Filled once from the server, so nothing typed in the meantime is lost.
  const filled = useRef(false);
  useEffect(() => {
    if (!data || filled.current) return;
    filled.current = true;
    if (!c) return;
    setPrize(c.prize);
    setCode(c.code ?? "");
    setLink(c.link ?? "");
    setPlayers(c.players.map((p) => p.id));
  }, [data, c]);

  const badLink = link.trim() !== "" && !link.trim().startsWith("https://");
  const ready = prize.trim() !== "" && players.length > 0 && !badLink;
  const save = async () => {
    setError(null);
    setSaved(false);
    const body = { prize: prize.trim(), code: code.trim() || null, link: link.trim() || null, players };
    try {
      if (c) await api(`/api/challenge/${c.id}`, { method: "PATCH", body });
      else await api("/api/challenge", { method: "POST", body });
      await qc.invalidateQueries({ queryKey: ["challenge"] });
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? de.challenge.alreadyRunning : de.errors.generic);
    }
  };
  const end = async () => {
    if (!c) return;
    await api(`/api/challenge/${c.id}`, { method: "DELETE" }).catch(() => setError(de.errors.generic));
    await qc.invalidateQueries({ queryKey: ["challenge"] });
  };

  return (
    <div className="shop" style={{ maxWidth: 640 }}>
      <Header sub={de.nav.mehr} title={de.challenge.page} />
      <p className="lead">{c ? de.challenge.editLead(monthName(c.month)) : de.challenge.newLead}</p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <TextField label={de.challenge.prizeLabel} hint={de.challenge.prizeHint} value={prize} maxLength={80} onChange={(e) => setPrize(e.target.value)} />
        <TextField label={de.challenge.codeLabel} value={code} maxLength={200} onChange={(e) => setCode(e.target.value)} />
        <TextField label={de.challenge.linkLabel} hint={de.challenge.linkHint} error={badLink ? de.challenge.badLink : undefined} value={link} inputMode="url" onChange={(e) => setLink(e.target.value)} />
        <fieldset className="field plain">
          <legend className="legend">{de.challenge.players}</legend>
          <div className="people">
            {members.map((m) => (
              <label key={m.id} className="person">
                <input type="checkbox" checked={players.includes(m.id)} onChange={() => setPlayers((p) => (p.includes(m.id) ? p.filter((x) => x !== m.id) : [...p, m.id]))} />
                <PersonChip name={m.displayName} color={m.color} />
                {m.displayName}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <Notice>{error}</Notice>}
        {saved && <Notice kind="ok">{de.challenge.saved}</Notice>}
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <Button type="submit" disabled={!ready}>{c ? de.members.save : de.challenge.create}</Button>
          {c && <Button type="button" variant="danger" onClick={() => void end()}>{de.challenge.end}</Button>}
        </div>
      </form>
    </div>
  );
}
