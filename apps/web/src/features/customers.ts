import type { Html } from "effect/ui/html";

import type {
  CompanySummaryType,
  CustomerGroupByType,
  CustomerHealthRecordType,
  CustomerSegmentFilterType,
  CustomersModelValue,
} from "../client/customers/model.js";
import {
  customerHealthBadgeClass,
  customerHealthLabel,
  customerSegmentFilters,
  customerSegmentLabel,
  filterCompanies,
  filterCustomers,
  formatDaysSinceActive,
  formatDollars,
  formatGrossMargin,
  formatTaskActivity,
  marginRatio,
  summarizeCustomers,
  CustomersMessage,
} from "../client/customers/model.js";
import { renderShellHeader } from "./shell.js";

type CustomersHtml = Html.H<typeof CustomersMessage.Type>;

type SegmentFilterOption = (typeof customerSegmentFilters)[number];

const activeButtonClass = (active: boolean) =>
  active
    ? "border-accent-text bg-brand-soft font-bold text-brand-soft-foreground"
    : "border-rule text-muted-foreground";

const renderSegmentTab = (
  h: CustomersHtml,
  option: SegmentFilterOption,
  activeSegment: CustomerSegmentFilterType
) => {
  const active = option.value === activeSegment;

  return h.button
    .key(option.value)
    .attr("type", "button")
    .attr("role", "tab")
    .attr("aria-selected", active ? "true" : "false")
    .class("border px-2 py-1 text-sm", activeButtonClass(active))
    .on("click", CustomersMessage.SelectedSegment({ segment: option.value }))
    .children(option.label);
};

const renderGroupButton = (
  h: CustomersHtml,
  groupBy: CustomerGroupByType,
  label: string,
  activeGroupBy: CustomerGroupByType
) => {
  const active = groupBy === activeGroupBy;

  return h.button
    .key(groupBy)
    .attr("type", "button")
    .attr("aria-pressed", active ? "true" : "false")
    .class("border px-2 py-1 text-sm", activeButtonClass(active))
    .on("click", CustomersMessage.ChangedGroupBy({ groupBy }))
    .children(label);
};

const renderFilterBar = (h: CustomersHtml, model: CustomersModelValue) =>
  h.section.class("mb-section flex flex-col gap-3").children(
    h.div.class("flex flex-wrap items-center justify-between gap-3").children(
      h.div
        .class("flex flex-wrap gap-1")
        .attr("role", "tablist")
        .attr("aria-label", "Customer segment")
        .children(
          customerSegmentFilters.map((option) =>
            renderSegmentTab(h, option, model.segment)
          )
        ),
      h.div
        .class("flex flex-wrap gap-1")
        .attr("role", "group")
        .attr("aria-label", "Group customers")
        .children(
          renderGroupButton(h, "customer", "By Customer", model.groupBy),
          renderGroupButton(h, "company", "By Company", model.groupBy)
        )
    ),
    h.label
      .class("flex max-w-md flex-col gap-1 text-sm text-muted-foreground")
      .attr("for", "customers-search")
      .children(
        "Search customers",
        h.input
          .attr("id", "customers-search")
          .attr("type", "search")
          .attr("placeholder", "Name, email, or company")
          .class("border border-rule-strong bg-muted px-2 py-1 text-foreground")
          .value(model.search)
          .on("input", ({ value }) =>
            CustomersMessage.ChangedSearch({ search: value })
          )
      )
  );

const renderSummaryItem = (h: CustomersHtml, label: string, value: string) =>
  h.div
    .class("flex flex-col gap-0.5")
    .children(
      h.dt.class("m-0 text-xs text-muted-foreground").children(label),
      h.dd.class("m-0 text-lg font-bold text-foreground").children(value)
    );

const renderSummary = (
  h: CustomersHtml,
  summary: ReturnType<typeof summarizeCustomers>
) =>
  h.dl
    .class(
      "mb-section grid grid-cols-1 gap-3 border border-rule bg-muted p-4 sm:grid-cols-2 lg:grid-cols-4"
    )
    .children(
      renderSummaryItem(h, "Total MRR", formatDollars(summary.mrrCents)),
      renderSummaryItem(
        h,
        "AI Cost (30d)",
        formatDollars(summary.aiCostCents30d)
      ),
      renderSummaryItem(
        h,
        "Blended Gross Margin",
        formatGrossMargin(
          summary.blendedGrossMarginCents30d,
          summary.blendedGrossMarginRatio
        )
      ),
      renderSummaryItem(
        h,
        "At-Risk / Silent Payers",
        String(summary.atRiskOrSilentCount)
      )
    );

const renderStripeLink = (h: CustomersHtml, stripeUrl: string | null) => {
  if (stripeUrl === null) {
    return h.span.class("text-muted-foreground").children("Not linked");
  }

  return h.a
    .attr("href", stripeUrl)
    .attr("target", "_blank")
    .attr("rel", "noopener noreferrer")
    .children("Stripe");
};

