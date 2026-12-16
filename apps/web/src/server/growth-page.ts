import type { GrowthSnapshotType } from "@hypertask-analytics/core/contracts";
import { Effect } from "effect";
import { HtmlServer } from "effect/ui/html";

import { GrowthPage } from "../client/growth/component.js";

export interface GrowthPageOptions {
  readonly tab: "funnel" | "integrity";
  readonly windowDays: number;
}

export const renderGrowthPage = Effect.fn("GrowthPage.render")(
  function* renderGrowthPage(
    snapshot: GrowthSnapshotType | null,
    options: GrowthPageOptions
  ) {
    const rendered = yield* HtmlServer.renderToHtml(GrowthPage, {
      snapshot,
      tab: options.tab,
      windowDays: options.windowDays,
    });

    return rendered.html;
  }
);
