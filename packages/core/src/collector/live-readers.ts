import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
} from "@hypertask-analytics/capability/http-client";
import { DateTime, Effect, Option, Schema } from "effect";

import type { FunnelStageType } from "../analytics/growth.js";
import type { CustomerMrrPointType } from "../analytics/mrr.js";
import type { DailyRollupPayloadType } from "../analytics/rollup.js";
import { isExcludedAccount } from "./exclusions.js";
import { CollectorSourceError } from "./sources.js";
import type {
  DailyCountType,
  PostHogSnapshotReader,
  SnapshotReadInput,
  StripeCustomerSnapshotType,
  StripeSnapshotReader,
  StripeSnapshotType,
} from "./sources.js";

const DEFAULT_STRIPE_ACCOUNT_ID = "acct_1NJGbTIhmcH60Vcc";

const DEFAULT_POSTHOG_HOST = "https://eu.posthog.com";

const DEFAULT_POSTHOG_PROJECT_ID = "236160";

const STRIPE_MAX_PAGES = 10;

const PREVIOUS_MRR_WINDOW_DAYS = 30;

const DAY_MS = 86_400_000;

const STRIPE_SUBSCRIPTIONS_URL =
  "https://api.stripe.com/v1/subscriptions?status=all&limit=100&expand[]=data.customer&expand[]=data.discounts.promotion_code";

const STRIPE_INVOICES_URL =
  "https://api.stripe.com/v1/invoices?status=paid&limit=100";

const POSTHOG_EXCLUSION_FILTER =
  "NOT (properties.email ILIKE '%@example.com%' OR distinct_id ILIKE '%valentin%' OR properties.email ILIKE '%valentin%')";

const POSTHOG_SIGNUP_QUERY = `SELECT toDate(timestamp) AS day, count() AS count FROM events WHERE event IN ('user_signed_up', 'signup_completed') AND timestamp >= now() - INTERVAL 30 DAY AND ${POSTHOG_EXCLUSION_FILTER} GROUP BY day ORDER BY day`;

const POSTHOG_ACTIVATION_QUERY = `SELECT toDate(timestamp) AS day, count() AS count FROM events WHERE event IN ('board_created', 'task_created', 'task_create', 'column_created') AND timestamp >= now() - INTERVAL 30 DAY AND ${POSTHOG_EXCLUSION_FILTER} GROUP BY day ORDER BY day`;

const POSTHOG_FUNNEL_QUERY = `SELECT 'signup' AS stage, count(DISTINCT distinct_id) AS count, count(DISTINCT if(timestamp >= now() - INTERVAL 60 DAY AND timestamp < now() - INTERVAL 30 DAY, distinct_id, NULL)) AS previous_count FROM events WHERE event IN ('user_signed_up', 'signup_completed') AND timestamp >= now() - INTERVAL 60 DAY AND ${POSTHOG_EXCLUSION_FILTER} UNION ALL SELECT 'activation' AS stage, count(DISTINCT distinct_id) AS count, count(DISTINCT if(timestamp >= now() - INTERVAL 60 DAY AND timestamp < now() - INTERVAL 30 DAY, distinct_id, NULL)) AS previous_count FROM events WHERE event IN ('board_created', 'task_created', 'task_create', 'column_created') AND timestamp >= now() - INTERVAL 60 DAY AND ${POSTHOG_EXCLUSION_FILTER}`;

export interface StripeLiveReaderOptions {
  readonly apiKey: string;
  readonly stripeAccountId?: string | undefined;
}

export interface PostHogLiveReaderOptions {
  readonly apiKey: string;
  readonly host?: string | undefined;
  readonly projectId?: string | undefined;
}

export interface PublishDailyRollupInput {
  readonly payload: DailyRollupPayloadType;
  readonly targetUrl: string;
  readonly publisherToken: string;
  readonly publisherClientId?: string | undefined;
  readonly cfAccessClientId?: string | undefined;
  readonly cfAccessClientSecret?: string | undefined;
}

interface ResolvedStripeOptions {
  readonly apiKey: string;
  readonly stripeAccountId: string;
}

interface ResolvedPostHogOptions {
  readonly apiKey: string;
  readonly host: string;
  readonly projectId: string;
}

const StripeCoupon = Schema.Struct({
  percent_off: Schema.optional(Schema.NullOr(Schema.Finite)),
});

const StripeCouponRef = Schema.Union([Schema.String, StripeCoupon]);

const StripePromotionCode = Schema.Struct({
  coupon: Schema.optional(Schema.NullOr(StripeCouponRef)),
});

const StripePromotionCodeRef = Schema.Union([
  Schema.String,
  StripePromotionCode,
]);

const StripeDiscount = Schema.Struct({
  coupon: Schema.optional(Schema.NullOr(StripeCouponRef)),
  promotion_code: Schema.optional(Schema.NullOr(StripePromotionCodeRef)),
  source: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        coupon: Schema.optional(Schema.NullOr(StripeCouponRef)),
      })
    )
  ),
});

