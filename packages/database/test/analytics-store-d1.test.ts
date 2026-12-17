import { expect, it } from "@effect/vitest";
import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import { Effect } from "effect";

import type {
  D1DatabaseLike,
  D1MutationResultLike,
  D1PreparedStatementLike,
  D1ResultLike,
  D1Row,
  D1SqlValue,
} from "../src/analytics-store-d1.js";
import { analyticsStoreD1Layer } from "../src/analytics-store-d1.js";
import { AnalyticsStore } from "../src/analytics-store.js";

type StatementKind =
  | "customersByDate"
  | "deleteCustomersByDate"
  | "insertCustomer"
  | "latestCustomer"
  | "latestGrowth"
  | "latestProductHealth"
  | "latestRollup"
  | "listMrrHistory"
  | "upsertGrowth"
  | "upsertMrr"
  | "upsertProductHealth"
  | "upsertRollupRun";

interface StoredCustomer {
  readonly date: string;
  readonly row: D1Row;
}

interface FakeD1State {
  readonly customers: Map<string, StoredCustomer>;
  readonly growth: Map<string, D1Row>;
  readonly mrr: Map<string, D1Row>;
  readonly productHealth: Map<string, D1Row>;
  readonly rollups: Map<string, D1Row>;
}

const at = (values: readonly D1SqlValue[], index: number): D1SqlValue =>
  values[index] ?? null;

const textValue = (value: D1SqlValue) => (value === null ? "" : String(value));

const numberValue = (value: D1SqlValue) => Number(value ?? 0);

const nullableTextValue = (value: D1SqlValue) =>
  value === null ? null : String(value);

const nullableNumberValue = (value: D1SqlValue) =>
  value === null ? null : Number(value);

const compareText = (left: string, right: string) => {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
};

const latestRow = (rows: readonly D1Row[]) => {
  const sorted = [...rows].toSorted((left, right) =>
    compareText(textValue(right.date ?? null), textValue(left.date ?? null))
  );

  return sorted[0] ?? null;
};

const statementKind = (sql: string): StatementKind => {
  if (sql.startsWith("INSERT INTO rollup_runs")) {
    return "upsertRollupRun";
  }

  if (sql.startsWith("INSERT INTO daily_mrr_snapshots")) {
    return "upsertMrr";
  }

  if (sql.startsWith("DELETE FROM daily_customer_health")) {
    return "deleteCustomersByDate";
  }

  if (sql.startsWith("INSERT INTO daily_customer_health")) {
    return "insertCustomer";
  }

  if (sql.startsWith("INSERT INTO daily_growth_snapshots")) {
    return "upsertGrowth";
  }

  if (sql.startsWith("INSERT INTO daily_product_health")) {
    return "upsertProductHealth";
  }

  if (sql.includes("FROM rollup_runs")) {
    return "latestRollup";
  }

  if (sql.includes("FROM daily_mrr_snapshots")) {
    return "listMrrHistory";
  }

  if (sql.includes("FROM daily_customer_health WHERE date")) {
    return "customersByDate";
  }

  if (sql.includes("FROM daily_customer_health WHERE customer_id")) {
    return "latestCustomer";
  }

  if (sql.includes("FROM daily_growth_snapshots")) {
    return "latestGrowth";
  }

  return "latestProductHealth";
};

const upsertRollupRun = (state: FakeD1State, values: readonly D1SqlValue[]) => {
  state.rollups.set(textValue(at(values, 0)), {
    date: textValue(at(values, 1)),
    payloadJson: textValue(at(values, 4)),
    rollupId: textValue(at(values, 0)),
  });
};

