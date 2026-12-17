import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

import { Website } from "../web/src/website.js";
import { hypertaskState } from "./src/state-store.js";

export default Alchemy.Stack(
  "HypertaskAnalytics",
  {
    providers: Cloudflare.providers(),
    state: hypertaskState(),
  },
  Effect.gen(function* stack() {
    const website = yield* Website;

    const database = yield* Cloudflare.D1.Database("HypertaskAnalyticsDb", {
      name: "hypertask-analytics-db",
    });

    return { databaseId: database.databaseId, websiteUrl: website.url };
  })
);