const StripeDiscountRef = Schema.Union([Schema.String, StripeDiscount]);

const StripeMetadataValue = Schema.Union([
  Schema.String,
  Schema.Boolean,
  Schema.Finite,
]);

const StripeMetadata = Schema.Record(Schema.String, StripeMetadataValue);

const StripeCustomerObject = Schema.Struct({
  email: Schema.optional(Schema.NullOr(Schema.String)),
  id: Schema.String,
  metadata: Schema.optional(Schema.NullOr(StripeMetadata)),
  name: Schema.optional(Schema.NullOr(Schema.String)),
});

const StripeCustomerRef = Schema.Union([Schema.String, StripeCustomerObject]);

const StripeRecurring = Schema.Struct({
  interval: Schema.String,
  interval_count: Schema.optional(Schema.NullOr(Schema.Finite)),
});

const StripePrice = Schema.Struct({
  recurring: Schema.optional(Schema.NullOr(StripeRecurring)),
  unit_amount: Schema.optional(Schema.NullOr(Schema.Finite)),
  unit_amount_decimal: Schema.optional(Schema.NullOr(Schema.String)),
});

const StripeSubscriptionItem = Schema.Struct({
  price: Schema.optional(Schema.NullOr(StripePrice)),
  quantity: Schema.optional(Schema.NullOr(Schema.Finite)),
});

const StripeSubscription = Schema.Struct({
  created: Schema.Finite,
  customer: StripeCustomerRef,
  discount: Schema.optional(Schema.NullOr(StripeDiscountRef)),
  discounts: Schema.optional(Schema.NullOr(Schema.Array(StripeDiscountRef))),
  id: Schema.String,
  items: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        data: Schema.Array(StripeSubscriptionItem),
      })
    )
  ),
  metadata: Schema.optional(Schema.NullOr(StripeMetadata)),
  status: Schema.String,
  trial_end: Schema.optional(Schema.NullOr(Schema.Finite)),
  trial_start: Schema.optional(Schema.NullOr(Schema.Finite)),
});

const StripeSubscriptionList = Schema.Struct({
  data: Schema.Array(StripeSubscription),
  has_more: Schema.optional(Schema.NullOr(Schema.Boolean)),
});

const StripeInvoice = Schema.Struct({
  created: Schema.Finite,
  id: Schema.String,
  status: Schema.optional(Schema.NullOr(Schema.String)),
  status_transitions: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        paid_at: Schema.optional(Schema.NullOr(Schema.Finite)),
      })
    )
  ),
});

const StripeInvoiceList = Schema.Struct({
  data: Schema.Array(StripeInvoice),
  has_more: Schema.optional(Schema.NullOr(Schema.Boolean)),
});

const PostHogScalar = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Null,
]);

const PostHogArrayRow = Schema.Array(PostHogScalar);

const PostHogObjectRow = Schema.Record(Schema.String, PostHogScalar);

const PostHogQueryRow = Schema.Union([PostHogArrayRow, PostHogObjectRow]);

const PostHogQueryResponse = Schema.Struct({
  columns: Schema.optional(Schema.Array(Schema.String)),
  results: Schema.Array(PostHogQueryRow),
});

type StripeCouponRefType = typeof StripeCouponRef.Type;

type StripeCustomerObjectType = typeof StripeCustomerObject.Type;

type StripeDiscountRefType = typeof StripeDiscountRef.Type;

type StripeInvoiceType = typeof StripeInvoice.Type;

type StripeMetadataType = typeof StripeMetadata.Type;

type StripePriceType = typeof StripePrice.Type;

type StripeSubscriptionType = typeof StripeSubscription.Type;

type PostHogScalarType = typeof PostHogScalar.Type;

type PostHogObjectRowType = typeof PostHogObjectRow.Type;

type PostHogQueryRowType = typeof PostHogQueryRow.Type;

type PostHogQueryResponseType = typeof PostHogQueryResponse.Type;

interface CustomerDetails {
  readonly customerId: string;
  readonly email: string;
  readonly metadata: StripeMetadataType | undefined;
  readonly name: string;
}

interface SubscriptionSummary {
  readonly active: boolean;
  readonly canceled: boolean;
  readonly convertedTrial: boolean;
  readonly createdSec: number;
  readonly customer: StripeCustomerSnapshotType;
  readonly mrrCents: number;
  readonly seats: number;
  readonly trial: boolean;
}

const decodeSubscriptionList = Schema.decodeUnknownEffect(
  Schema.fromJsonString(StripeSubscriptionList)
);

const decodeInvoiceList = Schema.decodeUnknownEffect(
  Schema.fromJsonString(StripeInvoiceList)
);

const decodePostHogQueryResponse = Schema.decodeUnknownEffect(
  Schema.fromJsonString(PostHogQueryResponse)
);

