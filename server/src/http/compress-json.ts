import type { FastifyInstance } from "fastify";
import compress from "@fastify/compress";
import { constants } from "node:zlib";

/**
 * Answers that can hold a secret: sessions, settings, push keys, voucher codes. The size of a compressed
 * answer can give away parts of a secret next to text chosen by someone else (BREACH). These answers are
 * small, so leaving them out costs nothing.
 */
const SECRET = /^\/api\/(auth|setup|me|settings|push|challenge)(\/|$)/;

/**
 * Compresses JSON answers from 1 KB on, with brotli or else gzip. Pictures, documents and the Android app
 * are compressed already and stay as they are; the files of the web app are packed when it is built.
 * Only covers routes added after this call.
 */
export async function compressJson(app: FastifyInstance) {
  // Runs before the plugin's own hook, which reads the route option.
  app.addHook("onRoute", (route) => {
    if (SECRET.test(route.url)) route.compress = false;
  });
  await app.register(compress, {
    // Requests stay as they were: nothing is unpacked, so a small request cannot grow into a huge one.
    globalDecompression: false,
    encodings: ["br", "gzip"],
    customTypes: /^application\/json(;|$)/,
    threshold: 1024,
    brotliOptions: { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } },
  });
}
