import { defineContract } from "@hypertask-analytics/capability/contract";
import { Schema } from "effect";

export {
  CohortRetentionRowSchema,
  CohortSegmentSchema,
  FunnelStageSchema,
  GrowthSnapshotSchema,
  TrackingIntegrityRowSchema,
  TrackingIntegrityStatusSchema,
} from "./analytics/growth.js";

export type {
  CohortRetentionRowType,
  CohortSegmentType,
  FunnelStageType,
  GrowthSnapshotType,
  TrackingIntegrityRowType,
  TrackingIntegrityStatusType,
} from "./analytics/growth.js";

export const HealthStatusSchema = Schema.Struct({
  service: Schema.Literal("hypertask-analytics"),
  status: Schema.Literal("ok"),
});

export type HealthStatus = typeof HealthStatusSchema.Type;

export const healthContract = defineContract("health", {
  annotations: { idempotent: true, readOnly: true },
  description: "Report service health",
  failure: Schema.Never,
  input: Schema.Struct({}),
  output: HealthStatusSchema,
});
