import { implement } from "@hypertask-analytics/capability/implement";
import { Effect } from "effect";

import { healthContract } from "./contracts.js";

export const health = implement(healthContract, () =>
  Effect.succeed({ service: "hypertask-analytics", status: "ok" })
);

export const capabilities = [health] as const;
