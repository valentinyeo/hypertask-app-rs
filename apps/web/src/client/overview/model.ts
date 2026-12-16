import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const OverviewProps = Schema.Struct({});

export const OverviewModel = Schema.Struct({
  heading: Schema.String,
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
