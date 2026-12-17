import { AppConfig, health } from "@hypertask-analytics/core";
import type { CustomerHealthRecordType } from "@hypertask-analytics/core/analytics/customers";
import type {
  JwksFetcher,
  PublisherVerifyOptions,
} from "@hypertask-analytics/core/auth/cloudflare-access";
import { verifyAccessRequest } from "@hypertask-analytics/core/auth/cloudflare-access";
import {
  AnalyticsStore,
  AnalyticsStoreMemory,
} from "@hypertask-analytics/database/analytics-store";
import type { D1DatabaseLike } from "@hypertask-analytics/database/analytics-store-d1";
import { analyticsStoreD1Layer } from "@hypertask-analytics/database/analytics-store-d1";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";
import overviewEffectUiAssets from "virtual:overview-effect-ui-assets";

import type {
  CustomerGroupByType,
  CustomerSegmentFilterType,
} from "./client/customers/model.js";
import type { GrowthTabType } from "./client/growth/model.js";
import {
  OverviewHandoff,
  overviewHandoffId,
  overviewRootId,
} from "./client/overview/model.js";
import { routeAnalyticsRequest } from "./server/analytics-handlers.js";
import { fetchAccessJwks } from "./server/cloudflare-access-jwks.js";
import {
  renderCustomerDetailPage,
  renderCustomersPage,
} from "./server/customers-page.js";
import { renderGrowthPage } from "./server/growth-page.js";
import { renderOverviewPage } from "./server/overview-page.js";
import { renderProductHealthPage } from "./server/product-health-page.js";

const EffectUiAssets = Schema.Struct({
  entryScript: Schema.String,
  modulePreloads: Schema.Array(Schema.String),
  stylesheets: Schema.Array(Schema.String),
});

const assets = Schema.decodeUnknownSync(
  Schema.Struct({ "overview-effect-ui": EffectUiAssets })
)(overviewEffectUiAssets)["overview-effect-ui"];

const OVERVIEW_TITLE = "Hypertask Analytics";

const GROWTH_TITLE = "Growth & Cohorts | Hypertask Analytics";

const CUSTOMERS_TITLE = "Customers & Margin | Hypertask Analytics";

const CUSTOMER_NOT_FOUND_TITLE = "Customer not found | Hypertask Analytics";

const HEALTH_TITLE = "Product Health | Hypertask Analytics";

const TEAM_PREFIX = "/team/";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const renderDocument = (
  html: string,
  handoff: Parameters<typeof HtmlServer.serializeState>[0]
) =>
  [
    "<!doctype html>",
    '<html lang="en">',
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${escapeHtml(OVERVIEW_TITLE)}</title>`,
    ...assets.modulePreloads.map(
      (href) =>
        `<link rel="modulepreload" crossorigin href="${escapeHtml(href)}">`
    ),
    ...assets.stylesheets.map(
      (href) => `<link rel="stylesheet" crossorigin href="${escapeHtml(href)}">`
    ),
    `<script type="application/json" id="${overviewHandoffId}">${HtmlServer.serializeState(handoff)}</script>`,
    `</head><body><div id="${overviewRootId}">${html}</div>`,
    `<script type="module" crossorigin src="${escapeHtml(assets.entryScript)}"></script>`,
    "</body></html>",
  ].join("\n");

const renderPageDocument = (html: string, title: string) =>
  [
    "<!doctype html>",
    '<html lang="en">',
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${escapeHtml(title)}</title>`,
    ...assets.stylesheets.map(
      (href) => `<link rel="stylesheet" crossorigin href="${escapeHtml(href)}">`
    ),
    "</head>",
    `<body>${html}</body>`,
    "</html>",
  ].join("\n");

const htmlPageResponse = (html: string, title: string, status: number) =>
  new Response(renderPageDocument(html, title), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
    status,
  });

const unauthorizedResponse = () =>
  new Response("Unauthorized", {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    status: 401,
  });

