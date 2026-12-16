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

const resolveMrrInputs = (input: MrrMovementInput) => ({
  convertedTrialCount:
    input.convertedTrialCount ??
    input.trialConversions ??
    input.convertedTrials ??
    0,
  currentCustomers: input.currentCustomers ?? input.current ?? [],
  previousCustomers: input.previousCustomers ?? input.previous ?? [],
  trialCount: input.trialCount ?? 0,
});

const sumMrrCents = (aggregates: Iterable<CustomerMrrAggregate>) => {
  let total = 0;

  for (const point of aggregates) {
    total += point.mrrCents;
  }

  return total;
};

const countSeatsAndPayers = (aggregates: Iterable<CustomerMrrAggregate>) => {
  let paidSeats = 0;
  let payingCustomers = 0;

  for (const point of aggregates) {
    paidSeats += point.seats;

    if (point.mrrCents > 0) {
      payingCustomers += 1;
    }
  }

  return { paidSeats, payingCustomers };
};

const computeMrrWaterfall = (
  previousById: ReadonlyMap<string, CustomerMrrAggregate>,
  currentById: ReadonlyMap<string, CustomerMrrAggregate>
) => {
  const waterfall = {
    churnedMrrCents: 0,
    contractionMrrCents: 0,
    expansionMrrCents: 0,
    newMrrCents: 0,
  };

  const customerIds = new Set([...previousById.keys(), ...currentById.keys()]);

  for (const customerId of customerIds) {
    const previous = previousById.get(customerId);
    const current = currentById.get(customerId);

    if (previous === undefined && current !== undefined) {
      waterfall.newMrrCents += current.mrrCents;
    }

    if (previous !== undefined && current === undefined) {
      waterfall.churnedMrrCents += previous.mrrCents;
    }

    if (previous !== undefined && current !== undefined) {
      const delta = current.mrrCents - previous.mrrCents;

      if (delta > 0) {
        waterfall.expansionMrrCents += delta;
      }

      if (delta < 0) {
        waterfall.contractionMrrCents += -delta;
      }
    }
  }

  return waterfall;
};

export const computeMrrMovement = (input: MrrMovementInput) => {
  const {
    convertedTrialCount,
    currentCustomers,
    previousCustomers,
    trialCount,
  } = resolveMrrInputs(input);

  const previousById = activeAggregates(previousCustomers);
  const currentById = activeAggregates(currentCustomers);

  const {
    churnedMrrCents,
    contractionMrrCents,
    expansionMrrCents,
    newMrrCents,
  } = computeMrrWaterfall(previousById, currentById);

  const startingMrrCents = sumMrrCents(previousById.values());

  const { paidSeats, payingCustomers } = countSeatsAndPayers(
    currentById.values()
  );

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
