import { expect, it } from "@effect/vitest";
import type { GrowthSnapshotType } from "@hypertask-analytics/core/analytics/growth";
import { Effect } from "effect";

import { renderGrowthPage } from "../src/server/growth-page.js";

const growthSnapshot: GrowthSnapshotType = {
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
    {
      cohortSize: 4,
      cohortWeek: "2026-12-07",
      d1Retained: 1,
      segment: "trial",
      w12Retained: null,
      w1Retained: null,
      w4Retained: null,
      w8Retained: null,
    },
  ],
  date: "2026-12-16",
  funnel: [
    { count: 100, key: "visit", label: "Visit", previousCount: 80 },
    { count: null, key: "signup", label: "Signup", previousCount: null },
    { count: 12, key: "activation", label: "Activated", previousCount: 10 },
    { count: 4, key: "paid", label: "Paid Seats", previousCount: 3 },
  ],
  integrity: [
    {
      day: "2026-12-15",
      dbActivations: 3,
      dbSignups: 5,
      posthogActivations: 2,
      posthogSignups: 5,
      status: "gap",
      stripePaidInvoices: 1,
    },
    {
      day: "2026-12-16",
      dbActivations: 4,
      dbSignups: 6,
      posthogActivations: null,
      posthogSignups: null,
      status: "unavailable",
      stripePaidInvoices: null,
    },
  ],
  windowDays: 30,
};

const emptySnapshot: GrowthSnapshotType = {
  cohorts: [],
  date: "2026-12-16",
  funnel: [],
  integrity: [],
  windowDays: 30,
};

it.effect(
  "renders funnel stages and paid and trial cohorts with pending cells",
  () =>
    Effect.gen(function* rendersGrowthFunnel() {
      const html = yield* renderGrowthPage(growthSnapshot, {
        tab: "funnel",
        windowDays: 30,
      });

      expect(html).toContain("7 days");
      expect(html).toContain("30 days");
      expect(html).toContain("90 days");
      expect(html).toContain("Activation Funnel");
      expect(html).toContain("Visit");
      expect(html).toContain("Signup");
      expect(html).toContain("Activated");
      expect(html).toContain("Paid Seats");
      expect(html).toContain('data-stage="signup"');
      expect(html).toContain("Unavailable");
      expect(html).toContain("Weekly Cohort Retention");
      expect(html).toContain("Paid");
      expect(html).toContain("Trial");
      expect(html).toContain("80%");
      expect(html).toContain("60%");
      expect(html).toContain("40%");
      expect(html).toContain("25%");
      expect(html).toContain("Pending");
      expect(html).toContain('data-retention="pending"');
      expect(html).not.toMatch(/>0%</u);
    })
);

it.effect("renders the data integrity audit and calls out tracking drift", () =>
  Effect.gen(function* rendersIntegrityTab() {
    const html = yield* renderGrowthPage(growthSnapshot, {
      tab: "integrity",
      windowDays: 30,
    });

    expect(html).toContain("Data Integrity");
    expect(html).toContain("DB Signups");
    expect(html).toContain("PostHog Signups");
    expect(html).toContain("DB Activations");
    expect(html).toContain("PostHog Activations");
    expect(html).toContain("Stripe Paid Invoices");
    expect(html).toContain("Status");
    expect(html).toContain('data-integrity-callout="gap"');
    expect(html).toContain("Tracking drift detected");
    expect(html).toContain("Days with drift: 1");
    expect(html).toContain('data-status="gap"');
    expect(html).toContain('data-status="unavailable"');
    expect(html).toContain("Unavailable");
  })
);

it.effect("renders an honest empty state without a snapshot", () =>
  Effect.gen(function* rendersNullSnapshot() {
    const html = yield* renderGrowthPage(null, {
      tab: "funnel",
      windowDays: 30,
    });

    expect(html).toContain("No growth snapshot yet");
    expect(html).toContain("7 days");
    expect(html).toContain("30 days");
    expect(html).toContain("90 days");
    expect(html).not.toMatch(/>\s*0%\s*</u);
  })
);

it.effect("renders honest empty states for an empty snapshot", () =>
  Effect.gen(function* rendersEmptySnapshot() {
    const funnelHtml = yield* renderGrowthPage(emptySnapshot, {
      tab: "funnel",
      windowDays: 30,
    });

    expect(funnelHtml).toContain("No funnel stages recorded");
    expect(funnelHtml).toContain("No cohort retention data recorded");

    const integrityHtml = yield* renderGrowthPage(emptySnapshot, {
      tab: "integrity",
      windowDays: 30,
    });

    expect(integrityHtml).toContain("No tracking integrity rows recorded");
    expect(integrityHtml).not.toContain("Tracking drift detected");
  })
);
