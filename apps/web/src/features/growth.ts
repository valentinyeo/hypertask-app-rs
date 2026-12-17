import type {
  CohortRetentionRowType,
  FunnelStageType,
  GrowthSnapshotType,
  TrackingIntegrityRowType,
} from "@hypertask-analytics/core/contracts";
import type { Html } from "effect/ui/html";

import {
  GrowthMessage,
  growthTabs,
  growthWindows,
} from "../client/growth/model.js";
import type {
  GrowthModelValue,
  GrowthPropsType,
  GrowthTabType,
} from "../client/growth/model.js";
import { renderShellHeader } from "./shell.js";

type GrowthHtml = Html.H<typeof GrowthMessage.Type>;

type IntegrityStatus = TrackingIntegrityRowType["status"];

const panelClass = "mb-section rounded border border-rule bg-muted p-4";

const cohortHeaders = [
  "Cohort week",
  "Segment (Paid / Trial)",
  "Size",
  "D1",
  "W1",
  "W4",
  "W8",
  "W12",
] as const;

const integrityHeaders = [
  "Day",
  "DB Signups",
  "PostHog Signups",
  "DB Activations",
  "PostHog Activations",
  "Stripe Paid Invoices",
  "Status",
] as const;

const tabLabels: Record<GrowthTabType, string> = {
  funnel: "Funnel & Cohorts",
  integrity: "Data Integrity",
};

const controlClass = (selected: boolean) =>
  selected
    ? "rounded border border-accent bg-accent px-3 py-1 text-sm font-bold text-on-accent"
    : "rounded border border-rule bg-muted px-3 py-1 text-sm text-foreground hover:bg-brand-soft hover:text-brand-soft-foreground";

const formatCount = (value: number | null) =>
  value === null ? "Unavailable" : String(value);

const formatRetention = (retained: number | null, cohortSize: number) => {
  if (retained === null) {
    return "Pending";
  }

  if (cohortSize <= 0) {
    return "Unavailable";
  }

  return `${Math.round((retained / cohortSize) * 100)}%`;
};

const maxFunnelCount = (stages: readonly FunnelStageType[]) => {
  let maximum = 0;

  for (const stage of stages) {
    if (stage.count !== null && stage.count > maximum) {
      maximum = stage.count;
    }

    if (stage.previousCount !== null && stage.previousCount > maximum) {
      maximum = stage.previousCount;
    }
  }

  return maximum;
};

const barStyle = (count: number, maximum: number) => {
  if (maximum <= 0) {
    return "width: 0%";
  }

  return `width: ${Math.round((count / maximum) * 100)}%`;
};

const segmentLabel = (segment: CohortRetentionRowType["segment"]) =>
  segment === "paid" ? "Paid" : "Trial";

const statusClass = (status: IntegrityStatus) => {
  if (status === "gap") {
    return "font-bold text-accent-text";
  }

  if (status === "unavailable") {
    return "text-muted-foreground";
  }

  return "text-foreground";
};

const compareDayDescending = (
  left: TrackingIntegrityRowType,
  right: TrackingIntegrityRowType
) => {
  if (left.day < right.day) {
    return 1;
  }

  if (left.day > right.day) {
    return -1;
  }

  return 0;
};

const countStatus = (
  rows: readonly TrackingIntegrityRowType[],
  status: IntegrityStatus
) => {
  let total = 0;

  for (const row of rows) {
    if (row.status === status) {
      total += 1;
    }
  }

  return total;
};

const funnelBar = (
  h: GrowthHtml,
  label: string,
  count: number | null,
  maximum: number,
  fillClass: string
) => {
  const fill =
    count === null
      ? null
      : h.div
          .class(`h-full ${fillClass}`)
          .attr("style", barStyle(count, maximum));

  return h.div
    .class("flex items-center gap-2")
    .children(
      h.span
        .class("w-16 shrink-0 text-xs text-muted-foreground")
        .children(label),
      h.div
        .class("h-2 flex-1 border border-rule bg-rule")
        .attr("aria-hidden", "true")
        .children(fill),
      h.span
        .class("w-24 shrink-0 text-right text-xs text-foreground")
        .children(formatCount(count))
    );
};

const funnelStageView = (
  h: GrowthHtml,
  stage: FunnelStageType,
  maximum: number
) =>
  h.li
    .key(stage.key)
    .attr("data-stage", stage.key)
    .class("border-t border-rule pt-3")
    .children(
      h.div
        .class("mb-2 flex flex-wrap items-baseline justify-between gap-2")
        .children(
          h.span.class("font-bold text-foreground").children(stage.label),
          h.span
            .class("text-sm text-muted-foreground")
            .children(
              `Current: ${formatCount(stage.count)} · Previous: ${formatCount(stage.previousCount)}`
            )
        ),
      h.div
        .class("flex flex-col gap-1")
        .children(
          funnelBar(h, "Current", stage.count, maximum, "bg-accent"),
          funnelBar(
            h,
            "Previous",
            stage.previousCount,
            maximum,
            "bg-chart-marker"
          )
        )
    );

