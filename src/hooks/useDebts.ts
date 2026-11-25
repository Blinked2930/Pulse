// src/hooks/useDebts.ts
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { DebtRecord } from '../types';

function isDivvySyncedDebt(d: DebtRecord): boolean {
  const rec = d as DebtRecord & { divvyExpenseId?: string; divvyGroupId?: string };
  return Boolean(rec.divvyExpenseId || rec.divvyGroupId);
}

function deduplicateDebts(list: DebtRecord[]): DebtRecord[] {
  const seenKeys = new Set<string>();
  const result: DebtRecord[] = [];

  for (const d of list) {
    const rec = d as DebtRecord & { divvyExpenseId?: string };
    const dedupeKey = rec.divvyExpenseId
      ? `divvy:${rec.divvyExpenseId}`
      : d.sourceExpenseId
        ? `src:${d.sourceExpenseId}`
        : `id:${d.id}`;

    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    result.push(d);
  }

  return result;
}

export function useDebts() {
  const debts = useLiveQuery(
    () => db.debts.filter((d) => !d.deleted).reverse().sortBy('createdAt'),
    []
  );

  const openDebts = useLiveQuery(
    () => db.debts.filter((d) => !d.deleted && d.status === 'open').toArray(),
    []
  );

  const resolvedDebts = useLiveQuery(
    () => db.debts.filter((d) => !d.deleted && d.status === 'resolved').reverse().sortBy('resolvedAt'),
    []
  );

  const allDebtsList = deduplicateDebts((debts ?? []) as DebtRecord[]);
  const openDebtsList = deduplicateDebts((openDebts ?? []) as DebtRecord[]);
  const resolvedDebtsList = deduplicateDebts((resolvedDebts ?? []) as DebtRecord[]);

  let totalOwedToMe = 0;
  let totalIOwe = 0;

  for (const d of openDebtsList) {
    // Skip Divvy-linked debt records so they aren't double-counted alongside Divvy group balances
    if (isDivvySyncedDebt(d)) continue;

    if (d.direction === 'OwedToMe') {
      totalOwedToMe += d.remainingALL;
    } else {
      totalIOwe += d.remainingALL;
    }
  }

  const netBalance = totalOwedToMe - totalIOwe;

  return {
    debts: allDebtsList,
    openDebts: openDebtsList,
    resolvedDebts: resolvedDebtsList,
    totalOwedToMe,
    totalIOwe,
    netBalance,
  };
}