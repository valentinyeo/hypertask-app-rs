import { GrowthSnapshotSchema } from "@hypertask-analytics/core/contracts";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const GrowthTab = Schema.Literals(["funnel", "integrity"]);

export const GrowthTabSchema = GrowthTab;

export type GrowthTabType = typeof GrowthTab.Type;

export const GrowthProps = Schema.Struct({
  snapshot: Schema.NullOr(GrowthSnapshotSchema),
  tab: GrowthTab,
  windowDays: Schema.Number,
});

export const GrowthPropsSchema = GrowthProps;

export type GrowthPropsType = typeof GrowthProps.Type;

export const GrowthModel = Schema.Struct({
  tab: GrowthTab,
  windowDays: Schema.Number,
});

export const GrowthModelSchema = GrowthModel;

export type GrowthModelValue = typeof GrowthModel.Type;

export const GrowthMessage = UiSchema.TaggedEnum({
  TabSelected: { tab: GrowthTab },
  WindowSelected: { windowDays: Schema.Number },
});

export const GrowthMessageSchema = GrowthMessage;

export type GrowthMessageType = typeof GrowthMessage.Type;

export const GrowthHandoff = Schema.Struct({
  props: GrowthProps,
  state: Schema.Record(Schema.String, Schema.Unknown),
});

export const growthRootId = "growth-effect-ui";

export const growthHandoffId = "growth-effect-ui-handoff";

export const growthTabs = ["funnel", "integrity"] as const;

export const growthWindows = [7, 30, 90] as const;
