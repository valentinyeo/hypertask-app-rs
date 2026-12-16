import type { Html } from "effect/ui/html";

import type {
  ProductHealthSnapshotValue,
  SpeedSurfaceMetricValue,
  VerifyRunSummaryValue,
} from "../client/product-health/model.js";
import { renderShellHeader } from "./shell.js";

type ProductHealthHtml = Html.H<never>;

type BudgetStatus = "over_budget" | "pass" | "unavailable";

const DAY_MS = 86_400_000;

const HOUR_MS = 3_600_000;

const HEALTH_STALE_MS = 36 * HOUR_MS;

const vendorLinks = [
  { href: "https://eu.posthog.com/events", label: "PostHog Live Events" },
  { href: "https://eu.posthog.com/persons", label: "PostHog Persons" },
  { href: "https://eu.posthog.com/sessions", label: "PostHog Sessions" },
  {
    href: "https://app.hypertask.ai/project?id=15&labels=Error%20Log",
    label: "Hypertask Board 15 Errors",
  },
] as const;

const statusLabels: Record<BudgetStatus, string> = {
  over_budget: "Over budget",
  pass: "Pass",
  unavailable: "Unavailable",
};

const statusBadgeClass: Record<BudgetStatus, string> = {
  over_budget: "border-accent-text text-accent-text",
  pass: "border-rule-strong text-foreground",
  unavailable: "border-rule text-muted-foreground",
};

const parseUtcIsoMillis = (value: string): number | null => {
  const match =
    /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})T(?<hour>\d{2}):(?<minute>\d{2}):(?<second>\d{2})(?:\.(?<fraction>\d{1,3}))?Z$/u.exec(
      value
    );

  if (match?.groups === undefined) {
    return null;
  }

  const year = Number(match.groups.year ?? "0");
  const month = Number(match.groups.month ?? "0");
  const day = Number(match.groups.day ?? "0");
  const hour = Number(match.groups.hour ?? "0");
  const minute = Number(match.groups.minute ?? "0");
  const second = Number(match.groups.second ?? "0");
  const milliseconds = Number((match.groups.fraction ?? "0").padEnd(3, "0"));
  const adjustedYear = month <= 2 ? year - 1 : year;
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const monthPrime = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * monthPrime + 2) / 5) + day - 1;

  const dayOfEra =
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear;

  const days = era * 146_097 + dayOfEra - 719_468;

  return (
    days * DAY_MS +
    hour * HOUR_MS +
    minute * 60_000 +
    second * 1000 +
    milliseconds
  );
};

const isStaleTimestamp = (freshAt: string | null, snapshotDate: string) => {
  if (freshAt === null) {
    return false;
  }

  const freshMs = parseUtcIsoMillis(freshAt);
  const referenceMs = parseUtcIsoMillis(`${snapshotDate}T23:59:59.999Z`);

  if (freshMs === null || referenceMs === null) {
    return true;
  }

  return referenceMs - freshMs > HEALTH_STALE_MS;
};

const deviceLabel = (device: SpeedSurfaceMetricValue["device"]) =>
  device === "desktop" ? "Desktop" : "Mobile";

const formatMs = (value: number | null) =>
  value === null ? "n/a" : String(value);

const formatPassRate = (passRate: number | null) => {
  if (passRate === null) {
    return "Unavailable";
  }

  const percent = passRate * 100;

  const rounded = Number.isInteger(percent)
    ? String(percent)
    : percent.toFixed(1);

  return `${rounded}%`;
};

const speedStatus = (metric: SpeedSurfaceMetricValue): BudgetStatus => {
  if (metric.p50Ms === null || metric.passing === null) {
    return "unavailable";
  }

  if (metric.passing) {
    return "pass";
  }

  return "over_budget";
};

const freshnessView = (
  h: ProductHealthHtml,
  label: string,
  freshAt: string | null,
  snapshotDate: string
) => {
  const stale = isStaleTimestamp(freshAt, snapshotDate);
  const value = freshAt ?? "unavailable";

  return h.div
    .class("flex flex-wrap items-center gap-2 text-[0.875rem]")
    .children(
      h.span
        .class(stale ? "text-accent-text" : "text-muted-foreground")
        .children(`${label}: ${value}`),
      ...(stale
        ? [
            h.strong
              .attrs({
                class: "text-accent-text",
                "data-stale": "true",
                role: "status",
              })
              .children("Stale: older than 36h"),
          ]
        : [])
    );
};

const speedRow = (h: ProductHealthHtml, metric: SpeedSurfaceMetricValue) => {
  const status = speedStatus(metric);

  return h.tr.key(`${metric.device}:${metric.surface}`).children(
    h.td(metric.surface),
    h.td(deviceLabel(metric.device)),
    h.td(formatMs(metric.p50Ms)),
    h.td(String(metric.budgetMs)),
    h.td(
      h.span
        .attrs({
          class: `rounded-[4px] border border-solid px-1 py-0.5 text-[0.75rem] ${statusBadgeClass[status]}`,
          "data-status": status,
        })
        .children(statusLabels[status])
    )
  );
};

