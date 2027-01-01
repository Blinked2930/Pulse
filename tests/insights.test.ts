import { describe, expect, it } from 'vitest';
import {
  aggregate,
  aggregateByCategory,
  aggregatePaidWith,
  cashFlow,
  DEFAULT_FILTERS,
  filterExpenses,
  getMonthOptions,
  monthKey,
  spendAgainstBudget,
} from '../src/utils/insights';
import { computeBudgetStats } from '../src/utils/budget';
import { cycle, expense } from './helpers';

const groceries = expense({ amount: 3000 });
const dinner = expense({ amount: 1000, category: 'Eating Out', paidWith: 'Cash' });
const repayment = expense({ amount: 9000, debtRelated: true });
const april = expense({ amount: 500, timestamp: '2026-04-02T12:00:00Z' });
const all = [groceries, dinner, repayment, april];

describe('insights', () => {
  it('leaves loans and repayments out of spending', () => {
    expect(aggregate(all)).toEqual({ total: 4500, count: 3, average: 1500 });
    expect(aggregate([])).toEqual({ total: 0, count: 0, average: 0 });
  });

  it('filters by month, category and payment', () => {
    const pick = (f: object) => filterExpenses(all, { ...DEFAULT_FILTERS, ...f });
    expect(pick({})).toEqual([groceries, dinner, april]);
    expect(pick({ month: '2026-03' })).toEqual([groceries, dinner]);
    expect(pick({ category: 'Eating Out' })).toEqual([dinner]);
    expect(pick({ paidWith: 'Cash' })).toEqual([dinner]);
  });

  it('puts a late-night purchase in the local month', () => {
    // 22:30 UTC on 31 March is 00:30 on 1 April in Tirana.
    expect(monthKey('2026-03-31T22:30:00Z')).toBe('2026-04');
    expect(getMonthOptions(all)).toEqual(['2026-04', '2026-03']);
  });

  it('splits spending by category and payment', () => {
    expect(aggregateByCategory([groceries, dinner])).toEqual([
      { category: 'Groceries', total: 3000, count: 1, percent: 75 },
      { category: 'Eating Out', total: 1000, count: 1, percent: 25 },
    ]);
    expect(aggregatePaidWith([groceries, dinner])).toEqual({
      cash: 1000,
      card: 3000,
      cashPct: 25,
      cardPct: 75,
    });
  });

  it('tracks money in and out with friends', () => {
    const lent = expense({ amount: 2000, debtRelated: true, isDebtOrigin: true });
    const repaid = expense({ amount: -500, debtRelated: true });
    const split = expense({ amount: 1000, debtId: 'd', budgetAmountALL: 400 });
    expect(cashFlow([lent, repaid, split, groceries])).toEqual({
      inALL: 500,
      outALL: 2600,
      netALL: -2100,
    });
  });

  it('agrees with the Budget tab', () => {
    const list = [
      groceries,
      dinner,
      repayment,
      expense({ category: 'Travel' }),
      expense({ isBigExpense: true }),
      expense({ walletNeutral: true, isForgiveness: true, amount: 700 }),
    ];
    const budget = computeBudgetStats(cycle(), list, [], [], undefined, new Date('2026-03-11T11:00:00Z'));
    expect(spendAgainstBudget(list)).toBe(4700);
    expect(budget.consumed).toBe(4700);
  });
});
