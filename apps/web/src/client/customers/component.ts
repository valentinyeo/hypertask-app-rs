import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { view as customerDetailView } from "../../features/customer-detail.js";
import { view as customersView } from "../../features/customers.js";
import {
  CustomerDetailModel,
  CustomerDetailProps,
  CustomersMessage,
  CustomersModel,
  CustomersProps,
} from "./model.js";

export const CustomersPage = Html.component({
  name: "CustomersPage",
  props: CustomersProps,
  model: CustomersModel,
  message: CustomersMessage,
}).make({
  init: ($) => ({
    companiesBySegment: $.props.companiesBySegment,
    customers: $.props.customers,
    date: $.props.date,
    groupBy: $.props.initialGroupBy,
    search: $.props.initialSearch,
    segment: $.props.initialSegment,
  }),
  update: {
    ChangedGroupBy: ($, { groupBy }) => $.evolve({ groupBy }),
    ChangedSearch: ($, { search }) => $.evolve({ search }),
    SelectedSegment: ($, { segment }) => $.evolve({ segment }),
  },
  view: customersView,
});

export const CustomerDetailPage = Html.component({
  name: "CustomerDetailPage",
  props: CustomerDetailProps,
  model: CustomerDetailModel,
  message: Schema.Never,
}).make({
  init: ($) => ({ customer: $.props.customer }),
  update: ($) => $.model,
  view: customerDetailView,
});