const decodePostHogArrayRow = Schema.decodeUnknownOption(PostHogArrayRow);

const decodePostHogObjectRow = Schema.decodeUnknownOption(PostHogObjectRow);

const decodeScalarString = Schema.decodeUnknownOption(Schema.String);

const decodeScalarNumber = Schema.decodeUnknownOption(Schema.Finite);

const decodeMetadataBoolean = Schema.decodeUnknownOption(Schema.Boolean);

const decodeMetadataNumber = Schema.decodeUnknownOption(Schema.Finite);

const decodeCustomerObject = Schema.decodeUnknownOption(StripeCustomerObject);

const resolveHttpClient = Effect.fnUntraced(function* resolveHttpClient() {
  const provided = yield* Effect.serviceOption(HttpClient.HttpClient);

  if (Option.isSome(provided)) {
    return provided.value;
  }

  return yield* Effect.service(HttpClient.HttpClient).pipe(
    Effect.provide(FetchHttpClient.layer)
  );
});

const compareText = (left: string, right: string) => {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
};

const resolveStripeOptions = (
  options: StripeLiveReaderOptions
): ResolvedStripeOptions => {
  const accountId = options.stripeAccountId?.trim() ?? "";

  return {
    apiKey: options.apiKey.trim(),
    stripeAccountId: accountId === "" ? DEFAULT_STRIPE_ACCOUNT_ID : accountId,
  };
};

const resolvePostHogOptions = (
  options: PostHogLiveReaderOptions
): ResolvedPostHogOptions => {
  const rawHost = options.host?.trim() ?? "";

  const host =
    rawHost === "" ? DEFAULT_POSTHOG_HOST : rawHost.replace(/\/+$/u, "");

  const projectId = options.projectId?.trim() ?? "";

  return {
    apiKey: options.apiKey.trim(),
    host,
    projectId: projectId === "" ? DEFAULT_POSTHOG_PROJECT_ID : projectId,
  };
};

const requestStripeText = Effect.fnUntraced(function* requestStripeText(
  client: HttpClient.HttpClient,
  apiKey: string,
  url: string
) {
  const request = HttpClientRequest.get(url).pipe(
    HttpClientRequest.setHeader("Authorization", `Bearer ${apiKey}`)
  );

  const response = yield* client.execute(request).pipe(
    Effect.mapError(
      (cause) =>
        new CollectorSourceError({
          cause,
          detail:
            "The Stripe live snapshot request failed. The Stripe API was unreachable. Fix: verify `STRIPE_KEY` and network access, then rerun `scripts/run-nightly-rollup.ts`.",
          source: "stripe",
        })
    )
  );

  if (response.status < 200 || response.status >= 300) {
    return yield* Effect.fail(
      new CollectorSourceError({
        cause: `HTTP ${response.status}`,
        detail: `The Stripe live snapshot request returned HTTP ${response.status}. The Stripe API rejected the request. Fix: verify \`STRIPE_KEY\` has account read access, then rerun \`scripts/run-nightly-rollup.ts\`.`,
        source: "stripe",
      })
    );
  }

  return yield* response.text.pipe(
    Effect.mapError(
      (cause) =>
        new CollectorSourceError({
          cause,
          detail:
            "The Stripe live snapshot response body could not be read. The Stripe connection closed before the body arrived. Fix: rerun `scripts/run-nightly-rollup.ts`.",
          source: "stripe",
        })
    )
  );
});

const fetchStripeSubscriptions = Effect.fnUntraced(
  function* fetchStripeSubscriptions(
    client: HttpClient.HttpClient,
    apiKey: string
  ) {
    const subscriptions: StripeSubscriptionType[] = [];
    let startingAfter: string | undefined;

    for (let page = 0; page < STRIPE_MAX_PAGES; page += 1) {
      const url =
        startingAfter === undefined
          ? STRIPE_SUBSCRIPTIONS_URL
          : `${STRIPE_SUBSCRIPTIONS_URL}&starting_after=${encodeURIComponent(startingAfter)}`;

      const text = yield* requestStripeText(client, apiKey, url);

      const list = yield* decodeSubscriptionList(text).pipe(
        Effect.mapError(
          (cause) =>
            new CollectorSourceError({
              cause,
              detail:
                "The Stripe subscription list could not be decoded. The response does not match the expected Stripe subscription schema. Fix: verify `STRIPE_KEY` points at the expected Stripe account, then rerun `scripts/run-nightly-rollup.ts`.",
              source: "stripe",
            })
        )
      );

      for (const subscription of list.data) {
        subscriptions.push(subscription);
      }

      const last = list.data.at(-1);

      if (list.has_more !== true || last === undefined) {
        break;
      }

      startingAfter = last.id;
    }

    return subscriptions;
  }
);

