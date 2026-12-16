import type { webcrypto } from "node:crypto";

import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  AccessAuthError,
  AccessJwksSchema,
  verifyAccessJwt,
  verifyAccessRequest,
  verifyPublisherRequest,
} from "../src/auth/cloudflare-access.js";
import type { AccessVerifyOptions } from "../src/auth/cloudflare-access.js";

const AUDIENCE = "aud-hypertask-analytics";

const TEAM_DOMAIN = "https://hypertask.cloudflareaccess.com";

const KEY_ID = "test-key";

const NOW_EPOCH_SEC = 1_800_000_000;

const PUBLISHER_CLIENT_ID = "publisher-client-id";

const PUBLISHER_TOKEN = "publisher-bearer-token";

interface TestClaims {
  readonly aud: readonly string[];
  readonly email: string;
  readonly exp: number;
  readonly iss: string;
  readonly sub: string;
}

const decodeAccessJwks = Schema.decodeUnknownEffect(AccessJwksSchema);

const base64UrlOfBytes = (bytes: Uint8Array) => {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
};

const base64UrlOfText = (text: string) =>
  base64UrlOfBytes(new TextEncoder().encode(text));

const signJwt = (privateKey: webcrypto.CryptoKey, claims: TestClaims) =>
  Effect.gen(function* signTestJwt() {
    const header = base64UrlOfText(
      JSON.stringify({ alg: "RS256", kid: KEY_ID })
    );

    const body = base64UrlOfText(JSON.stringify(claims));
    const signingInput = `${header}.${body}`;

    const signature = yield* Effect.promise(() =>
      crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        privateKey,
        new TextEncoder().encode(signingInput)
      )
    );

    return `${signingInput}.${base64UrlOfBytes(new Uint8Array(signature))}`;
  });

