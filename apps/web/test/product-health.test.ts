import { expect, it } from "@effect/vitest";
import type { ProductHealthSnapshotType } from "@hypertask-analytics/core/analytics/product-health";
import { Effect, Schema } from "effect";
import { Html, HtmlServer } from "effect/ui/html";

import { renderShellHeader } from "../src/features/shell.js";
import { renderProductHealthPage } from "../src/server/product-health-page.js";

const ShellProbeProps = Schema.Struct({
  activePath: Schema.String,
});

const ShellProbe = Html.component({
  name: "ShellProbe",
  props: ShellProbeProps,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => renderShellHeader(h, h.props.activePath),
});

const routes = ["/", "/growth", "/customers", "/health"];

const retiredRoutes = ["/wiki", "/cost-monitor", "/seo", "/tokens"];

const makeSnapshot = (date: string): ProductHealthSnapshotType => ({
  date,
  speedFreshAt: `${date}T02:00:00.000Z`,
  speedSurfaces: [
    {
      budgetMs: 2000,
      device: "desktop",
      p50Ms: 1200,
      passing: true,
      surface: "Board",
    },
    {
      budgetMs: 2000,
      device: "desktop",
      p50Ms: 2600,
      passing: false,
      surface: "Inbox",
    },
    {
      budgetMs: 2000,
      device: "desktop",
      p50Ms: null,
      passing: null,
      surface: "Task",
    },
    {
      budgetMs: 4000,
      device: "mobile",
      p50Ms: 2400,
      passing: true,
      surface: "Board",
    },
    {
      budgetMs: 4000,
      device: "mobile",
      p50Ms: 4500,
      passing: false,
      surface: "Inbox",
    },
    {
      budgetMs: 4000,
      device: "mobile",
      p50Ms: 3000,
      passing: true,
      surface: "Task",
    },
  ],
  verifyFreshAt: `${date}T03:00:00.000Z`,
  verifyRuns: [
    {
      date,
      failedFlows: 0,
      passRate: 1,
      passedFlows: 6,
      totalFlows: 6,
    },
    {
      date: "2026-12-15",
      failedFlows: 2,
      passRate: 0.75,
      passedFlows: 6,
      totalFlows: 8,
    },
  ],
});

const countCurrentRoutes = (html: string) =>
  html.split('aria-current="page"').length - 1;

it.effect("renders the navigation shell with the active route marked", () =>
  Effect.gen(function* rendersShellNavigation() {
    for (const activePath of routes) {
      const { html } = yield* HtmlServer.renderToHtml(ShellProbe, {
        activePath,
      });

      expect(html).toContain("Hypertask Analytics");
      expect(countCurrentRoutes(html)).toBe(1);
      expect(html).toContain(`href="${activePath}"`);

      for (const route of routes) {
        expect(html).toContain(`href="${route}"`);
      }

      for (const retired of retiredRoutes) {
        expect(html).not.toContain(retired);
      }

      expect(html).toContain("PostHog");
      expect(html).toContain("Stripe");
      expect(html).toContain("Board 15");
    }
  })
);

it.effect("renders speed budgets, verification runs, and vendor links", () =>
  Effect.gen(function* rendersProductHealth() {
    const html = yield* renderProductHealthPage(makeSnapshot("2026-12-16"));

    expect(html).toContain("Product Health");
    expect(html).toContain("Daily Speed Budgets");
    expect(html).toContain("Desktop");
    expect(html).toContain("Mobile");
    expect(html).toContain("Board");
    expect(html).toContain("Inbox");
    expect(html).toContain("Task");
    expect(html).toContain("p50 ms");
    expect(html).toContain("Budget ms");
    expect(html).toContain("Pass");
    expect(html).toContain("Over budget");
    expect(html).toContain("Unavailable");
    expect(html).toContain("1200");
    expect(html).toContain("2600");
    expect(html).toContain("2026-12-16T02:00:00.000Z");
    expect(html).toContain("Nightly Verification Fleet");
    expect(html).toContain("Passed / Total flows");
    expect(html).toContain("Failed flows");
    expect(html).toContain("Pass rate %");
    expect(html).toContain("6 / 6");
    expect(html).toContain("100%");
    expect(html).toContain("75%");
    expect(html).toContain("PostHog Live Events");
    expect(html).toContain("https://eu.posthog.com/events");
    expect(html).toContain("https://eu.posthog.com/persons");
    expect(html).toContain("https://eu.posthog.com/sessions");
    expect(html).toContain("https://app.hypertask.ai/project?id=15");
    expect(html).toContain('aria-current="page"');
  })
);

it.effect("warns when speed freshness is older than 36 hours", () =>
  Effect.gen(function* rendersStaleWarning() {
    const html = yield* renderProductHealthPage({
      ...makeSnapshot("2026-12-20"),
      speedFreshAt: "2026-12-18T00:00:00.000Z",
    });

    expect(html).toContain("2026-12-18T00:00:00.000Z");
    expect(html).toContain("Stale: older than 36h");
  })
);

it.effect("renders a clean unavailable state when there is no snapshot", () =>
  Effect.gen(function* rendersEmptyState() {
    const html = yield* renderProductHealthPage(null);

    expect(html).toContain("Product Health");
    expect(html).toContain("unavailable");
    expect(html).toContain("No daily snapshot");
    expect(html).toContain("Vendor Quick Links");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("Stale: older than 36h");
    expect(html).not.toContain("NaN");
  })
);
