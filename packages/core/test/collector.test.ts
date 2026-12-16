import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import type { CustomerMrrPointType } from "../src/analytics/mrr.js";
import {
  collectDailyRollup,
  formatDryRunSummary,
} from "../src/collector/build-rollup.js";
import type {
  DailyRollupInput,
  DailyRollupReaders,
} from "../src/collector/build-rollup.js";
import {
  FREEMAIL_DOMAINS,
  extractCompanyDomain,
  isExcludedAccount,
} from "../src/collector/exclusions.js";
import { CollectorSourceError } from "../src/collector/sources.js";
import type {
  CollectorSourceType,
  HealthSnapshotReader,
  HealthSnapshotType,
  NeonSnapshotReader,
  NeonSnapshotType,
  PostHogSnapshotReader,
  PostHogSnapshotType,
  StripeCustomerSnapshotType,
  StripeSnapshotReader,
  StripeSnapshotType,
} from "../src/collector/sources.js";

interface CustomerOptions {
  readonly active?: boolean;
  readonly canceled?: boolean;
  readonly comped?: boolean;
  readonly email?: string;
  readonly internal?: boolean;
  readonly seats?: number;
  readonly test?: boolean;
  readonly trial?: boolean;
}

const sourceFailure = (source: CollectorSourceType) =>
  new CollectorSourceError({
    cause: "fixture source unavailable",
    detail:
      "The fixture snapshot source is unavailable. Fix: supply a working fixture reader.",
    source,
  });

const makeCustomer = (
  customerId: string,
  mrrCents: number,
  options: CustomerOptions = {}
): StripeCustomerSnapshotType => ({
  active: options.active ?? true,
  canceled: options.canceled ?? false,
  comped: options.comped ?? false,
  customerId,
  email: options.email ?? `${customerId}@alpha.example`,
  internal: options.internal ?? false,
  ltvCents: mrrCents * 12,
  mrrCents,
  name: `Account ${customerId}`,
  seats: options.seats ?? 1,
  stripeUrl: `https://dashboard.stripe.com/customers/${customerId}`,
  test: options.test ?? false,
  trial: options.trial ?? false,
});

const makePoint = (
  customerId: string,
  mrrCents: number,
  seats: number
): CustomerMrrPointType => ({
  active: true,
  customerId,
  mrrCents,
  seats,
});

const makeStripeSnapshot = (): StripeSnapshotType => ({
  canceledCount: 1,
  convertedTrialCount: 1,
  currentMrrPoints: [
    makePoint("customer-alpha", 5000, 3),
    makePoint("customer-beta", 2000, 1),
    makePoint("customer-delta", 1500, 2),
  ],
  customers: [
    makeCustomer("customer-alpha", 5000, {
      email: "owner@alpha.example",
      seats: 3,
    }),
    makeCustomer("customer-beta", 2000, {
      email: "ops@beta.example",
    }),
    makeCustomer("customer-delta", 1500, {
      email: "founder@delta.example",
      seats: 2,
    }),
  ],
  dailyPaidInvoices: [
    { count: 2, date: "2026-12-15" },
    { count: 1, date: "2026-12-16" },
  ],
  previousMrrPoints: [
    makePoint("customer-alpha", 4000, 3),
    makePoint("customer-beta", 2500, 1),
    makePoint("customer-gamma", 1000, 1),
  ],
  trialCount: 2,
});

const makeNeonSnapshot = (): NeonSnapshotType => ({
  aiCosts: [
    {
      aiCostCents30d: 600,
      customerId: "customer-alpha",
      teamId: "team-alpha-core",
    },
    {
      aiCostCents30d: 400,
      customerId: "customer-alpha",
      teamId: "team-alpha-ops",
    },
    {
      aiCostCents30d: 300,
      customerId: "customer-beta",
      teamId: "team-beta",
    },
  ],
  cohorts: [
    {
      cohortSize: 5,
      cohortWeek: "2026-11-30",
      d1Retained: 4,
      segment: "paid",
      w12Retained: null,
      w1Retained: 3,
      w4Retained: 2,
      w8Retained: null,
    },
  ],
  customerActivity: [
    {
      activeTasks30d: 20,
      customerId: "customer-alpha",
      lastActiveAt: "2026-12-15T12:00:00.000Z",
      priorTasks30d: 12,
    },
    {
      activeTasks30d: 4,
      customerId: "customer-beta",
      lastActiveAt: "2026-12-15T12:00:00.000Z",
      priorTasks30d: 10,
    },
    {
      activeTasks30d: 2,
      customerId: "customer-delta",
      lastActiveAt: "2026-12-16T00:00:00.000Z",
      priorTasks30d: 2,
    },
  ],
  dailyActivations: [
    { count: 2, date: "2026-12-15" },
    { count: 1, date: "2026-12-16" },
  ],
  dailySignups: [
    { count: 3, date: "2026-12-15" },
    { count: 2, date: "2026-12-16" },
  ],
});