const upsertMrr = (state: FakeD1State, values: readonly D1SqlValue[]) => {
  state.mrr.set(textValue(at(values, 0)), {
    churnedMrrCents: numberValue(at(values, 6)),
    contractionMrrCents: numberValue(at(values, 5)),
    date: textValue(at(values, 0)),
    endingMrrCents: numberValue(at(values, 7)),
    expansionMrrCents: numberValue(at(values, 4)),
    newMrrCents: numberValue(at(values, 3)),
    nrrRatio: nullableNumberValue(at(values, 12)),
    paidSeats: numberValue(at(values, 8)),
    payingCustomers: numberValue(at(values, 9)),
    startingMrrCents: numberValue(at(values, 2)),
    trialConversionRate: nullableNumberValue(at(values, 11)),
    trialCount: numberValue(at(values, 10)),
  });
};

const deleteCustomersByDate = (
  state: FakeD1State,
  values: readonly D1SqlValue[]
) => {
  const date = textValue(at(values, 0));

  for (const [key, entry] of state.customers) {
    if (entry.date === date) {
      state.customers.delete(key);
    }
  }
};

const insertCustomer = (state: FakeD1State, values: readonly D1SqlValue[]) => {
  state.customers.set(textValue(at(values, 0)), {
    date: textValue(at(values, 2)),
    row: {
      activeTasks30d: numberValue(at(values, 11)),
      aiCostCents30d: numberValue(at(values, 15)),
      companyDomain: textValue(at(values, 6)),
      customerId: textValue(at(values, 3)),
      daysSinceActive: nullableNumberValue(at(values, 14)),
      email: textValue(at(values, 5)),
      grossMarginCents30d: numberValue(at(values, 16)),
      grossMarginRatio: nullableNumberValue(at(values, 17)),
      healthFlag: textValue(at(values, 18)),
      lastActiveAt: nullableTextValue(at(values, 13)),
      ltvCents: numberValue(at(values, 9)),
      mrrCents: numberValue(at(values, 8)),
      name: textValue(at(values, 4)),
      priorTasks30d: numberValue(at(values, 12)),
      seats: numberValue(at(values, 10)),
      segment: textValue(at(values, 7)),
      stripeUrl: nullableTextValue(at(values, 19)),
    },
  });
};

const upsertGrowth = (state: FakeD1State, values: readonly D1SqlValue[]) => {
  state.growth.set(textValue(at(values, 0)), {
    date: textValue(at(values, 2)),
    payloadJson: textValue(at(values, 4)),
    windowDays: numberValue(at(values, 3)),
  });
};

const upsertProductHealth = (
  state: FakeD1State,
  values: readonly D1SqlValue[]
) => {
  state.productHealth.set(textValue(at(values, 0)), {
    date: textValue(at(values, 2)),
    payloadJson: textValue(at(values, 3)),
  });
};

const applyMutation = (
  state: FakeD1State,
  kind: StatementKind,
  values: readonly D1SqlValue[]
) => {
  if (kind === "upsertRollupRun") {
    upsertRollupRun(state, values);

    return;
  }

  if (kind === "upsertMrr") {
    upsertMrr(state, values);

    return;
  }

  if (kind === "deleteCustomersByDate") {
    deleteCustomersByDate(state, values);

    return;
  }

  if (kind === "insertCustomer") {
    insertCustomer(state, values);

    return;
  }

  if (kind === "upsertGrowth") {
    upsertGrowth(state, values);

    return;
  }

  upsertProductHealth(state, values);
};

const payloadRow = (row: D1Row | null): D1Row | null => {
  if (row === null) {
    return null;
  }

  return { payloadJson: textValue(row.payloadJson ?? null) };
};

const queryAll = (
  state: FakeD1State,
  kind: StatementKind,
  values: readonly D1SqlValue[]
): D1ResultLike => {
  if (kind === "listMrrHistory") {
    const limit = numberValue(at(values, 0));

    const sorted = [...state.mrr.values()].toSorted((left, right) =>
      compareText(textValue(right.date ?? null), textValue(left.date ?? null))
    );

    return { results: sorted.slice(0, limit) };
  }

  if (kind === "customersByDate") {
    const date = textValue(at(values, 0));
    const matches: D1Row[] = [];

    for (const entry of state.customers.values()) {
      if (entry.date === date) {
        matches.push(entry.row);
      }
    }

    return {
      results: matches.toSorted((left, right) => {
        const mrrDifference =
          numberValue(right.mrrCents ?? null) -
          numberValue(left.mrrCents ?? null);

        if (mrrDifference !== 0) {
          return mrrDifference;
        }

        return compareText(
          textValue(left.customerId ?? null),
          textValue(right.customerId ?? null)
        );
      }),
    };
  }

  return { results: [] };
};

