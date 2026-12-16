import { Schema } from "effect";

export const SpeedDevice = Schema.Literals(["desktop", "mobile"]);

export const SpeedSurfaceMetric = Schema.Struct({
  budgetMs: Schema.Finite,
  device: SpeedDevice,
  p50Ms: Schema.NullOr(Schema.Finite),
  passing: Schema.NullOr(Schema.Boolean),
  surface: Schema.String,
});

export type SpeedSurfaceMetricValue = typeof SpeedSurfaceMetric.Type;

export const VerifyRunSummary = Schema.Struct({
  date: Schema.String,
  failedFlows: Schema.Finite,
  passRate: Schema.NullOr(Schema.Finite),
  passedFlows: Schema.Finite,
  totalFlows: Schema.Finite,
});

export type VerifyRunSummaryValue = typeof VerifyRunSummary.Type;

export const ProductHealthSnapshot = Schema.Struct({
  date: Schema.String,
  speedFreshAt: Schema.NullOr(Schema.String),
  speedSurfaces: Schema.Array(SpeedSurfaceMetric),
  verifyFreshAt: Schema.NullOr(Schema.String),
  verifyRuns: Schema.Array(VerifyRunSummary),
});

export type ProductHealthSnapshotValue = typeof ProductHealthSnapshot.Type;

export const ProductHealthProps = Schema.Struct({
  snapshot: Schema.NullOr(ProductHealthSnapshot),
});

export const ProductHealthModel = Schema.Struct({});

export const ProductHealthMessage = Schema.Never;
