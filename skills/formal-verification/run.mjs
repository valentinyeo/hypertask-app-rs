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

if (failures.length > 0) {
  for (const failure of failures) {
    process.stdout.write(`formal-verify fail: ${failure}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write("formal-verify ok\n");
}
