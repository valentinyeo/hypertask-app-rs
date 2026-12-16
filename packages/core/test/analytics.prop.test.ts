import { expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  classifyCustomerHealth,
  computeGrossMargin,
  groupCustomersByCompany,
} from "../src/analytics/customers.js";
import { computeMrrMovement } from "../src/analytics/mrr.js";

const MrrPointSchema = Schema.Struct({
  active: Schema.Boolean,
  customerId: Schema.String,
  mrrCents: Schema.Natural,
  seats: Schema.Natural,
});

const CustomerHealthRecordSchema = Schema.Struct({
  activeTasks30d: Schema.Natural,
  aiCostCents30d: Schema.Natural,
  companyDomain: Schema.Literals(["alpha.example", "beta.example"]),
  customerId: Schema.String,
  daysSinceActive: Schema.NullOr(Schema.Natural),
  email: Schema.String,
  grossMarginCents30d: Schema.Int,
  grossMarginRatio: Schema.NullOr(Schema.Number),
  healthFlag: Schema.Literals([
    "healthy",
    "silent_payer",
    "usage_drop",
    "low_margin",
    "trial_hot",
  ]),
  lastActiveAt: Schema.NullOr(Schema.String),
  ltvCents: Schema.Natural,
  mrrCents: Schema.Natural,
  name: Schema.String,
  priorTasks30d: Schema.Natural,
  seats: Schema.Natural,
  segment: Schema.Literals(["paying", "trial", "at_risk", "churned"]),
  stripeUrl: Schema.NullOr(Schema.String),
});

const sum = (values: readonly number[]) => {
  let total = 0;

  for (const value of values) {
    total += value;
  }

  return total;
};

it.prop(
  "conserves the MRR waterfall",
  {
    current: Schema.Array(MrrPointSchema),
    date: Schema.String,
    previous: Schema.Array(MrrPointSchema),
  },
  ({ current, date, previous }) => {
    const movement = computeMrrMovement({ current, date, previous });

    expect(movement.endingMrrCents).toBe(
      movement.startingMrrCents +
        movement.newMrrCents +
        movement.expansionMrrCents -
        movement.contractionMrrCents -
        movement.churnedMrrCents
    );
  }
);

it.prop(
  "keeps gross margin null safe at zero revenue",
  {
    aiCostCents30d: Schema.Natural,
    mrrCents: Schema.Natural,
  },
  ({ aiCostCents30d, mrrCents }) => {
    const margin = computeGrossMargin(mrrCents, aiCostCents30d);

    expect(margin.grossMarginCents30d).toBe(mrrCents - aiCostCents30d);

    if (mrrCents === 0) {
      expect(margin.grossMarginRatio).toBeNull();
    } else {
      expect(margin.grossMarginRatio).toBe(
        (mrrCents - aiCostCents30d) / mrrCents
      );
    }
  }
);

it.prop(
  "conserves totals when grouping customers by company",
  {
    customers: Schema.Array(CustomerHealthRecordSchema),
  },
  ({ customers }) => {
    const groups = groupCustomersByCompany(customers);

    expect(sum(groups.map((group) => group.customerCount))).toBe(
      customers.length
    );
    expect(sum(groups.map((group) => group.totalMrrCents))).toBe(
      sum(customers.map((customer) => customer.mrrCents))
    );
    expect(sum(groups.map((group) => group.totalSeats))).toBe(
      sum(customers.map((customer) => customer.seats))
    );
    expect(sum(groups.map((group) => group.totalAiCostCents30d))).toBe(
      sum(customers.map((customer) => customer.aiCostCents30d))
    );
    expect(sum(groups.map((group) => group.totalGrossMarginCents30d))).toBe(
      sum(customers.map((customer) => customer.grossMarginCents30d))
    );
    expect(sum(groups.map((group) => group.atRiskCount))).toBe(
      customers.filter((customer) => customer.segment === "at_risk").length
    );
  }
);

it.prop(
  "flags paying customers inactive for 14 or more days as silent payers",
  {
    activeTasks30d: Schema.Natural,
    daysSinceActive: Schema.Int.check(
      Schema.isBetween({ maximum: 1000, minimum: 14 })
    ),
    grossMarginRatio: Schema.NullOr(Schema.Number),
    priorTasks30d: Schema.Natural,
  },
  ({ activeTasks30d, daysSinceActive, grossMarginRatio, priorTasks30d }) => {
    expect(
      classifyCustomerHealth({
        activeTasks30d,
        daysSinceActive,
        grossMarginRatio,
        priorTasks30d,
        segment: "paying",
      })
    ).toBe("silent_payer");
  }
);
