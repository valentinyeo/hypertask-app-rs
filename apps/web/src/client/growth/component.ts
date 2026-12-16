import { Html } from "effect/ui/html";

import { view } from "../../features/growth.js";
import { GrowthMessage, GrowthModel, GrowthProps } from "./model.js";

export const GrowthPage = Html.component({
  name: "GrowthPage",
  props: GrowthProps,
  model: GrowthModel,
  message: GrowthMessage,
}).make({
  init: ({ props }) => ({ tab: props.tab, windowDays: props.windowDays }),
  update: {
    TabSelected: ($, { tab }) => $.evolve({ tab }),
    WindowSelected: ($, { windowDays }) => $.evolve({ windowDays }),
  },
  view: (h, model) => view(h, h.props, model),
});