const queryFirst = (
  state: FakeD1State,
  kind: StatementKind,
  values: readonly D1SqlValue[]
): D1Row | null => {
  if (kind === "latestRollup") {
    return payloadRow(latestRow([...state.rollups.values()]));
  }

  if (kind === "latestGrowth") {
    const windowDays = numberValue(at(values, 0));

    const matches = [...state.growth.values()].filter(
      (row) => numberValue(row.windowDays ?? null) === windowDays
    );

    return payloadRow(latestRow(matches));
  }

  if (kind === "latestProductHealth") {
    return payloadRow(latestRow([...state.productHealth.values()]));
  }

  if (kind === "latestCustomer") {
    const customerId = textValue(at(values, 0));
    let latest: StoredCustomer | null = null;

    for (const entry of state.customers.values()) {
      if (textValue(entry.row.customerId ?? null) !== customerId) {
        continue;
      }

      if (latest === null || entry.date > latest.date) {
        latest = entry;
      }
    }

    return latest?.row ?? null;
  }

  return null;
};

const makeFakeD1 = () => {
  const state: FakeD1State = {
    customers: new Map(),
    growth: new Map(),
    mrr: new Map(),
    productHealth: new Map(),
    rollups: new Map(),
  };

  const executors = new WeakMap<D1PreparedStatementLike, () => void>();

  const makeStatement = (
    kind: StatementKind,
    values: readonly D1SqlValue[]
  ): D1PreparedStatementLike => {
    const statement: D1PreparedStatementLike = {
      all: () => Promise.resolve(queryAll(state, kind, values)),
      bind: (...next) => makeStatement(kind, [...values, ...next]),
      first: () => Promise.resolve(queryFirst(state, kind, values)),
      run: () => {
        applyMutation(state, kind, values);

        return Promise.resolve({ success: true });
      },
    };

    executors.set(statement, () => {
      applyMutation(state, kind, values);
    });

    return statement;
  };

  const db: D1DatabaseLike = {
    batch: (statements) => {
      const results: D1MutationResultLike[] = [];

      for (const statement of statements) {
        const execute = executors.get(statement);

        if (execute !== undefined) {
          execute();
        }

        results.push({ success: true });
      }

      return Promise.resolve(results);
    },
    prepare: (sql) => makeStatement(statementKind(sql), []),
  };

  return { db, state };
};

const makeCustomer = (
  customerId: string,
  date: string,
  overrides: Partial<CustomerHealthRecordType> = {}
): CustomerHealthRecordType => ({
  activeTasks30d: 12,
  aiCostCents30d: 1000,
  companyDomain: "alpha.example",
  customerId,
  daysSinceActive: 0,
  email: `${customerId}@alpha.example`,
  grossMarginCents30d: 4000,
  grossMarginRatio: 0.8,
  healthFlag: "healthy",
  lastActiveAt: `${date}T08:00:00.000Z`,
  ltvCents: 24_000,
  mrrCents: 5000,
  name: `Customer ${customerId}`,
  priorTasks30d: 10,
  seats: 4,
  segment: "paying",
  stripeUrl: null,
  ...overrides,
});