const makePostHogSnapshot = (): PostHogSnapshotType => ({
  dailyActivations: [
    { count: 2, date: "2026-12-15" },
    { count: 1, date: "2026-12-16" },
  ],
  dailySignups: [
    { count: 3, date: "2026-12-15" },
    { count: 2, date: "2026-12-16" },
  ],
  funnel: [
    { count: 5, key: "signup", label: "Signed up", previousCount: 4 },
    { count: 3, key: "activation", label: "Activated", previousCount: 2 },
    { count: 1, key: "paid", label: "Paid", previousCount: 1 },
  ],
});

const makeHealthSnapshot = (): HealthSnapshotType => ({
  speedFreshAt: "2026-12-16T02:00:00.000Z",
  speedSurfaces: [
    {
      budgetMs: 2000,
      device: "desktop",
      p50Ms: 1200,
      passing: true,
      surface: "overview",
    },
    {
      budgetMs: 4000,
      device: "mobile",
      p50Ms: 2600,
      passing: true,
      surface: "overview",
    },
  ],
  verifyFreshAt: "2026-12-16T03:00:00.000Z",
  verifyRuns: [
    {
      date: "2026-12-16",
      failedFlows: 0,
      passRate: 1,
      passedFlows: 6,
      totalFlows: 6,
    },
  ],
});

const stripeReader = (snapshot: StripeSnapshotType): StripeSnapshotReader => ({
  read: () => Effect.succeed(snapshot),
});

const neonReader = (snapshot: NeonSnapshotType): NeonSnapshotReader => ({
  read: () => Effect.succeed(snapshot),
});

const posthogReader = (
  snapshot: PostHogSnapshotType
): PostHogSnapshotReader => ({
  read: () => Effect.succeed(snapshot),
});

const healthReader = (snapshot: HealthSnapshotType): HealthSnapshotReader => ({
  read: () => Effect.succeed(snapshot),
});

const baseReaders = (): DailyRollupReaders => ({
  health: healthReader(makeHealthSnapshot()),
  neon: neonReader(makeNeonSnapshot()),
  posthog: posthogReader(makePostHogSnapshot()),
  stripe: stripeReader(makeStripeSnapshot()),
});

const makeInput = (): DailyRollupInput => ({
  date: "2026-12-16",
  generatedAt: "2026-12-16T06:00:00.000Z",
  readers: baseReaders(),
});

it.effect(
  "joins all four sources with exact MRR balance and gross margin",
  () =>
    Effect.gen(function* collectsFullRollup() {
      const payload = yield* collectDailyRollup(makeInput());
      const movement = payload.mrr;

      expect(movement.startingMrrCents).toBe(7500);
      expect(movement.newMrrCents).toBe(1500);
      expect(movement.expansionMrrCents).toBe(1000);
      expect(movement.contractionMrrCents).toBe(500);
      expect(movement.churnedMrrCents).toBe(1000);
      expect(movement.endingMrrCents).toBe(8500);
      expect(
        movement.startingMrrCents +
          movement.newMrrCents +
          movement.expansionMrrCents -
          movement.contractionMrrCents -
          movement.churnedMrrCents
      ).toBe(movement.endingMrrCents);

      expect(payload.sources).toEqual({
        customers: "ok",
        growth: "ok",
        health: "ok",
        mrr: "ok",
        neon: "ok",
        posthog: "ok",
        productHealth: "ok",
        stripe: "ok",
      });
      expect(payload.customers).toHaveLength(3);

      const alpha = payload.customers.find(
        (customer) => customer.customerId === "customer-alpha"
      );

      expect(alpha?.mrrCents).toBe(5000);
      expect(alpha?.aiCostCents30d).toBe(1000);
      expect(alpha?.grossMarginCents30d).toBe(4000);
      expect(alpha?.grossMarginRatio).toBe(0.8);
      expect(alpha?.companyDomain).toBe("alpha.example");
      expect(alpha?.healthFlag).toBe("healthy");

      const beta = payload.customers.find(
        (customer) => customer.customerId === "customer-beta"
      );

      expect(beta?.mrrCents).toBe(2000);
      expect(beta?.aiCostCents30d).toBe(300);
      expect(beta?.grossMarginCents30d).toBe(1700);
      expect(beta?.healthFlag).toBe("usage_drop");

      expect(payload.growth.cohorts).toHaveLength(1);
      expect(payload.growth.funnel).toHaveLength(3);
      expect(payload.growth.integrity).toHaveLength(2);

      for (const row of payload.growth.integrity) {
        expect(row.status).toBe("ok");
        expect(row.posthogSignups).not.toBeNull();
        expect(row.posthogActivations).not.toBeNull();
        expect(row.stripePaidInvoices).not.toBeNull();
      }

      expect(payload.productHealth.speedSurfaces).toHaveLength(2);
      expect(payload.productHealth.verifyRuns).toHaveLength(1);

      const summary = formatDryRunSummary(payload);

      expect(summary).toContain("customers: 3");
      expect(summary).toContain("endingMrrCents: 8500");
      expect(summary).not.toContain("owner@alpha.example");
      expect(summary).not.toContain("customer-alpha");
      expect(summary).not.toContain("Account customer-alpha");
    })
);

