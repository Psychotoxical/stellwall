import { readFile } from "node:fs/promises";
import type { ReadDay, ShiftReader } from "./shifts.ts";

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** The answer the model must give: one entry per day that has something. */
const SCHEMA = {
  type: "object",
  properties: {
    days: {
      type: "array",
      items: {
        type: "object",
        properties: {
          day: { type: "integer", description: "Day of the month, from the header row above the cell" },
          start: { type: ["string", "null"], description: "Start time HH:MM, the first line of the cell" },
          end: { type: ["string", "null"], description: "End time HH:MM, the second line of the cell" },
          code: { type: ["string", "null"], description: "Printed letters instead of times, e.g. u, fa, rt, hq, sb" },
        },
        required: ["day", "start", "end", "code"],
        additionalProperties: false,
      },
    },
  },
  required: ["days"],
  additionalProperties: false,
} as const;

function prompt(month: string, days: number) {
  const [y, m] = month.split("-");
  return [
    `This picture is cut from a printed monthly duty plan for ${MONTHS[Number(m) - 1]} ${y}: the top band is the header with the days of the month (1 to ${days}),`,
    "the band below is one person's row. At the left both bands may start with column titles and the person's name: skip those. Each column is one day. A cell holds either a start time, an end time and the hours worked below them,",
    "or a short printed code in letters, or nothing. For every day that has something, give the day number from the header, start and end",
    "(24-hour HH:MM) or the code. A night shift ends the next morning, so its end is earlier than its start: give it once, for the day it starts. Ignore the hours line and anything handwritten. Leave out empty days. Do not guess: if a cell cannot be read, leave it out.",
  ].join(" ");
}

/** Reads a duty plan row with an OpenAI vision model (Responses API, strict JSON). Without a key file there is no reader. */
export async function openAiReader(keyFile: string | null, model: string, fetcher: typeof fetch = fetch): Promise<ShiftReader | null> {
  if (!keyFile) return null;
  const key = (await readFile(keyFile, "utf8").catch(() => "")).trim();
  if (!key) return null;
  return async (image, month, days) => {
    const res = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        model,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt(month, days) },
              { type: "input_image", image_url: `data:${image.type};base64,${image.data.toString("base64")}`, detail: "high" },
            ],
          },
        ],
        text: { format: { type: "json_schema", name: "duty_plan_row", schema: SCHEMA, strict: true } },
      }),
    });
    if (!res.ok) throw new Error(`OpenAI answered ${res.status}`);
    const body = (await res.json()) as { output?: { type: string; content?: { type: string; text?: string }[] }[] };
    const text = body.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text;
    if (!text) throw new Error("OpenAI gave no text");
    return (JSON.parse(text) as { days: ReadDay[] }).days;
  };
}
