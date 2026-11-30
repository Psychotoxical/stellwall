import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAiReader } from "../src/calendar/openai.ts";

function keyFile(text: string) {
  const dir = mkdtempSync(join(tmpdir(), "sw-openai-"));
  const f = join(dir, "openai.key");
  writeFileSync(f, text);
  return f;
}

describe("openAiReader", () => {
  it("without a key file or with an empty one there is no reader", async () => {
    expect(await openAiReader(null, "m")).toBeNull();
    expect(await openAiReader(keyFile("  \n"), "m")).toBeNull();
  });

  it("sends the picture with a strict schema and reads the days from the answer", async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      const days = [{ day: 1, start: "13:00", end: "16:00", code: null }];
      return new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ days }) }] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const read = (await openAiReader(keyFile("sk-test\n"), "vision-model", fake))!;
    const days = await read({ data: Buffer.from([1, 2, 3]), type: "image/jpeg" }, "2026-12", 31);
    expect(days).toEqual([{ day: 1, start: "13:00", end: "16:00", code: null }]);
    expect(sent!.url).toBe("https://api.openai.com/v1/responses");
    expect((sent!.init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    const body = JSON.parse(String(sent!.init.body));
    expect(body.model).toBe("vision-model");
    expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(body.input[0].content[1]).toMatchObject({ type: "input_image", image_url: "data:image/jpeg;base64,AQID" });
    expect(body.input[0].content[0].text).toContain("Dezember 2026");
  });

  it("a refused request is an error", async () => {
    const fake = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    const read = (await openAiReader(keyFile("sk-test"), "m", fake))!;
    await expect(read({ data: Buffer.from([1]), type: "image/png" }, "2026-12", 31)).rejects.toThrow("401");
  });
});
