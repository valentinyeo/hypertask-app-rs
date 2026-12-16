import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const OverviewSourceStatus = Schema.Literals([
  "ok",
  "stale",
  "unavailable",
]);

export type OverviewSourceStatusValue = typeof OverviewSourceStatus.Type;

export const OverviewSourceStatuses = Schema.Struct({
  customers: OverviewSourceStatus,
  growth: OverviewSourceStatus,
  mrr: OverviewSourceStatus,
  productHealth: OverviewSourceStatus,
});

export type OverviewSourceStatusesValue = typeof OverviewSourceStatuses.Type;

export const OverviewMrrSnapshot = Schema.Struct({
  churnedMrrCents: Schema.Number,
  contractionMrrCents: Schema.Number,
  date: Schema.String,
  endingMrrCents: Schema.Number,
  expansionMrrCents: Schema.Number,
  newMrrCents: Schema.Number,
  nrrRatio: Schema.NullOr(Schema.Number),
  paidSeats: Schema.Number,
  payingCustomers: Schema.Number,
  startingMrrCents: Schema.Number,
  trialConversionRate: Schema.NullOr(Schema.Number),
  trialCount: Schema.Number,
});

export type OverviewMrrSnapshotValue = typeof OverviewMrrSnapshot.Type;

export const OverviewProps = Schema.Struct({
  generatedAt: Schema.NullOr(Schema.String),
  history: Schema.Array(OverviewMrrSnapshot),
  latest: Schema.NullOr(OverviewMrrSnapshot),
  sources: Schema.NullOr(OverviewSourceStatuses),
});

export type OverviewPropsValue = typeof OverviewProps.Type;

export const OverviewModel = Schema.Struct({
  generatedAt: Schema.NullOr(Schema.String),
  heading: Schema.String,
  history: Schema.Array(OverviewMrrSnapshot),
  latest: Schema.NullOr(OverviewMrrSnapshot),
  sources: Schema.NullOr(OverviewSourceStatuses),
});

export type OverviewModelValue = typeof OverviewModel.Type;

export const OverviewMessage = UiSchema.TaggedEnum({
  Refreshed: {},
});

export const overviewRootId = "overview-effect-ui";

export const overviewHandoffId = "overview-effect-ui-handoff";

export const OverviewHandoff = Schema.Struct({
  props: OverviewProps,
  state: Schema.Record(Schema.String, Schema.Unknown),
});