const funnelView = (h: GrowthHtml, snapshot: GrowthSnapshotType) => {
  const maximum = maxFunnelCount(snapshot.funnel);

  return h.section
    .class(panelClass)
    .attr("aria-labelledby", "growth-funnel-heading")
    .children(
      h.h2
        .attr("id", "growth-funnel-heading")
        .class("mb-2 text-lg font-bold text-foreground")
        .children("Acquisition & Activation Funnel"),
      h.p
        .class("mb-4 text-sm text-muted-foreground")
        .children(
          `Snapshot ${snapshot.date}. Current ${snapshot.windowDays}-day window compared with the previous window.`
        ),
      snapshot.funnel.length === 0
        ? h.p
            .class("text-muted-foreground")
            .children("No funnel stages recorded for this window.")
        : h.ul
            .class("flex flex-col gap-4")
            .children(
              ...snapshot.funnel.map((stage) =>
                funnelStageView(h, stage, maximum)
              )
            )
    );
};

const retentionCell = (
  h: GrowthHtml,
  label: string,
  retained: number | null,
  cohortSize: number
) =>
  h.td
    .attr("data-label", label)
    .attr("data-retention", retained === null ? "pending" : "recorded")
    .class(retained === null ? "text-muted-foreground" : "text-foreground")
    .children(formatRetention(retained, cohortSize));

const cohortRowView = (h: GrowthHtml, row: CohortRetentionRowType) =>
  h.tr
    .key(`${row.cohortWeek}:${row.segment}`)
    .children(
      h.td.attr("data-label", "Cohort week").children(row.cohortWeek),
      h.td
        .attr("data-label", "Segment (Paid / Trial)")
        .children(segmentLabel(row.segment)),
      h.td.attr("data-label", "Size").children(String(row.cohortSize)),
      retentionCell(h, "D1", row.d1Retained, row.cohortSize),
      retentionCell(h, "W1", row.w1Retained, row.cohortSize),
      retentionCell(h, "W4", row.w4Retained, row.cohortSize),
      retentionCell(h, "W8", row.w8Retained, row.cohortSize),
      retentionCell(h, "W12", row.w12Retained, row.cohortSize)
    );

const cohortView = (h: GrowthHtml, snapshot: GrowthSnapshotType) =>
  h.section
    .class(panelClass)
    .attr("aria-labelledby", "growth-cohorts-heading")
    .children(
      h.h2
        .attr("id", "growth-cohorts-heading")
        .class("mb-2 text-lg font-bold text-foreground")
        .children("Weekly Cohort Retention"),
      h.p
        .class("mb-4 text-sm text-muted-foreground")
        .children(
          "Retention by signup week for paid and trial segments. Pending marks weeks that have not completed yet."
        ),
      snapshot.cohorts.length === 0
        ? h.p
            .class("text-muted-foreground")
            .children("No cohort retention data recorded yet.")
        : h.div
            .class("table-wrapper table-wide")
            .children(
              h.table.children(
                h.thead.children(
                  h.tr.children(
                    ...cohortHeaders.map((label) =>
                      h.th.key(label).children(label)
                    )
                  )
                ),
                h.tbody.children(
                  ...snapshot.cohorts.map((row) => cohortRowView(h, row))
                )
              )
            )
    );

const integrityStatusCell = (h: GrowthHtml, status: IntegrityStatus) =>
  h.td
    .attr("data-label", "Status")
    .attr("data-status", status)
    .class(statusClass(status))
    .children(status);

const integrityRowView = (h: GrowthHtml, row: TrackingIntegrityRowType) =>
  h.tr
    .key(row.day)
    .attr("data-status", row.status)
    .children(
      h.td.attr("data-label", "Day").children(row.day),
      h.td.attr("data-label", "DB Signups").children(String(row.dbSignups)),
      h.td
        .attr("data-label", "PostHog Signups")
        .children(formatCount(row.posthogSignups)),
      h.td
        .attr("data-label", "DB Activations")
        .children(String(row.dbActivations)),
      h.td
        .attr("data-label", "PostHog Activations")
        .children(formatCount(row.posthogActivations)),
      h.td
        .attr("data-label", "Stripe Paid Invoices")
        .children(formatCount(row.stripePaidInvoices)),
      integrityStatusCell(h, row.status)
    );