const fetchStripeInvoices = Effect.fnUntraced(function* fetchStripeInvoices(
  client: HttpClient.HttpClient,
  apiKey: string
) {
  const invoices: StripeInvoiceType[] = [];
  let startingAfter: string | undefined;

  for (let page = 0; page < STRIPE_MAX_PAGES; page += 1) {
    const url =
      startingAfter === undefined
        ? STRIPE_INVOICES_URL
        : `${STRIPE_INVOICES_URL}&starting_after=${encodeURIComponent(startingAfter)}`;

    const text = yield* requestStripeText(client, apiKey, url);

    const list = yield* decodeInvoiceList(text).pipe(
      Effect.mapError(
        (cause) =>
          new CollectorSourceError({
            cause,
            detail:
              "The Stripe invoice list could not be decoded. The response does not match the expected Stripe invoice schema. Fix: verify `STRIPE_KEY` points at the expected Stripe account, then rerun `scripts/run-nightly-rollup.ts`.",
            source: "stripe",
          })
      )
    );

    for (const invoice of list.data) {
      invoices.push(invoice);
    }

    const last = list.data.at(-1);

    if (list.has_more !== true || last === undefined) {
      break;
    }

    startingAfter = last.id;
  }

  return invoices;
});

const metadataFlagIsTrue = (
  metadata: StripeMetadataType | null | undefined,
  key: string
) => {
  const value = metadata?.[key];

  if (value === undefined) {
    return false;
  }

  const text = decodeScalarString(value);

  if (Option.isSome(text)) {
    return ["true", "1", "yes"].includes(text.value.trim().toLowerCase());
  }

  const boolean = decodeMetadataBoolean(value);

  if (Option.isSome(boolean)) {
    return boolean.value;
  }

  const number = decodeMetadataNumber(value);

  return Option.isSome(number) && number.value > 0;
};

const customerDetailsOf = (
  subscription: StripeSubscriptionType
): CustomerDetails => {
  const decoded = decodeCustomerObject(subscription.customer);

  if (Option.isSome(decoded)) {
    const customer: StripeCustomerObjectType = decoded.value;
    const email = customer.email ?? "";
    const name = customer.name ?? (email === "" ? customer.id : email);

    return {
      customerId: customer.id,
      email,
      metadata: customer.metadata ?? undefined,
      name,
    };
  }

  const customerId = decodeScalarString(subscription.customer);

  if (Option.isSome(customerId)) {
    return {
      customerId: customerId.value,
      email: "",
      metadata: undefined,
      name: customerId.value,
    };
  }

  return {
    customerId: "",
    email: "",
    metadata: undefined,
    name: "",
  };
};

const decodeCouponObject = Schema.decodeUnknownOption(StripeCoupon);

const decodePromotionCodeObject =
  Schema.decodeUnknownOption(StripePromotionCode);

const decodeDiscountObject = Schema.decodeUnknownOption(StripeDiscount);

const couponIsFullDiscount = (
  coupon: StripeCouponRefType | null | undefined
) => {
  const decoded = decodeCouponObject(coupon);

  if (Option.isNone(decoded)) {
    return false;
  }

  const percentOff = decoded.value.percent_off;

  return percentOff !== undefined && percentOff !== null && percentOff >= 100;
};

const discountIsFull = (discount: StripeDiscountRefType) => {
  const decoded = decodeDiscountObject(discount);

  if (Option.isNone(decoded)) {
    return false;
  }

  const promo = decodePromotionCodeObject(decoded.value.promotion_code);
  const promoCoupon = Option.isSome(promo) ? promo.value.coupon : undefined;

  return (
    couponIsFullDiscount(decoded.value.coupon) ||
    couponIsFullDiscount(promoCoupon) ||
    couponIsFullDiscount(decoded.value.source?.coupon)
  );
};

const isCompedSubscription = (subscription: StripeSubscriptionType) => {
  if (
    subscription.discount !== undefined &&
    subscription.discount !== null &&
    discountIsFull(subscription.discount)
  ) {
    return true;
  }

  for (const discount of subscription.discounts ?? []) {
    if (discountIsFull(discount)) {
      return true;
    }
  }

  return false;
};

const unitAmountOf = (price: StripePriceType | null | undefined) => {
  if (price === undefined || price === null) {
    return 0;
  }

  if (price.unit_amount !== undefined && price.unit_amount !== null) {
    return price.unit_amount;
  }

  const decimal = price.unit_amount_decimal;

  if (decimal === undefined || decimal === null) {
    return 0;
  }

  const parsed = Number(decimal);

  return Number.isFinite(parsed) ? parsed : 0;
};

const monthlyCentsOf = (
  amountCents: number,
  interval: string,
  intervalCount: number | null | undefined,
  quantity: number
) => {
  const count =
    intervalCount !== undefined && intervalCount !== null && intervalCount > 0
      ? intervalCount
      : 1;

  if (interval === "year") {
    return Math.round(amountCents / (12 * count)) * quantity;
  }

  if (interval === "week") {
    return Math.round((amountCents * 52) / (12 * count)) * quantity;
  }

  if (interval === "day") {
    return Math.round((amountCents * 365) / (12 * count)) * quantity;
  }

  return Math.round(amountCents / count) * quantity;
};

