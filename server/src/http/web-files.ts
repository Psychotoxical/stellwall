import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";

/** Built files carry a hash of their content in the name; a changed file gets a new name. */
const HASHED = /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.\w+(\.br|\.gz)?$/;

/**
 * The files of the web app. The build puts a .br and .gz copy next to each text file; the best one the client
 * accepts is sent. Hashed files are kept for a year, everything else is asked for again each time, so a new
 * version reaches every device.
 */
export async function webFiles(app: FastifyInstance, root: string) {
  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    index: false,
    preCompressed: true,
    globIgnore: ["**/*.br", "**/*.gz"],
    setHeaders: (reply, path) => {
      if (HASHED.test(path)) reply.header("cache-control", "public, max-age=31536000, immutable");
    },
  });
}
