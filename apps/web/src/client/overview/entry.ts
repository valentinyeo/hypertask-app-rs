import { Effect } from "effect";

import "../../rat.css";
import "../../tailwind.css";
import { hydrateOverview } from "./hydration.js";

Effect.runFork(hydrateOverview(document));
