import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const br = promisify(brotliCompress);
const gz = promisify(gzip);
/** Text only: pictures and fonts are compressed already. */
const TEXT = /\.(js|css|html|svg|json|webmanifest)$/;

/**
 * Puts a .br and a .gz copy next to each text file below the folder, at the highest level. A copy that would
 * not be smaller is left out; the server then sends the next best one.
 */
export async function precompress(
  dir: string,
): Promise<{ file: string; plain: number; br: number; gz: number }[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && TEXT.test(e.name)).map((e) => join(e.parentPath, e.name));
  return Promise.all(
    files.map(async (file) => {
      const data = await readFile(file);
      const [b, g] = await Promise.all([
        br(data, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
            [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
          },
        }),
        gz(data, { level: constants.Z_BEST_COMPRESSION }),
      ]);
      if (b.length < data.length) await writeFile(`${file}.br`, b);
      if (g.length < data.length) await writeFile(`${file}.gz`, g);
      return { file, plain: data.length, br: b.length, gz: g.length };
    }),
  );
}

if (import.meta.main) {
  const done = await precompress(fileURLToPath(new URL("../dist", import.meta.url)));
  const kb = (key: "plain" | "br" | "gz") => (done.reduce((n, f) => n + f[key], 0) / 1024).toFixed(0);
  console.log(
    `precompressed ${done.length} files: ${kb("plain")} KB, brotli ${kb("br")} KB, gzip ${kb("gz")} KB`,
  );
}
