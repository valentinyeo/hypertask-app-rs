import {
  AccessAuthError,
  AccessJwksSchema,
} from "@hypertask-analytics/core/auth/cloudflare-access";
import type { JwksFetcher } from "@hypertask-analytics/core/auth/cloudflare-access";
import { Effect, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

const decodeJwks = Schema.decodeUnknownEffect(
  Schema.fromJsonString(AccessJwksSchema)
);

export const fetchAccessJwks: JwksFetcher = Effect.fn(
  "CloudflareAccess.fetchJwks"
)(
  function* fetchAccessJwks(teamDomain) {
    const url = `${teamDomain.replace(/\/$/u, "")}/cdn-cgi/access/certs`;

    const response = yield* HttpClient.get(url).pipe(
      Effect.provide(FetchHttpClient.layer)
    );

    let text = "";

    if (response.status >= 200 && response.status < 300) {
      text = yield* response.text;
    }

    return yield* decodeJwks(text);
  },
  Effect.mapError(
    (cause) => new AccessAuthError({ cause, reason: "invalid_signature" })
  )
);
