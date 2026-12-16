import type { ProductHealthSnapshotType } from "@hypertask-analytics/core/analytics/product-health";
import { Effect } from "effect";
import { HtmlServer } from "effect/ui/html";

import { ProductHealthPage } from "../client/product-health/component.js";

export const renderProductHealthPage = Effect.fn(
  "website.renderProductHealthPage"
)(function* renderProductHealthPage(
  snapshot: ProductHealthSnapshotType | null
) {
  const rendered = yield* HtmlServer.renderToHtml(ProductHealthPage, {
    snapshot,
  });

  return rendered.html;
});
