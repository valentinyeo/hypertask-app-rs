import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const CustomerSegment = Schema.Literals([
  "paying",
  "trial",
  "at_risk",
  "churned",
]);

export type CustomerSegmentType = typeof CustomerSegment.Type;

export const CustomerSegmentFilter = Schema.Literals([
  "all",
  "paying",
  "trial",
  "at_risk",
  "churned",
]);

export type CustomerSegmentFilterType = typeof CustomerSegmentFilter.Type;

export const CustomerGroupBy = Schema.Literals(["customer", "company"]);

export type CustomerGroupByType = typeof CustomerGroupBy.Type;

export const CustomerHealthFlag = Schema.Literals([
  "healthy",
  "silent_payer",
  "usage_drop",
  "low_margin",
  "trial_hot",
]);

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

export type CompanySummaryType = typeof CompanySummary.Type;

export const CustomersBySegment = Schema.Struct({
  all: Schema.Array(CompanySummary),
  at_risk: Schema.Array(CompanySummary),
  churned: Schema.Array(CompanySummary),
  paying: Schema.Array(CompanySummary),
  trial: Schema.Array(CompanySummary),
});

export type CustomersBySegmentType = typeof CustomersBySegment.Type;

export const CustomersProps = Schema.Struct({
  companiesBySegment: CustomersBySegment,
  customers: Schema.Array(CustomerHealthRecord),
  date: Schema.NullOr(Schema.String),
  initialGroupBy: CustomerGroupBy,
  initialSearch: Schema.String,
  initialSegment: CustomerSegmentFilter,
});

export type CustomersPropsValue = typeof CustomersProps.Type;

export const CustomersModel = Schema.Struct({
  companiesBySegment: CustomersBySegment,
  customers: Schema.Array(CustomerHealthRecord),
  date: Schema.NullOr(Schema.String),
  groupBy: CustomerGroupBy,
  search: Schema.String,
  segment: CustomerSegmentFilter,
});

export type CustomersModelValue = typeof CustomersModel.Type;

export const CustomersMessage = UiSchema.TaggedEnum({
  ChangedGroupBy: { groupBy: CustomerGroupBy },
  ChangedSearch: { search: Schema.String },
  SelectedSegment: { segment: CustomerSegmentFilter },
});

export type CustomersMessageType = typeof CustomersMessage.Type;

export const CustomerDetailProps = Schema.Struct({
  customer: Schema.NullOr(CustomerHealthRecord),
});

export type CustomerDetailPropsValue = typeof CustomerDetailProps.Type;

export const CustomerDetailModel = Schema.Struct({
  customer: Schema.NullOr(CustomerHealthRecord),
});

export type CustomerDetailModelValue = typeof CustomerDetailModel.Type;

export const customersRootId = "customers-effect-ui";

export const customersHandoffId = "customers-effect-ui-handoff";

export const customerDetailRootId = "customer-detail-effect-ui";

export const customerDetailHandoffId = "customer-detail-effect-ui-handoff";

export const CustomersHandoff = Schema.Struct({
  props: CustomersProps,
  state: Schema.Record(Schema.String, Schema.Unknown),
});

export const CustomerDetailHandoff = Schema.Struct({
  props: CustomerDetailProps,
  state: Schema.Record(Schema.String, Schema.Unknown),
});

const segmentLabels: Record<CustomerSegmentType, string> = {
  at_risk: "At Risk",
  churned: "Churned",
  paying: "Paying",
  trial: "Trial",
};

export const customerSegmentLabel = (segment: CustomerSegmentType) =>
  segmentLabels[segment];

const healthLabels: Record<CustomerHealthFlagType, string> = {
  healthy: "Healthy",
  low_margin: "Low Margin",
  silent_payer: "Silent Payer",
  trial_hot: "Hot Trial",
  usage_drop: "Usage Drop",
};

export const customerHealthLabel = (flag: CustomerHealthFlagType) =>
  healthLabels[flag];

const healthBadgeClasses: Record<CustomerHealthFlagType, string> = {
  healthy: "border-rule text-muted-foreground",
  low_margin: "border-rule-strong font-bold text-foreground",
  silent_payer: "border-accent-text font-bold text-accent-text",
  trial_hot: "border-rule-strong text-foreground",
  usage_drop: "border-accent-text text-accent-text",
};

export const customerHealthBadgeClass = (flag: CustomerHealthFlagType) =>
  healthBadgeClasses[flag];

export const customerSegmentFilters: readonly {
  readonly label: string;
  readonly value: CustomerSegmentFilterType;
}[] = [
  { label: "All", value: "all" },
  { label: "Paying", value: "paying" },
  { label: "Trial", value: "trial" },
  { label: "At Risk", value: "at_risk" },
  { label: "Churned", value: "churned" },
];

const formatWholeDollars = (dollars: number) =>
  String(dollars).replaceAll(/\B(?=(?:\d{3})+(?!\d))/gu, ",");

