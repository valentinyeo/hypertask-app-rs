import type { Html } from "effect/ui/html";

import type {
  CustomerDetailModelValue,
  CustomerHealthRecordType,
} from "../client/customers/model.js";
import {
  customerHealthBadgeClass,
  customerHealthLabel,
  customerSegmentLabel,
  formatDaysSinceActive,
  formatDollars,
  formatGrossMargin,
  formatTaskActivity,
  healthAlertText,
} from "../client/customers/model.js";
import { renderShellHeader } from "./shell.js";

type CustomerDetailHtml = Html.H<never>;

const renderMissingCustomer = (h: CustomerDetailHtml) =>
  h.div
    .class("contents")
    .children(
      renderShellHeader(h, "/customers"),
      h.main
        .class("mx-auto max-w-[100ch] px-4 py-8")
        .children(
          h.header
            .class("mb-section flex flex-col gap-2")
            .children(
              h.p
                .class("m-0")
                .children(
                  h.a.attr("href", "/team").children("Back to Customers")
                ),
              h.h1.class("m-0 text-foreground").children("Customer not found"),
              h.p
                .class("m-0 text-muted-foreground")
                .children(
                  "No customer matches this id in the latest daily rollup."
                )
            )
        )
    );

const renderHealthAlert = (h: CustomerDetailHtml, alertText: string) =>
  h.div
    .attr("role", "alert")
    .class("mb-section border border-accent-text bg-muted p-3 text-foreground")
    .children(h.p.class("m-0").children(alertText));

const renderDetailItem = (
  h: CustomerDetailHtml,
  label: string,
  value: string
) =>
  h.div
    .key(label)
    .class("border border-rule bg-muted p-3")
    .children(
      h.dt.class("m-0 text-xs text-muted-foreground").children(label),
      h.dd.class("m-0 text-base font-bold text-foreground").children(value)
    );

const renderDetailGrid = (
  h: CustomerDetailHtml,
  customer: CustomerHealthRecordType
) =>
  h.dl
    .class("mb-section grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3")
    .children(
      renderDetailItem(
        h,
        "Plan / segment",
        customerSegmentLabel(customer.segment)
      ),
      renderDetailItem(h, "MRR", formatDollars(customer.mrrCents)),
      renderDetailItem(h, "LTV", formatDollars(customer.ltvCents)),
      renderDetailItem(h, "Seats", String(customer.seats)),
      renderDetailItem(
        h,
        "Tasks (30d vs prior 30d)",
        formatTaskActivity(customer)
      ),
      renderDetailItem(
        h,
        "Days since active",
        formatDaysSinceActive(customer.daysSinceActive)
      ),
      renderDetailItem(
        h,
        "AI spend (30d)",
        formatDollars(customer.aiCostCents30d)
      ),
      renderDetailItem(
        h,
        "Gross margin",
        formatGrossMargin(
          customer.grossMarginCents30d,
          customer.grossMarginRatio
        )
      ),
      renderDetailItem(h, "Last active", customer.lastActiveAt ?? "No activity")
    );

const renderStripeSection = (h: CustomerDetailHtml, stripeUrl: string | null) =>
  h.section
    .class("flex flex-wrap items-center gap-3")
    .children(
      h.h2.class("m-0 text-base text-foreground").children("Stripe"),
      stripeUrl === null
        ? h.p
            .class("m-0 text-muted-foreground")
            .children("No Stripe customer link.")
        : h.a
            .attr("href", stripeUrl)
            .attr("target", "_blank")
            .attr("rel", "noopener noreferrer")
            .children("Open in Stripe")
    );

export const view = (
  h: CustomerDetailHtml,
  model: CustomerDetailModelValue
) => {
  const { customer } = model;

  if (customer === null) {
    return renderMissingCustomer(h);
  }

  const alertText = healthAlertText(customer);

  return h.div
    .class("contents")
    .children(
      renderShellHeader(h, `/team/${customer.customerId}`),
      h.main
        .class("mx-auto max-w-[110ch] px-4 py-8")
        .children(
          h.header
            .class("mb-section flex flex-col gap-2")
            .children(
              h.p
                .class("m-0")
                .children(
                  h.a.attr("href", "/team").children("Back to Customers")
                ),
              h.div
                .class("flex flex-wrap items-center justify-between gap-3")
                .children(
                  h.div
                    .class("flex flex-col gap-1")
                    .children(
                      h.h1.class("m-0 text-foreground").children(customer.name),
                      h.p
                        .class("m-0 text-muted-foreground")
                        .children(
                          `${customer.email} · ${customer.companyDomain}`
                        )
                    ),
                  h.span
                    .class(
                      "inline-block border px-2 py-1 text-sm",
                      customerHealthBadgeClass(customer.healthFlag)
                    )
                    .children(customerHealthLabel(customer.healthFlag))
                )
            ),
          alertText !== null && renderHealthAlert(h, alertText),
          renderDetailGrid(h, customer),
          renderStripeSection(h, customer.stripeUrl)
        )
    );
};
