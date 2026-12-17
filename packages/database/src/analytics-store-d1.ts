import {
  CustomerHealthFlag,
  CustomerSegment,
} from "@hypertask-analytics/core/analytics/customers";
import { GrowthSnapshot } from "@hypertask-analytics/core/analytics/growth";
import { ProductHealthSnapshot } from "@hypertask-analytics/core/analytics/product-health";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import { DailyRollupPayload } from "@hypertask-analytics/core/analytics/rollup";
import { Effect, Layer, Schema } from "effect";

import { AnalyticsStore } from "./analytics-store.js";
import { InvalidDatabaseInput } from "./invalid-database-input.js";
import { DatabaseError } from "./model.js";
import type { DatabaseOperation } from "./model.js";

export type D1SqlValue = string | number | null;

export type D1Row = Readonly<Record<string, D1SqlValue>>;

export interface D1ResultLike {
  readonly results: readonly D1Row[];
}

export interface D1MutationResultLike {
  readonly success: boolean;
}

export interface D1PreparedStatementLike {
  readonly all: () => Promise<D1ResultLike>;
  readonly bind: (...values: D1SqlValue[]) => D1PreparedStatementLike;
  readonly first: () => Promise<D1Row | null>;
  readonly run: () => Promise<D1MutationResultLike>;
}

export interface D1DatabaseLike {
  readonly batch: (
    statements: D1PreparedStatementLike[]
  ) => Promise<readonly D1MutationResultLike[]>;
  readonly prepare: (sql: string) => D1PreparedStatementLike;
}

const LimitSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 365, minimum: 1 })
);

const TextSchema = Schema.NonEmptyString;

const PayloadJsonRowSchema = Schema.Struct({
  payloadJson: Schema.String,
});

const MrrRowSchema = Schema.Struct({
  churnedMrrCents: Schema.Finite,
  contractionMrrCents: Schema.Finite,
  date: Schema.String,
  endingMrrCents: Schema.Finite,
  expansionMrrCents: Schema.Finite,
  newMrrCents: Schema.Finite,
  nrrRatio: Schema.NullOr(Schema.Finite),
  paidSeats: Schema.Finite,
  payingCustomers: Schema.Finite,
  startingMrrCents: Schema.Finite,
  trialConversionRate: Schema.NullOr(Schema.Finite),
  trialCount: Schema.Finite,
});

const CustomerRowSchema = Schema.Struct({
  activeTasks30d: Schema.Finite,
  aiCostCents30d: Schema.Finite,
  companyDomain: Schema.String,
  customerId: Schema.String,
  daysSinceActive: Schema.NullOr(Schema.Finite),
  email: Schema.String,
  grossMarginCents30d: Schema.Finite,
  grossMarginRatio: Schema.NullOr(Schema.Finite),
  healthFlag: CustomerHealthFlag,
  lastActiveAt: Schema.NullOr(Schema.String),
  ltvCents: Schema.Finite,
  mrrCents: Schema.Finite,
  name: Schema.String,
  priorTasks30d: Schema.Finite,
  seats: Schema.Finite,
  segment: CustomerSegment,
  stripeUrl: Schema.NullOr(Schema.String),
});

const DailyRollupPayloadJson = Schema.fromJsonString(DailyRollupPayload);

const GrowthSnapshotJson = Schema.fromJsonString(GrowthSnapshot);

const ProductHealthSnapshotJson = Schema.fromJsonString(ProductHealthSnapshot);

const decodePayloadJsonRow = Schema.decodeUnknownEffect(PayloadJsonRowSchema);

const decodeMrrRow = Schema.decodeUnknownEffect(MrrRowSchema);

const decodeCustomerRow = Schema.decodeUnknownEffect(CustomerRowSchema);

const decodeDailyRollupPayloadJson = Schema.decodeUnknownEffect(
  DailyRollupPayloadJson
);

const decodeGrowthSnapshotJson = Schema.decodeUnknownEffect(GrowthSnapshotJson);

const decodeProductHealthSnapshotJson = Schema.decodeUnknownEffect(
  ProductHealthSnapshotJson
);

const UPSERT_ROLLUP_RUN_SQL = `INSERT INTO rollup_runs (rollup_id, date, generated_at, sources_json, payload_json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(rollup_id) DO UPDATE SET date = excluded.date, generated_at = excluded.generated_at, sources_json = excluded.sources_json, payload_json = excluded.payload_json`;

const UPSERT_MRR_SQL = `INSERT INTO daily_mrr_snapshots (date, rollup_id, starting_mrr_cents, new_mrr_cents, expansion_mrr_cents, contraction_mrr_cents, churned_mrr_cents, ending_mrr_cents, paid_seats, paying_customers, trial_count, trial_conversion_rate, nrr_ratio) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET rollup_id = excluded.rollup_id, starting_mrr_cents = excluded.starting_mrr_cents, new_mrr_cents = excluded.new_mrr_cents, expansion_mrr_cents = excluded.expansion_mrr_cents, contraction_mrr_cents = excluded.contraction_mrr_cents, churned_mrr_cents = excluded.churned_mrr_cents, ending_mrr_cents = excluded.ending_mrr_cents, paid_seats = excluded.paid_seats, paying_customers = excluded.paying_customers, trial_count = excluded.trial_count, trial_conversion_rate = excluded.trial_conversion_rate, nrr_ratio = excluded.nrr_ratio`;