const subscriptionAmounts = (subscription: StripeSubscriptionType) => {
  const items = subscription.items?.data ?? [];

  if (items.length === 0) {
    return { mrrCents: 0, seats: 1 };
  }

  let mrrCents = 0;
  let seats = 0;

  for (const item of items) {
    const quantity = item.quantity ?? 1;
    const { price } = item;
    const recurring = price?.recurring;

    seats += quantity;
    mrrCents += monthlyCentsOf(
      unitAmountOf(price),
      recurring?.interval ?? "month",
      recurring?.interval_count,
      quantity
    );
  }

  return { mrrCents, seats };
};

const summarizeSubscription = (
  subscription: StripeSubscriptionType,
  stripeAccountId: string
): SubscriptionSummary => {
  const details = customerDetailsOf(subscription);
  const amounts = subscriptionAmounts(subscription);
  const comped = isCompedSubscription(subscription);

  const rawTest =
    metadataFlagIsTrue(details.metadata, "test") ||
    metadataFlagIsTrue(subscription.metadata, "test");

  const normalizedEmail = details.email.toLowerCase();
  const normalizedName = details.name.toLowerCase();

  const rawInternal =
    metadataFlagIsTrue(details.metadata, "internal") ||
    metadataFlagIsTrue(subscription.metadata, "internal") ||
    normalizedEmail.endsWith("@hypertask.ai") ||
    normalizedEmail.endsWith("@hypertask.com") ||
    normalizedEmail.includes("hypertask") ||
    normalizedEmail.includes("valentin") ||
    normalizedName.includes("hypertask") ||
    normalizedName.includes("valentin");

  const internal = isExcludedAccount({
    comped,
    internal: rawInternal,
    test: rawTest,
  });

  const active = subscription.status === "active";
  const trial = subscription.status === "trialing";
  const canceled = subscription.status === "canceled";

  const convertedTrial =
    active &&
    ((subscription.trial_end !== undefined &&
      subscription.trial_end !== null) ||
      (subscription.trial_start !== undefined &&
        subscription.trial_start !== null));

  return {
    active,
    canceled,
    convertedTrial,
    createdSec: subscription.created,
    customer: {
      active,
      canceled,
      comped,
      customerId: details.customerId,
      email: details.email,
      internal,
      ltvCents: amounts.mrrCents * 12,
      mrrCents: amounts.mrrCents,
      name: details.name,
      seats: amounts.seats,
      stripeUrl: `https://dashboard.stripe.com/${stripeAccountId}/customers/${details.customerId}`,
      test: rawTest,
      trial,
    },
    mrrCents: amounts.mrrCents,
    seats: amounts.seats,
    trial,
  };
};

const formatUtcDate = (epochSeconds: number) =>
  DateTime.formatIsoDateUtc(DateTime.makeUnsafe(epochSeconds * 1000));

const invoicePaidAt = (invoice: StripeInvoiceType) =>
  invoice.status_transitions?.paid_at ?? invoice.created;

const groupPaidInvoices = (
  invoices: readonly StripeInvoiceType[]
): readonly DailyCountType[] => {
  const counts = new Map<string, number>();

  for (const invoice of invoices) {
    if (
      invoice.status !== undefined &&
      invoice.status !== null &&
      invoice.status !== "paid"
    ) {
      continue;
    }

    const date = formatUtcDate(invoicePaidAt(invoice));
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }

  const rows = [...counts.entries()].toSorted(([left], [right]) =>
    compareText(left, right)
  );

  return rows.map(([date, count]) => ({ count, date }));
};

const previousCutoffMs = (date: string) =>
  DateTime.makeUnsafe(`${date}T00:00:00.000Z`).epochMilliseconds -
  PREVIOUS_MRR_WINDOW_DAYS * DAY_MS;

const buildStripeSnapshot = (
  subscriptions: readonly StripeSubscriptionType[],
  invoices: readonly StripeInvoiceType[],
  date: string,
  stripeAccountId: string
): StripeSnapshotType => {
  const customers: StripeCustomerSnapshotType[] = [];
  const currentMrrPoints: CustomerMrrPointType[] = [];
  const previousMrrPoints: CustomerMrrPointType[] = [];
  const cutoffMs = previousCutoffMs(date);
  let trialCount = 0;
  let convertedTrialCount = 0;
  let canceledCount = 0;

  for (const subscription of subscriptions) {
    const summary = summarizeSubscription(subscription, stripeAccountId);

    customers.push(summary.customer);

    if (summary.trial) {
      trialCount += 1;
    }

    if (summary.convertedTrial) {
      convertedTrialCount += 1;
    }

    if (summary.canceled) {
      canceledCount += 1;
    }

    if (summary.active) {
      const point: CustomerMrrPointType = {
        active: true,
        customerId: summary.customer.customerId,
        mrrCents: summary.mrrCents,
        seats: summary.seats,
      };

      currentMrrPoints.push(point);

      if (summary.createdSec * 1000 < cutoffMs) {
        previousMrrPoints.push(point);
      }
    }
  }

  return {
    canceledCount,
    convertedTrialCount,
    currentMrrPoints,
    customers,
    dailyPaidInvoices: groupPaidInvoices(invoices),
    previousMrrPoints,
    trialCount,
  };
};

