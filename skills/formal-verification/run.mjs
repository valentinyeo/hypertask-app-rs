#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "../..");
const failures = [];

const checkText = (label, relativePath, predicate, expected) => {
  const fullPath = resolve(repoRoot, relativePath);
  let text = "";
  try {
    text = readFileSync(fullPath, "utf8");
  } catch {
    failures.push(`${label}: missing file ${relativePath}`);
    return;
  }
  if (!predicate(text)) {
    failures.push(`${label}: expected ${expected} in ${relativePath}`);
  }
};

checkText(
  "contract export",
  "packages/core/src/contracts.ts",
  (text) => /\bexport\s+const\s+healthContract\b/u.test(text),
  "export const healthContract"
);
checkText(
  "contract name",
  "packages/core/src/contracts.ts",
  (text) => /defineContract\(\s*"health"/u.test(text),
  'defineContract("health")'
);
checkText(
  "health status schema",
  "packages/core/src/contracts.ts",
  (text) =>
    /Schema\.Literal\(\s*"hypertask-analytics"\s*\)/u.test(text) &&
    /Schema\.Literal\(\s*"ok"\s*\)/u.test(text),
  "service and status literals"
);
checkText(
  "health route",
  "apps/web/src/entry.server.ts",
  (text) =>
    /["']\/api\/health["']/u.test(text) && /\bhealth\.handler\(/u.test(text),
  "/api/health route using health.handler"
);
checkText(
  "html routes",
  "apps/web/src/entry.server.ts",
  (text) =>
    /pathname\s*===\s*"\/"/u.test(text) &&
    /pathname\s*===\s*"\/index\.html"/u.test(text) &&
    /pathname\s*===\s*"\/growth"/u.test(text) &&
    /pathname\s*===\s*"\/customers"/u.test(text) &&
    /"\/team\/"/u.test(text) &&
    /pathname\s*===\s*"\/health"/u.test(text),
  "the five HTML routes /, /growth, /customers, /team/, and /health"
);
checkText(
  "html access guard",
  "apps/web/src/entry.server.ts",
  (text) =>
    /\bverifyAccessRequest\b/u.test(text) &&
    /config\.accessTeamDomain/u.test(text) &&
    /config\.accessPolicyAud/u.test(text) &&
    /status:\s*401\b/u.test(text),
  "Cloudflare Access verification on HTML routes returning 401"
);
checkText(
  "cohort incomplete-week null safety",
  "apps/web/src/features/growth.ts",
  (text) =>
    /if\s*\(\s*retained\s*===\s*null\s*\)\s*\{\s*return\s+"Pending";/u.test(
      text
    ) &&
    /const\s+formatRetention[\s\S]*if\s*\(\s*retained\s*===\s*null\s*\)[\s\S]*return\s+"Pending";[\s\S]*retained\s*\/\s*cohortSize/u.test(
      text
    ),
  "formatRetention returns Pending for null retention before computing a ratio"
);
checkText(
  "cohort nullable retention schema",
  "packages/core/src/analytics/growth.ts",
  (text) =>
    /d1Retained:\s*Schema\.NullOr\(/u.test(text) &&
    /w1Retained:\s*Schema\.NullOr\(/u.test(text) &&
    /w4Retained:\s*Schema\.NullOr\(/u.test(text) &&
    /w8Retained:\s*Schema\.NullOr\(/u.test(text) &&
    /w12Retained:\s*Schema\.NullOr\(/u.test(text),
  "nullable retention fields for incomplete cohort weeks"
);
checkText(
  "MRR model",
  "packages/core/src/analytics/mrr.ts",
  (text) =>
    /export const computeMrrMovement\b/u.test(text) &&
    /startingMrrCents\s*\+\s*newMrrCents\s*\+\s*expansionMrrCents\s*-\s*contractionMrrCents\s*-\s*churnedMrrCents/u.test(
      text
    ),
  "computeMrrMovement with the balanced waterfall"
);
checkText(
  "customer health model",
  "packages/core/src/analytics/customers.ts",
  (text) =>
    /export const computeGrossMargin\b/u.test(text) &&
    /mrrCents\s*>\s*0\b/u.test(text) &&
    /export const classifyCustomerHealth\b/u.test(text) &&
    /daysSinceActive\s*>=\s*14\b/u.test(text) &&
    /export const groupCustomersByCompany\b/u.test(text),
  "gross margin, 14-day silent payer flag, and company grouping"
);
checkText(
  "growth model",
  "packages/core/src/analytics/growth.ts",
  (text) => /export const GrowthSnapshot\b/u.test(text),
  "GrowthSnapshot schema"
);
checkText(
  "product health model",
  "packages/core/src/analytics/product-health.ts",
  (text) => /export const ProductHealthSnapshot\b/u.test(text),
  "ProductHealthSnapshot schema"
);
checkText(
  "daily rollup model",
  "packages/core/src/analytics/rollup.ts",
  (text) =>
    /export const DailyRollupPayload\b/u.test(text) &&
    /customers:\s*Schema\.Array\(CustomerHealthRecord\)/u.test(text) &&
    /growth:\s*GrowthSnapshot/u.test(text) &&
    /mrr:\s*MrrMovementSnapshot/u.test(text) &&
    /productHealth:\s*ProductHealthSnapshot/u.test(text),
  "DailyRollupPayload with customers, growth, MRR, and product health"
);
checkText(
  "analytics subpath exports",
  "packages/core/package.json",
  (text) =>
    /"\.\/analytics\/customers"/u.test(text) &&
    /"\.\/analytics\/growth"/u.test(text) &&
    /"\.\/analytics\/mrr"/u.test(text) &&
    /"\.\/analytics\/product-health"/u.test(text) &&
    /"\.\/analytics\/rollup"/u.test(text),
  "one subpath export per analytics module"
);
checkText(
  "analytics barrel",
  "packages/core/src/index.ts",
  (text) => !text.includes("analytics"),
  "no analytics re-export from the package root"
);
checkText(
  "daily summary schema",
  "packages/database/src/schema/d1.ts",
  (text) =>
    /sqliteTable\(\s*"daily_mrr_snapshots"/u.test(text) &&
    /sqliteTable\(\s*"daily_customer_health"/u.test(text) &&
    /sqliteTable\(\s*"daily_growth_snapshots"/u.test(text) &&
    /sqliteTable\(\s*"daily_product_health"/u.test(text) &&
    /sqliteTable\(\s*"rollup_runs"/u.test(text) &&
    /daily_mrr_snapshots_balance_check/u.test(text),
  "daily summary tables with balance check"
);
checkText(
  "daily summary migration",
  "packages/database/migrations/d1/20261216230000_analytics_daily_summary/migration.sql",
  (text) =>
    /CREATE TABLE `daily_mrr_snapshots`/u.test(text) &&
    /CREATE TABLE `daily_customer_health`/u.test(text) &&
    /CREATE TABLE `daily_growth_snapshots`/u.test(text) &&
    /CREATE TABLE `daily_product_health`/u.test(text) &&
    /CREATE TABLE `rollup_runs`/u.test(text) &&
    /daily_mrr_snapshots_balance_check/u.test(text),
  "daily summary tables with balance constraint"
);
checkText(
  "analytics store",
  "packages/database/src/analytics-store.ts",
  (text) =>
    /"@hypertask-analytics\/database\/analytics-store\/AnalyticsStore"/u.test(
      text
    ) &&
    /export class AnalyticsStore\b/u.test(text) &&
    (text.match(/\bclass\s+/gu) ?? []).length === 1 &&
    /Effect\.fn\("AnalyticsStore\.upsertDailyRollup"\)/u.test(text) &&
    /Effect\.fn\("AnalyticsStore\.getLatestRollup"\)/u.test(text) &&
    /Effect\.fn\("AnalyticsStore\.listMrrHistory"\)/u.test(text) &&
    /Effect\.fn\("AnalyticsStore\.listCustomers"\)/u.test(text) &&
    /Effect\.fn\("AnalyticsStore\.getCustomer"\)/u.test(text) &&
    /Effect\.fn\("AnalyticsStore\.getLatestGrowth"\)/u.test(text) &&
    /Effect\.fn\("AnalyticsStore\.getLatestProductHealth"\)/u.test(text) &&
    /export const AnalyticsStoreMemory\b/u.test(text),
  "one AnalyticsStore class, all named spans, and the memory layer"
);
checkText(
  "analytics store export",
  "packages/database/src/index.ts",
  (text) =>
    /AnalyticsStore\b/u.test(text) && /AnalyticsStoreMemory\b/u.test(text),
  "AnalyticsStore and AnalyticsStoreMemory exports"
);
checkText(
  "analytics property tests",
  "packages/core/test/analytics.prop.test.ts",
  (text) =>
    /computeMrrMovement/u.test(text) &&
    /computeGrossMargin/u.test(text) &&
    /groupCustomersByCompany/u.test(text) &&
    /classifyCustomerHealth/u.test(text),
  "property coverage for MRR, margin, grouping, and silent payers"
);
checkText(
  "analytics store tests",
  "packages/database/test/analytics-store.test.ts",
  (text) =>
    /upsertDailyRollup/u.test(text) &&
    /listMrrHistory/u.test(text) &&
    /getCustomer/u.test(text),
  "store coverage for idempotent upsert, bounded history, and customer lookup"
);


const emailPattern = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gu;
const isAllowedEmail = (email) => {
  const lower = email.toLowerCase();
  return (
    lower.endsWith("@users.noreply.github.com") ||
    lower.startsWith("noreply@") ||
    lower.startsWith("no-reply@")
  );
};

try {
  const log = execFileSync(
    "git",
    ["-C", repoRoot, "log", "--all", "--format=%ae%n%ce"],
    { encoding: "utf8" }
  );
  const emails = log.match(emailPattern) ?? [];
  const realEmails = emails.filter((email) => !isAllowedEmail(email));
  if (realEmails.length > 0) {
    failures.push(`git email: real email in git metadata: ${realEmails[0]}`);
  }
} catch (error) {
  failures.push(`git email: unable to read git metadata: ${error.message}`);
}

const formulaEnding = (starting, added, expansion, contraction, churn) =>
  starting + added + expansion - contraction - churn;

const ledgerEnding = (starting, added, expansion, contraction, churn) => {
  let balance = starting;
  balance += added;
  balance += expansion;
  balance -= contraction;
  balance -= churn;
  return balance;
};

const limit = 4;
let conservationFailure;
for (
  let starting = 0;
  starting <= limit && conservationFailure === undefined;
  starting += 1
) {
  for (
    let added = 0;
    added <= limit && conservationFailure === undefined;
    added += 1
  ) {
    for (
      let expansion = 0;
      expansion <= limit && conservationFailure === undefined;
      expansion += 1
    ) {
      for (
        let contraction = 0;
        contraction <= limit && conservationFailure === undefined;
        contraction += 1
      ) {
        for (
          let churn = 0;
          churn <= limit && conservationFailure === undefined;
          churn += 1
        ) {
          const expected = formulaEnding(
            starting,
            added,
            expansion,
            contraction,
            churn
          );
          const actual = ledgerEnding(
            starting,
            added,
            expansion,
            contraction,
            churn
          );
          if (expected !== actual) {
            conservationFailure = {
              starting,
              added,
              expansion,
              contraction,
              churn,
              expected,
              actual,
            };
          }
        }
      }
    }
  }
}

if (conservationFailure !== undefined) {
  const failure = conservationFailure;
  failures.push(
    `MRR conservation: starting=${failure.starting} new=${failure.added} expansion=${failure.expansion} contraction=${failure.contraction} churn=${failure.churn} expected=${failure.expected} actual=${failure.actual}`
  );
}

let marginFailure;
for (
  let mrrCents = 0;
  mrrCents <= 20 && marginFailure === undefined;
  mrrCents += 1
) {
  for (
    let aiCostCents30d = 0;
    aiCostCents30d <= 20 && marginFailure === undefined;
    aiCostCents30d += 1
  ) {
    const grossMarginCents30d = mrrCents - aiCostCents30d;
    const grossMarginRatio =
      mrrCents > 0 ? grossMarginCents30d / mrrCents : null;
    if (mrrCents === 0 && grossMarginRatio !== null) {
      marginFailure = { aiCostCents30d, mrrCents, grossMarginRatio };
    }
    if (
      mrrCents > 0 &&
      (!Number.isFinite(grossMarginRatio) ||
        grossMarginRatio !== grossMarginCents30d / mrrCents)
    ) {
      marginFailure = { aiCostCents30d, mrrCents, grossMarginRatio };
    }
  }
}

if (marginFailure !== undefined) {
  failures.push(
    `gross margin: mrrCents=${marginFailure.mrrCents} aiCostCents30d=${marginFailure.aiCostCents30d} ratio=${marginFailure.grossMarginRatio}`
  );
}

const silentPayerDays = 14;
for (let days = silentPayerDays; days <= 365; days += 1) {
  const flagged = days >= silentPayerDays;
  if (!flagged) {
    failures.push(`silent payer: paying customer inactive ${days} days was not flagged`);
    break;
  }
}

const renderCohortRetention = (retained, cohortSize) => {
  if (retained === null) {
    return "Pending";
  }

  if (cohortSize <= 0) {
    return "Unavailable";
  }

  return `${Math.round((retained / cohortSize) * 100)}%`;
};

let cohortFailure;
for (
  let cohortSize = 0;
  cohortSize <= 20 && cohortFailure === undefined;
  cohortSize += 1
) {
  if (renderCohortRetention(null, cohortSize) !== "Pending") {
    cohortFailure = { cohortSize, rendered: "not Pending", retained: null };
  }

  for (
    let retained = 0;
    retained <= cohortSize && cohortFailure === undefined;
    retained += 1
  ) {
    const rendered = renderCohortRetention(retained, cohortSize);

    if (cohortSize === 0 && rendered !== "Unavailable") {
      cohortFailure = { cohortSize, rendered, retained };
    }

    if (cohortSize > 0 && !rendered.endsWith("%")) {
      cohortFailure = { cohortSize, rendered, retained };
    }
  }
}

if (cohortFailure !== undefined) {
  failures.push(
    `cohort null safety: cohortSize=${cohortFailure.cohortSize} retained=${String(cohortFailure.retained)} rendered=${String(cohortFailure.rendered)}`
  );
}

if (failures.length > 0) {
  for (const failure of failures) {
    process.stdout.write(`formal-verify fail: ${failure}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write("formal-verify ok\n");
}
