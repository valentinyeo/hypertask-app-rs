import { AnalyticsStore } from "@hypertask-analytics/database/analytics-store";
import { Effect } from "effect";
import { HtmlServer } from "effect/ui/html";

import { OverviewPage } from "../client/overview/component.js";
import type { OverviewPropsValue } from "../client/overview/model.js";

const OVERVIEW_HISTORY_LIMIT = 12;

const loadOverviewData = Effect.fnUntraced(function* loadOverviewData() {
  const store = yield* AnalyticsStore;
  const latestRollup = yield* store.getLatestRollup();
  const history = yield* store.listMrrHistory(OVERVIEW_HISTORY_LIMIT);

  return {
    generatedAt: latestRollup?.generatedAt ?? null,
    history,
    latest: latestRollup?.mrr ?? null,
    sources: latestRollup?.sources ?? null,
  } satisfies OverviewPropsValue;
});

export const renderOverviewPage = Effect.fn("website.renderOverviewPage")(
  function* renderOverviewPage() {
    const props = yield* loadOverviewData().pipe(Effect.orDie);
    const rendered = yield* HtmlServer.renderToHtml(OverviewPage, props);

    return {
      html: rendered.html,
      props,
      state: rendered.state,
    };
  }
);
