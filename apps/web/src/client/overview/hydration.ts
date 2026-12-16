import { Cause, Effect, Schema } from "effect";
import { HtmlHydrate } from "effect/ui/html";

import { OverviewPage } from "./component.js";
import {
  OverviewHandoff,
  overviewHandoffId,
  overviewRootId,
} from "./model.js";

const decodeHandoff = Schema.decodeEffect(Schema.fromJsonString(OverviewHandoff));

export const hydrateOverview = (page: Document) =>
  Effect.gen(function* hydrateOverviewPage() {
    const container = page.querySelector(`#${overviewRootId}`);
    const payload = page.querySelector(`#${overviewHandoffId}`);

    if (!(container instanceof HTMLDivElement) || payload === null) {
      return yield* Effect.void;
    }

    const { props, state } = yield* decodeHandoff(payload.textContent ?? "");
    const root = yield* HtmlHydrate.hydrateEffect(
      OverviewPage,
      props,
      container,
      state
    );

    yield* root.adopted;
    container.dataset.hydrated = "true";

    return yield* Effect.never;
  }).pipe(
    Effect.scoped,
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.interrupt
        : Effect.logError("Overview hydration failed", cause)
    )
  );
