import { expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import type { DailyRollupPayloadType } from "../src/analytics/rollup.js";
import {
  posthogLiveReader,
  publishDailyRollup,
  stripeLiveReader,
} from "../src/collector/live-readers.js";
import { CollectorSourceError } from "../src/collector/sources.js";

const DATE = "2026-12-16";

const DAY_SECONDS = 86_400;

const publisherPayload: DailyRollupPayloadType = {
  customers: [],
  date: DATE,
  generatedAt: `${DATE}T06:00:00.000Z`,
  growth: {
    cohorts: [],
    date: DATE,
    funnel: [],
    integrity: [],
    windowDays: 30,
  },
  mrr: {
    churnedMrrCents: 0,
    contractionMrrCents: 0,
    date: DATE,
    endingMrrCents: 0,
    expansionMrrCents: 0,
    newMrrCents: 0,
    nrrRatio: null,
    paidSeats: 0,
    payingCustomers: 0,
    startingMrrCents: 0,
    trialConversionRate: null,
    trialCount: 0,
  },
  productHealth: {
    date: DATE,
    speedFreshAt: null,
    speedSurfaces: [],
    verifyFreshAt: null,
    verifyRuns: [],
  },
  rollupId: `rollup-${DATE}`,
  sources: {
    customers: "ok",
    growth: "ok",
    health: "ok",
    mrr: "ok",
    neon: "ok",
    posthog: "ok",
    productHealth: "ok",
    stripe: "ok",
  },
};

interface RecordedRequest {
  readonly authorization: string | undefined;
  readonly clientId: string | undefined;
  readonly clientSecret: string | undefined;
  readonly contentType: string | undefined;
  readonly method: string;
  readonly url: string;
}

const dateEpochSeconds = () =>
  Math.floor(
    DateTime.makeUnsafe(`${DATE}T00:00:00.000Z`).epochMilliseconds / 1000
  );

it.effect(
  "reads active, trialing, comped, yearly, internal, and invoice data from Stripe",
  () =>
    Effect.gen(function* readsStripeLive() {
      const now = dateEpochSeconds();
      const oldCreated = now - 60 * DAY_SECONDS;
      const recentCreated = now - 5 * DAY_SECONDS;

      const firstPage = {
        data: [
          {
            created: recentCreated,
            customer: {
              email: "owner@alpha.example",
              id: "cus_active",
              name: "Alpha Active",
            },
            id: "sub_active",
            items: {
              data: [
                {
                  price: {
                    recurring: { interval: "month" },
                    unit_amount: 5000,
                  },
                  quantity: 2,
                },
              ],
            },
            status: "active",
            trial_end: now - DAY_SECONDS,
          },
          {
            created: recentCreated,
            customer: {
              email: "trial@beta.example",
              id: "cus_trial",
              name: "Beta Trial",
            },
            id: "sub_trial",
            items: {
              data: [
                {
                  price: {
                    recurring: { interval: "month" },
                    unit_amount: 3000,
                  },
                  quantity: 1,
                },
              ],
            },
            status: "trialing",
          },
          {
            created: oldCreated,
            customer: {
              email: "comped@gamma.example",
              id: "cus_comped",
              name: "Gamma Comped",
            },
            discounts: [{ coupon: { percent_off: 100 } }],
            id: "sub_comped",
            items: {
              data: [
                {
                  price: {
                    recurring: { interval: "month" },
                    unit_amount: 9900,
                  },
                  quantity: 1,
                },
              ],
            },
            status: "active",
          },
        ],
        has_more: true,
      };

      const secondPage = {
        data: [
          {
            created: oldCreated,
            customer: {
              email: "yearly@delta.example",
              id: "cus_yearly",
              name: "Delta Yearly",
            },
            id: "sub_yearly",
            items: {
              data: [
                {
                  price: {
                    recurring: { interval: "year" },
                    unit_amount: 12_000,
                  },
                  quantity: 1,
                },
              ],
            },
            status: "active",
          },
          {
            created: oldCreated,
            customer: {
              email: "internal@alpha.example",
              id: "cus_internal",
              metadata: { internal: "true" },
              name: "Internal Team",
            },
            id: "sub_internal",
            items: {
              data: [
                {
                  price: {
                    recurring: { interval: "month" },
                    unit_amount: 4000,
                  },
                  quantity: 1,
                },
              ],
            },
            status: "active",
          },
          {
            created: oldCreated,
            customer: {
              email: "churned@epsilon.example",
              id: "cus_canceled",
              name: "Epsilon Churned",
            },
            id: "sub_canceled",
            items: {
              data: [
                {
                  price: {
                    recurring: { interval: "month" },
                    unit_amount: 2000,
                  },
                  quantity: 1,
                },
              ],
            },
            status: "canceled",
          },
        ],
        has_more: false,
      };

      const invoices = {
        data: [
          {
            created: now - 2 * DAY_SECONDS,
            id: "in_open",
            status: "open",
          },
          {
            created: now - DAY_SECONDS,
            id: "in_paid_1",
            status: "paid",
            status_transitions: { paid_at: now - DAY_SECONDS },
          },
          {
            created: now - DAY_SECONDS,
            id: "in_paid_2",
            status: "paid",
            status_transitions: { paid_at: now - DAY_SECONDS },
          },
          {
            created: now,
            id: "in_paid_3",
            status: "paid",
            status_transitions: { paid_at: now },
          },
        ],
        has_more: false,
      };

      const page = yield* Ref.make(0);

      const client = HttpClient.make((request) => {
        if (request.url.includes("/v1/subscriptions")) {
          return Effect.gen(function* returnsSubscriptionPage() {
            const current = yield* Ref.get(page);

            yield* Ref.set(page, current + 1);

            const body = current === 0 ? firstPage : secondPage;

            return HttpClientResponse.fromWeb(request, Response.json(body));
          });
        }

        return Effect.succeed(
          HttpClientResponse.fromWeb(request, Response.json(invoices))
        );
      });

      const snapshot = yield* stripeLiveReader({
        apiKey: "stripe-test-key",
        stripeAccountId: "acct_custom",
      })
        .read({ date: DATE })
        .pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, client)));

      const customers = new Map<string, (typeof snapshot.customers)[number]>();

      for (const customer of snapshot.customers) {
        customers.set(customer.customerId, customer);
      }

      const active = customers.get("cus_active");
      const trial = customers.get("cus_trial");
      const comped = customers.get("cus_comped");
      const yearly = customers.get("cus_yearly");
      const internal = customers.get("cus_internal");
      const canceled = customers.get("cus_canceled");

      expect(snapshot.customers).toHaveLength(6);
      expect(active?.active).toBe(true);
      expect(active?.mrrCents).toBe(10_000);
      expect(active?.seats).toBe(2);
      expect(active?.stripeUrl).toBe(
        "https://dashboard.stripe.com/acct_custom/customers/cus_active"
      );
      expect(trial?.trial).toBe(true);
      expect(trial?.active).toBe(false);
      expect(comped?.comped).toBe(true);
      expect(comped?.internal).toBe(true);
      expect(yearly?.mrrCents).toBe(1000);
      expect(yearly?.seats).toBe(1);
      expect(internal?.internal).toBe(true);
      expect(canceled?.canceled).toBe(true);
      expect(snapshot.trialCount).toBe(1);
      expect(snapshot.convertedTrialCount).toBe(1);
      expect(snapshot.canceledCount).toBe(1);
      expect(snapshot.currentMrrPoints).toHaveLength(4);
      expect(snapshot.previousMrrPoints).toHaveLength(3);
      expect(
        snapshot.currentMrrPoints.some(
          (point) => point.customerId === "cus_active"
        )
      ).toBe(true);
      expect(
        snapshot.previousMrrPoints.some(
          (point) => point.customerId === "cus_active"
        )
      ).toBe(false);
      expect(snapshot.dailyPaidInvoices).toEqual([
        { count: 2, date: "2026-12-15" },
        { count: 1, date: "2026-12-16" },
      ]);
    })
);

