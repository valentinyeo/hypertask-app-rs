import { AppConfig, health } from "@hypertask-analytics/core";
import type {
  JwksFetcher,
  PublisherVerifyOptions,
} from "@hypertask-analytics/core/auth/cloudflare-access";
import type { AnalyticsStore } from "@hypertask-analytics/database/analytics-store";
import { AnalyticsStoreMemory } from "@hypertask-analytics/database/analytics-store";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";
import overviewEffectUiAssets from "virtual:overview-effect-ui-assets";

import { OverviewPage } from "./client/overview/component.js";
import {
  OverviewHandoff,
  overviewHandoffId,
  overviewRootId,
} from "./client/overview/model.js";
import { routeAnalyticsRequest } from "./server/analytics-handlers.js";
import { fetchAccessJwks } from "./server/cloudflare-access-jwks.js";

const EffectUiAssets = Schema.Struct({
  entryScript: Schema.String,
  modulePreloads: Schema.Array(Schema.String),
  stylesheets: Schema.Array(Schema.String),
});

const assets = Schema.decodeUnknownSync(
  Schema.Struct({ "overview-effect-ui": EffectUiAssets })
)(overviewEffectUiAssets)["overview-effect-ui"];

const escapeAttribute = (value: string) =>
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
    "<title>Hypertask Analytics</title>",
    ...assets.modulePreloads.map(
      (href) =>
        `<link rel="modulepreload" crossorigin href="${escapeAttribute(href)}">`
    ),
    ...assets.stylesheets.map(
      (href) =>
        `<link rel="stylesheet" crossorigin href="${escapeAttribute(href)}">`
    ),
    `<script type="application/json" id="${overviewHandoffId}">${HtmlServer.serializeState(handoff)}</script>`,
    `</head><body><div id="${overviewRootId}">${html}</div>`,
    `<script type="module" crossorigin src="${escapeAttribute(assets.entryScript)}"></script>`,
    "</body></html>",
  ].join("\n");

const renderHome = Effect.fn("website.renderHome")(function* renderHome() {
  const rendered = yield* HtmlServer.renderToHtml(OverviewPage, {});

  const handoff = yield* Schema.encodeEffect(OverviewHandoff)({
    props: {},
    state: rendered.state,
  });

  return new Response(renderDocument(rendered.html, handoff), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
    status: 200,
  });
});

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

    if (pathname === "/" || pathname === "/index.html") {
      return yield* renderHome();
    }

    return new Response("Not found", { status: 404 });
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

const defaultWebsite = createWebsiteHandler();

export const prerenderPaths = ["/"];

export const createWebsiteFetch = (request: Request) =>
  defaultWebsite.fetch(request);

export default { fetch: createWebsiteFetch };
