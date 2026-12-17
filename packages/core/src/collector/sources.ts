import { Schema } from "effect";
import type { Effect } from "effect";

import { CohortRetentionRow, FunnelStage } from "../analytics/growth.js";
import { CustomerMrrPoint } from "../analytics/mrr.js";
import {
  SpeedSurfaceMetric,
  VerifyRunSummary,
} from "../analytics/product-health.js";

export const CollectorSource = Schema.Literals([
  "stripe",
  "neon",
  "posthog",
  "health",
  "rollup",
]);

export type CollectorSourceType = typeof CollectorSource.Type;

export class CollectorSourceError extends Schema.TaggedError<
  CollectorSourceError,
  { readonly brand: unique symbol }
>()("CollectorSourceError", {
  cause: Schema.Defect(),
  detail: Schema.String,
  source: CollectorSource,
}) {
  override get message() {
    return `The ${this.source} snapshot failed. ${this.detail}`;
  }
}

export const DailyCount = Schema.Struct({
  count: Schema.Number,
  date: Schema.String,
});

export type DailyCountType = typeof DailyCount.Type;

export const StripeCustomerSnapshot = Schema.Struct({
  active: Schema.Boolean,
  canceled: Schema.Boolean,
  comped: Schema.Boolean,
  customerId: Schema.String,
  email: Schema.String,
  internal: Schema.Boolean,
  ltvCents: Schema.Number,
  mrrCents: Schema.Number,
  name: Schema.String,
  seats: Schema.Number,
  stripeUrl: Schema.NullOr(Schema.String),
  test: Schema.Boolean,
  trial: Schema.Boolean,
});

export type StripeCustomerSnapshotType = typeof StripeCustomerSnapshot.Type;

export const StripeSnapshot = Schema.Struct({
  canceledCount: Schema.Number,
  convertedTrialCount: Schema.Number,
  currentMrrPoints: Schema.Array(CustomerMrrPoint),
  customers: Schema.Array(StripeCustomerSnapshot),
  dailyPaidInvoices: Schema.Array(DailyCount),
  previousMrrPoints: Schema.Array(CustomerMrrPoint),
  trialCount: Schema.Number,
});

export type StripeSnapshotType = typeof StripeSnapshot.Type;

export const CustomerTaskActivity = Schema.Struct({
  activeTasks30d: Schema.Number,
  customerId: Schema.String,
  lastActiveAt: Schema.NullOr(Schema.String),
  priorTasks30d: Schema.Number,
});

export type CustomerTaskActivityType = typeof CustomerTaskActivity.Type;

export const TeamAiUsageSnapshot = Schema.Struct({
  aiCostCents30d: Schema.Number,
  customerId: Schema.String,
  teamId: Schema.String,
});

export type TeamAiUsageSnapshotType = typeof TeamAiUsageSnapshot.Type;

export const NeonSnapshot = Schema.Struct({
  aiCosts: Schema.Array(TeamAiUsageSnapshot),
  cohorts: Schema.Array(CohortRetentionRow),
  customerActivity: Schema.Array(CustomerTaskActivity),
  dailyActivations: Schema.Array(DailyCount),
  dailySignups: Schema.Array(DailyCount),
});

export type NeonSnapshotType = typeof NeonSnapshot.Type;

export const PostHogSnapshot = Schema.Struct({
  dailyActivations: Schema.Array(DailyCount),
  dailySignups: Schema.Array(DailyCount),
  funnel: Schema.Array(FunnelStage),
});

export type PostHogSnapshotType = typeof PostHogSnapshot.Type;

export const HealthSnapshot = Schema.Struct({
  speedFreshAt: Schema.NullOr(Schema.String),
  speedSurfaces: Schema.Array(SpeedSurfaceMetric),
  verifyFreshAt: Schema.NullOr(Schema.String),
  verifyRuns: Schema.Array(VerifyRunSummary),
});

export type HealthSnapshotType = typeof HealthSnapshot.Type;

export interface SnapshotReadInput {
  readonly date: string;
}

export interface StripeSnapshotReader {
  readonly read: (
    input: SnapshotReadInput
  ) => Effect.Effect<StripeSnapshotType, CollectorSourceError>;
}

export interface NeonSnapshotReader {
  readonly read: (
    input: SnapshotReadInput
  ) => Effect.Effect<NeonSnapshotType, CollectorSourceError>;
}

export interface PostHogSnapshotReader {
  readonly read: (
    input: SnapshotReadInput
  ) => Effect.Effect<PostHogSnapshotType, CollectorSourceError>;
}

export interface HealthSnapshotReader {
  readonly read: (
    input: SnapshotReadInput
  ) => Effect.Effect<HealthSnapshotType, CollectorSourceError>;
}