type HtmlRoute =
  | { readonly kind: "customers" }
  | { readonly encodedCustomerId: string; readonly kind: "customer-detail" }
  | { readonly kind: "growth" }
  | { readonly kind: "health" }
  | { readonly kind: "home" };

const parseGrowthTab = (value: string | null): GrowthTabType => {
  if (value === "integrity") {
    return "integrity";
  }

  return "funnel";
};

const parseGrowthWindow = (value: string | null): number => {
  if (value === "7") {
    return 7;
  }

  if (value === "30") {
    return 30;
  }

  if (value === "90") {
    return 90;
  }

  return 30;
};

const parseCustomerSegment = (
  value: string | null
): CustomerSegmentFilterType => {
  if (
    value === "all" ||
    value === "paying" ||
    value === "trial" ||
    value === "at_risk" ||
    value === "churned"
  ) {
    return value;
  }

  return "all";
};

const parseCustomerGroup = (value: string | null): CustomerGroupByType => {
  if (value === "company") {
    return "company";
  }

  return "customer";
};

const encodedCustomerIdFromPath = (pathname: string) => {
  if (!pathname.startsWith(TEAM_PREFIX)) {
    return null;
  }

  const encoded = pathname.slice(TEAM_PREFIX.length);

  if (encoded.length === 0 || encoded.includes("/")) {
    return null;
  }

  return encoded;
};

const htmlRouteFor = (pathname: string): HtmlRoute | null => {
  if (pathname === "/" || pathname === "/index.html") {
    return { kind: "home" };
  }

  if (pathname === "/growth") {
    return { kind: "growth" };
  }

  if (pathname === "/customers") {
    return { kind: "customers" };
  }

  if (pathname === "/health") {
    return { kind: "health" };
  }

  const encodedCustomerId = encodedCustomerIdFromPath(pathname);

  if (encodedCustomerId !== null) {
    return { encodedCustomerId, kind: "customer-detail" };
  }

  return null;
};

const decodeCustomerId = (encoded: string) => {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
};

const renderHome = Effect.fn("website.renderHome")(function* renderHome() {
  const page = yield* renderOverviewPage();

  const handoff = yield* Schema.encodeEffect(OverviewHandoff)({
    props: page.props,
    state: page.state,
  });

  return new Response(renderDocument(page.html, handoff), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
    status: 200,
  });
});

const renderGrowthRoute = Effect.fn("website.renderGrowthRoute")(
  function* renderGrowthRoute(request: Request) {
    const { searchParams } = new URL(request.url);
    const tab = parseGrowthTab(searchParams.get("tab"));
    const windowDays = parseGrowthWindow(searchParams.get("window"));
    const store = yield* AnalyticsStore;
    const latestRollup = yield* store.getLatestRollup().pipe(Effect.orDie);
    const snapshot = latestRollup?.growth ?? null;
    const html = yield* renderGrowthPage(snapshot, { tab, windowDays });

    return htmlPageResponse(html, GROWTH_TITLE, 200);
  }
);

const loadCustomersData = Effect.fnUntraced(function* loadCustomersData() {
  const store = yield* AnalyticsStore;
  const latestRollup = yield* store.getLatestRollup().pipe(Effect.orDie);

  if (latestRollup === null) {
    const emptyCustomers: readonly CustomerHealthRecordType[] = [];

    return { customers: emptyCustomers, date: null };
  }

  const customers = yield* store
    .listCustomers(latestRollup.date)
    .pipe(Effect.orDie);

  return { customers, date: latestRollup.date };
});

const renderCustomersRoute = Effect.fn("website.renderCustomersRoute")(
  function* renderCustomersRoute(request: Request) {
    const { searchParams } = new URL(request.url);
    const segment = parseCustomerSegment(searchParams.get("segment"));
    const groupBy = parseCustomerGroup(searchParams.get("group"));
    const search = searchParams.get("q") ?? "";
    const { customers, date } = yield* loadCustomersData();

    const html = yield* renderCustomersPage({
      customers,
      date,
      initialGroupBy: groupBy,
      initialSearch: search,
      initialSegment: segment,
    });

    return htmlPageResponse(html, CUSTOMERS_TITLE, 200);
  }
);