it.effect("keeps a partial rollup when PostHog is unavailable", () =>
  Effect.gen(function* handlesPostHogFailure() {
    const readers = baseReaders();

    const input: DailyRollupInput = {
      date: "2026-12-16",
      generatedAt: "2026-12-16T06:00:00.000Z",
      readers: {
        ...readers,
        posthog: {
          read: () => Effect.fail(sourceFailure("posthog")),
        },
      },
    };

    const payload = yield* collectDailyRollup(input);

    expect(payload.sources.posthog).toBe("unavailable");
    expect(payload.sources.growth).toBe("unavailable");
    expect(payload.sources.stripe).toBe("ok");
    expect(payload.growth.funnel).toHaveLength(3);

    for (const stage of payload.growth.funnel) {
      expect(stage.count).toBeNull();
      expect(stage.previousCount).toBeNull();
    }

    expect(payload.growth.integrity.length).toBeGreaterThan(0);

    for (const row of payload.growth.integrity) {
      expect(row.status).toBe("unavailable");
      expect(row.posthogSignups).toBeNull();
      expect(row.posthogActivations).toBeNull();
      expect(row.stripePaidInvoices).not.toBeNull();
    }

    expect(payload.customers).toHaveLength(3);
    expect(payload.mrr.endingMrrCents).toBe(8500);
  })
);

it.effect("keeps a partial rollup when Stripe is unavailable", () =>
  Effect.gen(function* handlesStripeFailure() {
    const readers = baseReaders();

    const input: DailyRollupInput = {
      date: "2026-12-16",
      generatedAt: "2026-12-16T06:00:00.000Z",
      readers: {
        ...readers,
        stripe: {
          read: () => Effect.fail(sourceFailure("stripe")),
        },
      },
    };

    const payload = yield* collectDailyRollup(input);

    expect(payload.sources.stripe).toBe("unavailable");
    expect(payload.sources.mrr).toBe("unavailable");
    expect(payload.sources.customers).toBe("unavailable");
    expect(payload.sources.neon).toBe("ok");
    expect(payload.customers).toHaveLength(0);
    expect(payload.mrr.nrrRatio).toBeNull();
    expect(payload.mrr.trialConversionRate).toBeNull();
    expect(payload.growth.integrity.length).toBeGreaterThan(0);

    for (const row of payload.growth.integrity) {
      expect(row.status).toBe("unavailable");
      expect(row.stripePaidInvoices).toBeNull();
      expect(row.posthogSignups).not.toBeNull();
    }

    expect(payload.productHealth.speedSurfaces).toHaveLength(2);
  })
);