export const stripeLiveReader = (
  options: StripeLiveReaderOptions
): StripeSnapshotReader => ({
  read: Effect.fn("StripeLiveReader.read")(function* readStripeSnapshot(
    input: SnapshotReadInput
  ) {
    const client = yield* resolveHttpClient();
    const settings = resolveStripeOptions(options);

    const subscriptions = yield* fetchStripeSubscriptions(
      client,
      settings.apiKey
    );

    const invoices = yield* fetchStripeInvoices(client, settings.apiKey);

    return buildStripeSnapshot(
      subscriptions,
      invoices,
      input.date,
      settings.stripeAccountId
    );
  }),
});

const runPostHogQuery = Effect.fnUntraced(function* runPostHogQuery(
  client: HttpClient.HttpClient,
  options: ResolvedPostHogOptions,
  query: string
) {
  const url = `${options.host}/api/projects/${options.projectId}/query/`;

  const request = HttpClientRequest.post(url).pipe(
    HttpClientRequest.setHeaders({
      Authorization: `Bearer ${options.apiKey}`,
      "Content-Type": "application/json",
    }),
    HttpClientRequest.bodyText(
      JSON.stringify({ query: { kind: "HogQLQuery", query } }),
      "application/json"
    )
  );

  const response = yield* client.execute(request).pipe(
    Effect.mapError(
      (cause) =>
        new CollectorSourceError({
          cause,
          detail:
            "The PostHog live snapshot request failed. The PostHog API was unreachable. Fix: verify `POSTHOG_API_KEY` and `POSTHOG_API_HOST`, then rerun `scripts/run-nightly-rollup.ts`.",
          source: "posthog",
        })
    )
  );

  if (response.status < 200 || response.status >= 300) {
    return yield* Effect.fail(
      new CollectorSourceError({
        cause: `HTTP ${response.status}`,
        detail: `The PostHog live snapshot request returned HTTP ${response.status}. The PostHog API rejected the query. Fix: verify \`POSTHOG_API_KEY\` and \`POSTHOG_PROJECT_ID\`, then rerun \`scripts/run-nightly-rollup.ts\`.`,
        source: "posthog",
      })
    );
  }

  const text = yield* response.text.pipe(
    Effect.mapError(
      (cause) =>
        new CollectorSourceError({
          cause,
          detail:
            "The PostHog live snapshot response body could not be read. The PostHog connection closed before the body arrived. Fix: rerun `scripts/run-nightly-rollup.ts`.",
          source: "posthog",
        })
    )
  );

  return yield* decodePostHogQueryResponse(text).pipe(
    Effect.mapError(
      (cause) =>
        new CollectorSourceError({
          cause,
          detail:
            "The PostHog query response could not be decoded. The response does not match the expected HogQL result schema. Fix: verify `POSTHOG_API_KEY` and `POSTHOG_PROJECT_ID`, then rerun `scripts/run-nightly-rollup.ts`.",
          source: "posthog",
        })
    )
  );
});

const scalarText = (value: PostHogScalarType | undefined) => {
  if (value === undefined) {
    return null;
  }

  const decoded = decodeScalarString(value);

  return Option.isSome(decoded) ? decoded.value : null;
};

const scalarNumber = (value: PostHogScalarType | undefined) => {
  if (value === undefined) {
    return null;
  }

  const decoded = decodeScalarNumber(value);

  return Option.isSome(decoded) ? decoded.value : null;
};

const columnIndex = (
  columns: readonly string[] | undefined,
  names: readonly string[]
) => {
  if (columns === undefined) {
    return -1;
  }

  for (let index = 0; index < columns.length; index += 1) {
    const column = columns[index];

    if (column !== undefined && names.includes(column.trim().toLowerCase())) {
      return index;
    }
  }

  return -1;
};

const objectValue = (
  row: PostHogObjectRowType,
  names: readonly string[]
): PostHogScalarType | undefined => {
  for (const [key, value] of Object.entries(row)) {
    if (names.includes(key.trim().toLowerCase())) {
      return value;
    }
  }

  return undefined;
};

const normalizeDate = (value: string) => value.slice(0, 10);

