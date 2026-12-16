import { Html } from "effect/ui/html";

import { view } from "../../features/overview.js";
import { OverviewMessage, OverviewModel, OverviewProps } from "./model.js";

export const OverviewPage = Html.component({
  name: "OverviewPage",
  model: OverviewModel,
  message: OverviewMessage,
  props: OverviewProps,
}).make({
  init: ($) => ({ ...$.props, heading: "Hypertask Analytics" }),
  update: {
    Refreshed: ($) => $.model,
  },
  view,
});
