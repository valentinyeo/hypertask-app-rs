import { Html } from "effect/ui/html";

import { view } from "../../features/product-health.js";
import {
  ProductHealthMessage,
  ProductHealthModel,
  ProductHealthProps,
} from "./model.js";

export const ProductHealthPage = Html.component({
  name: "ProductHealthPage",
  props: ProductHealthProps,
  model: ProductHealthModel,
  message: ProductHealthMessage,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => view(h, h.props.snapshot),
});
