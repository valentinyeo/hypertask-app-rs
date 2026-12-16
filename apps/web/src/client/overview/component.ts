import { Html } from "effect/ui/html";

import { view } from "../../features/overview.js";
import { OverviewMessage, OverviewModel } from "./model.js";

export const OverviewPage = Html.component({
  name: "OverviewPage",
  model: OverviewModel,
  message: OverviewMessage,
}).make({
  init: () => ({ heading: "Hypertask Analytics" }),
  update: {
    Refreshed: ($) => $.model,
  },
  view,
});
