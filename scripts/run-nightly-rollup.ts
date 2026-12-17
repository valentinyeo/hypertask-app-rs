import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  collectDailyRollup,
  formatDryRunSummary,
} from "@hypertask-analytics/core/collector/build-rollup";
import type { DailyRollupReaders } from "@hypertask-analytics/core/collector/build-rollup";
import {
  posthogLiveReader,
  publishDailyRollup,
  stripeLiveReader,
} from "@hypertask-analytics/core/collector/live-readers";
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
import {
  Config,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
} from "effect";
import { FetchHttpClient } from "effect/http";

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
  posthogApiHost: Config.String("POSTHOG_API_HOST").pipe(
    Config.withDefault("https://eu.posthog.com")
  ),
  posthogApiKey: Config.String("POSTHOG_API_KEY").pipe(Config.withDefault("")),
  posthogProjectId: Config.String("POSTHOG_PROJECT_ID").pipe(
    Config.withDefault("236160")
  ),
  posthogSnapshotPath: Config.String("ROLLUP_POSTHOG_SNAPSHOT_PATH").pipe(
    Config.withDefault("")
  ),
  publisherClientId: Config.String("ROLLUP_PUBLISHER_CLIENT_ID").pipe(
    Config.withDefault("")
  ),
  publisherToken: Config.String("ROLLUP_PUBLISHER_TOKEN").pipe(
    Config.withDefault("")
  ),
  rollupCfAccessClientId: Config.String("ROLLUP_CF_ACCESS_CLIENT_ID").pipe(
    Config.withDefault("")
  ),
  rollupCfAccessClientSecret: Config.String(
    "ROLLUP_CF_ACCESS_CLIENT_SECRET"
  ).pipe(Config.withDefault("")),
  stripeKey: Config.String("STRIPE_KEY").pipe(Config.withDefault("")),
  stripeSnapshotPath: Config.String("ROLLUP_STRIPE_SNAPSHOT_PATH").pipe(
    Config.withDefault("")
  ),
  targetUrl: Config.String("ROLLUP_TARGET_URL").pipe(Config.withDefault("")),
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

interface StripeReaderConfig {
  readonly stripeKey: string;
  readonly stripeSnapshotPath: string;
}

interface PostHogReaderConfig {
  readonly posthogApiHost: string;
  readonly posthogApiKey: string;
  readonly posthogProjectId: string;
  readonly posthogSnapshotPath: string;
}

const createStripeSourceReader = (
  config: StripeReaderConfig
): StripeSnapshotReader => {
  if (config.stripeSnapshotPath.trim() !== "") {
    return createStripeReader(config.stripeSnapshotPath);
  }

  if (config.stripeKey.trim() !== "") {
    return stripeLiveReader({ apiKey: config.stripeKey });
  }

  return createStripeReader(config.stripeSnapshotPath);
};

const createPostHogSourceReader = (
  config: PostHogReaderConfig
): PostHogSnapshotReader => {
  if (config.posthogSnapshotPath.trim() !== "") {
    return createPostHogReader(config.posthogSnapshotPath);
  }

  if (config.posthogApiKey.trim() !== "") {
    return posthogLiveReader({
      apiKey: config.posthogApiKey,
      host: config.posthogApiHost,
      projectId: config.posthogProjectId,
    });
  }

  return createPostHogReader(config.posthogSnapshotPath);
};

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
    posthog: createPostHogSourceReader(config),
    stripe: createStripeSourceReader(config),
  };

  const payload = yield* collectDailyRollup({
    date,
    generatedAt,
    readers,
  });

  const summary = formatDryRunSummary(payload);

  const outputWritten = !dryRun && config.outputPath.trim() !== "";

  if (outputWritten) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fileSystem.writeFileString(
      path.resolve(config.outputPath),
      `${JSON.stringify(payload, null, 2)}\n`
    );
  }

  const targetUrl = config.targetUrl.trim();
  const publisherToken = config.publisherToken.trim();
  let published = false;

  if (!dryRun && targetUrl !== "" && publisherToken !== "") {
    const publisherClientId = config.publisherClientId.trim();
    const cfAccessClientId = config.rollupCfAccessClientId.trim();
    const cfAccessClientSecret = config.rollupCfAccessClientSecret.trim();

    yield* publishDailyRollup({
      cfAccessClientId: cfAccessClientId === "" ? undefined : cfAccessClientId,
      cfAccessClientSecret:
        cfAccessClientSecret === "" ? undefined : cfAccessClientSecret,
      payload,
      publisherClientId:
        publisherClientId === "" ? undefined : publisherClientId,
      publisherToken,
      targetUrl,
    });

    published = true;
  }

  yield* Effect.logInfo(
    dryRun
      ? summary
      : `${summary}\noutputWritten: ${outputWritten}${published ? "\npublished: true" : ""}`
  );
});

NodeRuntime.runMain(
  main().pipe(
    Effect.provide(Layer.merge(NodeServices.layer, FetchHttpClient.layer))
  )
);
