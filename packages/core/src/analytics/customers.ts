import { Schema } from "effect";

export const CustomerSegment = Schema.Literals([
  "paying",
  "trial",
  "at_risk",
  "churned",
]);

export const CustomerSegmentSchema = CustomerSegment;

export type CustomerSegmentType = typeof CustomerSegment.Type;

export const CustomerHealthFlag = Schema.Literals([
  "healthy",
  "silent_payer",
  "usage_drop",
  "low_margin",
  "trial_hot",
]);

export const CustomerHealthFlagSchema = CustomerHealthFlag;

export type CustomerHealthFlagType = typeof CustomerHealthFlag.Type;

export const CustomerHealthRecord = Schema.Struct({
  activeTasks30d: Schema.Number,
  aiCostCents30d: Schema.Number,
  companyDomain: Schema.String,
  customerId: Schema.String,
  daysSinceActive: Schema.NullOr(Schema.Number),
  email: Schema.String,
  grossMarginCents30d: Schema.Number,
  grossMarginRatio: Schema.NullOr(Schema.Number),
  healthFlag: CustomerHealthFlag,
  lastActiveAt: Schema.NullOr(Schema.String),
  ltvCents: Schema.Number,
  mrrCents: Schema.Number,
  name: Schema.String,
  priorTasks30d: Schema.Number,
  seats: Schema.Number,
  segment: CustomerSegment,
  stripeUrl: Schema.NullOr(Schema.String),
});

export const CustomerHealthRecordSchema = CustomerHealthRecord;

export type CustomerHealthRecordType = typeof CustomerHealthRecord.Type;

export const CompanySummary = Schema.Struct({
  atRiskCount: Schema.Number,
  companyDomain: Schema.String,
  customerCount: Schema.Number,
  totalAiCostCents30d: Schema.Number,
  totalGrossMarginCents30d: Schema.Number,
  totalMrrCents: Schema.Number,
  totalSeats: Schema.Number,
});

export const CompanySummarySchema = CompanySummary;

export type CompanySummaryType = typeof CompanySummary.Type;

export interface CustomerHealthClassificationInput {
  readonly activeTasks30d: number;
  readonly daysSinceActive: number | null;
  readonly grossMarginRatio: number | null;
  readonly priorTasks30d: number;
  readonly segment: CustomerSegmentType;
}

interface CompanyTotals {
  atRiskCount: number;
  readonly companyDomain: string;
  customerCount: number;
  totalAiCostCents30d: number;
  totalGrossMarginCents30d: number;
  totalMrrCents: number;
  totalSeats: number;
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

export const computeGrossMargin = (
  mrrCents: number,
  aiCostCents30d: number
) => {
  const grossMarginCents30d = mrrCents - aiCostCents30d;

  return {
    grossMarginCents30d,
    grossMarginRatio: mrrCents > 0 ? grossMarginCents30d / mrrCents : null,
  };
};

export const classifyCustomerHealth = (
  input: CustomerHealthClassificationInput
): CustomerHealthFlagType => {
  if (
    input.segment === "paying" &&
    input.daysSinceActive !== null &&
    input.daysSinceActive >= 14
  ) {
    return "silent_payer";
  }

  if (
    input.segment !== "churned" &&
    input.priorTasks30d > 0 &&
    input.activeTasks30d * 2 < input.priorTasks30d
  ) {
    return "usage_drop";
  }

  if (
    (input.segment === "paying" || input.segment === "at_risk") &&
    input.grossMarginRatio !== null &&
    input.grossMarginRatio < 0.5
  ) {
    return "low_margin";
  }

  if (input.segment === "trial" && input.activeTasks30d >= 10) {
    return "trial_hot";
  }

  return "healthy";
};

export const groupCustomersByCompany = (
  customers: readonly CustomerHealthRecordType[]
) => {
  const totalsByDomain = new Map<string, CompanyTotals>();

  for (const customer of customers) {
    const existing = totalsByDomain.get(customer.companyDomain);

    if (existing === undefined) {
      totalsByDomain.set(customer.companyDomain, {
        atRiskCount: customer.segment === "at_risk" ? 1 : 0,
        companyDomain: customer.companyDomain,
        customerCount: 1,
        totalAiCostCents30d: customer.aiCostCents30d,
        totalGrossMarginCents30d: customer.grossMarginCents30d,
        totalMrrCents: customer.mrrCents,
        totalSeats: customer.seats,
      });
    } else {
      existing.atRiskCount += customer.segment === "at_risk" ? 1 : 0;
      existing.customerCount += 1;
      existing.totalAiCostCents30d += customer.aiCostCents30d;
      existing.totalGrossMarginCents30d += customer.grossMarginCents30d;
      existing.totalMrrCents += customer.mrrCents;
      existing.totalSeats += customer.seats;
    }
  }

  const summaries: CompanySummaryType[] = [];

  for (const totals of totalsByDomain.values()) {
    summaries.push({
      atRiskCount: totals.atRiskCount,
      companyDomain: totals.companyDomain,
      customerCount: totals.customerCount,
      totalAiCostCents30d: totals.totalAiCostCents30d,
      totalGrossMarginCents30d: totals.totalGrossMarginCents30d,
      totalMrrCents: totals.totalMrrCents,
      totalSeats: totals.totalSeats,
    });
  }

  return summaries.toSorted((left, right) =>
    compareText(left.companyDomain, right.companyDomain)
  );
};
