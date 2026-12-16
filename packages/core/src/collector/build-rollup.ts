import { Effect, Schema } from "effect";

import {
  classifyCustomerHealth,
  computeGrossMargin,
} from "../analytics/customers.js";
import type {
  CustomerHealthRecordType,
  CustomerSegmentType,
} from "../analytics/customers.js";
import type {
  FunnelStageType,
  TrackingIntegrityRowType,
} from "../analytics/growth.js";
import { computeMrrMovement } from "../analytics/mrr.js";
import type {
  CustomerMrrPointType,
  MrrMovementSnapshotType,
} from "../analytics/mrr.js";
import type { ProductHealthSnapshotType } from "../analytics/product-health.js";
import { DailyRollupPayload } from "../analytics/rollup.js";
import type {
  DailyRollupPayloadType,
  RollupSourcesType,
  SourceStatusType,
} from "../analytics/rollup.js";
import { extractCompanyDomain, isExcludedAccount } from "./exclusions.js";
import type {
  CollectorSourceError,
  CustomerTaskActivityType,
  DailyCountType,
  HealthSnapshotReader,
  HealthSnapshotType,
  NeonSnapshotReader,
  NeonSnapshotType,
  PostHogSnapshotReader,
  PostHogSnapshotType,
  StripeCustomerSnapshotType,
  StripeSnapshotReader,
  StripeSnapshotType,
  TeamAiUsageSnapshotType,
} from "./sources.js";

const DAY_MS = 86_400_000;

const HOUR_MS = 3_600_000;

const HEALTH_STALE_MS = 36 * HOUR_MS;

const DEFAULT_WINDOW_DAYS = 30;

const UNAVAILABLE_FUNNEL_STAGES = [
  {
    count: null,
    key: "signup",
    label: "Signed up",
    previousCount: null,
  },
  {
    count: null,
    key: "activation",
    label: "Activated",
    previousCount: null,
  },
  {
    count: null,
    key: "paid",
    label: "Paid",
    previousCount: null,
  },
] satisfies readonly FunnelStageType[];

export interface DailyRollupReaders {
  readonly health: HealthSnapshotReader;
  readonly neon: NeonSnapshotReader;
  readonly posthog: PostHogSnapshotReader;
  readonly stripe: StripeSnapshotReader;
}

export interface DailyRollupInput {
  readonly date: string;
  readonly generatedAt: string;
  readonly readers: DailyRollupReaders;
  readonly rollupId?: string;
  readonly windowDays?: number;
}

interface CustomerJoinInput {
  readonly generatedAt: string;
  readonly neon: NeonSnapshotType | null;
  readonly stripe: StripeSnapshotType | null;
}

interface MrrJoinInput {
  readonly date: string;
  readonly stripe: StripeSnapshotType | null;
}

interface GrowthJoinInput {
  readonly date: string;
  readonly neon: NeonSnapshotType | null;
  readonly posthog: PostHogSnapshotType | null;
  readonly stripe: StripeSnapshotType | null;
  readonly windowDays: number;
}

interface IntegrityRowInput {
  readonly date: string;
  readonly neon: NeonSnapshotType;
  readonly posthog: PostHogSnapshotType | null;
  readonly stripe: StripeSnapshotType | null;
}

interface IntegrityStatusInput {
  readonly dbActivations: number;
  readonly dbSignups: number;
  readonly posthogActivations: number | null;
  readonly posthogSignups: number | null;
  readonly stripePaidInvoices: number | null;
}

const compareText = (left: string, right: string) => {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
};

