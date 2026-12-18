import type { Html } from "effect/ui/html";

import type {
  OverviewMessage,
  OverviewModelValue,
  OverviewMrrSnapshotValue,
  OverviewSourceStatusesValue,
  OverviewSourceStatusValue,
} from "../client/overview/model.js";
import { renderShellHeader } from "./shell.js";

type OverviewHtml = Html.H<typeof OverviewMessage.Type>;

interface WaterfallStep {
  readonly from: number;
  readonly key: string;
  readonly kind: "decrease" | "increase" | "total";
  readonly label: string;
  readonly to: number;
}

interface WaterfallRow {
  readonly cents: number;
  readonly key: string;
  readonly label: string;
}

interface KpiItem {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

const STRIPE_DASHBOARD_URL = "https://dashboard.stripe.com";

const ZOHO_BOOKS_URL = "https://books.zoho.com";

const SOURCE_DEFINITIONS = [
  { key: "customers", label: "Customers" },
  { key: "growth", label: "Growth" },
  { key: "mrr", label: "MRR" },
  { key: "productHealth", label: "Product health" },
] as const;

const UNAVAILABLE_SOURCES: OverviewSourceStatusesValue = {
  customers: "unavailable",
  growth: "unavailable",
  mrr: "unavailable",
  productHealth: "unavailable",
};

const CHART_WIDTH = 640;

const CHART_HEIGHT = 220;

const CHART_PADDING_X = 20;

const CHART_TOP = 16;

const CHART_BOTTOM = 40;

const CHART_PLOT_HEIGHT = CHART_HEIGHT - CHART_TOP - CHART_BOTTOM;

const formatGroupedInteger = (value: number) =>
  Math.trunc(value).toLocaleString("en-US");

const formatCurrency = (cents: number) => {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.trunc(absolute / 100);
  const remainder = absolute % 100;

  if (remainder === 0) {
    return `${sign}$${formatGroupedInteger(dollars)}`;
  }

  return `${sign}$${formatGroupedInteger(dollars)}.${String(remainder).padStart(2, "0")}`;
};

const formatPercent = (ratio: number | null) =>
  ratio === null ? "Unavailable" : `${Math.round(ratio * 100)}%`;

const formatCount = (value: number) =>
  value === 0 ? "0" : formatGroupedInteger(value);

const sourcesOf = (
  sources: OverviewSourceStatusesValue | null
): OverviewSourceStatusesValue => sources ?? UNAVAILABLE_SOURCES;

const kpiItems = (model: OverviewModelValue): readonly KpiItem[] => {
  const { latest } = model;

  return [
    {
      key: "mrr",
      label: "Monthly Recurring Revenue",
      value:
        latest === null ? "Unavailable" : formatCurrency(latest.endingMrrCents),
    },
    {
      key: "nrr",
      label: "Net Revenue Retention",
      value: formatPercent(latest?.nrrRatio ?? null),
    },
    {
      key: "paid-seats",
      label: "Paid Seats",
      value: latest === null ? "Unavailable" : formatCount(latest.paidSeats),
    },
    {
      key: "paying-customers",
      label: "Paying Customers",
      value:
        latest === null ? "Unavailable" : formatCount(latest.payingCustomers),
    },
    {
      key: "trial-conversion",
      label: "Trial Conversion Rate",
      value: formatPercent(latest?.trialConversionRate ?? null),
    },
  ];
};

const kpiCard = (h: OverviewHtml, item: KpiItem) =>
  h.div
    .key(item.key)
    .class("border border-rule bg-muted p-3")
    .children(
      h.dt.class("text-sm text-muted-foreground").children(item.label),
      h.dd
        .class("ml-0 mt-1 text-xl tabular-nums text-foreground")
        .children(item.value)
    );

const statusBadgeClass = (status: OverviewSourceStatusValue) => {
  if (status === "ok") {
    return "border-rule-strong text-foreground";
  }

  if (status === "stale") {
    return "border-accent-text text-accent-text";
  }

  return "border-rule text-muted-foreground";
};

const sourceStatusItem = (
  h: OverviewHtml,
  definition: (typeof SOURCE_DEFINITIONS)[number],
  status: OverviewSourceStatusValue
) =>
  h.li
    .key(definition.key)
    .class(
      `inline-flex shrink-0 items-center gap-1 whitespace-nowrap border px-1 py-0.5 text-xs ${statusBadgeClass(status)}`
    )
    .children(
      h.span.class("text-muted-foreground").children(`${definition.label}: `),
      h.span.attr("data-status", status).children(status)
    );

const sourceStatusList = (
  h: OverviewHtml,
  sources: OverviewSourceStatusesValue
) =>
  h.ul
    .class("mt-2 flex list-none flex-wrap gap-tight p-0")
    .children(
      SOURCE_DEFINITIONS.map((definition) =>
        sourceStatusItem(h, definition, sources[definition.key])
      )
    );

const freshnessCard = (h: OverviewHtml, model: OverviewModelValue) => {
  const { generatedAt } = model;

  const timestamp =
    generatedAt === null
      ? h.span.children("Unavailable")
      : h.time.attr("datetime", generatedAt).children(generatedAt);

  return h.div
    .key("freshness")
    .class("border border-rule bg-muted p-3 sm:col-span-2 lg:col-span-1")
    .children(
      h.dt.class("text-sm text-muted-foreground").children("Data Freshness"),
      h.dd
        .class("ml-0 mt-1 text-sm tabular-nums text-foreground")
        .children(timestamp, sourceStatusList(h, sourcesOf(model.sources)))
    );
};

const kpiStrip = (h: OverviewHtml, model: OverviewModelValue) =>
  h.section
    .key("kpis")
    .attr("aria-label", "Key metrics")
    .class("mb-section")
    .children(
      h.dl
        .class("m-0 grid grid-cols-1 gap-small sm:grid-cols-2 lg:grid-cols-3")
        .children(
          kpiItems(model).map((item) => kpiCard(h, item)),
          freshnessCard(h, model)
        )
    );

const waterfallSteps = (
  snapshot: OverviewMrrSnapshotValue
): readonly WaterfallStep[] => {
  const afterNew = snapshot.startingMrrCents + snapshot.newMrrCents;
  const afterExpansion = afterNew + snapshot.expansionMrrCents;
  const afterContraction = afterExpansion - snapshot.contractionMrrCents;

  return [
    {
      from: 0,
      key: "starting",
      kind: "total",
      label: "Start",
      to: snapshot.startingMrrCents,
    },
    {
      from: snapshot.startingMrrCents,
      key: "new",
      kind: "increase",
      label: "New",
      to: afterNew,
    },
    {
      from: afterNew,
      key: "expansion",
      kind: "increase",
      label: "Expansion",
      to: afterExpansion,
    },
    {
      from: afterContraction,
      key: "contraction",
      kind: "decrease",
      label: "Contraction",
      to: afterExpansion,
    },
    {
      from: snapshot.endingMrrCents,
      key: "churn",
      kind: "decrease",
      label: "Churn",
      to: afterContraction,
    },
    {
      from: 0,
      key: "ending",
      kind: "total",
      label: "End",
      to: snapshot.endingMrrCents,
    },
  ];
};

const maxWaterfallValue = (steps: readonly WaterfallStep[]) => {
  let maximum = 1;

  for (const step of steps) {
    maximum = Math.max(maximum, step.from, step.to);
  }

  return maximum;
};

const waterfallFill = (kind: WaterfallStep["kind"]) => {
  if (kind === "increase") {
    return "var(--accent)";
  }

  if (kind === "decrease") {
    return "var(--chart-marker)";
  }

  return "var(--rule-strong)";
};

const coordinate = (value: number) => value.toFixed(1);

const waterfallBar = (
  h: OverviewHtml,
  step: WaterfallStep,
  index: number,
  slotWidth: number,
  barWidth: number,
  yForValue: (value: number) => number
) => {
  const yFrom = yForValue(step.from);
  const yTo = yForValue(step.to);
  const y = Math.min(yFrom, yTo);
  const height = Math.max(1, Math.abs(yTo - yFrom));
  const x = CHART_PADDING_X + index * slotWidth + (slotWidth - barWidth) / 2;

  return h.g.key(step.key).children(
    h.rect.attrs({
      fill: waterfallFill(step.kind),
      height: coordinate(height),
      rx: "2",
      width: coordinate(barWidth),
      x: coordinate(x),
      y: coordinate(y),
    }),
    h.svgText
      .attrs({
        "font-size": "11",
        fill: "var(--text-muted)",
        "text-anchor": "middle",
        x: coordinate(x + barWidth / 2),
        y: String(CHART_HEIGHT - 12),
      })
      .children(step.label)
  );
};

const waterfallChart = (
  h: OverviewHtml,
  snapshot: OverviewMrrSnapshotValue
) => {
  const steps = waterfallSteps(snapshot);
  const maxValue = maxWaterfallValue(steps);
  const slotWidth = (CHART_WIDTH - CHART_PADDING_X * 2) / steps.length;
  const barWidth = Math.min(64, slotWidth * 0.56);

  const yForValue = (value: number) =>
    CHART_TOP + (1 - value / maxValue) * CHART_PLOT_HEIGHT;

  const baseline = CHART_TOP + CHART_PLOT_HEIGHT;

  return h.svg
    .attrs({
      "aria-label": `Monthly MRR movement waterfall for ${snapshot.date}`,
      class: "mt-2 h-auto w-full border border-rule bg-muted",
      role: "img",
      viewBox: `0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`,
    })
    .children(
      h.line.attrs({
        stroke: "var(--rule)",
        "stroke-width": "1",
        x1: String(CHART_PADDING_X),
        x2: String(CHART_WIDTH - CHART_PADDING_X),
        y1: String(baseline),
        y2: String(baseline),
      }),
      steps.map((step, index) =>
        waterfallBar(h, step, index, slotWidth, barWidth, yForValue)
      )
    );
};

const summaryRows = (
  snapshot: OverviewMrrSnapshotValue
): readonly WaterfallRow[] => [
  {
    cents: snapshot.startingMrrCents,
    key: "starting",
    label: "Starting MRR",
  },
  { cents: snapshot.newMrrCents, key: "new", label: "+ New" },
  { cents: snapshot.expansionMrrCents, key: "expansion", label: "+ Expansion" },
  {
    cents: snapshot.contractionMrrCents,
    key: "contraction",
    label: "- Contraction",
  },
  { cents: snapshot.churnedMrrCents, key: "churn", label: "- Churn" },
  { cents: snapshot.endingMrrCents, key: "ending", label: "= Ending MRR" },
];

const summaryRow = (h: OverviewHtml, row: WaterfallRow) =>
  h.tr
    .key(row.key)
    .children(
      h.th.attr("scope", "row").children(row.label),
      h.td.class("text-right tabular-nums").children(formatCurrency(row.cents))
    );

const summaryTable = (h: OverviewHtml, snapshot: OverviewMrrSnapshotValue) =>
  h.div
    .class("table-wrapper")
    .children(
      h.table.children(
        h.caption
          .class("text-left text-muted-foreground")
          .children(`Latest period: ${snapshot.date}`),
        h.tbody.children(summaryRows(snapshot).map((row) => summaryRow(h, row)))
      )
    );

const historyRow = (h: OverviewHtml, snapshot: OverviewMrrSnapshotValue) =>
  h.tr
    .key(snapshot.date)
    .children(
      h.th.attr("scope", "row").children(snapshot.date),
      h.td
        .class("text-right tabular-nums")
        .children(formatCurrency(snapshot.startingMrrCents)),
      h.td
        .class("text-right tabular-nums")
        .children(formatCurrency(snapshot.newMrrCents)),
      h.td
        .class("text-right tabular-nums")
        .children(formatCurrency(snapshot.expansionMrrCents)),
      h.td
        .class("text-right tabular-nums")
        .children(formatCurrency(snapshot.contractionMrrCents)),
      h.td
        .class("text-right tabular-nums")
        .children(formatCurrency(snapshot.churnedMrrCents)),
      h.td
        .class("text-right tabular-nums")
        .children(formatCurrency(snapshot.endingMrrCents))
    );

const historyTable = (
  h: OverviewHtml,
  history: readonly OverviewMrrSnapshotValue[]
) =>
  h.div
    .class("table-wrapper")
    .children(
      h.table.children(
        h.caption
          .class("text-left text-muted-foreground")
          .children("Monthly history"),
        h.thead.children(
          h.tr.children(
            h.th.attr("scope", "col").children("Date"),
            h.th
              .attr("scope", "col")
              .class("text-right")
              .children("Starting MRR"),
            h.th.attr("scope", "col").class("text-right").children("+ New"),
            h.th
              .attr("scope", "col")
              .class("text-right")
              .children("+ Expansion"),
            h.th
              .attr("scope", "col")
              .class("text-right")
              .children("- Contraction"),
            h.th.attr("scope", "col").class("text-right").children("- Churn"),
            h.th
              .attr("scope", "col")
              .class("text-right")
              .children("= Ending MRR")
          )
        ),
        h.tbody.children(history.map((snapshot) => historyRow(h, snapshot)))
      )
    );

const emptyWaterfallState = (h: OverviewHtml) =>
  h.p
    .class("text-muted-foreground")
    .children(
      "No rollup data available yet. The overview fills in after the first daily rollup."
    );

const waterfallContent = (
  h: OverviewHtml,
  model: OverviewModelValue,
  latest: OverviewMrrSnapshotValue
) =>
  h.div.children(
    waterfallChart(h, latest),
    summaryTable(h, latest),
    model.history.length > 0 ? historyTable(h, model.history) : null
  );

const waterfallSection = (h: OverviewHtml, model: OverviewModelValue) => {
  const { latest } = model;

  const content =
    latest === null
      ? emptyWaterfallState(h)
      : waterfallContent(h, model, latest);

  return h.section
    .class("mb-section")
    .children(
      h.h2.class("text-foreground").children("Monthly MRR Movement Waterfall"),
      content
    );
};

const outboundLink = (
  h: OverviewHtml,
  key: string,
  href: string,
  label: string
) =>
  h.li
    .key(key)
    .children(
      h.a
        .attr("href", href)
        .attr("rel", "noreferrer")
        .attr("style", "color: var(--accent-text)")
        .attr("target", "_blank")
        .children(label)
    );

const outboundLinks = (h: OverviewHtml) =>
  h.section
    .class("mb-section")
    .children(
      h.h2.class("text-foreground").children("Company Cash"),
      h.p
        .class("text-muted-foreground")
        .children(
          "Revenue lives in Stripe. Company cash lives in Pecunia and Zoho Books."
        ),
      h.ul
        .class("flex list-none flex-wrap gap-small p-0")
        .children(
          outboundLink(h, "stripe", STRIPE_DASHBOARD_URL, "Stripe Dashboard"),
          outboundLink(h, "zoho", ZOHO_BOOKS_URL, "Zoho Books")
        )
    );

export const view = (h: OverviewHtml, model: OverviewModelValue) =>
  h.div
    .class("contents")
    .children(
      renderShellHeader(h, "/"),
      h.main
        .class("mx-auto max-w-[80ch] px-4 py-8")
        .children(
          h.header
            .class("mb-section")
            .children(
              h.h1.class("text-foreground").children(model.heading),
              h.p
                .class("text-muted-foreground")
                .children("Internal analytics overview.")
            ),
          kpiStrip(h, model),
          waterfallSection(h, model),
          outboundLinks(h)
        )
    );
