import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api.ts";
import { monthName, useChallenge, type ChallengeDto, type ChallengeWon } from "../challenge-api.ts";
import { useMembers } from "../shopping-api.ts";
import { useMe } from "../session.ts";
import { Button } from "../components/ui.tsx";
import { de } from "../text/de.ts";

/** The coloured box on the start page: a prize to win, the standings, or what one has won. */
export function ChallengeBox() {
  const data = useChallenge().data;
  const members = useMembers().data ?? [];
  const me = useMe().data!;
  if (!data) return null;
  const name = (id: string) => members.find((m) => m.id === id)?.displayName ?? "?";
  const c = data.current;
  return (
    <>
      {data.won.map((w) => <WonCard key={w.id} w={w} />)}
      {c && (
        <section className="challenge" aria-label={de.challenge.page}>
          <h2>{c.running ? de.challenge.running(monthName(c.month)) : de.challenge.announced(monthName(c.month))}</h2>
          <p>{de.challenge.lead}</p>
          <p className="prize">{c.prize}</p>
          {c.running ? (
            <ol className="standings">
              {c.players.map((p) => (
                <li key={p.id} className={p.id === me.id ? "me" : undefined}>
                  <span>{name(p.id)}</span>
                  <b>{de.challenge.points(p.points)}</b>
                </li>
              ))}
            </ol>
          ) : (
            <p className="small">{de.challenge.startsOn(monthName(c.month))}</p>
          )}
        </section>
      )}
      {!c && data.last && !data.won.some((w) => w.id === data.last!.id) && <LastWinner last={data.last} name={name} />}
    </>
  );
}

function LastWinner({ last, name }: { last: NonNullable<ChallengeDto["last"]>; name: (id: string) => string }) {
  return <p className="challenge-last">{de.challenge.lastWinner(last.winners.map(name).join(" und "), monthName(last.month), last.prize)}</p>;
}

function WonCard({ w }: { w: ChallengeWon }) {
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(w.code ?? "").catch(() => {});
    setCopied(true);
  };
  const redeemed = async () => {
    qc.setQueryData<ChallengeDto>(["challenge"], (old) => old && { ...old, won: old.won.filter((x) => x.id !== w.id) });
    await api(`/api/challenge/${w.id}/redeemed`, { method: "POST" }).catch(() => {});
    await qc.invalidateQueries({ queryKey: ["challenge"] });
  };
  return (
    <section className="challenge won" aria-label={de.challenge.won}>
      <h2>{de.challenge.won}</h2>
      <p>{de.challenge.wonLead(monthName(w.month))}</p>
      <p className="prize">{w.prize}</p>
      {w.code && (
        <div className="code">
          <code aria-label={de.challenge.code}>{w.code}</code>
          <Button type="button" variant="ghost" className="btn-small" onClick={() => void copy()}>{copied ? de.challenge.copied : de.challenge.copy}</Button>
        </div>
      )}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        {w.link && <a className="btn btn-primary" href={w.link} target="_blank" rel="noreferrer">{de.challenge.redeem}</a>}
        <Button type="button" variant="ghost" onClick={() => void redeemed()}>{de.challenge.redeemed}</Button>
      </div>
    </section>
  );
}