const parseUtcIsoMillis = (value: string): number | null => {
  const match =
    /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})T(?<hour>\d{2}):(?<minute>\d{2}):(?<second>\d{2})(?:\.(?<fraction>\d{1,3}))?Z$/u.exec(
      value
    );

  if (match?.groups === undefined) {
    return null;
  }

  const year = Number(match.groups.year ?? "0");
  const month = Number(match.groups.month ?? "0");
  const day = Number(match.groups.day ?? "0");
  const hour = Number(match.groups.hour ?? "0");
  const minute = Number(match.groups.minute ?? "0");
  const second = Number(match.groups.second ?? "0");
  const milliseconds = Number((match.groups.fraction ?? "0").padEnd(3, "0"));
  const adjustedYear = month <= 2 ? year - 1 : year;
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const monthPrime = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * monthPrime + 2) / 5) + day - 1;

  const dayOfEra =
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear;

  const days = era * 146_097 + dayOfEra - 719_468;

  return (
    days * DAY_MS +
    hour * HOUR_MS +
    minute * 60_000 +
    second * 1000 +
    milliseconds
  );
};

const computeDaysSince = (
  lastActiveAt: string | null,
  referenceIso: string
): number | null => {
  if (lastActiveAt === null) {
    return null;
  }

  const activeMs = parseUtcIsoMillis(lastActiveAt);
  const referenceMs = parseUtcIsoMillis(referenceIso);

  if (activeMs === null || referenceMs === null) {
    return null;
  }

  const elapsedMs = referenceMs - activeMs;

  if (elapsedMs <= 0) {
    return 0;
  }

  return Math.floor(elapsedMs / DAY_MS);
};

const isTimestampStale = (
  timestamp: string | null,
  referenceIso: string
): boolean => {
  if (timestamp === null) {
    return false;
  }

  const timestampMs = parseUtcIsoMillis(timestamp);
  const referenceMs = parseUtcIsoMillis(referenceIso);

  if (timestampMs === null || referenceMs === null) {
    return true;
  }

  return referenceMs - timestampMs > HEALTH_STALE_MS;
};

const resolveHealthStatus = (
  snapshot: HealthSnapshotType | null,
  generatedAt: string
): SourceStatusType => {
  if (snapshot === null) {
    return "unavailable";
  }

  if (
    isTimestampStale(snapshot.speedFreshAt, generatedAt) ||
    isTimestampStale(snapshot.verifyFreshAt, generatedAt)
  ) {
    return "stale";
  }

  return "ok";
};

const statusOf = (
  snapshot: NeonSnapshotType | PostHogSnapshotType | StripeSnapshotType | null
): SourceStatusType => {
  if (snapshot === null) {
    return "unavailable";
  }

  return "ok";
};

const isolateSource = <A>(
  effect: Effect.Effect<A, CollectorSourceError>
): Effect.Effect<A | null> =>
  Effect.match(effect, {
    onFailure: () => null,
    onSuccess: (value) => value,
  });

const collectExcludedIds = (
  customers: readonly StripeCustomerSnapshotType[]
): ReadonlySet<string> => {
  const excludedIds = new Set<string>();

  for (const customer of customers) {
    if (isExcludedAccount(customer)) {
      excludedIds.add(customer.customerId);
    }
  }

  return excludedIds;
};

const collectEligibleCustomers = (
  customers: readonly StripeCustomerSnapshotType[]
): StripeCustomerSnapshotType[] => {
  const eligible: StripeCustomerSnapshotType[] = [];

  for (const customer of customers) {
    if (!isExcludedAccount(customer)) {
      eligible.push(customer);
    }
  }

  return eligible;
};

const countExcludedTrials = (
  customers: readonly StripeCustomerSnapshotType[]
): number => {
  let count = 0;

  for (const customer of customers) {
    if (isExcludedAccount(customer) && customer.trial) {
      count += 1;
    }
  }

  return count;
};

const buildActivityMap = (
  activities: readonly CustomerTaskActivityType[]
): ReadonlyMap<string, CustomerTaskActivityType> => {
  const activityById = new Map<string, CustomerTaskActivityType>();

  for (const activity of activities) {
    activityById.set(activity.customerId, activity);
  }

  return activityById;
};

