import { expect, it } from "@effect/vitest";
import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import type { DailyRollupPayloadType } from "@hypertask-analytics/core/analytics/rollup";
import { AccessJwksSchema } from "@hypertask-analytics/core/auth/cloudflare-access";
import {
  AnalyticsStore,
  AnalyticsStoreMemory,
} from "@hypertask-analytics/database/analytics-store";
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1Row,
  D1SqlValue,
} from "@hypertask-analytics/database/analytics-store-d1";
import { Effect, Layer, Schema } from "effect";

import {
  createWebsiteFetch,
  createWebsiteHandler,
} from "../src/entry.server.js";

const DATE = "2026-12-16";

const AUDIENCE = "aud-hypertask-analytics";

const TEAM_DOMAIN = "https://hypertask.cloudflareaccess.com";

const KEY_ID = "test-key";

const NOW_EPOCH_SEC = 1_800_000_000;

const NAV_LABEL = 'aria-label="Primary navigation"';

interface TestClaims {
  readonly aud: readonly string[];
  readonly email: string;
  readonly exp: number;
  readonly iss: string;
  readonly sub: string;
}

type WebsiteHandler = ReturnType<typeof createWebsiteHandler>;

const decodeAccessJwks = Schema.decodeUnknownEffect(AccessJwksSchema);

const baseCustomer: CustomerHealthRecordType = {
  activeTasks30d: 12,
  aiCostCents30d: 1000,
  companyDomain: "alpha.example",
  customerId: "cust-1",
  daysSinceActive: 0,
  email: "cust-1@alpha.example",
  grossMarginCents30d: 4000,
  grossMarginRatio: 0.8,
  healthFlag: "healthy",
  lastActiveAt: `${DATE}T08:00:00.000Z`,
  ltvCents: 24_000,
  mrrCents: 5000,
  name: "Customer One",
  priorTasks30d: 10,
  seats: 4,
  segment: "paying",
  stripeUrl: null,
};

const makeCustomer = (
  overrides: Partial<CustomerHealthRecordType>
): CustomerHealthRecordType => ({
  ...baseCustomer,
  ...overrides,
});

const makePayload = (): DailyRollupPayloadType => ({
  customers: [
    makeCustomer({
      activeTasks30d: 4,
      aiCostCents30d: 1000,
      companyDomain: "alpha.example",
      customerId: "cust-risk",
      daysSinceActive: 21,
      email: "risk@alpha.example",
      grossMarginCents30d: 2000,
      grossMarginRatio: 2000 / 3000,
      healthFlag: "silent_payer",
      lastActiveAt: "2026-11-25T08:00:00.000Z",
      ltvCents: 36_000,
      mrrCents: 3000,
      name: "Alpha At Risk",
      priorTasks30d: 20,
      seats: 2,
      segment: "at_risk",
      stripeUrl: null,
    }),
    makeCustomer({
      activeTasks30d: 1,
      aiCostCents30d: 1500,
      companyDomain: "beta.example",
      customerId: "cust-beta-risk",
      daysSinceActive: 18,
      email: "risk@beta.example",
      grossMarginCents30d: 2500,
      grossMarginRatio: 2500 / 4000,
      healthFlag: "usage_drop",
      lastActiveAt: "2026-11-28T08:00:00.000Z",
      ltvCents: 48_000,
      mrrCents: 4000,
      name: "Beta At Risk",
      priorTasks30d: 30,
      seats: 3,
      segment: "at_risk",
      stripeUrl: null,
    }),
    makeCustomer({
      companyDomain: "alpha.example",
      customerId: "cust-paying",
      email: "pay@alpha.example",
      name: "Alpha Paying",
      segment: "paying",
      stripeUrl: "https://dashboard.stripe.com/customers/cus_alpha",
    }),
  ],
  date: DATE,
  generatedAt: `${DATE}T00:00:00.000Z`,
  growth: {
    cohorts: [
      {
        cohortSize: 5,
        cohortWeek: "2026-11-30",
        d1Retained: 4,
        segment: "paid",
        w12Retained: null,
        w1Retained: 3,
        w4Retained: 2,
        w8Retained: null,
      },
    ],
    date: DATE,
    funnel: [
      { count: 100, key: "visit", label: "Visit", previousCount: 80 },
      { count: 40, key: "signup", label: "Signup", previousCount: 30 },
    ],
    integrity: [
      {
        day: DATE,
        dbActivations: 4,
        dbSignups: 6,
        posthogActivations: 4,
        posthogSignups: 6,
        status: "ok",
        stripePaidInvoices: 2,
      },
      {
        day: "2026-12-15",
        dbActivations: 3,
        dbSignups: 5,
        posthogActivations: 2,
        posthogSignups: 5,
        status: "gap",
        stripePaidInvoices: 1,
      },
    ],
    windowDays: 30,
  },
  mrr: {
    churnedMrrCents: 10_000,
    contractionMrrCents: 5000,
    date: DATE,
    endingMrrCents: 140_000,
    expansionMrrCents: 15_000,
    newMrrCents: 20_000,
    nrrRatio: 1.0833,
    paidSeats: 42,
    payingCustomers: 7,
    startingMrrCents: 120_000,
    trialConversionRate: 0.5,
    trialCount: 10,
  },
  productHealth: {
    date: DATE,
    speedFreshAt: `${DATE}T02:00:00.000Z`,
    speedSurfaces: [
      {
        budgetMs: 2000,
        device: "desktop",
        p50Ms: 1200,
        passing: true,
        surface: "Board",
      },
    ],
    verifyFreshAt: `${DATE}T03:00:00.000Z`,
    verifyRuns: [
      {
        date: DATE,
        failedFlows: 0,
        passRate: 1,
        passedFlows: 6,
        totalFlows: 6,
      },
    ],
  },
  rollupId: `rollup-${DATE}`,
  sources: {
    customers: "ok",
    growth: "ok",
    mrr: "ok",
    productHealth: "ok",
  },
});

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

