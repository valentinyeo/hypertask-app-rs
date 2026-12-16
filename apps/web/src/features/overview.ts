import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type {
  OverviewMessage,
  OverviewModelValue,
} from "../client/overview/model.js";

type OverviewHtml = Html.H<typeof OverviewMessage.Type>;

type OverviewView = View.Input<typeof OverviewMessage.Type>;

export const view = (
  h: OverviewHtml,
  model: OverviewModelValue
): OverviewView =>
  h.main
    .class("mx-auto max-w-[80ch] px-4 py-8")
    .children(
      h.header
        .class("mb-section")
        .children(
          h.h1.class("text-foreground").children(model.heading),
          h.p
            .class("text-muted-foreground")
            .children("Internal analytics overview.")
        )
    );