const speedSection = (
  h: ProductHealthHtml,
  snapshot: ProductHealthSnapshotValue
) =>
  h.section
    .attrs({
      "aria-labelledby": "daily-speed-budgets",
      class: "mb-section",
    })
    .children(
      h.h2
        .attr("id", "daily-speed-budgets")
        .class("text-foreground")
        .children("Daily Speed Budgets"),
      freshnessView(h, "Speed data", snapshot.speedFreshAt, snapshot.date),
      ...(snapshot.speedSurfaces.length === 0
        ? [
            h.p
              .class("text-muted-foreground")
              .children("Speed budget data is unavailable for this snapshot."),
          ]
        : [
            h.div
              .class("table-wrapper")
              .children(
                h.table.children(
                  h.thead(
                    h.tr(
                      h.th.attr("scope", "col").children("Surface"),
                      h.th.attr("scope", "col").children("Device"),
                      h.th.attr("scope", "col").children("p50 ms"),
                      h.th.attr("scope", "col").children("Budget ms"),
                      h.th.attr("scope", "col").children("Status")
                    )
                  ),
                  h.tbody(
                    ...snapshot.speedSurfaces.map((metric) =>
                      speedRow(h, metric)
                    )
                  )
                )
              ),
          ])
    );

const verifyRow = (h: ProductHealthHtml, run: VerifyRunSummaryValue) =>
  h.tr
    .key(run.date)
    .children(
      h.td(run.date),
      h.td(`${run.passedFlows} / ${run.totalFlows}`),
      h.td(String(run.failedFlows)),
      h.td(formatPassRate(run.passRate))
    );

const verifySection = (
  h: ProductHealthHtml,
  snapshot: ProductHealthSnapshotValue
) =>
  h.section
    .attrs({
      "aria-labelledby": "nightly-verification-fleet",
      class: "mb-section",
    })
    .children(
      h.h2
        .attr("id", "nightly-verification-fleet")
        .class("text-foreground")
        .children("Nightly Verification Fleet"),
      freshnessView(
        h,
        "Verification data",
        snapshot.verifyFreshAt,
        snapshot.date
      ),
      ...(snapshot.verifyRuns.length === 0
        ? [
            h.p
              .class("text-muted-foreground")
              .children("No verification runs are recorded for this snapshot."),
          ]
        : [
            h.div
              .class("table-wrapper")
              .children(
                h.table.children(
                  h.thead(
                    h.tr(
                      h.th.attr("scope", "col").children("Date"),
                      h.th
                        .attr("scope", "col")
                        .children("Passed / Total flows"),
                      h.th.attr("scope", "col").children("Failed flows"),
                      h.th.attr("scope", "col").children("Pass rate %")
                    )
                  ),
                  h.tbody(
                    ...snapshot.verifyRuns.map((run) => verifyRow(h, run))
                  )
                )
              ),
          ])
    );

const vendorLinksSection = (h: ProductHealthHtml) =>
  h.section
    .attrs({
      "aria-labelledby": "vendor-quick-links",
      class: "rounded-[4px] border border-solid border-rule p-small",
    })
    .children(
      h.h2
        .attr("id", "vendor-quick-links")
        .class("m-0 text-foreground")
        .children("Vendor Quick Links"),
      h.ul.class("m-0 mt-2 flex list-none flex-col gap-1 p-0").children(
        ...vendorLinks.map(({ href, label }) =>
          h.li.key(href).children(
            h.a
              .attrs({
                class:
                  "w-fit rounded-[4px] text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                href,
                rel: "noopener noreferrer",
                target: "_blank",
              })
              .children(label)
          )
        )
      )
    );

const emptyState = (h: ProductHealthHtml) =>
  h.section
    .attrs({
      class: "mb-section rounded-[4px] border border-solid border-rule p-small",
    })
    .children(
      h.h2.class("m-0 text-foreground").children("No snapshot yet"),
      h.p
        .class("mb-0 mt-2 text-muted-foreground")
        .children(
          "Product health data is unavailable. No daily snapshot exists for this date yet."
        )
    );

export const view = (
  h: ProductHealthHtml,
  snapshot: ProductHealthSnapshotValue | null
) =>
  h.div
    .class("contents")
    .children(
      renderShellHeader(h, "/health"),
      h.main.children(
        h.header
          .class("mb-section")
          .children(
            h.h1.class("text-foreground").children("Product Health"),
            h.p
              .class("text-muted-foreground")
              .children("Daily speed budgets and nightly verification results.")
          ),
        ...(snapshot === null
          ? [emptyState(h)]
          : [speedSection(h, snapshot), verifySection(h, snapshot)]),
        vendorLinksSection(h)
      )
    );
