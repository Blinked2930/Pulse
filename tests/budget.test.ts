import { describe, expect, it } from 'vitest';
import {
  budgetImpactOf,
  classifyExpense,
  computeBudgetStats,
  daysBetween,
  parseLocalDate,
  snapshotFromGroups,
  toDateInputValue,
} from '../src/utils/budget';
import type { ExpenseRecord } from '../src/types';
import { cycle, debt, expense } from './helpers';

const NOW = new Date('2026-03-11T11:00:00Z');
const TODAY = '2026-03-11T09:00:00Z';

const stats = (
  expenses: ExpenseRecord[] = [],
  { over = {}, debts = [], transfers = [], divvy, now = NOW }: {
    over?: Parameters<typeof cycle>[0];
    debts?: Parameters<typeof computeBudgetStats>[3];
    transfers?: Parameters<typeof computeBudgetStats>[2];
    divvy?: Parameters<typeof computeBudgetStats>[4];
    now?: Date;
  } = {}
) => computeBudgetStats(cycle(over), expenses, transfers, debts, divvy, now);

describe('dates', () => {
  it('reads and writes dates without shifting a day', () => {
    expect(toDateInputValue(parseLocalDate('2026-01-31'))).toBe('2026-01-31');
  });

  it('counts days across the clock change', () => {
    expect(daysBetween(parseLocalDate('2026-03-28'), parseLocalDate('2026-03-30'))).toBe(2);
    expect(daysBetween(parseLocalDate('2026-10-24'), parseLocalDate('2026-10-26'))).toBe(2);
  });
});

describe('sorting entries into pots', () => {
  it.each([
    ['ordinary spending', {}, 'regular'],
    ['balance reconciliation', { itemName: ' Balance Reconciliation ' }, 'reconciliation'],
    ['a loan', { isDebtOrigin: true, debtRelated: true }, 'debtOrigin'],
    ['a repayment', { debtRelated: true }, 'debtSettlement'],
    ['an offset', { walletNeutral: true, itemName: 'Offset from Ana' }, 'debtSettlement'],
    ['a written-off debt', { walletNeutral: true, isForgiveness: true }, 'forgiveness'],
    ['a travel category', { category: 'Travel' }, 'travel'],
    ['groceries paid from savings', { fundingBucket: 'savings' }, 'savings'],
    ['a stash over a big expense', { fundingBucket: 'sharing', isBigExpense: true }, 'sharing'],
    ['a big expense', { isBigExpense: true }, 'big'],
    ['something a friend paid for', { walletNeutral: true }, 'noWalletSpending'],
  ] as [string, Partial<ExpenseRecord>, string][])('%s', (_name, over, bucket) => {
    expect(classifyExpense(expense(over))).toBe(bucket);
  });

  it('counts only your share of a split purchase', () => {
    expect(budgetImpactOf(expense({ amount: 1000, budgetAmountALL: 400 }))).toBe(400);
  });

  it('counts old stash purchases that were saved with 0', () => {
    expect(budgetImpactOf(expense({ budgetAmountALL: 0, category: 'Travel' }))).toBe(1000);
    expect(budgetImpactOf(expense({ budgetAmountALL: 0 }))).toBe(0);
  });
});