const buildAiCostMap = (
  costs: readonly TeamAiUsageSnapshotType[]
): ReadonlyMap<string, number> => {
  const costById = new Map<string, number>();

  for (const cost of costs) {
    const existing = costById.get(cost.customerId) ?? 0;

    costById.set(cost.customerId, existing + cost.aiCostCents30d);
  }

  return costById;
};

const resolveSegment = (
  customer: StripeCustomerSnapshotType
): CustomerSegmentType => {
  if (customer.trial) {
    return "trial";
  }

  if (customer.active) {
    return "paying";
  }

  return "churned";
};

const buildCustomerRecords = (
  input: CustomerJoinInput
): readonly CustomerHealthRecordType[] => {
  if (input.stripe === null || input.neon === null) {
    return [];
  }

  const activityById = buildActivityMap(input.neon.customerActivity);
  const aiCostById = buildAiCostMap(input.neon.aiCosts);

  const eligible = collectEligibleCustomers(input.stripe.customers).toSorted(
    (left, right) => compareText(left.customerId, right.customerId)
  );

  const records: CustomerHealthRecordType[] = [];

  for (const customer of eligible) {
    const activity = activityById.get(customer.customerId);
    const activeTasks30d = activity?.activeTasks30d ?? 0;
    const priorTasks30d = activity?.priorTasks30d ?? 0;
    const lastActiveAt = activity?.lastActiveAt ?? null;
    const daysSinceActive = computeDaysSince(lastActiveAt, input.generatedAt);
    const aiCostCents30d = aiCostById.get(customer.customerId) ?? 0;
    const mrrCents = customer.active ? customer.mrrCents : 0;
    const margin = computeGrossMargin(mrrCents, aiCostCents30d);
    const segment = resolveSegment(customer);

    const healthFlag = classifyCustomerHealth({
      activeTasks30d,
      daysSinceActive,
      grossMarginRatio: margin.grossMarginRatio,
      priorTasks30d,
      segment,
    });

    records.push({
      activeTasks30d,
      aiCostCents30d,
      companyDomain: extractCompanyDomain(customer.email),
      customerId: customer.customerId,
      daysSinceActive,
      email: customer.email,
      grossMarginCents30d: margin.grossMarginCents30d,
      grossMarginRatio: margin.grossMarginRatio,
      healthFlag,
      lastActiveAt,
      ltvCents: customer.ltvCents,
      mrrCents,
      name: customer.name,
      priorTasks30d,
      seats: customer.seats,
      segment,
      stripeUrl: customer.stripeUrl,
    });
  }

  return records;
};

const excludeMrrPoints = (
  points: readonly CustomerMrrPointType[],
  excludedIds: ReadonlySet<string>
): readonly CustomerMrrPointType[] => {
  const kept: CustomerMrrPointType[] = [];

  for (const point of points) {
    if (!excludedIds.has(point.customerId)) {
      kept.push(point);
    }
  }

  return kept;
};

const buildMrrSnapshot = (input: MrrJoinInput): MrrMovementSnapshotType => {
  if (input.stripe === null) {
    return computeMrrMovement({
      date: input.date,
      trialCount: 0,
    });
  }

  const excludedIds = collectExcludedIds(input.stripe.customers);
  const excludedTrialCount = countExcludedTrials(input.stripe.customers);
  const trialCount = Math.max(0, input.stripe.trialCount - excludedTrialCount);

  return computeMrrMovement({
    convertedTrialCount: input.stripe.convertedTrialCount,
    current: excludeMrrPoints(input.stripe.currentMrrPoints, excludedIds),
    date: input.date,
    previous: excludeMrrPoints(input.stripe.previousMrrPoints, excludedIds),
    trialCount,
  });
};

const lookupDailyCount = (
  rows: readonly DailyCountType[],
  date: string
): number | null => {
  for (const row of rows) {
    if (row.date === date) {
      return row.count;
    }
  }

  return null;
};

