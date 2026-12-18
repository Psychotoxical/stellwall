// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { precompress } from "./precompress.ts";

describe("precompress", () => {
  it("packs text files in all folders and leaves pictures and fonts alone", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sw-dist-"));
    mkdirSync(join(dir, "assets"));
    const text = "body { color: red }\n".repeat(100);
    const packed = [
      "index.html",
      "sw.js",
      "manifest.webmanifest",
      "assets/index-vuYf1m51.css",
      "assets/icon.svg",
    ];
    const others = ["icon-192.png", "assets/font-CwUGEJF7.woff2", "assets/font-BRg5az2I.woff"];
    for (const f of [...packed, ...others]) writeFileSync(join(dir, f), text);

    const done = await precompress(dir);

    expect(done.length).toBe(packed.length);
    for (const f of packed) {
      expect(brotliDecompressSync(readFileSync(join(dir, `${f}.br`))).toString()).toBe(text);
      expect(gunzipSync(readFileSync(join(dir, `${f}.gz`))).toString()).toBe(text);
      expect(readFileSync(join(dir, f), "utf8")).toBe(text);
    }
    for (const f of others)
      for (const ext of [".br", ".gz"]) expect(existsSync(join(dir, f + ext))).toBe(false);
  });

  it("leaves out a copy that would be larger than the file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sw-dist-"));
    writeFileSync(join(dir, "tiny.js"), "a");
    await precompress(dir);
    expect(existsSync(join(dir, "tiny.js.br"))).toBe(false);
    expect(existsSync(join(dir, "tiny.js.gz"))).toBe(false);
  });
});
