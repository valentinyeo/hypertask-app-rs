import { implement } from "@hypertask-analytics/capability/implement";
import {
  getCustomerDetailContract,
  getGrowthContract,
  getOverviewContract,
  getProductHealthContract,
  listCustomersContract,
  upsertDailyRollupContract,
} from "@hypertask-analytics/core/analytics-contracts";
import { groupCustomersByCompany } from "@hypertask-analytics/core/analytics/customers";
import {
  verifyAccessRequest,
  verifyPublisherRequest,
} from "@hypertask-analytics/core/auth/cloudflare-access";
import type {
  AccessAuthError,
  PublisherVerifyOptions,
} from "@hypertask-analytics/core/auth/cloudflare-access";
import { AnalyticsStore } from "@hypertask-analytics/database/analytics-store";
import { Effect, Schema } from "effect";

const OVERVIEW_HISTORY_LIMIT = 30;

const DEFAULT_GROWTH_WINDOW_DAYS = 30;

const CUSTOMER_DETAIL_PREFIX = "/api/analytics/customers/";

class AnalyticsRequestError extends Schema.TaggedError<
  AnalyticsRequestError,
  { readonly brand: unique symbol }
>()("AnalyticsRequestError", {
  cause: Schema.optionalKey(Schema.Defect()),
  kind: Schema.Literals(["body", "path", "query"]),
}) {
  override get message(): string {
    return `The analytics request ${this.kind} is invalid. It does not match the analytics contract schema. Fix: send a valid ${this.kind} matching \`packages/core/src/analytics-contracts.ts\`.`;
  }
}

const decodeRollupPayload = Schema.decodeUnknownEffect(
  Schema.fromJsonString(upsertDailyRollupContract.input)
);

const decodeGrowthInput = Schema.decodeUnknownEffect(getGrowthContract.input);

const decodeCustomerListInput = Schema.decodeUnknownEffect(
  listCustomersContract.input
);

const decodeCustomerDetailInput = Schema.decodeUnknownEffect(
  getCustomerDetailContract.input
);

const upsertDailyRollup = implement(upsertDailyRollupContract, (payload) =>
  Effect.gen(function* upsertRollup() {
    const store = yield* AnalyticsStore;
    const saved = yield* store.upsertDailyRollup(payload);

    return {
      date: saved.date,
      ok: true as const,
      rollupId: saved.rollupId,
    };
  }).pipe(Effect.orDie)
);

const getOverview = implement(getOverviewContract, () =>
  Effect.gen(function* readOverview() {
    const store = yield* AnalyticsStore;
    const latestRollup = yield* store.getLatestRollup();
    const history = yield* store.listMrrHistory(OVERVIEW_HISTORY_LIMIT);

    return {
      generatedAt: latestRollup?.generatedAt ?? null,
      history,
      latest: latestRollup?.mrr ?? null,
    };
  }).pipe(Effect.orDie)
);

const getGrowth = implement(getGrowthContract, (input) =>
  Effect.gen(function* readGrowth() {
    const store = yield* AnalyticsStore;

    const snapshot = yield* store.getLatestGrowth(
      input.windowDays ?? DEFAULT_GROWTH_WINDOW_DAYS
    );

    return { snapshot };
  }).pipe(Effect.orDie)
);

const listCustomers = implement(listCustomersContract, (input) =>
  Effect.gen(function* readCustomers() {
    const store = yield* AnalyticsStore;
    const latestRollup = yield* store.getLatestRollup();

    if (latestRollup === null) {
      return { companies: [], customers: [], date: null };
    }

    const records = yield* store.listCustomers(latestRollup.date);

    const customers =
      input.segment === undefined
        ? records
        : records.filter((customer) => customer.segment === input.segment);

    const companies = groupCustomersByCompany(customers);

    return {
      companies,
      customers,
      date: latestRollup.date,
    };
  }).pipe(Effect.orDie)
);

const getCustomerDetail = implement(
  getCustomerDetailContract,
  ({ customerId }) =>
    Effect.gen(function* readCustomerDetail() {
      const store = yield* AnalyticsStore;
      const customer = yield* store.getCustomer(customerId);

      return { customer };
    }).pipe(Effect.orDie)
);

const getProductHealth = implement(getProductHealthContract, () =>
  Effect.gen(function* readProductHealth() {
    const store = yield* AnalyticsStore;
    const snapshot = yield* store.getLatestProductHealth();

    return { snapshot };
  }).pipe(Effect.orDie)
);

const notFoundResponse = () => new Response("Not found", { status: 404 });

const accessAuthErrorResponse = (error: AccessAuthError) => {
  const status =
    error.reason === "wrong_audience" || error.reason === "wrong_issuer"
      ? 403
      : 401;

  return Response.json(
    { error: { message: error.message, reason: error.reason } },
    { status }
  );
};

const analyticsRequestErrorResponse = (error: AnalyticsRequestError) =>
  Response.json(
    { error: { message: error.message, reason: error.kind } },
    { status: 400 }
  );

const growthQueryInput = (params: URLSearchParams) => {
  const windowDays = params.get("windowDays");

  if (windowDays === null) {
    return {};
  }

  return { windowDays: Number(windowDays) };
};

