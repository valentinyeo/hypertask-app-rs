import { expect, it } from "@effect/vitest";
import {
  CompanySummarySchema,
  CustomerHealthRecordSchema,
} from "@hypertask-analytics/core/analytics/customers";
import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import { GrowthSnapshotSchema } from "@hypertask-analytics/core/analytics/growth";
import { MrrMovementSnapshotSchema } from "@hypertask-analytics/core/analytics/mrr";
import { ProductHealthSnapshotSchema } from "@hypertask-analytics/core/analytics/product-health";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import { AccessJwksSchema } from "@hypertask-analytics/core/auth/cloudflare-access";
import type { PublisherVerifyOptions } from "@hypertask-analytics/core/auth/cloudflare-access";
import { AnalyticsStoreMemory } from "@hypertask-analytics/database/analytics-store";
import { Effect, Schema } from "effect";

import { routeAnalyticsRequest } from "../src/server/analytics-handlers.js";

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

const ErrorResponse = Schema.Struct({
  error: Schema.Struct({ reason: Schema.String }),
});

const RollupResponse = Schema.Struct({
  date: Schema.String,
  ok: Schema.Literal(true),
  rollupId: Schema.String,
});

const OverviewResponse = Schema.Struct({
  generatedAt: Schema.NullOr(Schema.String),
  history: Schema.Array(MrrMovementSnapshotSchema),
  latest: Schema.NullOr(MrrMovementSnapshotSchema),
});

const GrowthResponse = Schema.Struct({
  snapshot: Schema.NullOr(GrowthSnapshotSchema),
});

const CustomersResponse = Schema.Struct({
  companies: Schema.Array(CompanySummarySchema),
  customers: Schema.Array(CustomerHealthRecordSchema),
  date: Schema.NullOr(Schema.String),
});

const CustomerDetailResponse = Schema.Struct({
  customer: Schema.NullOr(CustomerHealthRecordSchema),
});

const ProductHealthResponse = Schema.Struct({
  snapshot: Schema.NullOr(ProductHealthSnapshotSchema),
});

const decodeErrorResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(ErrorResponse)
);

const decodeRollupResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(RollupResponse)
);

const decodeOverviewResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(OverviewResponse)
);

const decodeGrowthResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(GrowthResponse)
);

const decodeCustomersResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(CustomersResponse)
);

const decodeCustomerDetailResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(CustomerDetailResponse)
);

const decodeProductHealthResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(ProductHealthResponse)
);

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

const signJwt = (privateKey: CryptoKey, claims: TestClaims) =>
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

const makeAuthMaterial = Effect.fnUntraced(function* makeAuthMaterial() {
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

  const options: PublisherVerifyOptions = {
    audience: AUDIENCE,
    jwksFetcher: () => Effect.succeed(jwks),
    nowEpochSec: NOW_EPOCH_SEC,
    publisherClientId: PUBLISHER_CLIENT_ID,
    publisherToken: PUBLISHER_TOKEN,
    teamDomain: TEAM_DOMAIN,
  };

  const token = yield* signJwt(pair.privateKey, {
    aud: [AUDIENCE],
    email: "analyst@alpha.example",
    exp: NOW_EPOCH_SEC + 300,
    iss: TEAM_DOMAIN,
    sub: "subject-1",
  });

  return { options, token };
});

const makeCustomer = (
  customerId: string,
  date: string
): CustomerHealthRecordType => ({
  activeTasks30d: 12,
  aiCostCents30d: 400,
  companyDomain: "alpha.example",
  customerId,
  daysSinceActive: 0,
  email: `${customerId}@alpha.example`,
  grossMarginCents30d: 1600,
  grossMarginRatio: 0.8,
  healthFlag: "healthy",
  lastActiveAt: `${date}T08:00:00.000Z`,
  ltvCents: 24_000,
  mrrCents: 2000,
  name: `Customer ${customerId}`,
  priorTasks30d: 10,
  seats: 2,
  segment: "paying",
  stripeUrl: null,
});

const makePayload = (
  date: string,
  mrrCents: number
): DailyRollupPayloadType => {
  const customer = makeCustomer("cust-1", date);

  return {
    customers: [customer],
    date,
    generatedAt: `${date}T00:00:00.000Z`,
    growth: {
      cohorts: [],
      date,
      funnel: [],
      integrity: [],
      windowDays: 30,
    },
    mrr: {
      churnedMrrCents: 0,
      contractionMrrCents: 0,
      date,
      endingMrrCents: mrrCents,
      expansionMrrCents: 0,
      newMrrCents: 0,
      nrrRatio: mrrCents > 0 ? 1 : null,
      paidSeats: customer.seats,
      payingCustomers: mrrCents > 0 ? 1 : 0,
      startingMrrCents: mrrCents,
      trialConversionRate: null,
      trialCount: 0,
    },
    productHealth: {
      date,
      speedFreshAt: null,
      speedSurfaces: [],
      verifyFreshAt: null,
      verifyRuns: [],
    },
    rollupId: `rollup-${date}`,
    sources: {
      customers: "ok",
      growth: "ok",
      mrr: "ok",
      productHealth: "ok",
    },
  };
};