const parseDailyRow = (
  row: PostHogQueryRowType,
  dateIndex: number,
  countIndex: number
): DailyCountType | null => {
  const arrayRow = decodePostHogArrayRow(row);

  if (Option.isSome(arrayRow)) {
    const values = arrayRow.value;
    const dateValue = dateIndex >= 0 ? values[dateIndex] : values[0];
    const countValue = countIndex >= 0 ? values[countIndex] : values[1];
    const dateText = scalarText(dateValue);
    const count = scalarNumber(countValue);

    if (dateText === null || count === null) {
      return null;
    }

    return { count, date: normalizeDate(dateText) };
  }

  const objectRow = decodePostHogObjectRow(row);

  if (Option.isNone(objectRow)) {
    return null;
  }

  const dateText = scalarText(
    objectValue(objectRow.value, ["day", "date", "timestamp"])
  );

  const count = scalarNumber(
    objectValue(objectRow.value, [
      "count",
      "total",
      "events",
      "signups",
      "activations",
    ])
  );

  if (dateText === null || count === null) {
    return null;
  }

  return { count, date: normalizeDate(dateText) };
};

const parseDailyRows = (
  response: PostHogQueryResponseType
): readonly DailyCountType[] => {
  const dateIndex = columnIndex(response.columns, ["day", "date", "timestamp"]);

  const countIndex = columnIndex(response.columns, [
    "count",
    "total",
    "events",
    "signups",
    "activations",
  ]);

  const rows: DailyCountType[] = [];

  for (const row of response.results) {
    const parsed = parseDailyRow(row, dateIndex, countIndex);

    if (parsed !== null) {
      rows.push(parsed);
    }
  }

  return rows;
};

const isRecognizedStage = (raw: string) => {
  const normalized = raw.trim().toLowerCase();

  return (
    normalized.includes("signup") ||
    normalized.includes("signed") ||
    normalized.includes("activat") ||
    normalized.includes("paid") ||
    normalized.includes("payment")
  );
};

const stageIdentity = (raw: string) => {
  const normalized = raw.trim().toLowerCase();

  if (normalized.includes("signup") || normalized.includes("signed")) {
    return { key: "signup", label: "Signed up" };
  }

  if (normalized.includes("activat")) {
    return { key: "activation", label: "Activated" };
  }

  if (normalized.includes("paid") || normalized.includes("payment")) {
    return { key: "paid", label: "Paid" };
  }

  return { key: raw, label: raw };
};

const funnelStageOf = (
  keyText: string | null,
  labelText: string | null,
  count: number | null,
  previousCount: number | null
): FunnelStageType | null => {
  if (keyText === null || keyText.trim() === "" || count === null) {
    return null;
  }

  const identity = stageIdentity(keyText);

  const label =
    labelText === null || labelText.trim() === "" ? identity.label : labelText;

  return {
    count,
    key: identity.key,
    label,
    previousCount,
  };
};

const parseFunnelRow = (
  row: PostHogQueryRowType,
  columns: readonly string[] | undefined
): FunnelStageType | null => {
  const arrayRow = decodePostHogArrayRow(row);

  if (Option.isSome(arrayRow)) {
    const values = arrayRow.value;

    const keyIndex = columnIndex(columns, [
      "key",
      "stage",
      "name",
      "metric",
      "event",
    ]);

    const labelIndex = columnIndex(columns, ["label", "title"]);

    const countIndex = columnIndex(columns, [
      "count",
      "current",
      "current_count",
      "currentcount",
      "value",
    ]);

    const previousIndex = columnIndex(columns, [
      "previouscount",
      "previous_count",
      "previous",
      "prior",
    ]);

    if (keyIndex >= 0 && countIndex >= 0) {
      return funnelStageOf(
        scalarText(values[keyIndex]),
        labelIndex >= 0 ? scalarText(values[labelIndex]) : null,
        scalarNumber(values[countIndex]),
        previousIndex >= 0 ? scalarNumber(values[previousIndex]) : null
      );
    }

    if (values.length >= 4 && scalarNumber(values[1]) === null) {
      return funnelStageOf(
        scalarText(values[0]),
        scalarText(values[1]),
        scalarNumber(values[2]),
        scalarNumber(values[3])
      );
    }

    if (values.length >= 3) {
      return funnelStageOf(
        scalarText(values[0]),
        null,
        scalarNumber(values[1]),
        scalarNumber(values[2])
      );
    }

    if (values.length >= 2) {
      return funnelStageOf(
        scalarText(values[0]),
        null,
        scalarNumber(values[1]),
        null
      );
    }

    return null;
  }

  const objectRow = decodePostHogObjectRow(row);

  if (Option.isNone(objectRow)) {
    return null;
  }

  return funnelStageOf(
    scalarText(
      objectValue(objectRow.value, ["key", "stage", "name", "metric"])
    ),
    scalarText(objectValue(objectRow.value, ["label", "title"])),
    scalarNumber(
      objectValue(objectRow.value, [
        "count",
        "current",
        "current_count",
        "currentcount",
        "value",
      ])
    ),
    scalarNumber(
      objectValue(objectRow.value, [
        "previousCount",
        "previous_count",
        "previous",
        "prior",
      ])
    )
  );
};

