import { Schema } from "effect";

export const CustomerMrrPoint = Schema.Struct({
  active: Schema.Boolean,
  customerId: Schema.String,
  mrrCents: Schema.Number,
  seats: Schema.Number,
});

export const CustomerMrrPointSchema = CustomerMrrPoint;

export type CustomerMrrPointType = typeof CustomerMrrPoint.Type;

export const MrrMovementSnapshot = Schema.Struct({
  churnedMrrCents: Schema.Number,
  contractionMrrCents: Schema.Number,
  date: Schema.String,
  endingMrrCents: Schema.Number,
  expansionMrrCents: Schema.Number,
  newMrrCents: Schema.Number,
  nrrRatio: Schema.NullOr(Schema.Number),
  paidSeats: Schema.Number,
  payingCustomers: Schema.Number,
  startingMrrCents: Schema.Number,
  trialConversionRate: Schema.NullOr(Schema.Number),
  trialCount: Schema.Number,
});

export const MrrMovementSnapshotSchema = MrrMovementSnapshot;

export type MrrMovementSnapshotType = typeof MrrMovementSnapshot.Type;

export interface MrrMovementInput {
  readonly convertedTrialCount?: number;
  readonly convertedTrials?: number;
  readonly current?: readonly CustomerMrrPointType[];
  readonly currentCustomers?: readonly CustomerMrrPointType[];
  readonly date: string;
  readonly previous?: readonly CustomerMrrPointType[];
  readonly previousCustomers?: readonly CustomerMrrPointType[];
  readonly trialConversions?: number;
  readonly trialCount?: number;
}

interface CustomerMrrAggregate {
  readonly customerId: string;
  mrrCents: number;
  seats: number;
}

const activeAggregates = (points: readonly CustomerMrrPointType[]) => {
  const aggregates = new Map<string, CustomerMrrAggregate>();

  for (const point of points) {
    if (!point.active) {
      continue;
    }

    const existing = aggregates.get(point.customerId);

    if (existing === undefined) {
      aggregates.set(point.customerId, {
        customerId: point.customerId,
        mrrCents: point.mrrCents,
        seats: point.seats,
      });
    } else {
      existing.mrrCents += point.mrrCents;
      existing.seats += point.seats;
    }
  }

  return aggregates;
};

export const computeNrrRatio = (
  startingMrrCents: number,
  expansionMrrCents: number,
  contractionMrrCents: number,
  churnedMrrCents: number
) => {
  if (startingMrrCents <= 0) {
    return null;
  }

  const retainedMrrCents =
    startingMrrCents +
    expansionMrrCents -
    contractionMrrCents -
    churnedMrrCents;

  return retainedMrrCents / startingMrrCents;
};

export const computeMrrMovement = (input: MrrMovementInput) => {
  const previousCustomers =
    input.previousCustomers ?? input.previous ?? [];

  const currentCustomers = input.currentCustomers ?? input.current ?? [];

  const trialCount = input.trialCount ?? 0;

  const convertedTrialCount =
    input.convertedTrialCount ??
    input.trialConversions ??
    input.convertedTrials ??
    0;

  const previousById = activeAggregates(previousCustomers);
  const currentById = activeAggregates(currentCustomers);
  const customerIds = new Set<string>();

  for (const customerId of previousById.keys()) {
    customerIds.add(customerId);
  }

  for (const customerId of currentById.keys()) {
    customerIds.add(customerId);
  }

  let startingMrrCents = 0;
  let newMrrCents = 0;
  let expansionMrrCents = 0;
  let contractionMrrCents = 0;
  let churnedMrrCents = 0;
  let paidSeats = 0;
  let payingCustomers = 0;

  for (const point of previousById.values()) {
    startingMrrCents += point.mrrCents;
  }

  for (const point of currentById.values()) {
    paidSeats += point.seats;

    if (point.mrrCents > 0) {
      payingCustomers += 1;
    }
  }

  for (const customerId of customerIds) {
    const previous = previousById.get(customerId);
    const current = currentById.get(customerId);

    if (previous === undefined && current !== undefined) {
      newMrrCents += current.mrrCents;
    }

    if (previous !== undefined && current === undefined) {
      churnedMrrCents += previous.mrrCents;
    }

    if (previous !== undefined && current !== undefined) {
      const delta = current.mrrCents - previous.mrrCents;

      if (delta > 0) {
        expansionMrrCents += delta;
      }

      if (delta < 0) {
        contractionMrrCents += -delta;
      }
    }
  }

  const endingMrrCents =
    startingMrrCents +
    newMrrCents +
    expansionMrrCents -
    contractionMrrCents -
    churnedMrrCents;

  const nrrRatio = computeNrrRatio(
    startingMrrCents,
    expansionMrrCents,
    contractionMrrCents,
    churnedMrrCents
  );

  const trialConversionRate =
    trialCount > 0 ? convertedTrialCount / trialCount : null;

  return {
    churnedMrrCents,
    contractionMrrCents,
    date: input.date,
    endingMrrCents,
    expansionMrrCents,
    newMrrCents,
    nrrRatio,
    paidSeats,
    payingCustomers,
    startingMrrCents,
    trialConversionRate,
    trialCount,
  };
};