it.effect("parses PostHog HogQL daily counts and funnel stages", () =>
  Effect.gen(function* readsPostHogLive() {
    const responses = [
      {
        columns: ["day", "count"],
        results: [
          ["2026-12-15", 4],
          ["2026-12-16", 2],
        ],
      },
      {
        columns: ["day", "count"],
        results: [
          ["2026-12-15", 3],
          ["2026-12-16", 1],
        ],
      },
      {
        columns: ["stage", "count", "previous_count"],
        results: [
          ["signup", 9, 5],
          ["activation", 6, 4],
          ["paid", 2, 1],
        ],
      },
    ];

    const call = yield* Ref.make(0);

    const client = HttpClient.make((request) =>
      Effect.gen(function* responds() {
        const index = yield* Ref.get(call);

        yield* Ref.set(call, index + 1);

        const body = responses[index] ?? responses[0];

        return HttpClientResponse.fromWeb(request, Response.json(body));
      })
    );

    const snapshot = yield* posthogLiveReader({
      apiKey: "posthog-test-key",
    })
      .read({ date: DATE })
      .pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, client)));

    expect(snapshot.dailySignups).toEqual([
      { count: 4, date: "2026-12-15" },
      { count: 2, date: "2026-12-16" },
    ]);
    expect(snapshot.dailyActivations).toEqual([
      { count: 3, date: "2026-12-15" },
      { count: 1, date: "2026-12-16" },
    ]);
    expect(snapshot.funnel).toEqual([
      { count: 9, key: "signup", label: "Signed up", previousCount: 5 },
      { count: 6, key: "activation", label: "Activated", previousCount: 4 },
      { count: 2, key: "paid", label: "Paid", previousCount: 1 },
    ]);
  })
);

