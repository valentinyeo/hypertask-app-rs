import { Schema } from "effect";

import { CustomerHealthRecord } from "./customers.js";
import { GrowthSnapshot } from "./growth.js";
import { MrrMovementSnapshot } from "./mrr.js";
import { ProductHealthSnapshot } from "./product-health.js";

export const SourceStatus = Schema.Literals(["ok", "stale", "unavailable"]);

export const SourceStatusSchema = SourceStatus;

export type SourceStatusType = typeof SourceStatus.Type;

export const RollupSources = Schema.Struct({
  customers: SourceStatus,
  growth: SourceStatus,
  health: Schema.optionalKey(SourceStatus),
  mrr: SourceStatus,
  neon: Schema.optionalKey(SourceStatus),
  posthog: Schema.optionalKey(SourceStatus),
  productHealth: SourceStatus,
  stripe: Schema.optionalKey(SourceStatus),
});

export const RollupSourcesSchema = RollupSources;

export type RollupSourcesType = typeof RollupSources.Type;

export const DailyRollupPayload = Schema.Struct({
  customers: Schema.Array(CustomerHealthRecord),
  date: Schema.String,
  generatedAt: Schema.String,
  growth: GrowthSnapshot,
  mrr: MrrMovementSnapshot,
  productHealth: ProductHealthSnapshot,
  rollupId: Schema.String,
  sources: RollupSources,
});

export const DailyRollupPayloadSchema = DailyRollupPayload;

export type DailyRollupPayloadType = typeof DailyRollupPayload.Type;
