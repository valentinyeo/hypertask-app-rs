import { expect, it } from "@effect/vitest";
import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import {
  AnalyticsStore,
  AnalyticsStoreMemory,
} from "@hypertask-analytics/database/analytics-store";
import { Effect } from "effect";

import { renderOverviewPage } from "../src/server/overview-page.js";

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

const makePayload = (date: string): DailyRollupPayloadType => {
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
      churnedMrrCents: 10_000,
      contractionMrrCents: 5000,
      date,
      endingMrrCents: 140_000,
      expansionMrrCents: 15_000,
      newMrrCents: 20_000,
      nrrRatio: 1.0833,
      paidSeats: 42,
      payingCustomers: 7,
      startingMrrCents: 120_000,
      trialConversionRate: 0.5,
      trialCount: 10,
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

it.effect(
  "renders MRR, waterfall rows, NRR, paid seats, and freshness from a stored rollup",
  () =>
    Effect.gen(function* rendersOverviewRollup() {
      const store = yield* AnalyticsStore;
      const earlier = makePayload("2026-12-15");
      const payload = makePayload("2026-12-16");

      yield* store.upsertDailyRollup(earlier);
      yield* store.upsertDailyRollup(payload);

      const page = yield* renderOverviewPage();

      expect(page.html).toContain("Monthly Recurring Revenue");
      expect(page.html).toContain("$1,400");
      expect(page.html).toContain("Net Revenue Retention");
      expect(page.html).toContain("108%");
      expect(page.html).toContain("Paid Seats");
      expect(page.html).toContain("42");
      expect(page.html).toContain("Paying Customers");
      expect(page.html).toContain("7");
      expect(page.html).toContain("Trial Conversion Rate");
      expect(page.html).toContain("50%");
      expect(page.html).toContain(payload.generatedAt);
      expect(page.html).toContain("Starting MRR");
      expect(page.html).toContain("+ New");
      expect(page.html).toContain("+ Expansion");
      expect(page.html).toContain("- Contraction");
      expect(page.html).toContain("- Churn");
      expect(page.html).toContain("= Ending MRR");
      expect(page.html).toContain("<svg");
      expect(page.html).toContain("2026-12-15");
      expect(page.html).toContain("2026-12-16");
      expect(page.html).toContain("https://dashboard.stripe.com");
      expect(page.html).toContain("https://books.zoho.com");
      expect(page.html).toContain("Pecunia");
      expect(page.html).toContain("ok");
    }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect("renders an explicit unavailable state when no rollup exists", () =>
  Effect.gen(function* rendersEmptyOverview() {
    const page = yield* renderOverviewPage();

    expect(page.html).toContain("No rollup data available yet.");
    expect(page.html).toContain("Unavailable");
    expect(page.html).toContain("unavailable");
    expect(page.html).not.toContain("$0");
    expect(page.html).not.toContain("= Ending MRR");
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);
