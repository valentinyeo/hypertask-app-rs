import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import type { GrowthSnapshotType } from "@hypertask-analytics/core/analytics/growth";
import type { MrrMovementSnapshotType } from "@hypertask-analytics/core/analytics/mrr";
import type { ProductHealthSnapshotType } from "@hypertask-analytics/core/analytics/product-health";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import { DailyRollupPayload } from "@hypertask-analytics/core/analytics/rollup";
import { Context, Effect, Layer, Schema } from "effect";

import { InvalidDatabaseInput } from "./invalid-database-input.js";
import type { DatabaseError } from "./model.js";

const LimitSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 365, minimum: 1 })
);

const TextSchema = Schema.NonEmptyString;

const compareText = (left: string, right: string) => {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
};

const compareDateDescending = (left: string, right: string) =>
  compareText(right, left);

interface StoredCustomer {
  readonly customer: CustomerHealthRecordType;
  readonly date: string;
}

export class AnalyticsStore extends Context.Service<
  AnalyticsStore,
  {
    readonly upsertDailyRollup: (
      payload: DailyRollupPayloadType
    ) => Effect.Effect<
      DailyRollupPayloadType,
      DatabaseError | InvalidDatabaseInput
    >;
    readonly getLatestRollup: () => Effect.Effect<
      DailyRollupPayloadType | null,
      DatabaseError
    >;
    readonly listMrrHistory: (
      limit: number
    ) => Effect.Effect<
      readonly MrrMovementSnapshotType[],
      DatabaseError | InvalidDatabaseInput
    >;
    readonly listCustomers: (
      date: string
    ) => Effect.Effect<
      readonly CustomerHealthRecordType[],
      DatabaseError | InvalidDatabaseInput
    >;
    readonly getCustomer: (
      customerId: string
    ) => Effect.Effect<
      CustomerHealthRecordType | null,
      DatabaseError | InvalidDatabaseInput
    >;
    readonly getLatestGrowth: (
      windowDays: number
    ) => Effect.Effect<
      GrowthSnapshotType | null,
      DatabaseError | InvalidDatabaseInput
    >;
    readonly getLatestProductHealth: () => Effect.Effect<
      ProductHealthSnapshotType | null,
      DatabaseError
    >;
  }
>()("@hypertask-analytics/database/analytics-store/AnalyticsStore") {}

const latestKey = (keys: readonly string[]) => {
  const sorted = keys.toSorted(compareDateDescending);

  return sorted[0];
};

const makeMemoryAnalyticsStore = () => {
  const rollups = new Map<string, DailyRollupPayloadType>();
  const customers = new Map<string, StoredCustomer>();
  const growth = new Map<string, GrowthSnapshotType>();
  const productHealth = new Map<string, ProductHealthSnapshotType>();

  return AnalyticsStore.of({
    getCustomer: Effect.fn("AnalyticsStore.getCustomer")(
      function* getCustomer(customerId) {
        const parsed = yield* Schema.decodeEffect(TextSchema)(customerId).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({ cause, operation: "getCustomer" })
          )
        );

        const matches = [...customers.values()]
          .filter((stored) => stored.customer.customerId === parsed)
          .toSorted((left, right) =>
            compareDateDescending(left.date, right.date)
          );

        return matches[0]?.customer ?? null;
      }
    ),
    getLatestGrowth: Effect.fn("AnalyticsStore.getLatestGrowth")(
      function* getLatestGrowth(windowDays) {
        const parsed = yield* Schema.decodeEffect(LimitSchema)(windowDays).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({ cause, operation: "getLatestGrowth" })
          )
        );

        const keys: string[] = [];

        for (const [key, snapshot] of growth.entries()) {
          if (snapshot.windowDays === parsed) {
            keys.push(key);
          }
        }

        const key = latestKey(keys);

        if (key === undefined) {
          return null;
        }

        return growth.get(key) ?? null;
      }
    ),
    getLatestProductHealth: Effect.fn("AnalyticsStore.getLatestProductHealth")(
      function* getLatestProductHealth() {
        return yield* Effect.sync(() => {
          const key = latestKey([...productHealth.keys()]);

          if (key === undefined) {
            return null;
          }

          return productHealth.get(key) ?? null;
        });
      }
    ),
    getLatestRollup: Effect.fn("AnalyticsStore.getLatestRollup")(
      function* getLatestRollup() {
        return yield* Effect.sync(() => {
          const key = latestKey([...rollups.keys()]);

          if (key === undefined) {
            return null;
          }

          return rollups.get(key) ?? null;
        });
      }
    ),
    listCustomers: Effect.fn("AnalyticsStore.listCustomers")(
      function* listCustomers(date) {
        const parsed = yield* Schema.decodeEffect(TextSchema)(date).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({ cause, operation: "listCustomers" })
          )
        );

        const matching: CustomerHealthRecordType[] = [];

        for (const stored of customers.values()) {
          if (stored.date === parsed) {
            matching.push(stored.customer);
          }
        }

        return matching.toSorted((left, right) =>
          compareText(left.customerId, right.customerId)
        );
      }
    ),
    listMrrHistory: Effect.fn("AnalyticsStore.listMrrHistory")(
      function* listMrrHistory(limit) {
        const parsed = yield* Schema.decodeEffect(LimitSchema)(limit).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({
                cause,
                operation: "listMrrHistory",
              })
          )
        );

        return [...rollups.values()]
          .toSorted((left, right) =>
            compareDateDescending(left.date, right.date)
          )
          .slice(0, parsed)
          .map((payload) => payload.mrr);
      }
    ),
    upsertDailyRollup: Effect.fn("AnalyticsStore.upsertDailyRollup")(
      function* upsertDailyRollup(payload) {
        const parsed = yield* Schema.decodeEffect(DailyRollupPayload)(
          payload
        ).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({
                cause,
                operation: "upsertDailyRollup",
              })
          )
        );

        rollups.set(parsed.date, parsed);

        for (const [key, stored] of customers.entries()) {
          if (stored.date === parsed.date) {
            customers.delete(key);
          }
        }

        for (const customer of parsed.customers) {
          customers.set(`${parsed.date}:${customer.customerId}`, {
            customer,
            date: parsed.date,
          });
        }

        growth.set(`${parsed.date}:${parsed.growth.windowDays}`, parsed.growth);

        productHealth.set(parsed.date, parsed.productHealth);

        return parsed;
      }
    ),
  });
};

export const AnalyticsStoreMemory = Layer.sync(
  AnalyticsStore,
  makeMemoryAnalyticsStore
);
