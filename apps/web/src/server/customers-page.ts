import type {
  CustomerHealthRecordType,
  CustomerSegmentType,
} from "@hypertask-analytics/core/analytics/customers";
import { groupCustomersByCompany } from "@hypertask-analytics/core/analytics/customers";
import { Effect } from "effect";
import { HtmlServer } from "effect/ui/html";

import {
  CustomerDetailPage,
  CustomersPage,
} from "../client/customers/component.js";
import type {
  CustomerGroupByType,
  CustomerSegmentFilterType,
} from "../client/customers/model.js";

export interface CustomersPageInput {
  readonly customers: readonly CustomerHealthRecordType[];
  readonly date?: string | null | undefined;
  readonly initialGroupBy?: CustomerGroupByType | undefined;
  readonly initialSearch?: string | undefined;
  readonly initialSegment?: CustomerSegmentFilterType | undefined;
}

export interface CustomerDetailPageInput {
  readonly customer: CustomerHealthRecordType | null;
}

const customersInSegment = (
  customers: readonly CustomerHealthRecordType[],
  segment: CustomerSegmentType
) => customers.filter((customer) => customer.segment === segment);

const buildCompaniesBySegment = (
  customers: readonly CustomerHealthRecordType[]
) => ({
  all: groupCustomersByCompany(customers),
  at_risk: groupCustomersByCompany(customersInSegment(customers, "at_risk")),
  churned: groupCustomersByCompany(customersInSegment(customers, "churned")),
  paying: groupCustomersByCompany(customersInSegment(customers, "paying")),
  trial: groupCustomersByCompany(customersInSegment(customers, "trial")),
});

export const renderCustomersPage = Effect.fn("CustomersPage.render")(
  function* renderCustomersPage(input: CustomersPageInput) {
    const rendered = yield* HtmlServer.renderToHtml(CustomersPage, {
      companiesBySegment: buildCompaniesBySegment(input.customers),
      customers: input.customers,
      date: input.date ?? null,
      initialGroupBy: input.initialGroupBy ?? "customer",
      initialSearch: input.initialSearch ?? "",
      initialSegment: input.initialSegment ?? "all",
    });

    return rendered.html;
  }
);

export const renderCustomerDetailPage = Effect.fn("CustomerDetailPage.render")(
  function* renderCustomerDetailPage(input: CustomerDetailPageInput) {
    const rendered = yield* HtmlServer.renderToHtml(CustomerDetailPage, {
      customer: input.customer,
    });

    return rendered.html;
  }
);