const readText = (response: Response) => Effect.promise(() => response.text());

const requestFor = (
  path: string,
  headers: Record<string, string>,
  init?: RequestInit
) =>
  new Request(`https://analytics.test${path}`, {
    headers,
    ...init,
  });

const unauthenticatedOptions: PublisherVerifyOptions = {
  audience: AUDIENCE,
  jwksFetcher: () => Effect.succeed({ keys: [] }),
  publisherClientId: PUBLISHER_CLIENT_ID,
  publisherToken: PUBLISHER_TOKEN,
  teamDomain: TEAM_DOMAIN,
};

it.effect("rejects unauthenticated rollup writes with 401", () =>
  Effect.gen(function* rejectsUnauthenticatedWrite() {
    const payload = makePayload("2026-12-16", 2000);

    const response = yield* routeAnalyticsRequest(
      requestFor(
        "/api/rollup/daily",
        { "content-type": "application/json" },
        {
          body: JSON.stringify(payload),
          method: "PUT",
        }
      ),
      unauthenticatedOptions
    );

    expect(response.status).toBe(401);

    const errorBody = yield* decodeErrorResponse(yield* readText(response));

    expect(errorBody).toMatchObject({
      error: { reason: "missing_token" },
    });
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect(
  "persists authenticated rollup writes idempotently and serves analytics reads",
  () =>
    Effect.gen(function* servesAnalyticsApi() {
      const material = yield* makeAuthMaterial();
      const payload = makePayload("2026-12-16", 2000);

      const readHeaders = {
        "CF-Access-Jwt-Assertion": material.token,
      };

      const writeHeaders = {
        ...readHeaders,
        Authorization: `Bearer ${PUBLISHER_TOKEN}`,
        "content-type": "application/json",
      };

      const write = () =>
        routeAnalyticsRequest(
          requestFor("/api/rollup/daily", writeHeaders, {
            body: JSON.stringify(payload),
            method: "PUT",
          }),
          material.options
        );

      const firstWrite = yield* write();

      const firstBody = yield* decodeRollupResponse(
        yield* readText(firstWrite)
      );

      const secondWrite = yield* write();

      const secondBody = yield* decodeRollupResponse(
        yield* readText(secondWrite)
      );

      expect(firstWrite.status).toBe(200);

      expect(secondWrite.status).toBe(200);

      expect(firstBody).toEqual({
        date: "2026-12-16",
        ok: true,
        rollupId: "rollup-2026-12-16",
      });
      expect(secondBody).toEqual(firstBody);

      const overviewResponse = yield* routeAnalyticsRequest(
        requestFor("/api/analytics/overview", readHeaders),
        material.options
      );

      const overview = yield* decodeOverviewResponse(
        yield* readText(overviewResponse)
      );

      expect(overviewResponse.status).toBe(200);

      expect(overview.generatedAt).toBe(payload.generatedAt);

      expect(overview.latest).toEqual(payload.mrr);

      expect(overview.history).toEqual([payload.mrr]);

      const growthResponse = yield* routeAnalyticsRequest(
        requestFor("/api/analytics/growth?windowDays=30", readHeaders),
        material.options
      );

      const growth = yield* decodeGrowthResponse(
        yield* readText(growthResponse)
      );

      expect(growthResponse.status).toBe(200);

      expect(growth.snapshot).toEqual(payload.growth);

      const customersResponse = yield* routeAnalyticsRequest(
        requestFor(
          "/api/analytics/customers?groupBy=company&segment=paying",
          readHeaders
        ),
        material.options
      );

      const customers = yield* decodeCustomersResponse(
        yield* readText(customersResponse)
      );

      expect(customersResponse.status).toBe(200);

      expect(customers.date).toBe(payload.date);

      expect(customers.customers).toEqual(payload.customers);

      expect(customers.companies).toHaveLength(1);

      const detailResponse = yield* routeAnalyticsRequest(
        requestFor("/api/analytics/customers/cust-1", readHeaders),
        material.options
      );

      const detail = yield* decodeCustomerDetailResponse(
        yield* readText(detailResponse)
      );

      expect(detailResponse.status).toBe(200);

      expect(detail.customer).toEqual(payload.customers[0]);

      const productHealthResponse = yield* routeAnalyticsRequest(
        requestFor("/api/analytics/product-health", readHeaders),
        material.options
      );

      const productHealth = yield* decodeProductHealthResponse(
        yield* readText(productHealthResponse)
      );

      expect(productHealthResponse.status).toBe(200);

      expect(productHealth.snapshot).toEqual(payload.productHealth);
    }).pipe(Effect.provide(AnalyticsStoreMemory))
);
