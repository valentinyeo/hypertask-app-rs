import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { desc, eq } from "drizzle-orm";
import { drizzle as drizzleSqlite } from "drizzle-orm/sql-js";
import { Clock, Context, Effect, FileSystem, Layer, Path } from "effect";
import initSqlJs from "sql.js";

import { databaseMigrationDirectory } from "../src/migrations.js";
import { DatabaseError } from "../src/model.js";
import { runLogLayer } from "../src/run-log.js";
import { RunLogs as D1RunLogs } from "../src/schema/d1.js";

export class ControlledClock extends Context.Service<
  ControlledClock,
  { readonly setTime: (timestamp: number) => void }
>()("@hypertask-analytics/database/test/local-layers/ControlledClock") {}

const makeClock = () => {
  let now = 0;

  const service: Clock.Clock = {
    currentTimeMillis: Effect.sync(() => now),
    currentTimeMillisUnsafe: () => now,
    currentTimeNanos: Effect.sync(() => BigInt(now) * 1_000_000n),
    currentTimeNanosUnsafe: () => BigInt(now) * 1_000_000n,
    monotonicTimeNanos: Effect.sync(() => BigInt(now) * 1_000_000n),
    monotonicTimeNanosUnsafe: () => BigInt(now) * 1_000_000n,
    sleep: () => Effect.void,
  };

  return {
    control: { setTime: (timestamp: number) => (now = timestamp) },
    service,
  };
};

const d1Layer = runLogLayer(
  Effect.gen(function* buildD1StoreOperations() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const SQL = yield* Effect.tryPromise({
      catch: (cause) => new DatabaseError({ cause, operation: "record" }),
      try: () => initSqlJs(),
    });

    const database = yield* Effect.acquireRelease(
      Effect.sync(() => new SQL.Database()),
      (connection) =>
        Effect.sync(() => {
          connection.close();
        })
    );

    const migrationRoot = databaseMigrationDirectory("d1");

    const migrationDirectories = (yield* fileSystem.readDirectory(
      migrationRoot
    )).toSorted();

    for (const directory of migrationDirectories) {
      const migration = yield* fileSystem.readFileString(
        path.resolve(migrationRoot, directory, "migration.sql")
      );

      yield* Effect.sync(() => database.exec(migration));
    }

    const db = drizzleSqlite(database);

    return {
      insert: (row) =>
        Effect.tryPromise({
          catch: (cause) => new DatabaseError({ cause, operation: "record" }),
          // @effect-diagnostics-next-line asyncFunction:off -- The SQL.js Drizzle adapter exposes Promise-based queries.
          try: async () => {
            const [inserted] = await db
              .insert(D1RunLogs)
              .values({
                capability: row.capability,
                failureTag: row.failureTag,
                id: row.id,
                outcome: row.outcome,
                personId: row.personId,
                recordedAt: row.recordedAt,
              })
              .returning();

            return inserted;
          },
        }),
      listRecent: (personId, limit) =>
        Effect.tryPromise({
          catch: (cause) =>
            new DatabaseError({ cause, operation: "listRecent" }),
          try: () =>
            db
              .select()
              .from(D1RunLogs)
              .where(eq(D1RunLogs.personId, personId))
              .orderBy(desc(D1RunLogs.recordedAt), desc(D1RunLogs.id))
              .limit(limit),
        }),
    };
  })
);

const d1Clock = makeClock();

export const localD1Layer = Layer.provideMerge(
  d1Layer,
  Layer.mergeAll(
    NodeServices.layer,
    NodeCrypto.layerSecureRandom,
    Layer.succeed(Clock.Clock, d1Clock.service),
    Layer.succeed(ControlledClock, d1Clock.control)
  )
);
