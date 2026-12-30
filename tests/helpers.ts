import type { BudgetCycle, DebtRecord, ExpenseRecord } from '../src/types';

let nextId = 0;

/** A 1,000 L card purchase on 5 March, with anything you pass on top. */
export function expense(over: Partial<ExpenseRecord> = {}): ExpenseRecord {
  const amount = over.amount ?? 1000;
  return {
    id: `e${++nextId}`,
    amount,
    currency: 'ALL',
    amountInALL: amount,
    category: 'Groceries',
    paidWith: 'Card',
    timestamp: '2026-03-05T12:00:00Z',
    isSynced: true,
    ...over,
  };
}

export function debt(over: Partial<DebtRecord> = {}): DebtRecord {
  const amountALL = over.amountALL ?? 1000;
  return {
    id: `d${++nextId}`,
    counterparty: 'Ana',
    counterpartyKey: 'ana',
    direction: 'OwedToMe',
    amountALL,
    remainingALL: amountALL,
    status: 'open',
    createdAt: '2026-03-05T12:00:00Z',
    isSynced: true,
    ...over,
  };
}

/** 30 days, 1 to 31 March, starting with 75,000 L: 70,000 in the bank and 5,000 cash. */
export function cycle(over: Partial<BudgetCycle> = {}): BudgetCycle {
  return {
    id: 'cycle',
    startDate: '2026-03-01',
    targetEndDate: '2026-03-31',
    stipendAmountALL: 60000,
    startingRaiffeisenBalanceALL: 10000,
    startingCashALL: 5000,
    bufferPoolALL: 0,
    travelStashALL: 0,
    ...over,
  };
}
