import { expect, it } from "@effect/vitest";
import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import { Effect } from "effect";

import {
  AnalyticsStore,
  AnalyticsStoreMemory,
  InvalidDatabaseInput,
} from "../src/index.js";

const makeCustomer = (
  customerId: string,
  date: string
): CustomerHealthRecordType => ({
  activeTasks30d: 12,
  aiCostCents30d: 400,
  companyDomain: "alpha.example",
  customerId,
  daysSinceActive: 0,
  email: `${customerId}@alpha.example`,
  grossMarginCents30d: 1600,
  grossMarginRatio: 0.8,
  healthFlag: "healthy",
  lastActiveAt: `${date}T08:00:00.000Z`,
  ltvCents: 24_000,
  mrrCents: 2000,
  name: `Customer ${customerId}`,
  priorTasks30d: 10,
  seats: 2,
  segment: "paying",
  stripeUrl: null,
});

const makePayload = (
  date: string,
  mrrCents: number
): DailyRollupPayloadType => {
  const customer = makeCustomer("cust-1", date);

  return {
    customers: [customer],
    date,
    generatedAt: `${date}T00:00:00.000Z`,
    growth: {
      cohorts: [],
      date,
      funnel: [],
      integrity: [],
      windowDays: 30,
    },
    mrr: {
      churnedMrrCents: 0,
      contractionMrrCents: 0,
      date,
      endingMrrCents: mrrCents,
      expansionMrrCents: 0,
      newMrrCents: 0,
      nrrRatio: mrrCents > 0 ? 1 : null,
      paidSeats: customer.seats,
      payingCustomers: mrrCents > 0 ? 1 : 0,
      startingMrrCents: mrrCents,
      trialConversionRate: null,
      trialCount: 0,
    },
    productHealth: {
      date,
      speedFreshAt: null,
      speedSurfaces: [],
      verifyFreshAt: null,
      verifyRuns: [],
    },
    rollupId: `rollup-${date}`,
    sources: {
      customers: "ok",
      growth: "ok",
      mrr: "ok",
      productHealth: "ok",
    },
  };
};

it.effect("upserts a daily rollup idempotently", () =>
  Effect.gen(function* upsertRollup() {
    const store = yield* AnalyticsStore;
    const payload = makePayload("2026-12-16", 2000);

    yield* store.upsertDailyRollup(payload);
    yield* store.upsertDailyRollup(payload);

    const updated = makePayload("2026-12-16", 2500);

    yield* store.upsertDailyRollup(updated);

    const latest = yield* store.getLatestRollup();
    const customers = yield* store.listCustomers("2026-12-16");
    const mrrHistory = yield* store.listMrrHistory(10);

    expect(latest).toEqual(updated);
    expect(customers).toEqual(updated.customers);
    expect(mrrHistory).toHaveLength(1);
    expect(mrrHistory[0]?.endingMrrCents).toBe(2500);
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect("bounds MRR history reads to the requested limit", () =>
  Effect.gen(function* boundedMrrHistory() {
    const store = yield* AnalyticsStore;

    yield* store.upsertDailyRollup(makePayload("2026-12-14", 1000));
    yield* store.upsertDailyRollup(makePayload("2026-12-15", 2000));
    yield* store.upsertDailyRollup(makePayload("2026-12-16", 3000));

    const latestTwo = yield* store.listMrrHistory(2);
    const invalid = yield* Effect.flip(store.listMrrHistory(0));

    expect(latestTwo.map((snapshot) => snapshot.date)).toEqual([
      "2026-12-16",
      "2026-12-15",
    ]);
    expect(invalid).toBeInstanceOf(InvalidDatabaseInput);
    expect(invalid.operation).toBe("listMrrHistory");
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect("looks up a customer by id", () =>
  Effect.gen(function* lookupCustomer() {
    const store = yield* AnalyticsStore;
    const payload = makePayload("2026-12-16", 2000);

    yield* store.upsertDailyRollup(payload);

    const found = yield* store.getCustomer("cust-1");
    const missing = yield* store.getCustomer("cust-missing");

    expect(found).toEqual(payload.customers[0]);
    expect(missing).toBeNull();
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);