export const formatDollars = (cents: number) => {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.trunc(absolute / 100);
  const remainder = absolute % 100;

  if (remainder === 0) {
    return `${sign}$${formatWholeDollars(dollars)}`;
  }

  return `${sign}$${formatWholeDollars(dollars)}.${String(remainder).padStart(2, "0")}`;
};

export const formatPercent = (ratio: number | null) => {
  if (ratio === null) {
    return "N/A";
  }

  return `${Math.round(ratio * 100)}%`;
};

export const formatGrossMargin = (
  grossMarginCents30d: number,
  grossMarginRatio: number | null
) => {
  if (grossMarginRatio === null) {
    return "N/A";
  }

  return `${formatDollars(grossMarginCents30d)} (${formatPercent(grossMarginRatio)})`;
};

export const marginRatio = (grossMarginCents: number, mrrCents: number) =>
  mrrCents > 0 ? grossMarginCents / mrrCents : null;

export const formatDaysSinceActive = (daysSinceActive: number | null) => {
  if (daysSinceActive === null) {
    return "No activity";
  }

  if (daysSinceActive === 0) {
    return "Today";
  }

  if (daysSinceActive === 1) {
    return "1 day ago";
  }

  return `${daysSinceActive} days ago`;
};

export const formatTaskActivity = (customer: CustomerHealthRecordType) =>
  `${customer.activeTasks30d} vs ${customer.priorTasks30d}`;

const matchesCustomerSearch = (
  customer: CustomerHealthRecordType,
  normalizedSearch: string
) => {
  if (normalizedSearch === "") {
    return true;
  }

  return (
    customer.name.toLowerCase().includes(normalizedSearch) ||
    customer.email.toLowerCase().includes(normalizedSearch) ||
    customer.companyDomain.toLowerCase().includes(normalizedSearch) ||
    customer.customerId.toLowerCase().includes(normalizedSearch)
  );
};

export const filterCustomers = (
  customers: readonly CustomerHealthRecordType[],
  segment: CustomerSegmentFilterType,
  search: string
) => {
  const normalizedSearch = search.trim().toLowerCase();
  const matches: CustomerHealthRecordType[] = [];

  for (const customer of customers) {
    if (segment !== "all" && customer.segment !== segment) {
      continue;
    }

    if (!matchesCustomerSearch(customer, normalizedSearch)) {
      continue;
    }

    matches.push(customer);
  }

  return matches;
};

export const filterCompanies = (
  companies: readonly CompanySummaryType[],
  search: string
) => {
  const normalizedSearch = search.trim().toLowerCase();
  const matches: CompanySummaryType[] = [];

  for (const company of companies) {
    if (
      normalizedSearch === "" ||
      company.companyDomain.toLowerCase().includes(normalizedSearch)
    ) {
      matches.push(company);
    }
  }

  return matches;
};

export const summarizeCustomers = (
  customers: readonly CustomerHealthRecordType[]
) => {
  let aiCostCents30d = 0;
  let atRiskOrSilentCount = 0;
  let grossMarginCents30d = 0;
  let mrrCents = 0;

  for (const customer of customers) {
    aiCostCents30d += customer.aiCostCents30d;
    grossMarginCents30d += customer.grossMarginCents30d;
    mrrCents += customer.mrrCents;

    if (
      customer.segment === "at_risk" ||
      customer.healthFlag === "silent_payer"
    ) {
      atRiskOrSilentCount += 1;
    }
  }

  return {
    aiCostCents30d,
    atRiskOrSilentCount,
    blendedGrossMarginCents30d: grossMarginCents30d,
    blendedGrossMarginRatio: marginRatio(grossMarginCents30d, mrrCents),
    mrrCents,
  };
};

const formatInactiveDays = (daysSinceActive: number | null) => {
  if (daysSinceActive === null) {
    return "an unknown number of days";
  }

  if (daysSinceActive === 1) {
    return "1 day";
  }

  return `${daysSinceActive} days`;
};

export const healthAlertText = (customer: CustomerHealthRecordType) => {
  if (customer.healthFlag === "silent_payer") {
    return `Silent payer: ${customer.name} pays ${formatDollars(customer.mrrCents)} per month and has been inactive for ${formatInactiveDays(customer.daysSinceActive)}.`;
  }

  if (customer.healthFlag === "usage_drop") {
    return `Usage drop: ${customer.name} completed ${customer.activeTasks30d} tasks in the last 30 days versus ${customer.priorTasks30d} in the prior 30 days.`;
  }

  if (customer.healthFlag === "low_margin") {
    return `Low margin: ${customer.name} pays ${formatDollars(customer.mrrCents)} in MRR against ${formatDollars(customer.aiCostCents30d)} in AI cost (${formatPercent(customer.grossMarginRatio)} gross margin).`;
  }

  return null;
};