const renderCustomerRow = (
  h: CustomersHtml,
  customer: CustomerHealthRecordType
) =>
  h.tr
    .key(customer.customerId)
    .children(
      h.td
        .attr("data-label", "Customer")
        .children(
          h.a
            .attr("href", `/team/${encodeURIComponent(customer.customerId)}`)
            .children(customer.name),
          h.div
            .class("text-xs text-muted-foreground")
            .children(`${customer.email} · ${customer.companyDomain}`)
        ),
      h.td
        .attr("data-label", "Segment")
        .children(customerSegmentLabel(customer.segment)),
      h.td.attr("data-label", "MRR").children(formatDollars(customer.mrrCents)),
      h.td
        .attr("data-label", "AI Cost (30d)")
        .children(formatDollars(customer.aiCostCents30d)),
      h.td
        .attr("data-label", "Gross Margin")
        .children(
          formatGrossMargin(
            customer.grossMarginCents30d,
            customer.grossMarginRatio
          )
        ),
      h.td.attr("data-label", "Seats").children(String(customer.seats)),
      h.td
        .attr("data-label", "Tasks (30d vs prior)")
        .children(formatTaskActivity(customer)),
      h.td
        .attr("data-label", "Last Active")
        .children(formatDaysSinceActive(customer.daysSinceActive)),
      h.td
        .attr("data-label", "Health")
        .children(
          h.span
            .class(
              "inline-block border px-2 py-0.5 text-xs",
              customerHealthBadgeClass(customer.healthFlag)
            )
            .children(customerHealthLabel(customer.healthFlag))
        ),
      h.td
        .attr("data-label", "Stripe")
        .children(renderStripeLink(h, customer.stripeUrl))
    );

const renderEmptyTableMessage = (h: CustomersHtml, hasAnyCustomers: boolean) =>
  h.p
    .class("text-muted-foreground")
    .children(
      hasAnyCustomers
        ? "No customers match this filter."
        : "No customers in this snapshot."
    );

const renderCustomerTable = (
  h: CustomersHtml,
  customers: readonly CustomerHealthRecordType[],
  hasAnyCustomers: boolean
) => {
  if (customers.length === 0) {
    return renderEmptyTableMessage(h, hasAnyCustomers);
  }

  return h.div
    .class("table-wrapper table-wide")
    .children(
      h.table
        .class("w-full text-sm")
        .children(
          h.thead.children(
            h.tr.children(
              h.th.attr("scope", "col").children("Customer"),
              h.th.attr("scope", "col").children("Segment"),
              h.th.attr("scope", "col").children("MRR"),
              h.th.attr("scope", "col").children("AI Cost (30d)"),
              h.th.attr("scope", "col").children("Gross Margin"),
              h.th.attr("scope", "col").children("Seats"),
              h.th.attr("scope", "col").children("Tasks (30d vs prior)"),
              h.th.attr("scope", "col").children("Last Active"),
              h.th.attr("scope", "col").children("Health"),
              h.th.attr("scope", "col").children("Stripe")
            )
          ),
          h.tbody.children(
            customers.map((customer) => renderCustomerRow(h, customer))
          )
        )
    );
};

const renderCompanyRow = (h: CustomersHtml, company: CompanySummaryType) =>
  h.tr
    .key(company.companyDomain)
    .children(
      h.td.attr("data-label", "Company Domain").children(company.companyDomain),
      h.td
        .attr("data-label", "Accounts")
        .children(String(company.customerCount)),
      h.td
        .attr("data-label", "Total MRR")
        .children(formatDollars(company.totalMrrCents)),
      h.td
        .attr("data-label", "Total Seats")
        .children(String(company.totalSeats)),
      h.td
        .attr("data-label", "AI Cost (30d)")
        .children(formatDollars(company.totalAiCostCents30d)),
      h.td
        .attr("data-label", "Gross Margin")
        .children(
          formatGrossMargin(
            company.totalGrossMarginCents30d,
            marginRatio(company.totalGrossMarginCents30d, company.totalMrrCents)
          )
        ),
      h.td.attr("data-label", "At Risk").children(String(company.atRiskCount))
    );

const renderCompanyTable = (
  h: CustomersHtml,
  companies: readonly CompanySummaryType[],
  hasAnyCustomers: boolean
) => {
  if (companies.length === 0) {
    return renderEmptyTableMessage(h, hasAnyCustomers);
  }

  return h.div
    .class("table-wrapper table-wide")
    .children(
      h.table
        .class("w-full text-sm")
        .children(
          h.thead.children(
            h.tr.children(
              h.th.attr("scope", "col").children("Company Domain"),
              h.th.attr("scope", "col").children("Accounts"),
              h.th.attr("scope", "col").children("Total MRR"),
              h.th.attr("scope", "col").children("Total Seats"),
              h.th.attr("scope", "col").children("AI Cost (30d)"),
              h.th.attr("scope", "col").children("Gross Margin"),
              h.th.attr("scope", "col").children("At Risk")
            )
          ),
          h.tbody.children(
            companies.map((company) => renderCompanyRow(h, company))
          )
        )
    );
};

const renderActiveTable = (
  h: CustomersHtml,
  model: CustomersModelValue,
  filteredCustomers: readonly CustomerHealthRecordType[]
) => {
  if (model.groupBy === "company") {
    const companies = filterCompanies(
      model.companiesBySegment[model.segment],
      model.search
    );

    return renderCompanyTable(h, companies, model.customers.length > 0);
  }

  return renderCustomerTable(h, filteredCustomers, model.customers.length > 0);
};

export const view = (h: CustomersHtml, model: CustomersModelValue) => {
  const filteredCustomers = filterCustomers(
    model.customers,
    model.segment,
    model.search
  );

  const summary = summarizeCustomers(filteredCustomers);

  return h.div
    .class("contents")
    .children(
      renderShellHeader(h, "/customers"),
      h.main
        .class("mx-auto max-w-[180ch] px-4 py-8")
        .children(
          h.header
            .class("mb-section flex flex-col gap-2")
            .children(
              h.h1.class("m-0 text-foreground").children("Customers & Margin"),
              h.p
                .class("m-0 text-muted-foreground")
                .children(
                  model.date === null
                    ? "Customer health, revenue, and AI margin from the latest daily rollup."
                    : `Customer health, revenue, and AI margin from the ${model.date} daily rollup.`
                )
            ),
          renderFilterBar(h, model),
          renderSummary(h, summary),
          renderActiveTable(h, model, filteredCustomers)
        )
    );
};
