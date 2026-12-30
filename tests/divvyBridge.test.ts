import { describe, expect, it } from 'vitest';
import {
  type BridgeGroupDetails,
  buildCycleRollup,
  findSelfMember,
} from '../src/utils/divvyBridge';
import { DEFAULT_EXCHANGE_RATES } from '../src/types';

type Expense = BridgeGroupDetails['expenses'][number];
type Settlement = BridgeGroupDetails['settlements'][number];

const START = Date.parse('2026-03-01T00:00:00Z');
const WHEN = Date.parse('2026-03-05T12:00:00Z');

/** Dinner for 3,000 L paid by me and split 1,000 / 2,000 with Ana. */
const dinner = (over: Partial<Expense> = {}): Expense => ({
  _id: 'x1',
  title: 'Dinner',
  category: 'Eating Out',
  currency: 'ALL',
  amount: 3000,
  amountInALL: 3000,
  paidByMemberId: 'me',
  splitType: 'exact',
  splits: [
    { memberId: 'me', amountALL: 1000 },
    { memberId: 'ana', amountALL: 2000 },
  ],
  paidWith: 'Card',
  timestamp: WHEN,
  ...over,
});

const settlement = (over: Partial<Settlement> = {}): Settlement => ({
  _id: 's1',
  fromMemberId: 'ana',
  toMemberId: 'me',
  amountALL: 2000,
  currency: 'ALL',
  paidWith: 'Cash',
  timestamp: WHEN,
  ...over,
});

const rollup = (
  expenses: Expense[],
  settlements: Settlement[] = [],
  over: Partial<Parameters<typeof buildCycleRollup>[0]> = {}
) =>
  buildCycleRollup({
    groupDetailsList: [
      {
        group: { _id: 'g', name: 'Flat', currency: 'ALL' },
        members: [
          { _id: 'me', name: 'Me', userId: 'user_me' },
          { _id: 'ana', name: 'Ana', userId: 'user_ana' },
        ],
        expenses,
        settlements,
      },
    ],
    cycleStartMs: START,
    clerkUserId: 'user_me',
    displayNames: [],
    rates: DEFAULT_EXCHANGE_RATES,
    ...over,
  });

describe('bringing Divvy into the budget', () => {
  it('takes the full bill off the wallet but only your share off the budget', () => {
    const r = rollup([dinner()]);
    expect(r).toMatchObject({
      walletCardDeltaALL: -3000,
      walletCashDeltaALL: 0,
      totalMyRegularBudgetShareALL: 1000,
    });
    expect(r.virtualExpenses).toMatchObject([
      { id: 'divvy_x1', amountInALL: 1000, walletNeutral: true, itemName: 'Dinner (Flat)' },
    ]);
  });

  it('leaves the wallet alone when someone else paid', () => {
    const r = rollup([dinner({ paidByMemberId: 'ana' })]);
    expect(r).toMatchObject({ walletDeltaALL: 0, totalMyConsumptionALL: 1000, totalYourSharesALL: 1000 });
  });

  it('takes only your part when two people paid', () => {
    const payers = [
      { memberId: 'me', amountALL: 500 },
      { memberId: 'ana', amountALL: 2500 },
    ];
    expect(rollup([dinner({ payers })]).walletCardDeltaALL).toBe(-500);
  });

  it('skips older expenses, and ones the payer kept out of Pulse', () => {
    expect(rollup([dinner({ timestamp: START - 1 })]).virtualExpenses).toEqual([]);
    expect(rollup([dinner({ syncToPulse: false })])).toMatchObject({ walletDeltaALL: 0, virtualExpenses: [] });
    // Ana leaving it out of her Pulse doesn't hide your share from yours.
    const hers = rollup([dinner({ syncToPulse: false, paidByMemberId: 'ana' })]);
    expect(hers.totalMyConsumptionALL).toBe(1000);
  });

  it('uses your own stash choice, never the other payer\'s', () => {
    expect(rollup([dinner({ fundingBucket: 'travel' })]).totalMyTravelShareALL).toBe(1000);
    const hers = rollup([dinner({ fundingBucket: 'travel', paidByMemberId: 'ana' })]);
    expect(hers).toMatchObject({ totalMyTravelShareALL: 0, totalMyRegularBudgetShareALL: 1000 });
  });

  it('moves settlements in and out of the right wallet', () => {
    expect(rollup([], [settlement()])).toMatchObject({ walletCashDeltaALL: 2000, walletCardDeltaALL: 0 });
    const out = settlement({ fromMemberId: 'me', toMemberId: 'ana', paidWith: 'Card', fundingBucket: 'savings' });
    const r = rollup([], [out]);
    expect(r.walletCardDeltaALL).toBe(-2000);
    expect(r.settlementBucketSpendALL.savings).toBe(2000);
  });

  it('is back to just your share once everyone has settled', () => {
    expect(rollup([dinner()], [settlement()]).walletDeltaALL).toBe(-1000);
  });

  it('repairs old foreign amounts that were never converted to lek', () => {
    const old = dinner({
      currency: 'EUR',
      amount: 30,
      amountInALL: 30,
      splits: [
        { memberId: 'me', amountALL: 10 },
        { memberId: 'ana', amountALL: 20 },
      ],
    });
    expect(rollup([old])).toMatchObject({ walletDeltaALL: -3000, totalMyConsumptionALL: 1000 });
  });

  it('charges another account in its own currency', () => {
    const account = { id: 'rev', name: 'Revolut', currency: 'EUR', nativeBalance: 100 };
    const paid = dinner({ customAccountId: 'rev' });
    const r = rollup([paid], [], { customAccounts: [account] });
    expect(r).toMatchObject({ customAccountOutflows: { rev: 30 }, walletDeltaALL: 0 });

    // A balance you typed in afterwards already includes it.
    const updated = { ...account, lastUpdated: '2026-03-06T12:00:00Z' };
    expect(rollup([paid], [], { customAccounts: [updated] }).customAccountOutflows).toEqual({});
  });
});

it('finds you by account first, then by name', () => {
  const members = [{ _id: 'a', name: 'Ana' }, { _id: 'b', name: 'Me', userId: 'u1' }];
  expect(findSelfMember(members, 'u1', ['Ana'])?._id).toBe('b');
  expect(findSelfMember(members, 'u2', [' ANA '])?._id).toBe('a');
});
