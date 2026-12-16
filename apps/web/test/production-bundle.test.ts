// @effect-diagnostics nodeBuiltinImport:off -- This test runs the real Vite build and reads its output from disk.
import { spawnSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { expect, it } from "@effect/vitest";
import { Effect, Predicate, Schema } from "effect";

const webRoot = path.resolve(import.meta.dirname, "..");

const vite = path.join(webRoot, "node_modules/.bin/vite");

class BundleImportError extends Schema.TaggedError<
  BundleImportError,
  { readonly brand: unique symbol }
>()("BundleImportError", { cause: Schema.Defect() }) {}

const WorkerEntry = Schema.Struct({
  default: Schema.Struct({
    fetch: Schema.declare<(request: Request) => Promise<Response>>(
      (input): input is (request: Request) => Promise<Response> =>
        Predicate.isFunction(input)
    ),
  }),
});

const build = () => {
  const outDir = mkdtempSync(path.join(tmpdir(), "hypertask-web-"));

  const result = spawnSync(
    vite,
    ["build", "--sourcemap", "--outDir", outDir, "--logLevel", "error"],
    {
      cwd: webRoot,
      encoding: "utf-8",
      env: { ...process.env, NODE_ENV: "production" },
    }
  );

  if (result.status !== 0) {
    rmSync(outDir, { force: true, recursive: true });
    throw new Error(`Vite build failed: ${result.stderr}`);
  }

  const [serverEntry] = globSync("server/*.js", { cwd: outDir });

  if (serverEntry === undefined) {
    rmSync(outDir, { force: true, recursive: true });
    throw new Error("Vite build did not emit a server entry");
  }

  const html = readFileSync(path.join(outDir, "index.html"), "utf-8");

  const css = globSync("**/*.css", { cwd: outDir })
    .map((file) => readFileSync(path.join(outDir, file), "utf-8"))
    .join("\n");

  return {
    css,
    html,
    outDir,
    serverEntry: path.join(outDir, serverEntry),
  };
};

it.live(
  "builds the production Website bundle with the overview and health route",
  () =>
    Effect.scoped(
      Effect.gen(function* checkProductionBundle() {
        const output = yield* Effect.acquireRelease(
          Effect.sync(build),
          (built) =>
            Effect.sync(() => {
              rmSync(built.outDir, { force: true, recursive: true });
            })
        );

        expect(output.html).toMatch(/<h1[^>]*>Hypertask Analytics<\/h1>/u);
        expect(output.html).toContain(`<title>Hypertask Analytics</title>`);
        expect(output.html).toMatch(
          /<script type="module"[^>]+src="\/assets\//u
        );
        expect(output.css.replaceAll(/\s+/gu, "")).toContain(
          "--accent:#ff1493"
        );

        const worker = yield* Effect.tryPromise({
          catch: (cause) => new BundleImportError({ cause }),
          try: () => import(pathToFileURL(output.serverEntry).href),
        }).pipe(Effect.flatMap(Schema.decodeUnknownEffect(WorkerEntry)));

        const healthResponse = yield* Effect.promise(() =>
          worker.default.fetch(new Request("https://analytics.test/api/health"))
        );

        expect(healthResponse.status).toBe(200);
        expect(yield* Effect.promise(() => healthResponse.json())).toEqual({
          service: "hypertask-analytics",
          status: "ok",
        });

        const homeResponse = yield* Effect.promise(() =>
          worker.default.fetch(new Request("https://analytics.test/"))
        );

        expect(homeResponse.status).toBe(200);
        expect(yield* Effect.promise(() => homeResponse.text())).toContain(
          "Hypertask Analytics"
        );

        const missingResponse = yield* Effect.promise(() =>
          worker.default.fetch(new Request("https://analytics.test/missing"))
        );

        expect(missingResponse.status).toBe(404);
      })
    )
);