const collectIntegrityDates = (input: GrowthJoinInput): readonly string[] => {
  const dates = new Set<string>([input.date]);

  if (input.neon !== null) {
    for (const row of input.neon.dailySignups) {
      dates.add(row.date);
    }

    for (const row of input.neon.dailyActivations) {
      dates.add(row.date);
    }
  }

  if (input.posthog !== null) {
    for (const row of input.posthog.dailySignups) {
      dates.add(row.date);
    }

    for (const row of input.posthog.dailyActivations) {
      dates.add(row.date);
    }
  }

  if (input.stripe !== null) {
    for (const row of input.stripe.dailyPaidInvoices) {
      dates.add(row.date);
    }
  }

  return [...dates].toSorted();
};

const resolveIntegrityStatus = (
  counts: IntegrityStatusInput
): "ok" | "gap" | "unavailable" => {
  if (
    counts.posthogSignups === null ||
    counts.posthogActivations === null ||
    counts.stripePaidInvoices === null
  ) {
    return "unavailable";
  }

  if (
    counts.dbSignups !== counts.posthogSignups ||
    counts.dbActivations !== counts.posthogActivations
  ) {
    return "gap";
  }

  return "ok";
};

const buildIntegrityRow = (
  input: IntegrityRowInput
): TrackingIntegrityRowType => {
  const dbSignups = lookupDailyCount(input.neon.dailySignups, input.date) ?? 0;

  const dbActivations =
    lookupDailyCount(input.neon.dailyActivations, input.date) ?? 0;

  const posthogSignups =
    input.posthog === null
      ? null
      : lookupDailyCount(input.posthog.dailySignups, input.date);

  const posthogActivations =
    input.posthog === null
      ? null
      : lookupDailyCount(input.posthog.dailyActivations, input.date);

  const stripePaidInvoices =
    input.stripe === null
      ? null
      : lookupDailyCount(input.stripe.dailyPaidInvoices, input.date);

  const status = resolveIntegrityStatus({
    dbActivations,
    dbSignups,
    posthogActivations,
    posthogSignups,
    stripePaidInvoices,
  });

  return {
    day: input.date,
    dbActivations,
    dbSignups,
    posthogActivations,
    posthogSignups,
    status,
    stripePaidInvoices,
  };
};

const buildIntegrityRows = (
  input: GrowthJoinInput
): readonly TrackingIntegrityRowType[] => {
  if (input.neon === null) {
    return [];
  }

  const rows: TrackingIntegrityRowType[] = [];

  for (const date of collectIntegrityDates(input)) {
    rows.push(
      buildIntegrityRow({
        date,
        neon: input.neon,
        posthog: input.posthog,
        stripe: input.stripe,
      })
    );
  }

  return rows;
};

const buildGrowthSnapshot = (input: GrowthJoinInput) => ({
  cohorts: input.neon === null ? [] : input.neon.cohorts,
  date: input.date,
  funnel:
    input.posthog === null ? UNAVAILABLE_FUNNEL_STAGES : input.posthog.funnel,
  integrity: buildIntegrityRows(input),
  windowDays: input.windowDays,
});

const buildProductHealthSnapshot = (
  date: string,
  snapshot: HealthSnapshotType | null
): ProductHealthSnapshotType => {
  if (snapshot === null) {
    return {
      date,
      speedFreshAt: null,
      speedSurfaces: [],
      verifyFreshAt: null,
      verifyRuns: [],
    };
  }

  return {
    date,
    speedFreshAt: snapshot.speedFreshAt,
    speedSurfaces: snapshot.speedSurfaces,
    verifyFreshAt: snapshot.verifyFreshAt,
    verifyRuns: snapshot.verifyRuns,
  };
};

