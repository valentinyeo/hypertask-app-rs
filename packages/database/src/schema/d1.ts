import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const RunLogs = sqliteTable(
  "run_logs",
  {
    capability: text("capability").notNull(),
    failureTag: text("failure_tag"),
    id: text("id").primaryKey().notNull(),
    outcome: text("outcome").notNull(),
    personId: text("person_id").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    index("run_logs_person_recent_idx").on(
      table.personId,
      table.recordedAt,
      table.id
    ),
    check(
      "run_logs_outcome_check",
      sql`${table.outcome} IN ('Succeeded', 'Failed')`
    ),
    check(
      "run_logs_failure_tag_check",
      sql`(${table.outcome} = 'Succeeded' AND ${table.failureTag} IS NULL) OR (${table.outcome} = 'Failed' AND ${table.failureTag} IS NOT NULL)`
    ),
  ]
);

export const DailyMrrSnapshots = sqliteTable(
  "daily_mrr_snapshots",
  {
    churnedMrrCents: integer("churned_mrr_cents").notNull(),
    contractionMrrCents: integer("contraction_mrr_cents").notNull(),
    date: text("date").primaryKey().notNull(),
    endingMrrCents: integer("ending_mrr_cents").notNull(),
    expansionMrrCents: integer("expansion_mrr_cents").notNull(),
    newMrrCents: integer("new_mrr_cents").notNull(),
    nrrRatio: real("nrr_ratio"),
    paidSeats: integer("paid_seats").notNull(),
    payingCustomers: integer("paying_customers").notNull(),
    rollupId: text("rollup_id").notNull(),
    startingMrrCents: integer("starting_mrr_cents").notNull(),
    trialConversionRate: real("trial_conversion_rate"),
    trialCount: integer("trial_count").notNull(),
  },
  (table) => [
    check(
      "daily_mrr_snapshots_balance_check",
      sql`${table.startingMrrCents} + ${table.newMrrCents} + ${table.expansionMrrCents} - ${table.contractionMrrCents} - ${table.churnedMrrCents} = ${table.endingMrrCents}`
    ),
  ]
);

export const dailyMrrSnapshots = DailyMrrSnapshots;

export const DailyCustomerHealth = sqliteTable(
  "daily_customer_health",
  {
    activeTasks30d: integer("active_tasks_30d").notNull(),
    aiCostCents30d: integer("ai_cost_cents_30d").notNull(),
    companyDomain: text("company_domain").notNull(),
    customerId: text("customer_id").notNull(),
    date: text("date").notNull(),
    daysSinceActive: real("days_since_active"),
    email: text("email").notNull(),
    grossMarginCents30d: integer("gross_margin_cents_30d").notNull(),
    grossMarginRatio: real("gross_margin_ratio"),
    healthFlag: text("health_flag").notNull(),
    id: text("id").primaryKey().notNull(),
    lastActiveAt: text("last_active_at"),
    ltvCents: integer("ltv_cents").notNull(),
    mrrCents: integer("mrr_cents").notNull(),
    name: text("name").notNull(),
    priorTasks30d: integer("prior_tasks_30d").notNull(),
    rollupId: text("rollup_id").notNull(),
    seats: integer("seats").notNull(),
    segment: text("segment").notNull(),
    stripeUrl: text("stripe_url"),
  },
  (table) => [
    index("daily_customer_health_date_idx").on(
      table.date,
      table.customerId
    ),
    index("daily_customer_health_customer_idx").on(
      table.customerId,
      table.date
    ),
  ]
);

export const dailyCustomerHealth = DailyCustomerHealth;

export const DailyGrowthSnapshots = sqliteTable(
  "daily_growth_snapshots",
  {
    date: text("date").notNull(),
    id: text("id").primaryKey().notNull(),
    payloadJson: text("payload_json").notNull(),
    rollupId: text("rollup_id").notNull(),
    windowDays: integer("window_days").notNull(),
  },
  (table) => [
    index("daily_growth_snapshots_window_date_idx").on(
      table.windowDays,
      table.date
    ),
  ]
);

export const dailyGrowthSnapshots = DailyGrowthSnapshots;

export const DailyProductHealth = sqliteTable(
  "daily_product_health",
  {
    date: text("date").notNull(),
    id: text("id").primaryKey().notNull(),
    payloadJson: text("payload_json").notNull(),
    rollupId: text("rollup_id").notNull(),
  },
  (table) => [index("daily_product_health_date_idx").on(table.date)]
);

export const dailyProductHealth = DailyProductHealth;

export const RollupRuns = sqliteTable(
  "rollup_runs",
  {
    date: text("date").notNull(),
    generatedAt: text("generated_at").notNull(),
    payloadJson: text("payload_json").notNull(),
    rollupId: text("rollup_id").primaryKey().notNull(),
    sourcesJson: text("sources_json").notNull(),
  },
  (table) => [index("rollup_runs_date_idx").on(table.date, table.rollupId)]
);

export const rollupRuns = RollupRuns;