describe('the budget', () => {
  it('starts from bank, stipend and cash', () => {
    expect(stats()).toMatchObject({
      walletTotal: 75000,
      freeToSpend: 75000,
      totalDays: 30,
      dayNumber: 11,
      daysLeft: 20,
      dailyAllowance: 2500,
      leftToday: 2500,
    });
  });

  it('takes spending off the right wallet and the daily allowance', () => {
    const s = stats([
      expense({ amount: 3000 }),
      expense({ amount: 1000, paidWith: 'Cash', timestamp: TODAY }),
    ]);
    expect(s).toMatchObject({
      estimatedBankBalance: 67000,
      estimatedCashBalance: 4000,
      consumed: 4000,
      consumedToday: 1000,
      freeToSpend: 71000,
      cycleBudget: 75000,
      leftToday: 1500,
      bufferPool: 22000,
    });
  });

  it('lowers the daily allowance after overspending', () => {
    // 75,000 - 55,000 leaves 20,000 for 20 days.
    expect(stats([expense({ amount: 55000 })]).dailyAllowance).toBe(1000);
  });

  it('ignores deleted entries and anything before the cycle', () => {
    const s = stats([
      expense({ deleted: true }),
      expense({ timestamp: '2026-02-28T12:00:00Z' }),
    ]);
    expect(s).toMatchObject({ walletTotal: 75000, consumed: 0 });
  });

  it('holds stashes back and spends them without touching the daily budget', () => {
    const over = { travelStashALL: 10000, savingsALL: 5000 };
    expect(stats([], { over })).toMatchObject({ walletTotal: 75000, freeToSpend: 60000 });

    const s = stats([expense({ amount: 4000, category: 'Travel' })], { over });
    expect(s).toMatchObject({
      walletTotal: 71000,
      dreamsBalance: 6000,
      savingsBalance: 5000,
      freeToSpend: 60000,
      consumed: 0,
    });
  });

  it('reserves planned big expenses until they are paid', () => {
    const over = { plannedBigExpensesALL: 20000 };
    expect(stats([], { over }).freeToSpend).toBe(55000);
    const paid = stats([expense({ amount: 20000, isBigExpense: true })], { over });
    expect(paid).toMatchObject({ freeToSpend: 55000, unpaidBig: 0, consumed: 0 });
  });

  it('moves money between bank and cash without changing the total', () => {
    const move = { id: 't', amountALL: 2000, timestamp: '2026-03-05T12:00:00Z', isSynced: true };
    expect(stats([], { transfers: [{ ...move, direction: 'BankToCash' }] })).toMatchObject({
      estimatedBankBalance: 68000,
      estimatedCashBalance: 7000,
      walletTotal: 75000,
    });
    expect(stats([], { transfers: [{ ...move, direction: 'CashToBank' }] })).toMatchObject({
      estimatedBankBalance: 72000,
      estimatedCashBalance: 3000,
      walletTotal: 75000,
    });
  });

  it('holds back what you owe, but not what you are owed', () => {
    const s = stats([], {
      debts: [
        debt({ direction: 'iOwe', amountALL: 3000 }),
        debt({ direction: 'OwedToMe', amountALL: 1000 }),
        debt({ direction: 'iOwe', amountALL: 9000, status: 'resolved' }),
        debt({ direction: 'iOwe', amountALL: 9000, deleted: true }),
      ],
    });
    expect(s).toMatchObject({
      payablesALL: 3000,
      receivablesALL: 1000,
      freeToSpend: 72000,
      netWorthALL: 73000,
    });
  });

  it('keeps net worth the same when you lend money', () => {
    const loan = expense({ amount: 5000, debtRelated: true, isDebtOrigin: true });
    const s = stats([loan], { debts: [debt({ amountALL: 5000 })] });
    expect(s).toMatchObject({ walletTotal: 70000, consumed: 0, netWorthALL: 75000 });
  });

  it('adds other accounts, less what Divvy took from them', () => {
    const s = stats([], {
      over: { customAccounts: [{ id: 'rev', name: 'Revolut', currency: 'ALL', nativeBalance: 5000 }] },
      divvy: { receivablesALL: 0, payablesALL: 0, customAccountOutflows: { rev: 1500 } },
    });
    expect(s).toMatchObject({ auxAccountsTotal: 3500, walletTotal: 78500 });
  });

  it('does not count a Divvy expense twice when it is also logged in Pulse', () => {
    const own = expense({ id: 'x1', amount: 1000 });
    const copy = expense({ id: 'divvy_x1', amount: 1000, walletNeutral: true });
    const other = expense({ id: 'divvy_x2', amount: 300, walletNeutral: true });
    const s = stats([own], {
      divvy: { receivablesALL: 0, payablesALL: 0, virtualExpenses: [copy, other] },
    });
    expect(s).toMatchObject({ consumed: 1300, walletTotal: 74000 });
  });

  it('still gives a sensible allowance on and after payday', () => {
    const s = stats([], { now: new Date('2026-04-02T10:00:00Z') });
    expect(s).toMatchObject({ isPaydayReached: true, daysLeft: -2, dayNumber: 30, dailyAllowance: 2500 });
  });
});

it('adds up Divvy group balances by direction', () => {
  const groups = [{ myNetBalanceALL: 500 }, { myNetBalanceALL: -200 }, { myNetBalanceALL: 100 }, {}];
  expect(snapshotFromGroups(groups)).toEqual({ receivablesALL: 600, payablesALL: 200 });
});
