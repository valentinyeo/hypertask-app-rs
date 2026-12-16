import { Clock, Effect, Schema } from "effect";

export const AccessIdentitySchema = Schema.Struct({
  audience: Schema.String,
  email: Schema.String,
  expiresAtEpochSec: Schema.Number,
  isServiceToken: Schema.Boolean,
  issuer: Schema.String,
  subject: Schema.String,
});

export const AccessIdentity = AccessIdentitySchema;

export type AccessIdentityType = typeof AccessIdentitySchema.Type;

export const AccessAuthErrorReason = Schema.Literals([
  "missing_token",
  "invalid_format",
  "invalid_signature",
  "expired",
  "wrong_audience",
  "wrong_issuer",
  "unauthorized_publisher",
]);

export type AccessAuthErrorReasonType = typeof AccessAuthErrorReason.Type;

const accessAuthMessages: Record<AccessAuthErrorReasonType, string> = {
  expired:
    "The Cloudflare Access token expired. Its `exp` claim is not after the current time. Fix: sign in again through Cloudflare Access.",
  invalid_format:
    "The Cloudflare Access token is malformed. It is not a signed RS256 JWT. Fix: send the token Cloudflare Access issued in `CF-Access-Jwt-Assertion`.",
  invalid_signature:
    "The Cloudflare Access token signature is invalid. The JWT was not signed by the team Access keys. Fix: verify the `ACCESS_TEAM_DOMAIN` key set in `packages/core/src/auth/cloudflare-access.ts`.",
  missing_token:
    "The Cloudflare Access token is missing. Protected requests need a `CF-Access-Jwt-Assertion` header. Fix: send the request through Cloudflare Access or add the header.",
  unauthorized_publisher:
    "The rollup publisher credential is not authorized. The `Authorization: Bearer` token or publisher client id does not match. Fix: send the configured `ROLLUP_PUBLISHER_TOKEN` and access credential.",
  wrong_audience:
    "The Cloudflare Access token audience does not match. The `aud` claim is not `ACCESS_POLICY_AUD`. Fix: issue the token for the configured Access application audience.",
  wrong_issuer:
    "The Cloudflare Access token issuer does not match. The `iss` claim is not `ACCESS_TEAM_DOMAIN`. Fix: verify the Access team domain configuration.",
};

export class AccessAuthError extends Schema.TaggedError<
  AccessAuthError,
  { readonly brand: unique symbol }
>()("AccessAuthError", {
  cause: Schema.optionalKey(Schema.Defect()),
  reason: AccessAuthErrorReason,
}) {
  override get message(): string {
    return accessAuthMessages[this.reason];
  }
}

export const AccessJwksSchema = Schema.Struct({
  keys: Schema.Array(
    Schema.Struct({
      alg: Schema.optionalKey(Schema.String),
      e: Schema.String,
      kid: Schema.optionalKey(Schema.String),
      kty: Schema.String,
      n: Schema.String,
      use: Schema.optionalKey(Schema.String),
    })
  ),
});

export type AccessJwksType = typeof AccessJwksSchema.Type;

export type JwksFetcher = (
  teamDomain: string
) => Effect.Effect<AccessJwksType, AccessAuthError>;

export interface AccessVerifyOptions {
  readonly audience: string;
  readonly jwksFetcher?: JwksFetcher | undefined;
  readonly nowEpochSec?: number | undefined;
  readonly teamDomain: string;
}

export interface PublisherVerifyOptions extends AccessVerifyOptions {
  readonly publisherClientId: string;
  readonly publisherToken: string;
}

const AudienceSchema = Schema.Union([
  Schema.String,
  Schema.Array(Schema.String),
]);

const JwtHeaderSchema = Schema.Struct({
  alg: Schema.Literal("RS256"),
  kid: Schema.optionalKey(Schema.String),
});

const JwtPayloadSchema = Schema.Struct({
  aud: AudienceSchema,
  common_name: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  exp: Schema.Number,
  iss: Schema.String,
  sub: Schema.String,
});

const decodeJwtHeader = Schema.decodeUnknownEffect(
  Schema.fromJsonString(JwtHeaderSchema)
);

const decodeJwtPayload = Schema.decodeUnknownEffect(
  Schema.fromJsonString(JwtPayloadSchema)
);

const decodeJwks = Schema.decodeUnknownEffect(
  Schema.fromJsonString(AccessJwksSchema)
);