const makeKeyMaterial = Effect.fnUntraced(function* makeKeyMaterial() {
  const pair = yield* Effect.promise(() =>
    crypto.subtle.generateKey(
      {
        hash: "SHA-256",
        modulusLength: 2048,
        name: "RSASSA-PKCS1-v1_5",
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      true,
      ["sign", "verify"]
    )
  );

  const jwk = yield* Effect.promise(() =>
    crypto.subtle.exportKey("jwk", pair.publicKey)
  );

  const jwks = yield* decodeAccessJwks({
    keys: [{ ...jwk, alg: "RS256", kid: KEY_ID, use: "sig" }],
  });

  const options: AccessVerifyOptions = {
    audience: AUDIENCE,
    jwksFetcher: () => Effect.succeed(jwks),
    nowEpochSec: NOW_EPOCH_SEC,
    teamDomain: TEAM_DOMAIN,
  };

  return {
    options,
    sign: (claims: TestClaims) => signJwt(pair.privateKey, claims),
  };
});

const defaultClaims = (): TestClaims => ({
  aud: [AUDIENCE],
  email: "analyst@alpha.example",
  exp: NOW_EPOCH_SEC + 300,
  iss: TEAM_DOMAIN,
  sub: "subject-1",
});

const tamperSignature = (token: string) => {
  const [header = "", payload = "", signature = ""] = token.split(".");
  const first = signature.slice(0, 1);
  const replacement = first === "A" ? "B" : "A";

  return `${header}.${payload}.${replacement}${signature.slice(1)}`;
};

it.effect("accepts a valid Cloudflare Access RS256 JWT", () =>
  Effect.gen(function* acceptsValidJwt() {
    const material = yield* makeKeyMaterial();
    const token = yield* material.sign(defaultClaims());
    const identity = yield* verifyAccessJwt(token, material.options);

    expect(identity).toEqual({
      audience: AUDIENCE,
      email: "analyst@alpha.example",
      expiresAtEpochSec: NOW_EPOCH_SEC + 300,
      isServiceToken: false,
      issuer: TEAM_DOMAIN,
      subject: "subject-1",
    });
  })
);

it.effect("rejects a tampered signature", () =>
  Effect.gen(function* rejectsTamperedSignature() {
    const material = yield* makeKeyMaterial();
    const token = yield* material.sign(defaultClaims());

    const error = yield* Effect.flip(
      verifyAccessJwt(tamperSignature(token), material.options)
    );

    expect(error).toBeInstanceOf(AccessAuthError);
    expect(error.reason).toBe("invalid_signature");
  })
);

it.effect("rejects an expired JWT", () =>
  Effect.gen(function* rejectsExpiredJwt() {
    const material = yield* makeKeyMaterial();

    const token = yield* material.sign({
      ...defaultClaims(),
      exp: NOW_EPOCH_SEC - 1,
    });

    const error = yield* Effect.flip(verifyAccessJwt(token, material.options));

    expect(error.reason).toBe("expired");
  })
);

it.effect("rejects a JWT with the wrong audience", () =>
  Effect.gen(function* rejectsWrongAudience() {
    const material = yield* makeKeyMaterial();

    const token = yield* material.sign({
      ...defaultClaims(),
      aud: ["other-audience"],
    });

    const error = yield* Effect.flip(verifyAccessJwt(token, material.options));

    expect(error.reason).toBe("wrong_audience");
  })
);

it.effect("rejects a JWT with the wrong issuer", () =>
  Effect.gen(function* rejectsWrongIssuer() {
    const material = yield* makeKeyMaterial();

    const token = yield* material.sign({
      ...defaultClaims(),
      iss: "https://other.cloudflareaccess.com",
    });

    const error = yield* Effect.flip(verifyAccessJwt(token, material.options));

    expect(error.reason).toBe("wrong_issuer");
  })
);

it.effect("rejects a request with a missing Access header", () =>
  Effect.gen(function* rejectsMissingHeader() {
    const material = yield* makeKeyMaterial();

    const error = yield* Effect.flip(
      verifyAccessRequest(
        new Request("https://analytics.test/api/analytics/overview"),
        material.options
      )
    );

    expect(error.reason).toBe("missing_token");
  })
);

it.effect("rejects a malformed JWT", () =>
  Effect.gen(function* rejectsMalformedJwt() {
    const material = yield* makeKeyMaterial();

    const error = yield* Effect.flip(
      verifyAccessJwt("not-a-jwt", material.options)
    );

    expect(error.reason).toBe("invalid_format");
  })
);

it.effect("gates rollup publisher writes on Access and bearer token", () =>
  Effect.gen(function* gatesPublisherWrites() {
    const material = yield* makeKeyMaterial();
    const token = yield* material.sign(defaultClaims());

    const publisherOptions = {
      ...material.options,
      publisherClientId: PUBLISHER_CLIENT_ID,
      publisherToken: PUBLISHER_TOKEN,
    };

    const url = "https://analytics.test/api/rollup/daily";

    const accepted = yield* verifyPublisherRequest(
      new Request(url, {
        headers: {
          Authorization: `Bearer ${PUBLISHER_TOKEN}`,
          "CF-Access-Jwt-Assertion": token,
        },
        method: "PUT",
      }),
      publisherOptions
    );

    expect(accepted.subject).toBe("subject-1");

    const missingBearer = yield* Effect.flip(
      verifyPublisherRequest(
        new Request(url, {
          headers: { "CF-Access-Jwt-Assertion": token },
          method: "PUT",
        }),
        publisherOptions
      )
    );

    expect(missingBearer.reason).toBe("unauthorized_publisher");

    const invalidBearer = yield* Effect.flip(
      verifyPublisherRequest(
        new Request(url, {
          headers: {
            Authorization: "Bearer wrong-publisher-token",
            "CF-Access-Jwt-Assertion": token,
          },
          method: "PUT",
        }),
        publisherOptions
      )
    );

    expect(invalidBearer.reason).toBe("unauthorized_publisher");

    const serviceToken = yield* verifyPublisherRequest(
      new Request(url, {
        headers: {
          Authorization: `Bearer ${PUBLISHER_TOKEN}`,
          "CF-Access-Client-Id": PUBLISHER_CLIENT_ID,
        },
        method: "PUT",
      }),
      publisherOptions
    );

    expect(serviceToken.isServiceToken).toBe(true);
    expect(serviceToken.subject).toBe(PUBLISHER_CLIENT_ID);
  })
);