const makePayload = (
  date: string,
  mrrCents: number,
  customers: readonly CustomerHealthRecordType[]
): DailyRollupPayloadType => ({
  customers: [...customers],
  date,
  generatedAt: `${date}T00:00:00.000Z`,
  growth: {
    cohorts: [
      {
        cohortSize: 4,
        cohortWeek: date,
        d1Retained: 3,
        segment: "paid",
        w12Retained: null,
        w1Retained: 2,
        w4Retained: null,
        w8Retained: null,
      },
    ],
    date,
    funnel: [{ count: 50, key: "visit", label: "Visit", previousCount: 40 }],
    integrity: [
      {
        day: date,
        dbActivations: 3,
        dbSignups: 4,
        posthogActivations: 3,
        posthogSignups: 4,
        status: "ok",
        stripePaidInvoices: 2,
      },
    ],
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
    paidSeats: 4,
    payingCustomers: customers.length,
    startingMrrCents: mrrCents,
    trialConversionRate: null,
    trialCount: 0,
  },
  productHealth: {
    date,
    speedFreshAt: `${date}T02:00:00.000Z`,
    speedSurfaces: [
      {
        budgetMs: 2000,
        device: "desktop",
        p50Ms: 1200,
        passing: true,
        surface: "Board",
      },
    ],
    verifyFreshAt: `${date}T03:00:00.000Z`,
    verifyRuns: [
      {
        date,
        failedFlows: 0,
        passRate: 1,
        passedFlows: 3,
        totalFlows: 3,
      },
    ],
  },
  rollupId: `rollup-${date}`,
  sources: {
    customers: "ok",
    growth: "ok",
    mrr: "ok",
    productHealth: "ok",
  },
});

it.effect("returns null and empty reads on an empty D1 database", () => {
  const { db } = makeFakeD1();

  return Effect.gen(function* readsEmptyDatabase() {
    const store = yield* AnalyticsStore;

    const latestRollup = yield* store.getLatestRollup();
    const mrrHistory = yield* store.listMrrHistory(10);
    const customers = yield* store.listCustomers("2026-12-16");
    const customer = yield* store.getCustomer("cust-1");
    const growth = yield* store.getLatestGrowth(30);
    const productHealth = yield* store.getLatestProductHealth();

    expect(latestRollup).toBeNull();
    expect(mrrHistory).toEqual([]);
    expect(customers).toEqual([]);
    expect(customer).toBeNull();
    expect(growth).toBeNull();
    expect(productHealth).toBeNull();
  }).pipe(Effect.provide(analyticsStoreD1Layer(db)));
});

it.effect("upserts a rollup idempotently and reads every projection", () => {
  const { db, state } = makeFakeD1();
  const customer = makeCustomer("cust-1", "2026-12-16");

  const olderCustomer = makeCustomer("cust-1", "2026-12-15", {
    mrrCents: 4000,
    name: "Older Customer",
  });

  const older = makePayload("2026-12-15", 4000, [olderCustomer]);
  const payload = makePayload("2026-12-16", 5000, [customer]);

  return Effect.gen(function* readsD1Store() {
    const store = yield* AnalyticsStore;

    yield* store.upsertDailyRollup(older);
    yield* store.upsertDailyRollup(payload);
    yield* store.upsertDailyRollup(payload);

    expect(state.rollups.size).toBe(2);
    expect(state.customers.size).toBe(2);
    expect(state.mrr.size).toBe(2);

    const latestRollup = yield* store.getLatestRollup();
    const history = yield* store.listMrrHistory(10);
    const customers = yield* store.listCustomers("2026-12-16");
    const found = yield* store.getCustomer("cust-1");
    const growth = yield* store.getLatestGrowth(30);
    const productHealth = yield* store.getLatestProductHealth();

    expect(latestRollup).toEqual(payload);
    expect(history.map((snapshot) => snapshot.date)).toEqual([
      "2026-12-16",
      "2026-12-15",
    ]);
    expect(history.map((snapshot) => snapshot.endingMrrCents)).toEqual([
      5000, 4000,
    ]);
    expect(customers).toEqual([customer]);
    expect(found).toEqual(customer);
    expect(growth).toEqual(payload.growth);
    expect(productHealth).toEqual(payload.productHealth);
  }).pipe(Effect.provide(analyticsStoreD1Layer(db)));
});
