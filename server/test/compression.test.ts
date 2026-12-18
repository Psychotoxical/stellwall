import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createTestApp, testConfig } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";
import { H } from "./auth-helpers.ts";

const BROWSER = "gzip, deflate, br, zstd";
const JS = "/assets/index-BJfxzpci.js";
const LONG_CACHE = "public, max-age=31536000, immutable";
const ASK = "public, max-age=0";

const html = `<!doctype html><title>Stellwall</title>${"<p>row</p>".repeat(200)}`;
const script = "console.log('wall');\n".repeat(300);
const png = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 7) % 256));

/** A web folder as the build leaves it: text files with their .br and .gz next to them, pictures without. */
function webFolder() {
  const dir = mkdtempSync(join(tmpdir(), "sw-web-"));
  mkdirSync(join(dir, "assets"));
  mkdirSync(join(dir, "icons"));
  const packed = {
    "index.html": html,
    "sw.js": script,
    "manifest.webmanifest": JSON.stringify({ name: "wall".repeat(50) }),
    [JS.slice(1)]: script,
  };
  for (const [name, text] of Object.entries(packed)) {
    writeFileSync(join(dir, name), text);
    writeFileSync(join(dir, `${name}.br`), brotliCompressSync(text));
    writeFileSync(join(dir, `${name}.gz`), gzipSync(text));
  }
  writeFileSync(join(dir, "icons/icon-192.png"), png);
  writeFileSync(join(dir, "assets/font-CwUGEJF7.woff2"), png);
  return dir;
}

describe("compressed delivery", () => {
  let app: FastifyInstance;
  let cookie: string;
  let listId: string;
  const get = (url: string, encoding?: string) =>
    app.inject({
      method: "GET",
      url,
      headers: { ...(encoding ? { "accept-encoding": encoding } : {}), cookie },
    });

  beforeAll(async () => {
    ({ app } = await createTestApp({ config: { ...testConfig, webDir: webFolder() } }));
    cookie = (await setupFamily(app)).alex.cookie;
    const alex = as(app, cookie);
    listId = (await alex.get("/api/lists")).json()[0].id;
    for (let i = 0; i < 12; i++)
      expect((await alex.post(`/api/lists/${listId}/items`, { name: `Item ${i}` })).statusCode).toBeLessThan(
        300,
      );
  });
  afterAll(() => app.close());

  describe("files of the web app", () => {
    it("sends brotli to a browser that takes it, although gzip comes first in its header", async () => {
      const res = await get(JS, BROWSER);
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-encoding"]).toBe("br");
      expect(res.headers["content-type"]).toMatch(/javascript/);
      expect(res.headers.vary).toMatch(/accept-encoding/i);
      expect(brotliDecompressSync(res.rawPayload).toString()).toBe(script);
    });

    it("sends gzip to a client without brotli", async () => {
      const res = await get(JS, "gzip");
      expect(res.headers["content-encoding"]).toBe("gzip");
      expect(res.headers.vary).toMatch(/accept-encoding/i);
      expect(gunzipSync(res.rawPayload).toString()).toBe(script);
    });

    it.each([undefined, "identity", "br;q=0, gzip;q=0"])(
      "sends the plain file for Accept-Encoding %s",
      async (encoding) => {
        const res = await get(JS, encoding);
        expect(res.headers["content-encoding"]).toBeUndefined();
        expect(res.headers.vary).toMatch(/accept-encoding/i);
        expect(res.body).toBe(script);
      },
    );

    it.each(["/", "/mitglieder", "/assets/index-AAAAAAAA.js"])(
      "answers %s with the compressed index.html, asked for again each time",
      async (url) => {
        const res = await get(url, BROWSER);
        expect(res.statusCode).toBe(200);
        expect(res.headers["content-type"]).toMatch(/text\/html/);
        expect(res.headers["content-encoding"]).toBe("br");
        expect(res.headers["cache-control"]).toBe(ASK);
        expect(brotliDecompressSync(res.rawPayload).toString()).toBe(html);
      },
    );

    it.each(["/icons/icon-192.png", "/assets/font-CwUGEJF7.woff2"])("leaves %s as it is", async (url) => {
      const res = await get(url, BROWSER);
      expect(res.headers["content-encoding"]).toBeUndefined();
      expect(res.rawPayload.equals(png)).toBe(true);
    });

    it("does not offer the packed copies under their own address", async () => {
      expect((await get(`${JS}.br`)).headers["content-type"]).toMatch(/text\/html/);
    });

    it.each([
      [JS, BROWSER, LONG_CACHE],
      [JS, "gzip", LONG_CACHE],
      [JS, undefined, LONG_CACHE],
      ["/assets/font-CwUGEJF7.woff2", BROWSER, LONG_CACHE],
      ["/index.html", BROWSER, ASK],
      ["/sw.js", BROWSER, ASK],
      ["/manifest.webmanifest", BROWSER, ASK],
      ["/icons/icon-192.png", BROWSER, ASK],
    ])("caches %s (%s) as %s", async (url, encoding, expected) => {
      expect((await get(url, encoding)).headers["cache-control"]).toBe(expected);
    });

    it("answers 304 when the compressed file has not changed", async () => {
      const first = await get("/sw.js", BROWSER);
      const again = await app.inject({
        method: "GET",
        url: "/sw.js",
        headers: { "accept-encoding": BROWSER, "if-none-match": String(first.headers.etag) },
      });
      expect(again.statusCode).toBe(304);
      expect(again.rawPayload.length).toBe(0);
    });
  });

  describe("API answers", () => {
    const items = () => `/api/lists/${listId}/items`;

    it("compresses a larger answer with brotli or gzip and keeps its content", async () => {
      const plain = await get(items());
      expect(plain.headers["content-encoding"]).toBeUndefined();
      expect(plain.rawPayload.length).toBeGreaterThan(1024);

      const br = await get(items(), BROWSER);
      expect(br.headers["content-encoding"]).toBe("br");
      expect(br.headers.vary).toMatch(/accept-encoding/i);
      expect(br.rawPayload.length).toBeLessThan(plain.rawPayload.length / 2);
      expect(brotliDecompressSync(br.rawPayload).toString()).toBe(plain.body);

      const gz = await get(items(), "gzip");
      expect(gz.headers["content-encoding"]).toBe("gzip");
      expect(gunzipSync(gz.rawPayload).toString()).toBe(plain.body);
    });

    it("leaves small answers alone", async () => {
      const res = await get("/api/health", BROWSER);
      expect(res.headers["content-encoding"]).toBeUndefined();
      expect(res.json()).toEqual({ ok: true });
    });

    it("never compresses answers about signing in, sessions, keys and voucher codes", async () => {
      // Enough sessions to pass the size from which other answers are compressed.
      for (let i = 0; i < 12; i++)
        await app.inject({
          method: "POST",
          url: "/api/auth/login",
          headers: H,
          payload: { username: "alex", password: "correct-horse-1" },
        });
      const res = await get("/api/me/sessions", BROWSER);
      expect(res.rawPayload.length).toBeGreaterThan(1024);
      expect(res.headers["content-encoding"]).toBeUndefined();
      expect(res.json().length).toBeGreaterThan(12);
    });

    it("does not unpack compressed requests", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/lists",
        headers: { ...H, cookie, "content-type": "application/json", "content-encoding": "gzip" },
        payload: gzipSync(JSON.stringify({ name: "Packed", visibility: { everyone: true, memberIds: [] } })),
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
