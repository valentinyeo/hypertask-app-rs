import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  collectDailyRollup,
  formatDryRunSummary,
} from "@hypertask-analytics/core/collector/build-rollup";
import type { DailyRollupReaders } from "@hypertask-analytics/core/collector/build-rollup";
import {
  CollectorSourceError,
  HealthSnapshot,
  NeonSnapshot,
  PostHogSnapshot,
  StripeSnapshot,
} from "@hypertask-analytics/core/collector/sources";
import type {
  CollectorSourceType,
  HealthSnapshotReader,
  NeonSnapshotReader,
  PostHogSnapshotReader,
  StripeSnapshotReader,
} from "@hypertask-analytics/core/collector/sources";
import { Config, DateTime, Effect, FileSystem, Path, Schema } from "effect";

const RunnerConfig = Config.all({
  date: Config.String("ROLLUP_DATE").pipe(Config.withDefault("")),
  generatedAt: Config.String("ROLLUP_GENERATED_AT").pipe(
    Config.withDefault("")
  ),
  healthSnapshotPath: Config.String("ROLLUP_HEALTH_SNAPSHOT_PATH").pipe(
    Config.withDefault("")
  ),
  neonSnapshotPath: Config.String("ROLLUP_NEON_SNAPSHOT_PATH").pipe(
    Config.withDefault("")
  ),
  outputPath: Config.String("ROLLUP_OUTPUT_PATH").pipe(Config.withDefault("")),
  posthogSnapshotPath: Config.String("ROLLUP_POSTHOG_SNAPSHOT_PATH").pipe(
    Config.withDefault("")
  ),
  stripeSnapshotPath: Config.String("ROLLUP_STRIPE_SNAPSHOT_PATH").pipe(
    Config.withDefault("")
  ),
});

const readSnapshotText = Effect.fnUntraced(function* readSnapshotText(
  source: CollectorSourceType,
  filePath: string
) {
  if (filePath.trim() === "") {
    return yield* new CollectorSourceError({
      cause: "snapshot path is empty",
      detail: `The ${source} snapshot path is not configured. The rollup cannot read that source. Fix: set the ${source} snapshot path environment variable and rerun \`scripts/run-nightly-rollup.ts\`.`,
      source,
    });
  }

  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  return yield* fileSystem.readFileString(path.resolve(filePath)).pipe(
    Effect.mapError(
      (cause) =>
        new CollectorSourceError({
          cause,
          detail: `The ${source} snapshot file could not be read. The configured path is missing or unreadable. Fix: point the ${source} snapshot path environment variable at a readable JSON file and rerun \`scripts/run-nightly-rollup.ts\`.`,
          source,
        })
    )
  );
});

const stripeSnapshotJson = Schema.fromJsonString(StripeSnapshot);

const neonSnapshotJson = Schema.fromJsonString(NeonSnapshot);

const posthogSnapshotJson = Schema.fromJsonString(PostHogSnapshot);

const healthSnapshotJson = Schema.fromJsonString(HealthSnapshot);

const decodeSnapshotError = (
  source: CollectorSourceType,
  cause: Schema.SchemaError
) =>
  new CollectorSourceError({
    cause,
    detail: `The ${source} snapshot JSON could not be decoded. The file does not match the ${source} snapshot schema. Fix: regenerate the ${source} snapshot and rerun \`scripts/run-nightly-rollup.ts\`.`,
    source,
  });

const createStripeReader = (filePath: string): StripeSnapshotReader => ({
  read: Effect.fn("NightlyRollup.readStripeSnapshot")(
    function* readStripeSnapshot() {
      const text = yield* readSnapshotText("stripe", filePath);

      return yield* Schema.decodeUnknownEffect(stripeSnapshotJson)(text).pipe(
        Effect.mapError((cause) => decodeSnapshotError("stripe", cause))
      );
    },
    (effect) => effect.pipe(Effect.provide(NodeServices.layer))
  ),
});

const createNeonReader = (filePath: string): NeonSnapshotReader => ({
  read: Effect.fn("NightlyRollup.readNeonSnapshot")(
    function* readNeonSnapshot() {
      const text = yield* readSnapshotText("neon", filePath);

      return yield* Schema.decodeUnknownEffect(neonSnapshotJson)(text).pipe(
        Effect.mapError((cause) => decodeSnapshotError("neon", cause))
      );
    },
    (effect) => effect.pipe(Effect.provide(NodeServices.layer))
  ),
});

const createPostHogReader = (filePath: string): PostHogSnapshotReader => ({
  read: Effect.fn("NightlyRollup.readPostHogSnapshot")(
    function* readPostHogSnapshot() {
      const text = yield* readSnapshotText("posthog", filePath);

      return yield* Schema.decodeUnknownEffect(posthogSnapshotJson)(text).pipe(
        Effect.mapError((cause) => decodeSnapshotError("posthog", cause))
      );
    },
    (effect) => effect.pipe(Effect.provide(NodeServices.layer))
  ),
});

const createHealthReader = (filePath: string): HealthSnapshotReader => ({
  read: Effect.fn("NightlyRollup.readHealthSnapshot")(
    function* readHealthSnapshot() {
      const text = yield* readSnapshotText("health", filePath);

      return yield* Schema.decodeUnknownEffect(healthSnapshotJson)(text).pipe(
        Effect.mapError((cause) => decodeSnapshotError("health", cause))
      );
    },
    (effect) => effect.pipe(Effect.provide(NodeServices.layer))
  ),
});

const main = Effect.fn("NightlyRollup.main")(function* main() {
  const config = yield* RunnerConfig;
  const now = yield* DateTime.now;
  const dryRun = process.argv.includes("--dry-run");

  const generatedAt =
    config.generatedAt === "" ? DateTime.formatIso(now) : config.generatedAt;

  const date =
    config.date === "" ? DateTime.formatIsoDateUtc(now) : config.date;

  const readers: DailyRollupReaders = {
    health: createHealthReader(config.healthSnapshotPath),
    neon: createNeonReader(config.neonSnapshotPath),
    posthog: createPostHogReader(config.posthogSnapshotPath),
    stripe: createStripeReader(config.stripeSnapshotPath),
  };

  const payload = yield* collectDailyRollup({
    date,
    generatedAt,
    readers,
  });

  const summary = formatDryRunSummary(payload);

  if (!dryRun && config.outputPath.trim() !== "") {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fileSystem.writeFileString(
      path.resolve(config.outputPath),
      `${JSON.stringify(payload, null, 2)}\n`
    );
  }

  yield* Effect.logInfo(
    dryRun ? summary : `${summary}\noutputWritten: ${config.outputPath !== ""}`
  );
});

NodeRuntime.runMain(main().pipe(Effect.provide(NodeServices.layer)));