const renderCustomerDetailRoute = Effect.fn(
  "website.renderCustomerDetailRoute"
)(function* renderCustomerDetailRoute(encodedCustomerId: string) {
  const customerId = decodeCustomerId(encodedCustomerId);

  if (customerId === null) {
    const missingHtml = yield* renderCustomerDetailPage({ customer: null });

    return htmlPageResponse(missingHtml, CUSTOMER_NOT_FOUND_TITLE, 404);
  }

  const store = yield* AnalyticsStore;
  const customer = yield* store.getCustomer(customerId).pipe(Effect.orDie);
  const html = yield* renderCustomerDetailPage({ customer });

  if (customer === null) {
    return htmlPageResponse(html, CUSTOMER_NOT_FOUND_TITLE, 404);
  }

  return htmlPageResponse(html, `${customer.name} | ${OVERVIEW_TITLE}`, 200);
});

const renderHealthRoute = Effect.fn("website.renderHealthRoute")(
  function* renderHealthRoute() {
    const store = yield* AnalyticsStore;
    const latestRollup = yield* store.getLatestRollup().pipe(Effect.orDie);
    const snapshot = latestRollup?.productHealth ?? null;
    const html = yield* renderProductHealthPage(snapshot);

    return htmlPageResponse(html, HEALTH_TITLE, 200);
  }
);

export interface WebsiteHandlerOptions {
  readonly accessPolicyAud?: string | undefined;
  readonly accessTeamDomain?: string | undefined;
  readonly jwksFetcher?: JwksFetcher | undefined;
  readonly nowEpochSec?: number | undefined;
  readonly rollupPublisherClientId?: string | undefined;
  readonly rollupPublisherToken?: string | undefined;
  readonly storeLayer?: Layer.Layer<AnalyticsStore> | undefined;
}

const hasAccessConfigOverrides = (options: WebsiteHandlerOptions) =>
  options.accessPolicyAud !== undefined ||
  options.accessTeamDomain !== undefined ||
  options.rollupPublisherClientId !== undefined ||
  options.rollupPublisherToken !== undefined;

const configLayerFor = (options: WebsiteHandlerOptions) =>
  hasAccessConfigOverrides(options)
    ? AppConfig.configLayer({
        accessPolicyAud: options.accessPolicyAud ?? "",
        accessTeamDomain: options.accessTeamDomain ?? "",
        appEnv: "development",
        rollupPublisherClientId: options.rollupPublisherClientId ?? "",
        rollupPublisherToken: options.rollupPublisherToken ?? "",
      })
    : AppConfig.layer;

const htmlAccessGate = Effect.fnUntraced(function* htmlAccessGate(
  request: Request,
  options: WebsiteHandlerOptions
) {
  const config = yield* AppConfig;

  if (
    config.accessTeamDomain.length === 0 ||
    config.accessPolicyAud.length === 0
  ) {
    return null;
  }

  return yield* verifyAccessRequest(request, {
    audience: config.accessPolicyAud,
    jwksFetcher: options.jwksFetcher ?? fetchAccessJwks,
    nowEpochSec: options.nowEpochSec,
    teamDomain: config.accessTeamDomain,
  }).pipe(
    Effect.map(() => null),
    Effect.catchTags({
      AccessAuthError: () => Effect.succeed(unauthorizedResponse()),
    })
  );
});

