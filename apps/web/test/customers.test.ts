import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import type { CustomerHealthRecordType } from "../src/client/customers/model.js";
import {
  renderCustomerDetailPage,
  renderCustomersPage,
} from "../src/server/customers-page.js";

const makeCustomer = (
  overrides: Partial<CustomerHealthRecordType>
): CustomerHealthRecordType => ({
  activeTasks30d: 10,
  aiCostCents30d: 1000,
  companyDomain: "alpha.example",
  customerId: "cust-1",
  daysSinceActive: 1,
  email: "cust-1@alpha.example",
  grossMarginCents30d: 4000,
  grossMarginRatio: 0.8,
  healthFlag: "healthy",
  lastActiveAt: "2026-12-15T08:00:00.000Z",
  ltvCents: 24_000,
  mrrCents: 5000,
  name: "Customer One",
  priorTasks30d: 10,
  seats: 3,
  segment: "paying",
  stripeUrl: null,
  ...overrides,
});

it.effect("filters customers by segment and search", () =>
  Effect.gen(function* filtersCustomers() {
    const paying = makeCustomer({
      customerId: "cust-paying",
      name: "Alpha Paying",
      segment: "paying",
    });

    const trial = makeCustomer({
      companyDomain: "trial.example",
      customerId: "cust-trial",
      email: "trial@trial.example",
      healthFlag: "trial_hot",
      name: "Trial Account",
      segment: "trial",
    });

    const payingHtml = yield* renderCustomersPage({
      customers: [paying, trial],
      initialSegment: "paying",
    });

    expect(payingHtml).toContain("/team/cust-paying");
    expect(payingHtml).toContain("Alpha Paying");
    expect(payingHtml).not.toContain("/team/cust-trial");
    expect(payingHtml).not.toContain("Trial Account");

    const searchHtml = yield* renderCustomersPage({
      customers: [paying, trial],
      initialSearch: "trial.example",
    });

    expect(searchHtml).toContain("/team/cust-trial");
    expect(searchHtml).not.toContain("/team/cust-paying");
  })
);

it.effect("toggles between customer rows and grouped company rows", () =>
  Effect.gen(function* togglesGrouping() {
    const first = makeCustomer({
      companyDomain: "alpha.example",
      customerId: "cust-1",
      mrrCents: 5000,
      seats: 2,
      segment: "paying",
    });

    const second = makeCustomer({
      companyDomain: "alpha.example",
      customerId: "cust-2",
      grossMarginCents30d: 2000,
      grossMarginRatio: 2000 / 3000,
      mrrCents: 3000,
      seats: 1,
      segment: "at_risk",
    });

    const third = makeCustomer({
      companyDomain: "beta.example",
      customerId: "cust-3",
      email: "cust-3@beta.example",
      grossMarginCents30d: 1500,
      grossMarginRatio: 0.75,
      mrrCents: 2000,
      seats: 4,
      segment: "trial",
    });

    const customerHtml = yield* renderCustomersPage({
      customers: [first, second, third],
    });

    expect(customerHtml).toContain('data-label="Customer"');
    expect(customerHtml).toContain("/team/cust-1");
    expect(customerHtml).toContain("/team/cust-2");

    const companyHtml = yield* renderCustomersPage({
      customers: [first, second, third],
      initialGroupBy: "company",
    });

    expect(companyHtml).toContain('data-label="Company Domain"');
    expect(companyHtml).toContain("alpha.example");
    expect(companyHtml).toContain("beta.example");
    expect(companyHtml).toContain("$80");
    expect(companyHtml).not.toContain("/team/cust-1");

    const atRiskCompanyHtml = yield* renderCustomersPage({
      customers: [first, second, third],
      initialGroupBy: "company",
      initialSegment: "at_risk",
    });

    expect(atRiskCompanyHtml).toContain("$30");
    expect(atRiskCompanyHtml).not.toContain("beta.example");
  })
);

it.effect("renders silent-payer and low-margin health badges", () =>
  Effect.gen(function* rendersHealthBadges() {
    const silent = makeCustomer({
      customerId: "cust-silent",
      daysSinceActive: 21,
      healthFlag: "silent_payer",
      name: "Quiet Payer",
      segment: "paying",
    });

    const lowMargin = makeCustomer({
      aiCostCents30d: 3500,
      customerId: "cust-margin",
      grossMarginCents30d: 1500,
      grossMarginRatio: 0.3,
      healthFlag: "low_margin",
      name: "Thin Margin",
      segment: "paying",
    });

    const html = yield* renderCustomersPage({
      customers: [silent, lowMargin],
    });

    expect(html).toContain('data-label="Health"');
    expect(html).toContain("Silent Payer");
    expect(html).toContain("Low Margin");
  })
);

it.effect(
  "renders customer detail with activity, margin, alert, and Stripe link",
  () =>
    Effect.gen(function* rendersCustomerDetail() {
      const customer = makeCustomer({
        activeTasks30d: 12,
        aiCostCents30d: 5000,
        companyDomain: "alpha.example",
        customerId: "cust-detail",
        daysSinceActive: 21,
        email: "ops@alpha.example",
        grossMarginCents30d: 15_000,
        grossMarginRatio: 0.75,
        healthFlag: "silent_payer",
        lastActiveAt: "2026-11-24T08:00:00.000Z",
        ltvCents: 240_000,
        mrrCents: 20_000,
        name: "Alpha Ops",
        priorTasks30d: 20,
        seats: 5,
        segment: "paying",
        stripeUrl: "https://dashboard.stripe.com/customers/cus_123",
      });

      const html = yield* renderCustomerDetailPage({ customer });

      expect(html).toContain("Alpha Ops");
      expect(html).toContain("Paying");
      expect(html).toContain("$200");
      expect(html).toContain("$2,400");
      expect(html).toContain("12 vs 20");
      expect(html).toContain("21 days ago");
      expect(html).toContain("$50");
      expect(html).toContain("$150 (75%)");
      expect(html).toContain('role="alert"');
      expect(html).toContain("Silent payer");
      expect(html).toContain("https://dashboard.stripe.com/customers/cus_123");
      expect(html).toContain("Open in Stripe");
    })
);

it.effect("renders a clean not-found state for a missing customer", () =>
  Effect.gen(function* rendersMissingCustomer() {
    const html = yield* renderCustomerDetailPage({ customer: null });

    expect(html).toContain("Customer not found");
    expect(html).toContain('href="/team"');
    expect(html).not.toContain("Open in Stripe");
  })
);