it.effect("publishes daily rollups with publisher headers", () =>
  Effect.gen(function* publishesDailyRollup() {
    const requests = yield* Ref.make<readonly RecordedRequest[]>([]);

    const client = HttpClient.make((request) =>
      Effect.gen(function* records() {
        yield* Ref.update(requests, (current) => [
          ...current,
          {
            authorization: request.headers.authorization,
            clientId: request.headers["cf-access-client-id"],
            clientSecret: request.headers["cf-access-client-secret"],
            contentType: request.headers["content-type"],
            method: request.method,
            url: request.url,
          },
        ]);

        return HttpClientResponse.fromWeb(request, Response.json({ ok: true }));
      })
    );

    yield* publishDailyRollup({
      cfAccessClientId: "cf-client-id",
      cfAccessClientSecret: "cf-client-secret",
      payload: publisherPayload,
      publisherClientId: "publisher-client-id",
      publisherToken: "publisher-test-token",
      targetUrl: "https://analytics.test///",
    }).pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, client)));

    const recorded = yield* Ref.get(requests);

    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      authorization: "Bearer publisher-test-token",
      clientId: "cf-client-id",
      clientSecret: "cf-client-secret",
      contentType: "application/json",
      method: "POST",
      url: "https://analytics.test/api/rollup/daily",
    });
  })
);

it.effect("fails the daily rollup publisher on 401 and 500 responses", () =>
  Effect.gen(function* failsDailyRollupPublish() {
    for (const status of [401, 500]) {
      const client = HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(request, new Response(null, { status }))
        )
      );

      const error = yield* Effect.flip(
        publishDailyRollup({
          payload: publisherPayload,
          publisherToken: "publisher-test-token",
          targetUrl: "https://analytics.test",
        }).pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, client)))
      );

      expect(error).toBeInstanceOf(CollectorSourceError);
      expect(error._tag).toBe("CollectorSourceError");
      expect(error.source).toBe("rollup");
      expect(error.detail).toContain(`HTTP ${status}`);
    }
  })
);
