import { defineContract } from "@hypertask-analytics/capability/contract";
import { Schema } from "effect";

import {
  CompanySummary,
  CustomerHealthRecord,
  CustomerSegment,
} from "./analytics/customers.js";
import { GrowthSnapshot } from "./analytics/growth.js";
import { MrrMovementSnapshot } from "./analytics/mrr.js";
import { ProductHealthSnapshot } from "./analytics/product-health.js";
import { DailyRollupPayload } from "./analytics/rollup.js";

const UpsertDailyRollupOutput = Schema.Struct({
  date: Schema.String,
  ok: Schema.Literal(true),
  rollupId: Schema.String,
});

const OverviewOutput = Schema.Struct({
  generatedAt: Schema.NullOr(Schema.String),
  history: Schema.Array(MrrMovementSnapshot),
  latest: Schema.NullOr(MrrMovementSnapshot),
});

const GrowthOutput = Schema.Struct({
  snapshot: Schema.NullOr(GrowthSnapshot),
});

const CustomersOutput = Schema.Struct({
  companies: Schema.Array(CompanySummary),
  customers: Schema.Array(CustomerHealthRecord),
  date: Schema.NullOr(Schema.String),
});

const CustomerDetailOutput = Schema.Struct({
  customer: Schema.NullOr(CustomerHealthRecord),
});

const ProductHealthOutput = Schema.Struct({
  snapshot: Schema.NullOr(ProductHealthSnapshot),
});

const CustomerGroupBy = Schema.Literals(["customer", "company"]);

export const upsertDailyRollupContract = defineContract("upsertDailyRollup", {
  annotations: { idempotent: true },
  description: "Upsert one daily analytics rollup",
  failure: Schema.Never,
  http: { method: "PUT", path: "/api/rollup/daily" },
  input: DailyRollupPayload,
  output: UpsertDailyRollupOutput,
});

export const getOverviewContract = defineContract("getOverview", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read the latest MRR snapshot and history",
  failure: Schema.Never,
  http: { method: "GET", path: "/api/analytics/overview" },
  input: Schema.Struct({}),
  output: OverviewOutput,
});

export const getGrowthContract = defineContract("getGrowth", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read the latest growth snapshot",
  failure: Schema.Never,
  http: { method: "GET", path: "/api/analytics/growth" },
  input: Schema.Struct({
    windowDays: Schema.optional(Schema.Finite),
  }),
  output: GrowthOutput,
});

export const listCustomersContract = defineContract("listCustomers", {
  annotations: { idempotent: true, readOnly: true },
  description: "List customer health records and company summaries",
  failure: Schema.Never,
  http: { method: "GET", path: "/api/analytics/customers" },
  input: Schema.Struct({
    groupBy: Schema.optional(CustomerGroupBy),
    segment: Schema.optional(CustomerSegment),
  }),
  output: CustomersOutput,
});

export const getCustomerDetailContract = defineContract("getCustomerDetail", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read one customer health record",
  failure: Schema.Never,
  http: { method: "GET", path: "/api/analytics/customers/:customerId" },
  input: Schema.Struct({
    customerId: Schema.String,
  }),
  output: CustomerDetailOutput,
});

export const getProductHealthContract = defineContract("getProductHealth", {
  annotations: { idempotent: true, readOnly: true },
  description: "Read the latest product health snapshot",
  failure: Schema.Never,
  http: { method: "GET", path: "/api/analytics/product-health" },
  input: Schema.Struct({}),
  output: ProductHealthOutput,
});
