import { Schema } from "effect";

export const CohortSegment = Schema.Literals(["paid", "trial"]);

export const CohortSegmentSchema = CohortSegment;

export type CohortSegmentType = typeof CohortSegment.Type;

export const TrackingIntegrityStatus = Schema.Literals([
  "ok",
  "gap",
  "unavailable",
]);

export const TrackingIntegrityStatusSchema = TrackingIntegrityStatus;

export type TrackingIntegrityStatusType = typeof TrackingIntegrityStatus.Type;

export const FunnelStage = Schema.Struct({
  count: Schema.NullOr(Schema.Number),
  key: Schema.String,
  label: Schema.String,
  previousCount: Schema.NullOr(Schema.Number),
});

export const FunnelStageSchema = FunnelStage;

export type FunnelStageType = typeof FunnelStage.Type;

export const CohortRetentionRow = Schema.Struct({
  cohortSize: Schema.Number,
  cohortWeek: Schema.String,
  d1Retained: Schema.NullOr(Schema.Number),
  segment: CohortSegment,
  w12Retained: Schema.NullOr(Schema.Number),
  w1Retained: Schema.NullOr(Schema.Number),
  w4Retained: Schema.NullOr(Schema.Number),
  w8Retained: Schema.NullOr(Schema.Number),
});

export const CohortRetentionRowSchema = CohortRetentionRow;

export type CohortRetentionRowType = typeof CohortRetentionRow.Type;

export const TrackingIntegrityRow = Schema.Struct({
  day: Schema.String,
  dbActivations: Schema.Number,
  dbSignups: Schema.Number,
  posthogActivations: Schema.NullOr(Schema.Number),
  posthogSignups: Schema.NullOr(Schema.Number),
  status: TrackingIntegrityStatus,
  stripePaidInvoices: Schema.NullOr(Schema.Number),
});

export const TrackingIntegrityRowSchema = TrackingIntegrityRow;

export type TrackingIntegrityRowType = typeof TrackingIntegrityRow.Type;

export const GrowthSnapshot = Schema.Struct({
  cohorts: Schema.Array(CohortRetentionRow),
  date: Schema.String,
  funnel: Schema.Array(FunnelStage),
  integrity: Schema.Array(TrackingIntegrityRow),
  windowDays: Schema.Number,
});

export const GrowthSnapshotSchema = GrowthSnapshot;

export type GrowthSnapshotType = typeof GrowthSnapshot.Type;