export const fetchAccessJwks: JwksFetcher = Effect.fn(
  "CloudflareAccess.fetchJwks"
)(function* fetchAccessJwks(teamDomain) {
  const url = `${teamDomain.replace(/\/$/u, "")}/cdn-cgi/access/certs`;

  const text = yield* Effect.tryPromise({
    catch: (cause) =>
      new AccessAuthError({ cause, reason: "invalid_signature" }),
    // @effect-diagnostics-next-line asyncFunction:off -- The default JWKS fetcher reads the certs endpoint with fetch.
    try: async () => {
      // @effect-diagnostics-next-line globalFetch:off -- Cloudflare Access JWKS comes from the configured team domain over the platform fetch.
      const response = await fetch(url);

      return response.ok ? await response.text() : "";
    },
  });

  return yield* decodeJwks(text).pipe(
    Effect.mapError(
      (cause) => new AccessAuthError({ cause, reason: "invalid_signature" })
    )
  );
});

const authFailure = (reason: AccessAuthErrorReasonType) =>
  Effect.fail(new AccessAuthError({ reason }));

const constantTimeEqual = (left: string, right: string) => {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const maxLength = Math.max(leftBytes.length, rightBytes.length);
  let difference = leftBytes.length ^ rightBytes.length;

  for (let index = 0; index < maxLength; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return difference === 0;
};

const bearerTokenOf = (header: string | null) => {
  if (header === null) {
    return null;
  }

  const prefix = "Bearer ";

  if (!header.startsWith(prefix)) {
    return null;
  }

  const token = header.slice(prefix.length);

  return token.length === 0 ? null : token;
};

const decodeBase64Url = (value: string) =>
  Effect.try({
    catch: (cause) => new AccessAuthError({ cause, reason: "invalid_format" }),
    try: () => {
      const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
      const padding = (4 - (normalized.length % 4)) % 4;
      const binary = atob(normalized.padEnd(normalized.length + padding, "="));
      const bytes = new Uint8Array(binary.length);

      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }

      return bytes;
    },
  });

type AccessJwks = typeof AccessJwksSchema.Type;

type AccessJwk = AccessJwks["keys"][number];

const resolveNowEpochSec = Effect.fnUntraced(function* resolveNowEpochSec(
  options: AccessVerifyOptions
) {
  if (options.nowEpochSec !== undefined) {
    return options.nowEpochSec;
  }

  const nowMillis = yield* Clock.currentTimeMillis;

  return Math.floor(nowMillis / 1000);
});

const decodeJwtParts = Effect.fnUntraced(function* decodeJwtParts(
  token: string
) {
  const segments = token.split(".");

  if (segments.length !== 3) {
    return yield* authFailure("invalid_format");
  }

  const [headerSegment, payloadSegment, signatureSegment] = segments;

  if (
    headerSegment === undefined ||
    headerSegment.length === 0 ||
    payloadSegment === undefined ||
    payloadSegment.length === 0 ||
    signatureSegment === undefined ||
    signatureSegment.length === 0
  ) {
    return yield* authFailure("invalid_format");
  }

  const headerBytes = yield* decodeBase64Url(headerSegment);
  const header = yield* decodeJwtHeader(
    new TextDecoder().decode(headerBytes)
  ).pipe(
    Effect.mapError(
      (cause) => new AccessAuthError({ cause, reason: "invalid_format" })
    )
  );
  const signature = yield* decodeBase64Url(signatureSegment);

  return {
    header,
    payloadSegment,
    signature,
    signingInput: `${headerSegment}.${payloadSegment}`,
  };
});

const selectJwk = (keys: readonly AccessJwk[], kid: string | undefined) =>
  keys.find(
    (key) => key.kty === "RSA" && (kid === undefined || key.kid === kid)
  );

const verifyRs256 = Effect.fnUntraced(function* verifyRs256(
  signingInput: string,
  signature: Uint8Array,
  jwk: AccessJwk
) {
  const valid = yield* Effect.tryPromise({
    catch: (cause) =>
      new AccessAuthError({ cause, reason: "invalid_signature" }),
    // @effect-diagnostics-next-line asyncFunction:off -- Web Crypto subtle importKey and verify return Promises.
    try: async () => {
      const key = await crypto.subtle.importKey(
        "jwk",
        { e: jwk.e, kty: "RSA", n: jwk.n },
        { hash: "SHA-256", name: "RSASSA-PKCS1-v1_5" },
        false,
        ["verify"]
      );

      return await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key,
        signature,
        new TextEncoder().encode(signingInput)
      );
    },
  });

  if (!valid) {
    return yield* authFailure("invalid_signature");
  }
});