const driftCalloutView = (h: GrowthHtml, gapCount: number) =>
  h.div
    .class("mb-small border-l-4 border-accent bg-muted p-3")
    .attr("data-integrity-callout", "gap")
    .attr("role", "alert")
    .children(
      h.p
        .class("font-bold text-accent-text")
        .children("Tracking drift detected"),
      h.p
        .class("text-sm text-foreground")
        .children(
          `Days with drift: ${gapCount}. Compare DB and PostHog signup and activation counts before trusting the funnel.`
        )
    );

const integrityView = (h: GrowthHtml, snapshot: GrowthSnapshotType) => {
  const rows = [...snapshot.integrity]
    .toSorted(compareDayDescending)
    .slice(0, 30);

  const gapCount = countStatus(rows, "gap");

  return h.section
    .class(panelClass)
    .attr("aria-labelledby", "growth-integrity-heading")
    .children(
      h.h2
        .attr("id", "growth-integrity-heading")
        .class("mb-2 text-lg font-bold text-foreground")
        .children("Data Integrity"),
      h.p
        .class("mb-4 text-sm text-muted-foreground")
        .children(
          "30-day signup-check audit comparing DB signups and activations with PostHog and Stripe paid invoices."
        ),
      ...(gapCount > 0 ? [driftCalloutView(h, gapCount)] : []),
      rows.length === 0
        ? h.p
            .class("text-muted-foreground")
            .children("No tracking integrity rows recorded yet.")
        : h.div
            .class("table-wrapper table-wide")
            .children(
              h.table.children(
                h.thead.children(
                  h.tr.children(
                    ...integrityHeaders.map((label) =>
                      h.th.key(label).children(label)
                    )
                  )
                ),
                h.tbody.children(...rows.map((row) => integrityRowView(h, row)))
              )
            )
    );
};

const emptySnapshotView = (h: GrowthHtml) =>
  h.section
    .class(panelClass)
    .attr("data-empty-state", "growth")
    .children(
      h.h2
        .class("mb-2 text-lg font-bold text-foreground")
        .children("No growth snapshot yet"),
      h.p
        .class("text-muted-foreground")
        .children(
          "The nightly rollup has not written growth data for this window. Run the rollup to populate funnel, cohort retention, and tracking integrity."
        )
    );

const windowButton = (
  h: GrowthHtml,
  windowDays: number,
  model: GrowthModelValue
) => {
  const selected = model.windowDays === windowDays;

  return h.button
    .key(String(windowDays))
    .attr("type", "button")
    .attr("aria-pressed", selected ? "true" : "false")
    .class(controlClass(selected))
    .on("click", GrowthMessage.WindowSelected({ windowDays }))
    .children(`${windowDays} days`);
};

const tabButton = (
  h: GrowthHtml,
  tab: GrowthTabType,
  model: GrowthModelValue
) => {
  const selected = model.tab === tab;

  return h.button
    .key(tab)
    .attr("type", "button")
    .attr("aria-pressed", selected ? "true" : "false")
    .class(controlClass(selected))
    .on("click", GrowthMessage.TabSelected({ tab }))
    .children(tabLabels[tab]);
};

const controlsView = (h: GrowthHtml, model: GrowthModelValue) =>
  h.div.class("mb-section flex flex-col gap-3").children(
    h.nav
      .attr("aria-label", "Growth window")
      .class("flex flex-wrap gap-2")
      .children(
        ...growthWindows.map((windowDays) => windowButton(h, windowDays, model))
      ),
    h.div
      .attr("aria-label", "Growth view")
      .class("flex flex-wrap gap-2")
      .children(...growthTabs.map((tab) => tabButton(h, tab, model)))
  );

const snapshotBodyView = (
  h: GrowthHtml,
  snapshot: GrowthSnapshotType | null,
  model: GrowthModelValue
) => {
  if (snapshot === null) {
    return emptySnapshotView(h);
  }

  if (model.tab === "funnel") {
    return h.div(funnelView(h, snapshot), cohortView(h, snapshot));
  }

  return integrityView(h, snapshot);
};

export const view = (
  h: GrowthHtml,
  props: GrowthPropsType,
  model: GrowthModelValue
) =>
  h.div
    .class("contents")
    .children(
      renderShellHeader(h, "/growth"),
      h.main
        .class("mx-auto max-w-[80ch] px-4 py-8")
        .children(
          h.header
            .class("mb-section")
            .children(
              h.h1.class("text-foreground").children("Growth & Cohorts"),
              h.p
                .class("text-muted-foreground")
                .children(
                  "Acquisition, weekly cohort retention, and tracking integrity."
                )
            ),
          controlsView(h, model),
          snapshotBodyView(h, props.snapshot, model)
        )
    );