it.effect(
  "strips internal, test, and comped accounts from MRR and customer counts",
  () =>
    Effect.gen(function* stripsExcludedAccounts() {
      const baseStripe = makeStripeSnapshot();

      const kept = makeCustomer("customer-kept", 3000, {
        email: "team@kept.example",
        seats: 2,
      });

      const internalAccount = makeCustomer("customer-internal", 4000, {
        email: "internal@alpha.example",
        internal: true,
        seats: 5,
      });

      const compedAccount = makeCustomer("customer-comped", 3000, {
        email: "comped@beta.example",
        comped: true,
        seats: 4,
      });

      const testAccount = makeCustomer("customer-test", 900, {
        email: "qa@test.example",
        seats: 1,
        test: true,
        trial: true,
      });

      const stripe: StripeSnapshotType = {
        ...baseStripe,
        canceledCount: 0,
        convertedTrialCount: 0,
        currentMrrPoints: [
          makePoint("customer-kept", 3000, 2),
          makePoint("customer-internal", 4000, 5),
          makePoint("customer-comped", 3000, 4),
          makePoint("customer-test", 900, 1),
        ],
        customers: [kept, internalAccount, compedAccount, testAccount],
        previousMrrPoints: [
          makePoint("customer-kept", 2500, 2),
          makePoint("customer-internal", 4000, 5),
          makePoint("customer-comped", 3000, 4),
        ],
        trialCount: 2,
      };

      const neon: NeonSnapshotType = {
        ...makeNeonSnapshot(),
        aiCosts: [
          {
            aiCostCents30d: 500,
            customerId: "customer-kept",
            teamId: "team-kept",
          },
          {
            aiCostCents30d: 900,
            customerId: "customer-internal",
            teamId: "team-internal",
          },
        ],
        customerActivity: [
          {
            activeTasks30d: 9,
            customerId: "customer-kept",
            lastActiveAt: "2026-12-16T00:00:00.000Z",
            priorTasks30d: 8,
          },
          {
            activeTasks30d: 99,
            customerId: "customer-internal",
            lastActiveAt: "2026-12-16T00:00:00.000Z",
            priorTasks30d: 99,
          },
        ],
      };

      const readers = baseReaders();

      const payload = yield* collectDailyRollup({
        date: "2026-12-16",
        generatedAt: "2026-12-16T06:00:00.000Z",
        readers: {
          ...readers,
          neon: neonReader(neon),
          stripe: stripeReader(stripe),
        },
      });

      expect(payload.customers).toHaveLength(1);
      expect(payload.customers[0]?.customerId).toBe("customer-kept");
      expect(payload.customers[0]?.aiCostCents30d).toBe(500);
      expect(payload.customers[0]?.grossMarginCents30d).toBe(2500);
      expect(payload.mrr.startingMrrCents).toBe(2500);
      expect(payload.mrr.endingMrrCents).toBe(3000);
      expect(payload.mrr.expansionMrrCents).toBe(500);
      expect(payload.mrr.newMrrCents).toBe(0);
      expect(payload.mrr.contractionMrrCents).toBe(0);
      expect(payload.mrr.churnedMrrCents).toBe(0);
      expect(payload.mrr.payingCustomers).toBe(1);
      expect(payload.mrr.paidSeats).toBe(2);
      expect(payload.mrr.trialCount).toBe(1);
      expect(payload.sources.stripe).toBe("ok");
      expect(payload.rollupId).toBe("rollup-2026-12-16");
    })
);

it.effect("marks health snapshots older than 36 hours as stale", () =>
  Effect.gen(function* marksStaleHealth() {
    const readers = baseReaders();

    const payload = yield* collectDailyRollup({
      date: "2026-12-18",
      generatedAt: "2026-12-18T06:00:00.000Z",
      readers: {
        ...readers,
        health: healthReader({
          ...makeHealthSnapshot(),
          speedFreshAt: "2026-12-16T02:00:00.000Z",
          verifyFreshAt: "2026-12-16T03:00:00.000Z",
        }),
      },
    });

    expect(payload.sources.health).toBe("stale");
    expect(payload.sources.productHealth).toBe("stale");
    expect(payload.productHealth.speedSurfaces).toHaveLength(2);
  })
);

it.effect("is deterministic for identical inputs", () =>
  Effect.gen(function* isDeterministic() {
    const input = makeInput();
    const first = yield* collectDailyRollup(input);
    const second = yield* collectDailyRollup(input);

    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  })
);

it.effect(
  "extracts company domains and excludes internal, test, and comped flags",
  () =>
    Effect.sync(() => {
      expect(extractCompanyDomain("Owner@Acme.Example")).toBe("acme.example");
      expect(extractCompanyDomain("someone@gmail.com")).toBe("personal");
      expect(extractCompanyDomain(null)).toBe("personal");
      expect(FREEMAIL_DOMAINS.has("proton.me")).toBe(true);
      expect(
        isExcludedAccount({ comped: false, internal: false, test: false })
      ).toBe(false);
      expect(
        isExcludedAccount({ comped: true, internal: false, test: false })
      ).toBe(true);
    })
);
