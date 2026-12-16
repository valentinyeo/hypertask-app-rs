import { Html } from "effect/ui/html";

import { view } from "../../features/overview.js";
import {
  OverviewMessage,
  OverviewModel,
  OverviewProps,
} from "./model.js";

export const OverviewPage = Html.component({
  name: "OverviewPage",
  props: OverviewProps,
  model: OverviewModel,
  message: OverviewMessage,
}).make({
  init: () => ({ heading: "Hypertask Analytics" }),
  update: {
    Refreshed: ($) => $.model,
  },
  view,
});