const signJwt = Effect.fnUntraced(function* signTestJwt(
  privateKey: CryptoKey,
  claims: TestClaims
) {
  const header = base64UrlOfText(JSON.stringify({ alg: "RS256", kid: KEY_ID }));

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

const tamperSignature = (token: string) => {
  const [header = "", payload = "", signature = ""] = token.split(".");
  const first = signature.slice(0, 1);
  const replacement = first === "A" ? "B" : "A";

  return `${header}.${payload}.${replacement}${signature.slice(1)}`;
};

const makeSigner = Effect.fnUntraced(function* makeSigner() {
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

  const token = yield* signJwt(pair.privateKey, {
    aud: [AUDIENCE],
    email: "analyst@alpha.example",
    exp: NOW_EPOCH_SEC + 300,
    iss: TEAM_DOMAIN,
    sub: "subject-1",
  });

  const tamperedToken = tamperSignature(token);

  return { jwks, tamperedToken, token };
});

const toCustomerRow = (customer: CustomerHealthRecordType): D1Row => ({
  activeTasks30d: customer.activeTasks30d,
  aiCostCents30d: customer.aiCostCents30d,
  companyDomain: customer.companyDomain,
  customerId: customer.customerId,
  daysSinceActive: customer.daysSinceActive,
  email: customer.email,
  grossMarginCents30d: customer.grossMarginCents30d,
  grossMarginRatio: customer.grossMarginRatio,
  healthFlag: customer.healthFlag,
  lastActiveAt: customer.lastActiveAt,
  ltvCents: customer.ltvCents,
  mrrCents: customer.mrrCents,
  name: customer.name,
  priorTasks30d: customer.priorTasks30d,
  seats: customer.seats,
  segment: customer.segment,
  stripeUrl: customer.stripeUrl,
});

const makeFakeAnalyticsDb = (
  payload: DailyRollupPayloadType
): D1DatabaseLike => {
  const statement = (
    sql: string,
    values: readonly D1SqlValue[] = []
  ): D1PreparedStatementLike => ({
    all: () =>
      Promise.resolve({
        results: sql.includes("FROM daily_customer_health")
          ? payload.customers.map(toCustomerRow)
          : [],
      }),
    bind: (...next) => statement(sql, [...values, ...next]),
    first: () =>
      Promise.resolve(
        sql.includes("FROM rollup_runs")
          ? { payloadJson: JSON.stringify(payload) }
          : null
      ),
    run: () => Promise.resolve({ success: true }),
  });

  return {
    batch: () => Promise.resolve([]),
    prepare: (sql) => statement(sql),
  };
};

const fetchRoute = (handler: WebsiteHandler, path: string) =>
  Effect.promise(() =>
    handler.fetch(new Request(`https://analytics.test${path}`))
  );

const fetchRouteWithHeaders = (
  handler: WebsiteHandler,
  path: string,
  headers: Record<string, string>
) =>
  Effect.promise(() =>
    handler.fetch(new Request(`https://analytics.test${path}`, { headers }))
  );

const textOf = (response: Response) => Effect.promise(() => response.text());

const currentRouteCount = (html: string) =>
  html.split('aria-current="page"').length - 1;

const expectShell = (html: string) => {
  expect(html.split(NAV_LABEL).length - 1).toBe(1);
  expect(currentRouteCount(html)).toBe(1);
  expect(html).toContain("Hypertask Analytics");
  expect(html).toContain('href="/growth"');
  expect(html).toContain('href="/customers"');
  expect(html).toContain('href="/health"');
};

const expectPreviewShell = (html: string) => {
  expect(html.split(NAV_LABEL).length - 1).toBe(1);
  expect(currentRouteCount(html)).toBe(1);
  expect(html).toContain('href="/preview"');
  expect(html).toContain('href="/preview/growth"');
  expect(html).toContain('href="/preview/customers"');
  expect(html).toContain('href="/preview/health"');
};

const populatedHandler = Effect.fnUntraced(function* populatedHandler() {
  const store = yield* AnalyticsStore;

  yield* store.upsertDailyRollup(makePayload());

  return createWebsiteHandler({
    accessPolicyAud: "",
    accessTeamDomain: "",
    storeLayer: Layer.succeed(AnalyticsStore, store),
  });
});

it.effect("serves all five populated HTML routes with one shared shell", () =>
  Effect.gen(function* servesPopulatedRoutes() {
    const handler = yield* populatedHandler();

    const overview = yield* fetchRoute(handler, "/");

    expect(overview.status).toBe(200);

    const overviewHtml = yield* textOf(overview);

    expect(overviewHtml).toContain("<!doctype html>");
    expect(overviewHtml).toContain("<title>Hypertask Analytics</title>");
    expect(overviewHtml).toContain("Internal analytics overview.");
    expect(overviewHtml).toContain("Monthly Recurring Revenue");
    expect(overviewHtml).toContain("$1,400");
    expectShell(overviewHtml);

    const indexAlias = yield* fetchRoute(handler, "/index.html");

    expect(indexAlias.status).toBe(200);
    expect(yield* textOf(indexAlias)).toContain(
      "<title>Hypertask Analytics</title>"
    );

    const growth = yield* fetchRoute(handler, "/growth");

    expect(growth.status).toBe(200);

    const growthHtml = yield* textOf(growth);

    expect(growthHtml).toContain(
      "<title>Growth &amp; Cohorts | Hypertask Analytics</title>"
    );
    expect(growthHtml).toContain("Activation Funnel");
    expect(growthHtml).toContain("Weekly Cohort Retention");
    expect(growthHtml).toContain('rel="stylesheet"');
    expectShell(growthHtml);

    const customers = yield* fetchRoute(handler, "/customers");

    expect(customers.status).toBe(200);

    const customersHtml = yield* textOf(customers);

    expect(customersHtml).toContain(
      "<title>Customers &amp; Margin | Hypertask Analytics</title>"
    );
    expect(customersHtml).toContain("Alpha At Risk");
    expect(customersHtml).toContain("Alpha Paying");
    expect(customersHtml).toContain('data-label="Customer"');
    expectShell(customersHtml);

    const detail = yield* fetchRoute(handler, "/team/cust-risk");

    expect(detail.status).toBe(200);

    const detailHtml = yield* textOf(detail);

    expect(detailHtml).toContain(
      "<title>Alpha At Risk | Hypertask Analytics</title>"
    );
    expect(detailHtml).toContain("Silent payer");
    expectShell(detailHtml);
    expect(detailHtml).toMatch(
      /<a(?=[^>]*href="\/customers")(?=[^>]*aria-current="page")[^>]*>Customers<\/a>/u
    );

    const encodedDetail = yield* fetchRoute(handler, "/team/cust%2Drisk");

    expect(encodedDetail.status).toBe(200);
    expect(yield* textOf(encodedDetail)).toContain("Alpha At Risk");

    const health = yield* fetchRoute(handler, "/health");

    expect(health.status).toBe(200);

    const healthHtml = yield* textOf(health);

    expect(healthHtml).toContain(
      "<title>Product Health | Hypertask Analytics</title>"
    );
    expect(healthHtml).toContain("Daily Speed Budgets");
    expect(healthHtml).toContain("6 / 6");
    expectShell(healthHtml);
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect("applies growth and customer query params", () =>
  Effect.gen(function* appliesQueryParams() {
    const handler = yield* populatedHandler();

    const growth = yield* fetchRoute(
      handler,
      "/growth?tab=integrity&window=90"
    );

    expect(growth.status).toBe(200);

    const growthHtml = yield* textOf(growth);

    expect(growthHtml).toContain("Data Integrity");
    expect(growthHtml).toContain("Tracking drift detected");
    expect(growthHtml).toContain("Days with drift: 1");
    expect(growthHtml).toMatch(/aria-pressed="true"[^>]*>90 days<\/button>/u);
    expect(growthHtml).toMatch(
      /aria-pressed="true"[^>]*>Data Integrity<\/button>/u
    );

    const customers = yield* fetchRoute(
      handler,
      "/customers?segment=at_risk&group=company&q=alpha"
    );

    expect(customers.status).toBe(200);

    const customersHtml = yield* textOf(customers);

    expect(customersHtml).toContain('data-label="Company Domain"');
    expect(customersHtml).toContain("alpha.example");
    expect(customersHtml).not.toContain("beta.example");
    expect(customersHtml).not.toContain('data-label="Customer"');
    expect(customersHtml).toContain("$30");
    expect(customersHtml).toMatch(
      /aria-selected="true"[^>]*>At Risk<\/button>/u
    );
    expect(customersHtml).toMatch(
      /aria-pressed="true"[^>]*>By Company<\/button>/u
    );
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect("returns 404 with the not-found page for a missing customer", () =>
  Effect.gen(function* returnsMissingCustomer() {
    const handler = yield* populatedHandler();
    const response = yield* fetchRoute(handler, "/team/missing");

    expect(response.status).toBe(404);

    const html = yield* textOf(response);

    expect(html).toContain(
      "<title>Customer not found | Hypertask Analytics</title>"
    );
    expect(html).toContain("Customer not found");
    expect(html).not.toContain("Open in Stripe");
    expectShell(html);
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect("serves honest empty states for all five routes", () =>
  Effect.gen(function* servesEmptyRoutes() {
    const handler = createWebsiteHandler({
      accessPolicyAud: "",
      accessTeamDomain: "",
      storeLayer: AnalyticsStoreMemory,
    });

    const overview = yield* fetchRoute(handler, "/");

    expect(overview.status).toBe(200);

    const overviewHtml = yield* textOf(overview);

    expect(overviewHtml).toContain("No rollup data available yet.");
    expectShell(overviewHtml);

    const growth = yield* fetchRoute(handler, "/growth");

    expect(growth.status).toBe(200);

    const growthHtml = yield* textOf(growth);

    expect(growthHtml).toContain("No growth snapshot yet");
    expectShell(growthHtml);

    const customers = yield* fetchRoute(handler, "/customers");

    expect(customers.status).toBe(200);

    const customersHtml = yield* textOf(customers);

    expect(customersHtml).toContain("No customers in this snapshot.");
    expectShell(customersHtml);

    const detail = yield* fetchRoute(handler, "/team/cust-risk");

    expect(detail.status).toBe(404);

    const detailHtml = yield* textOf(detail);

    expect(detailHtml).toContain("Customer not found");
    expectShell(detailHtml);

    const health = yield* fetchRoute(handler, "/health");

    expect(health.status).toBe(200);

    const healthHtml = yield* textOf(health);

    expect(healthHtml).toContain("No snapshot yet");
    expectShell(healthHtml);
  })
);

it.effect("wires Worker env bindings for Access and D1", () =>
  Effect.gen(function* wiresWorkerEnv() {
    const unauthorized = yield* Effect.promise(() =>
      createWebsiteFetch(new Request("https://analytics.test/"), {
        ACCESS_POLICY_AUD: AUDIENCE,
        ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
      })
    );

    expect(unauthorized.status).toBe(401);

    const payload = makePayload();
    const db = makeFakeAnalyticsDb(payload);

    const customers = yield* Effect.promise(() =>
      createWebsiteFetch(new Request("https://analytics.test/customers"), {
        ANALYTICS_DB: db,
      })
    );

    expect(customers.status).toBe(200);

    const html = yield* textOf(customers);

    expect(html).toContain("Customers &amp; Margin | Hypertask Analytics");
    expect(html).toContain("Alpha At Risk");
    expect(html).toContain("Alpha Paying");
  })
);

it.effect("serves every route under the /preview path mount", () =>
  Effect.gen(function* servesPreviewRoutes() {
    const handler = yield* populatedHandler();

    const overview = yield* fetchRoute(handler, "/preview");

    expect(overview.status).toBe(200);

    const overviewHtml = yield* textOf(overview);

    expect(overviewHtml).toContain("<title>Hypertask Analytics</title>");
    expect(overviewHtml).toContain('href="/preview/assets/');
    expect(overviewHtml).toContain('src="/preview/assets/');
    expectPreviewShell(overviewHtml);

    const growth = yield* fetchRoute(handler, "/preview/growth");

    expect(growth.status).toBe(200);
    expectPreviewShell(yield* textOf(growth));

    const customers = yield* fetchRoute(handler, "/preview/customers");

    expect(customers.status).toBe(200);

    const customersHtml = yield* textOf(customers);

    expectPreviewShell(customersHtml);
    expect(customersHtml).toContain('href="/preview/team/cust-risk"');

    const health = yield* fetchRoute(handler, "/preview/health");

    expect(health.status).toBe(200);
    expectPreviewShell(yield* textOf(health));

    const healthApi = yield* fetchRoute(handler, "/preview/api/health");

    expect(healthApi.status).toBe(200);
    expect(yield* Effect.promise(() => healthApi.json())).toEqual({
      service: "hypertask-analytics",
      status: "ok",
    });
  }).pipe(Effect.provide(AnalyticsStoreMemory))
);

it.effect(
  "delegates /preview assets to the ASSETS binding without the prefix",
  () =>
    Effect.gen(function* delegatesPreviewAssets() {
      const requestedPaths: string[] = [];

      const assets = {
        fetch: (request: Request) => {
          requestedPaths.push(new URL(request.url).pathname);

          return Promise.resolve(
            new Response("body { color: red; }", {
              headers: { "Content-Type": "text/css" },
            })
          );
        },
      };

      const response = yield* Effect.promise(() =>
        createWebsiteFetch(
          new Request("https://analytics.test/preview/assets/test.css"),
          { ASSETS: assets }
        )
      );

      expect(response.status).toBe(200);
      expect(requestedPaths).toEqual(["/assets/test.css"]);
      expect(yield* textOf(response)).toContain("color: red");
    })
);

it.effect("enforces Cloudflare Access on HTML routes when configured", () =>
  Effect.gen(function* enforcesHtmlAccess() {
    const signer = yield* makeSigner();

    const handler = createWebsiteHandler({
      accessPolicyAud: AUDIENCE,
      accessTeamDomain: TEAM_DOMAIN,
      jwksFetcher: () => Effect.succeed(signer.jwks),
      nowEpochSec: NOW_EPOCH_SEC,
    });

    const homeMissing = yield* fetchRoute(handler, "/");

    expect(homeMissing.status).toBe(401);

    const customersMissing = yield* fetchRoute(handler, "/customers");

    expect(customersMissing.status).toBe(401);

    const invalidToken = yield* fetchRouteWithHeaders(handler, "/customers", {
      "Cf-Access-Jwt-Assertion": signer.tamperedToken,
    });

    expect(invalidToken.status).toBe(401);

    const home = yield* fetchRouteWithHeaders(handler, "/", {
      "Cf-Access-Jwt-Assertion": signer.token,
    });

    expect(home.status).toBe(200);
    expect(yield* textOf(home)).toContain("Hypertask Analytics");

    const customers = yield* fetchRouteWithHeaders(handler, "/customers", {
      "Cf-Access-Jwt-Assertion": signer.token,
    });

    expect(customers.status).toBe(200);
    expect(yield* textOf(customers)).toContain("Customers");

    const healthPublic = yield* fetchRoute(handler, "/api/health");

    expect(healthPublic.status).toBe(200);
    expect(yield* Effect.promise(() => healthPublic.json())).toEqual({
      service: "hypertask-analytics",
      status: "ok",
    });
  })
);