const renderRequest = Effect.fn("website.renderRequest")(
  function* renderRequest(request: Request, options: WebsiteHandlerOptions) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/health") {
      const payload = yield* health.handler({});

      return Response.json(payload);
    }

    if (
      pathname === "/api/rollup/daily" ||
      pathname.startsWith("/api/analytics/")
    ) {
      const config = yield* AppConfig;

      const authOptions = {
        audience: config.accessPolicyAud,
        jwksFetcher: options.jwksFetcher ?? fetchAccessJwks,
        nowEpochSec: options.nowEpochSec,
        publisherClientId: config.rollupPublisherClientId,
        publisherToken: config.rollupPublisherToken,
        teamDomain: config.accessTeamDomain,
      } satisfies PublisherVerifyOptions;

      return yield* routeAnalyticsRequest(request, authOptions);
    }

    const route = htmlRouteFor(pathname);

    if (route === null) {
      return new Response("Not found", { status: 404 });
    }

    const gateResponse = yield* htmlAccessGate(request, options);

    if (gateResponse !== null) {
      return gateResponse;
    }

    if (route.kind === "home") {
      return yield* renderHome();
    }

    if (route.kind === "growth") {
      return yield* renderGrowthRoute(request);
    }

    if (route.kind === "customers") {
      return yield* renderCustomersRoute(request);
    }

    if (route.kind === "customer-detail") {
      return yield* renderCustomerDetailRoute(route.encodedCustomerId);
    }

    return yield* renderHealthRoute();
  }
);

export const createWebsiteHandler = (options: WebsiteHandlerOptions = {}) => {
  const storeLayer = options.storeLayer ?? AnalyticsStoreMemory;

  const runtime = ManagedRuntime.make(
    Layer.mergeAll(storeLayer, configLayerFor(options))
  );

  return {
    fetch: (request: Request) =>
      runtime.runPromise(renderRequest(request, options)),
  };
};

export interface WebsiteWorkerEnv {
  readonly ACCESS_POLICY_AUD?: string | undefined;
  readonly ACCESS_TEAM_DOMAIN?: string | undefined;
  readonly ANALYTICS_DB?: D1DatabaseLike | undefined;
  readonly ASSETS?:
    | { readonly fetch: (request: Request) => Promise<Response> }
    | undefined;
  readonly ROLLUP_PUBLISHER_CLIENT_ID?: string | undefined;
  readonly ROLLUP_PUBLISHER_TOKEN?: string | undefined;
}

const defaultWebsite = createWebsiteHandler();

export const prerenderPaths = ["/"];

const isStaticAssetPath = (pathname: string) =>
  pathname.startsWith("/assets/") || pathname.startsWith("/favicon");

const hasWorkerEnvBindings = (env: WebsiteWorkerEnv) =>
  env.ANALYTICS_DB !== undefined ||
  env.ACCESS_TEAM_DOMAIN !== undefined ||
  env.ACCESS_POLICY_AUD !== undefined ||
  env.ROLLUP_PUBLISHER_CLIENT_ID !== undefined ||
  env.ROLLUP_PUBLISHER_TOKEN !== undefined;

const websiteHandlerForEnv = (env: WebsiteWorkerEnv) =>
  createWebsiteHandler({
    accessPolicyAud: env.ACCESS_POLICY_AUD,
    accessTeamDomain: env.ACCESS_TEAM_DOMAIN,
    rollupPublisherClientId: env.ROLLUP_PUBLISHER_CLIENT_ID,
    rollupPublisherToken: env.ROLLUP_PUBLISHER_TOKEN,
    storeLayer:
      env.ANALYTICS_DB === undefined
        ? AnalyticsStoreMemory
        : analyticsStoreD1Layer(env.ANALYTICS_DB),
  });

export const createWebsiteFetch = (
  request: Request,
  env?: WebsiteWorkerEnv
) => {
  if (env === undefined) {
    return defaultWebsite.fetch(request);
  }

  const { pathname } = new URL(request.url);

  if (env.ASSETS !== undefined && isStaticAssetPath(pathname)) {
    return env.ASSETS.fetch(request);
  }

  if (hasWorkerEnvBindings(env)) {
    return websiteHandlerForEnv(env).fetch(request);
  }

  return defaultWebsite.fetch(request);
};

export default { fetch: createWebsiteFetch };
