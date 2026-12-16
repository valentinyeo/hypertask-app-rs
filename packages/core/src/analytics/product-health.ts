import { Schema } from "effect";

export const SpeedDevice = Schema.Literals(["desktop", "mobile"]);

export const SpeedDeviceSchema = SpeedDevice;

export type SpeedDeviceType = typeof SpeedDevice.Type;

export const SpeedSurfaceMetric = Schema.Struct({
  budgetMs: Schema.Number,
  device: SpeedDevice,
  p50Ms: Schema.NullOr(Schema.Number),
  passing: Schema.NullOr(Schema.Boolean),
  surface: Schema.String,
});

export const SpeedSurfaceMetricSchema = SpeedSurfaceMetric;

export type SpeedSurfaceMetricType = typeof SpeedSurfaceMetric.Type;

export const VerifyRunSummary = Schema.Struct({
  date: Schema.String,
  failedFlows: Schema.Number,
  passRate: Schema.NullOr(Schema.Number),
  passedFlows: Schema.Number,
  totalFlows: Schema.Number,
});

export const VerifyRunSummarySchema = VerifyRunSummary;

export type VerifyRunSummaryType = typeof VerifyRunSummary.Type;

export const ProductHealthSnapshot = Schema.Struct({
  date: Schema.String,
  speedFreshAt: Schema.NullOr(Schema.String),
  speedSurfaces: Schema.Array(SpeedSurfaceMetric),
  verifyFreshAt: Schema.NullOr(Schema.String),
  verifyRuns: Schema.Array(VerifyRunSummary),
});

export const ProductHealthSnapshotSchema = ProductHealthSnapshot;

export type ProductHealthSnapshotType = typeof ProductHealthSnapshot.Type;
