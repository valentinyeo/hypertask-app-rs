import { defineContract } from "@hypertask-analytics/capability/contract";
import { Schema } from "effect";

export const HealthStatus = Schema.Struct({
  service: Schema.Literal("hypertask-analytics"),
  status: Schema.Literal("ok"),
});

export type HealthStatus = typeof HealthStatus.Type;

export const healthContract = defineContract("health", {
  annotations: { idempotent: true, readOnly: true },
  description: "Report service health",
  failure: Schema.Never,
  input: Schema.Struct({}),
  output: HealthStatus,
});