export const collectDailyRollup = Effect.fn("Collector.collectDailyRollup")(
  function* collectDailyRollup(input: DailyRollupInput) {
    const stripeSnapshot = yield* isolateSource(
      input.readers.stripe.read({ date: input.date })
    );

    const neonSnapshot = yield* isolateSource(
      input.readers.neon.read({ date: input.date })
    );

    const posthogSnapshot = yield* isolateSource(
      input.readers.posthog.read({ date: input.date })
    );

    const healthSnapshot = yield* isolateSource(
      input.readers.health.read({ date: input.date })
    );

    const stripeStatus = statusOf(stripeSnapshot);
    const neonStatus = statusOf(neonSnapshot);
    const posthogStatus = statusOf(posthogSnapshot);
    const healthStatus = resolveHealthStatus(healthSnapshot, input.generatedAt);

    const customers = buildCustomerRecords({
      generatedAt: input.generatedAt,
      neon: neonSnapshot,
      stripe: stripeSnapshot,
    });

    const mrr = buildMrrSnapshot({
      date: input.date,
      stripe: stripeSnapshot,
    });

    const growth = buildGrowthSnapshot({
      date: input.date,
      neon: neonSnapshot,
      posthog: posthogSnapshot,
      stripe: stripeSnapshot,
      windowDays: input.windowDays ?? DEFAULT_WINDOW_DAYS,
    });

    const productHealth = buildProductHealthSnapshot(
      input.date,
      healthSnapshot
    );

    const sources: RollupSourcesType = {
      customers:
        stripeStatus === "ok" && neonStatus === "ok" ? "ok" : "unavailable",
      growth:
        neonStatus === "ok" && posthogStatus === "ok" ? "ok" : "unavailable",
      health: healthStatus,
      mrr: stripeStatus,
      neon: neonStatus,
      posthog: posthogStatus,
      productHealth: healthStatus,
      stripe: stripeStatus,
    };

    return yield* Schema.decodeUnknownEffect(DailyRollupPayload)({
      customers,
      date: input.date,
      generatedAt: input.generatedAt,
      growth,
      mrr,
      productHealth,
      rollupId: input.rollupId ?? `rollup-${input.date}`,
      sources,
    });
  }
);

export const formatDryRunSummary = (
  payload: DailyRollupPayloadType
): string => {
  let totalAiCostCents30d = 0;
  let totalGrossMarginCents30d = 0;
  let atRiskCount = 0;

  for (const customer of payload.customers) {
    totalAiCostCents30d += customer.aiCostCents30d;
    totalGrossMarginCents30d += customer.grossMarginCents30d;

    if (customer.segment === "at_risk") {
      atRiskCount += 1;
    }
  }

  let integrityGaps = 0;

  for (const row of payload.growth.integrity) {
    if (row.status === "gap") {
      integrityGaps += 1;
    }
  }

  const stripeStatus = payload.sources.stripe ?? payload.sources.mrr;
  const neonStatus = payload.sources.neon ?? payload.sources.customers;
  const posthogStatus = payload.sources.posthog ?? payload.sources.growth;
  const healthStatus = payload.sources.health ?? payload.sources.productHealth;

  const lines = [
    "Nightly rollup dry run",
    `date: ${payload.date}`,
    `rollup: ${payload.rollupId}`,
    `sources: stripe=${stripeStatus} neon=${neonStatus} posthog=${posthogStatus} health=${healthStatus}`,
    `customers: ${payload.customers.length}`,
    `payingCustomers: ${payload.mrr.payingCustomers}`,
    `trialCount: ${payload.mrr.trialCount}`,
    `endingMrrCents: ${payload.mrr.endingMrrCents}`,
    `aiCostCents30d: ${totalAiCostCents30d}`,
    `grossMarginCents30d: ${totalGrossMarginCents30d}`,
    `atRiskCount: ${atRiskCount}`,
    `integrityRows: ${payload.growth.integrity.length}`,
    `integrityGaps: ${integrityGaps}`,
    `speedSurfaces: ${payload.productHealth.speedSurfaces.length}`,
    `verifyRuns: ${payload.productHealth.verifyRuns.length}`,
  ];

  return lines.join("\n");
};