const matchesAudience = (
  audience: typeof AudienceSchema.Type,
  expected: string
) =>
  Array.isArray(audience) ? audience.includes(expected) : audience === expected;

const decodeJwtPayloadSegment = Effect.fnUntraced(
  function* decodeJwtPayloadSegment(payloadSegment: string) {
    const bytes = yield* decodeBase64Url(payloadSegment);
    const text = new TextDecoder().decode(bytes);

    return yield* decodeJwtPayload(text).pipe(
      Effect.mapError(
        (cause) => new AccessAuthError({ cause, reason: "invalid_format" })
      )
    );
  }
);

export const verifyAccessJwt = Effect.fn("CloudflareAccess.verifyAccessJwt")(
  function* verifyAccessJwt(
    token: string | undefined,
    options: AccessVerifyOptions
  ) {
    if (token === undefined || token.length === 0) {
      return yield* authFailure("missing_token");
    }

    const parts = yield* decodeJwtParts(token);
    const jwksFetcher = options.jwksFetcher ?? fetchAccessJwks;
    const jwks = yield* jwksFetcher(options.teamDomain);
    const jwk = selectJwk(jwks.keys, parts.header.kid);

    if (jwk === undefined) {
      return yield* authFailure("invalid_signature");
    }

    yield* verifyRs256(parts.signingInput, parts.signature, jwk);

    const payload = yield* decodeJwtPayloadSegment(parts.payloadSegment);

    if (payload.iss !== options.teamDomain) {
      return yield* authFailure("wrong_issuer");
    }

    if (!matchesAudience(payload.aud, options.audience)) {
      return yield* authFailure("wrong_audience");
    }

    const nowEpochSec = yield* resolveNowEpochSec(options);

    if (payload.exp <= nowEpochSec) {
      return yield* authFailure("expired");
    }

    const commonName = payload.common_name;
    const isServiceToken =
      commonName !== undefined || payload.email === undefined;

    return {
      audience: options.audience,
      email: payload.email ?? commonName ?? payload.sub,
      expiresAtEpochSec: payload.exp,
      isServiceToken,
      issuer: payload.iss,
      subject: payload.sub,
    };
  }
);

export const verifyAccessRequest = Effect.fn(
  "CloudflareAccess.verifyAccessRequest"
)(function* verifyAccessRequest(
  request: Request,
  options: AccessVerifyOptions
) {
  const token = request.headers.get("cf-access-jwt-assertion");

  if (token === null || token.length === 0) {
    return yield* authFailure("missing_token");
  }

  return yield* verifyAccessJwt(token, options);
});

const resolvePublisherIdentity = Effect.fnUntraced(
  function* resolvePublisherIdentity(
    request: Request,
    options: PublisherVerifyOptions
  ) {
    const assertion = request.headers.get("cf-access-jwt-assertion");

    if (assertion !== null && assertion.length > 0) {
      return yield* verifyAccessJwt(assertion, options);
    }

    const clientId = request.headers.get("cf-access-client-id");

    if (
      clientId === null ||
      options.publisherClientId.length === 0 ||
      !constantTimeEqual(clientId, options.publisherClientId)
    ) {
      return yield* authFailure("missing_token");
    }

    const nowEpochSec = yield* resolveNowEpochSec(options);

    return {
      audience: options.audience,
      email: clientId,
      expiresAtEpochSec: nowEpochSec,
      isServiceToken: true,
      issuer: options.teamDomain,
      subject: clientId,
    };
  }
);

export const verifyPublisherRequest = Effect.fn(
  "CloudflareAccess.verifyPublisherRequest"
)(function* verifyPublisherRequest(
  request: Request,
  options: PublisherVerifyOptions
) {
  const identity = yield* resolvePublisherIdentity(request, options);
  const bearer = bearerTokenOf(request.headers.get("authorization"));

  if (
    bearer === null ||
    options.publisherToken.length === 0 ||
    !constantTimeEqual(bearer, options.publisherToken)
  ) {
    return yield* authFailure("unauthorized_publisher");
  }

  return identity;
});