const DELETE_CUSTOMERS_BY_DATE_SQL =
  "DELETE FROM daily_customer_health WHERE date = ?";

const INSERT_CUSTOMER_SQL = `INSERT INTO daily_customer_health (id, rollup_id, date, customer_id, name, email, company_domain, segment, mrr_cents, ltv_cents, seats, active_tasks_30d, prior_tasks_30d, last_active_at, days_since_active, ai_cost_cents_30d, gross_margin_cents_30d, gross_margin_ratio, health_flag, stripe_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

const UPSERT_GROWTH_SQL = `INSERT INTO daily_growth_snapshots (id, rollup_id, date, window_days, payload_json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET rollup_id = excluded.rollup_id, date = excluded.date, window_days = excluded.window_days, payload_json = excluded.payload_json`;

const UPSERT_PRODUCT_HEALTH_SQL = `INSERT INTO daily_product_health (id, rollup_id, date, payload_json) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET rollup_id = excluded.rollup_id, date = excluded.date, payload_json = excluded.payload_json`;

const LATEST_ROLLUP_SQL =
  "SELECT payload_json AS payloadJson FROM rollup_runs ORDER BY date DESC, rollup_id DESC LIMIT 1";

const MRR_HISTORY_SQL = `SELECT date, starting_mrr_cents AS startingMrrCents, new_mrr_cents AS newMrrCents, expansion_mrr_cents AS expansionMrrCents, contraction_mrr_cents AS contractionMrrCents, churned_mrr_cents AS churnedMrrCents, ending_mrr_cents AS endingMrrCents, paid_seats AS paidSeats, paying_customers AS payingCustomers, trial_count AS trialCount, trial_conversion_rate AS trialConversionRate, nrr_ratio AS nrrRatio FROM daily_mrr_snapshots ORDER BY date DESC LIMIT ?`;

const CUSTOMER_COLUMNS =
  "customer_id AS customerId, name, email, company_domain AS companyDomain, segment, mrr_cents AS mrrCents, ltv_cents AS ltvCents, seats, active_tasks_30d AS activeTasks30d, prior_tasks_30d AS priorTasks30d, last_active_at AS lastActiveAt, days_since_active AS daysSinceActive, ai_cost_cents_30d AS aiCostCents30d, gross_margin_cents_30d AS grossMarginCents30d, gross_margin_ratio AS grossMarginRatio, health_flag AS healthFlag, stripe_url AS stripeUrl";

const CUSTOMERS_BY_DATE_SQL = `SELECT ${CUSTOMER_COLUMNS} FROM daily_customer_health WHERE date = ? ORDER BY mrr_cents DESC, customer_id ASC`;

const LATEST_CUSTOMER_SQL = `SELECT ${CUSTOMER_COLUMNS} FROM daily_customer_health WHERE customer_id = ? ORDER BY date DESC LIMIT 1`;

const LATEST_GROWTH_SQL =
  "SELECT payload_json AS payloadJson FROM daily_growth_snapshots WHERE window_days = ? ORDER BY date DESC LIMIT 1";

const LATEST_PRODUCT_HEALTH_SQL =
  "SELECT payload_json AS payloadJson FROM daily_product_health ORDER BY date DESC LIMIT 1";

const runD1 = <Result>(
  operation: DatabaseOperation,
  execute: () => Promise<Result>
): Effect.Effect<Result, DatabaseError> =>
  Effect.tryPromise({
    catch: (cause) => new DatabaseError({ cause, operation }),
    try: execute,
  });

const withDatabaseError = <Result, Failure>(
  operation: DatabaseOperation,
  effect: Effect.Effect<Result, Failure>
): Effect.Effect<Result, DatabaseError> =>
  effect.pipe(
    Effect.mapError((cause) => new DatabaseError({ cause, operation }))
  );

const buildRollupStatements = (
  db: D1DatabaseLike,
  payload: DailyRollupPayloadType
) => {
  const statements: D1PreparedStatementLike[] = [
    db
      .prepare(UPSERT_ROLLUP_RUN_SQL)
      .bind(
        payload.rollupId,
        payload.date,
        payload.generatedAt,
        JSON.stringify(payload.sources),
        JSON.stringify(payload)
      ),
    db
      .prepare(UPSERT_MRR_SQL)
      .bind(
        payload.mrr.date,
        payload.rollupId,
        payload.mrr.startingMrrCents,
        payload.mrr.newMrrCents,
        payload.mrr.expansionMrrCents,
        payload.mrr.contractionMrrCents,
        payload.mrr.churnedMrrCents,
        payload.mrr.endingMrrCents,
        payload.mrr.paidSeats,
        payload.mrr.payingCustomers,
        payload.mrr.trialCount,
        payload.mrr.trialConversionRate,
        payload.mrr.nrrRatio
      ),
    db.prepare(DELETE_CUSTOMERS_BY_DATE_SQL).bind(payload.date),
  ];

  for (const customer of payload.customers) {
    statements.push(
      db
        .prepare(INSERT_CUSTOMER_SQL)
        .bind(
          `${payload.date}:${customer.customerId}`,
          payload.rollupId,
          payload.date,
          customer.customerId,
          customer.name,
          customer.email,
          customer.companyDomain,
          customer.segment,
          customer.mrrCents,
          customer.ltvCents,
          customer.seats,
          customer.activeTasks30d,
          customer.priorTasks30d,
          customer.lastActiveAt,
          customer.daysSinceActive,
          customer.aiCostCents30d,
          customer.grossMarginCents30d,
          customer.grossMarginRatio,
          customer.healthFlag,
          customer.stripeUrl
        )
    );
  }

  statements.push(
    db
      .prepare(UPSERT_GROWTH_SQL)
      .bind(
        `${payload.date}:growth:${payload.growth.windowDays}`,
        payload.rollupId,
        payload.date,
        payload.growth.windowDays,
        JSON.stringify(payload.growth)
      ),
    db
      .prepare(UPSERT_PRODUCT_HEALTH_SQL)
      .bind(
        `${payload.date}:product-health`,
        payload.rollupId,
        payload.date,
        JSON.stringify(payload.productHealth)
      )
  );

  return statements;
};

const createD1AnalyticsStore = (db: D1DatabaseLike) =>
  AnalyticsStore.of({
    getCustomer: Effect.fn("AnalyticsStore.getCustomer")(
      function* getCustomer(customerId) {
        const parsed = yield* Schema.decodeEffect(TextSchema)(customerId).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({ cause, operation: "getCustomer" })
          )
        );

        const row = yield* runD1("getCustomer", () =>
          db.prepare(LATEST_CUSTOMER_SQL).bind(parsed).first()
        );

        if (row === null) {
          return null;
        }

        return yield* withDatabaseError("getCustomer", decodeCustomerRow(row));
      }
    ),
    getLatestGrowth: Effect.fn("AnalyticsStore.getLatestGrowth")(
      function* getLatestGrowth(windowDays) {
        const parsed = yield* Schema.decodeEffect(LimitSchema)(windowDays).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidDatabaseInput({
                cause,
                operation: "getLatestGrowth",
              })
          )
        );

        const row = yield* runD1("getLatestGrowth", () =>
          db.prepare(LATEST_GROWTH_SQL).bind(parsed).first()
        );

        if (row === null) {
          return null;
        }

        const stored = yield* withDatabaseError(
          "getLatestGrowth",
          decodePayloadJsonRow(row)
        );

        return yield* withDatabaseError(
          "getLatestGrowth",
          decodeGrowthSnapshotJson(stored.payloadJson)
        );
      }
    ),
    getLatestProductHealth: Effect.fn("AnalyticsStore.getLatestProductHealth")(
      function* getLatestProductHealth() {
        const row = yield* runD1("getLatestProductHealth", () =>
          db.prepare(LATEST_PRODUCT_HEALTH_SQL).first()
        );

        if (row === null) {
          return null;
        }

        const stored = yield* withDatabaseError(
          "getLatestProductHealth",
          decodePayloadJsonRow(row)
        );

        return yield* withDatabaseError(
          "getLatestProductHealth",
          decodeProductHealthSnapshotJson(stored.payloadJson)
        );
      }
    ),
    getLatestRollup: Effect.fn("AnalyticsStore.getLatestRollup")(
      function* getLatestRollup() {
        const row = yield* runD1("getLatestRollup", () =>
          db.prepare(LATEST_ROLLUP_SQL).first()
        );

        if (row === null) {
          return null;
        }

        const stored = yield* withDatabaseError(
          "getLatestRollup",
          decodePayloadJsonRow(row)
        );

        return yield* withDatabaseError(
          "getLatestRollup",
          decodeDailyRollupPayloadJson(stored.payloadJson)
        );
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

        const result = yield* runD1("listCustomers", () =>
          db.prepare(CUSTOMERS_BY_DATE_SQL).bind(parsed).all()
        );

        return yield* Effect.all(
          result.results.map((row) =>
            withDatabaseError("listCustomers", decodeCustomerRow(row))
          )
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

        const result = yield* runD1("listMrrHistory", () =>
          db.prepare(MRR_HISTORY_SQL).bind(parsed).all()
        );

        return yield* Effect.all(
          result.results.map((row) =>
            withDatabaseError("listMrrHistory", decodeMrrRow(row))
          )
        );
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

        const statements = buildRollupStatements(db, parsed);

        yield* runD1("upsertDailyRollup", () => db.batch(statements));

        return parsed;
      }
    ),
  });

export const analyticsStoreD1Layer = (
  db: D1DatabaseLike
): Layer.Layer<AnalyticsStore> =>
  Layer.sync(AnalyticsStore, () => createD1AnalyticsStore(db));
