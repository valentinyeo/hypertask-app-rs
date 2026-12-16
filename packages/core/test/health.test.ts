import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { health, healthContract } from "../src/index.js";

it.effect("health returns the typed ok payload", () =>
  Effect.gen(function* checksHealth() {
    const response = yield* health.handler({});

    expect(healthContract.name).toBe("health");
    expect(Schema.is(healthContract.output)(response)).toBe(true);
    expect(response).toEqual({ service: "hypertask-analytics", status: "ok" });
  })
);