const customersQueryInput = (params: URLSearchParams) => {
  const segment = params.get("segment");
  const groupBy = params.get("groupBy");

  if (segment === null && groupBy === null) {
    return {};
  }

  if (segment === null) {
    return { groupBy };
  }

  if (groupBy === null) {
    return { segment };
  }

  return { groupBy, segment };
};

const customerIdFromPath = (pathname: string) => {
  if (!pathname.startsWith(CUSTOMER_DETAIL_PREFIX)) {
    return null;
  }

  const encoded = pathname.slice(CUSTOMER_DETAIL_PREFIX.length);

  if (encoded.length === 0 || encoded.includes("/")) {
    return null;
  }

  return encoded;
};

const readRollupPayload = Effect.fnUntraced(function* readRollupPayload(
  request: Request
) {
  const text = yield* Effect.tryPromise({
    catch: (cause) => new AnalyticsRequestError({ cause, kind: "body" }),
    try: () => request.text(),
  });

  return yield* decodeRollupPayload(text).pipe(
    Effect.mapError(
      (cause) => new AnalyticsRequestError({ cause, kind: "body" })
    )
  );
});

const handleRollupRequest = Effect.fnUntraced(function* handleRollupRequest(
  request: Request,
  options: PublisherVerifyOptions
) {
  yield* verifyPublisherRequest(request, options);

  const payload = yield* readRollupPayload(request);
  const result = yield* upsertDailyRollup.handler(payload);

  return Response.json(result);
});

const handleOverviewRequest = Effect.fnUntraced(
  function* handleOverviewRequest() {
    const result = yield* getOverview.handler({});

    return Response.json(result);
  }
);

const handleGrowthRequest = Effect.fnUntraced(function* handleGrowthRequest(
  request: Request
) {
  const rawInput = growthQueryInput(new URL(request.url).searchParams);

  const input = yield* decodeGrowthInput(rawInput).pipe(
    Effect.mapError(
      (cause) => new AnalyticsRequestError({ cause, kind: "query" })
    )
  );

  const result = yield* getGrowth.handler(input);

  return Response.json(result);
});

const handleCustomersRequest = Effect.fnUntraced(
  function* handleCustomersRequest(request: Request) {
    const rawInput = customersQueryInput(new URL(request.url).searchParams);

    const input = yield* decodeCustomerListInput(rawInput).pipe(
      Effect.mapError(
        (cause) => new AnalyticsRequestError({ cause, kind: "query" })
      )
    );

    const result = yield* listCustomers.handler(input);

    return Response.json(result);
  }
);

const handleCustomerDetailRequest = Effect.fnUntraced(
  function* handleCustomerDetailRequest(encodedCustomerId: string) {
    const customerId = yield* Effect.try({
      catch: (cause) => new AnalyticsRequestError({ cause, kind: "path" }),
      try: () => decodeURIComponent(encodedCustomerId),
    });

    const input = yield* decodeCustomerDetailInput({ customerId }).pipe(
      Effect.mapError(
        (cause) => new AnalyticsRequestError({ cause, kind: "path" })
      )
    );

    const result = yield* getCustomerDetail.handler(input);

    return Response.json(result);
  }
);

const handleProductHealthRequest = Effect.fnUntraced(
  function* handleProductHealthRequest() {
    const result = yield* getProductHealth.handler({});

    return Response.json(result);
  }
);

const dispatchAnalyticsQuery = Effect.fnUntraced(
  function* dispatchAnalyticsQuery(request: Request, pathname: string) {
    if (request.method !== "GET") {
      return notFoundResponse();
    }

    if (pathname === "/api/analytics/overview") {
      return yield* handleOverviewRequest();
    }

    if (pathname === "/api/analytics/growth") {
      return yield* handleGrowthRequest(request);
    }

    if (pathname === "/api/analytics/customers") {
      return yield* handleCustomersRequest(request);
    }

    if (pathname === "/api/analytics/product-health") {
      return yield* handleProductHealthRequest();
    }

    const customerId = customerIdFromPath(pathname);

    if (customerId !== null) {
      return yield* handleCustomerDetailRequest(customerId);
    }

    return notFoundResponse();
  }
);

const dispatchAnalyticsRequest = Effect.fn("AnalyticsApi.routeRequest")(
  function* dispatchAnalyticsRequest(
    request: Request,
    options: PublisherVerifyOptions
  ) {
    const { pathname } = new URL(request.url);

    if (
      pathname === "/api/rollup/daily" &&
      (request.method === "PUT" || request.method === "POST")
    ) {
      return yield* handleRollupRequest(request, options);
    }

    if (pathname.startsWith("/api/analytics/")) {
      yield* verifyAccessRequest(request, options);

      return yield* dispatchAnalyticsQuery(request, pathname);
    }

    return notFoundResponse();
  }
);

export const routeAnalyticsRequest = (
  request: Request,
  options: PublisherVerifyOptions
) =>
  dispatchAnalyticsRequest(request, options).pipe(
    Effect.catchTags({
      AccessAuthError: (error) =>
        Effect.succeed(accessAuthErrorResponse(error)),
      AnalyticsRequestError: (error) =>
        Effect.succeed(analyticsRequestErrorResponse(error)),
    })
  );

export const analyticsCapabilities = [
  getCustomerDetail,
  getGrowth,
  getOverview,
  getProductHealth,
  listCustomers,
  upsertDailyRollup,
] as const;