const parseWideFunnel = (
  response: PostHogQueryResponseType
): readonly FunnelStageType[] => {
  const [firstRow] = response.results;

  if (firstRow === undefined) {
    return [];
  }

  const stages: FunnelStageType[] = [];
  const arrayRow = decodePostHogArrayRow(firstRow);

  if (Option.isSome(arrayRow) && response.columns !== undefined) {
    for (let index = 0; index < response.columns.length; index += 1) {
      const column = response.columns[index];

      if (column === undefined) {
        continue;
      }

      if (!isRecognizedStage(column)) {
        continue;
      }

      const count = scalarNumber(arrayRow.value[index]);

      if (count !== null) {
        const identity = stageIdentity(column);

        stages.push({
          count,
          key: identity.key,
          label: identity.label,
          previousCount: null,
        });
      }
    }

    return stages;
  }

  const objectRow = decodePostHogObjectRow(firstRow);

  if (Option.isNone(objectRow)) {
    return [];
  }

  for (const [key, value] of Object.entries(objectRow.value)) {
    const count = scalarNumber(value);

    if (isRecognizedStage(key) && count !== null) {
      const identity = stageIdentity(key);

      stages.push({
        count,
        key: identity.key,
        label: identity.label,
        previousCount: null,
      });
    }
  }

  return stages;
};

const parseFunnelRows = (
  response: PostHogQueryResponseType
): readonly FunnelStageType[] => {
  const stages: FunnelStageType[] = [];

  for (const row of response.results) {
    const parsed = parseFunnelRow(row, response.columns);

    if (parsed !== null) {
      stages.push(parsed);
    }
  }

  if (stages.length > 0) {
    return stages;
  }

  return parseWideFunnel(response);
};

export const posthogLiveReader = (
  options: PostHogLiveReaderOptions
): PostHogSnapshotReader => ({
  read: Effect.fn("PostHogLiveReader.read")(function* readPostHogSnapshot() {
    const client = yield* resolveHttpClient();
    const settings = resolvePostHogOptions(options);

    const signupResponse = yield* runPostHogQuery(
      client,
      settings,
      POSTHOG_SIGNUP_QUERY
    );

    const activationResponse = yield* runPostHogQuery(
      client,
      settings,
      POSTHOG_ACTIVATION_QUERY
    );

    const funnelResponse = yield* runPostHogQuery(
      client,
      settings,
      POSTHOG_FUNNEL_QUERY
    );

    return {
      dailyActivations: parseDailyRows(activationResponse),
      dailySignups: parseDailyRows(signupResponse),
      funnel: parseFunnelRows(funnelResponse),
    };
  }),
});

const addOptionalHeader = (
  request: HttpClientRequest.HttpClientRequest,
  name: string,
  value: string
) =>
  value === "" ? request : HttpClientRequest.setHeader(request, name, value);

export const publishDailyRollup = Effect.fn("Collector.publishDailyRollup")(
  function* publishDailyRollup(input: PublishDailyRollupInput) {
    const client = yield* resolveHttpClient();
    const url = `${input.targetUrl.replace(/\/+$/u, "")}/api/rollup/daily`;
    const cfClientId = input.cfAccessClientId?.trim() ?? "";
    const publisherClientId = input.publisherClientId?.trim() ?? "";
    const clientId = cfClientId === "" ? publisherClientId : cfClientId;
    const clientSecret = input.cfAccessClientSecret?.trim() ?? "";

    const request = HttpClientRequest.post(url).pipe(
      HttpClientRequest.setHeaders({
        Authorization: `Bearer ${input.publisherToken}`,
        "Content-Type": "application/json",
      }),
      (current) => addOptionalHeader(current, "CF-Access-Client-Id", clientId),
      (current) =>
        addOptionalHeader(current, "CF-Access-Client-Secret", clientSecret),
      HttpClientRequest.bodyText(
        JSON.stringify(input.payload),
        "application/json"
      )
    );

    const response = yield* client.execute(request).pipe(
      Effect.mapError(
        (cause) =>
          new CollectorSourceError({
            cause,
            detail:
              "The daily rollup publish request failed. The rollup endpoint was unreachable. Fix: verify `ROLLUP_TARGET_URL` and rerun `scripts/run-nightly-rollup.ts`.",
            source: "rollup",
          })
      )
    );

    if (response.status >= 400) {
      return yield* Effect.fail(
        new CollectorSourceError({
          cause: `HTTP ${response.status}`,
          detail: `The daily rollup publish request returned HTTP ${response.status}. The rollup endpoint rejected the payload. Fix: verify \`ROLLUP_PUBLISHER_TOKEN\`, \`ROLLUP_CF_ACCESS_CLIENT_ID\`, and \`ROLLUP_CF_ACCESS_CLIENT_SECRET\`, then rerun \`scripts/run-nightly-rollup.ts\`.`,
          source: "rollup",
        })
      );
    }

    return response.status;
  }
);
