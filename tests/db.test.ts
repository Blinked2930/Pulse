import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDebt,
  addExpense,
  applyRemoteExpenses,
  db,
  deleteDebt,
  deleteDebtEntry,
  deleteExpense,
  getExpenses,
  getUnsyncedExpenses,
  markSyncedIfUnchanged,
  savePurchaseEdit,
  settleDebtCash,
  settleDebtOffset,
  updateDebt,
  updateExpense,
  writeOffDebt,
} from '../src/db';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

const buy = (amount = 1000) =>
  addExpense({ amount, currency: 'ALL', category: 'Groceries', paidWith: 'Card' });
const lend = (amountALL = 1000) =>
  addDebt({ counterparty: ' Ana ', direction: 'OwedToMe', amountALL, moveWalletWith: 'Cash' });
const debtNow = async (id: string) => (await db.debts.get(id))!;
const latest = async (find: (name: string) => boolean) =>
  (await getExpenses()).find((e) => find(e.itemName ?? ''))!;

describe('expenses', () => {
  it('converts, saves and marks a new expense for syncing', async () => {
    await addExpense({ amount: 5, currency: 'EUR', category: 'Groceries' });
    expect(await getUnsyncedExpenses()).toMatchObject([{ amountInALL: 500, isSynced: false }]);
  });

  it('re-converts when the amount changes, but not when only the name does', async () => {
    const e = await addExpense({ amount: 5, currency: 'EUR', amountInALL: 520, category: 'Groceries' });
    await updateExpense(e.id, { itemName: 'Milk' });
    expect((await db.expenses.get(e.id))!.amountInALL).toBe(520);
    await updateExpense(e.id, { amount: 6 });
    expect((await db.expenses.get(e.id))!.amountInALL).toBe(600);
  });

  it('hides a deleted expense but keeps it to sync the deletion', async () => {
    const e = await buy();
    await deleteExpense(e.id);
    expect(await getExpenses()).toEqual([]);
    expect(await getUnsyncedExpenses()).toMatchObject([{ id: e.id, deleted: true }]);
  });
});

describe('debts', () => {
  it('moves the wallet when you lend or borrow', async () => {
    const lent = await lend();
    expect(lent).toMatchObject({ counterparty: 'Ana', counterpartyKey: 'ana', remainingALL: 1000 });
    await addDebt({ counterparty: 'Ben', direction: 'iOwe', amountALL: 700, moveWalletWith: 'Card' });
    const moves = (await getExpenses()).map((e) => [e.itemName, e.amountInALL]);
    expect(moves).toEqual(expect.arrayContaining([['Lent to Ana', 1000], ['Borrowed from Ben', -700]]));
  });

  it('takes repayments off, never more than is left', async () => {
    const d = await lend();
    await settleDebtCash(d.id, 400, 'Cash');
    expect(await debtNow(d.id)).toMatchObject({ remainingALL: 600, status: 'open' });
    await settleDebtCash(d.id, 9999, 'Cash');
    expect(await debtNow(d.id)).toMatchObject({ remainingALL: 0, status: 'resolved' });
    const back = (await getExpenses()).filter((e) => e.itemName === 'Repaid by Ana');
    expect(back.reduce((s, e) => s + e.amountInALL, 0)).toBe(-1000);
  });

  it('puts the amount back when a repayment is deleted', async () => {
    const d = await lend();
    await settleDebtCash(d.id, 1000, 'Cash');
    await deleteDebtEntry((await latest((n) => n.startsWith('Repaid'))).id);
    expect(await debtNow(d.id)).toMatchObject({ remainingALL: 1000, status: 'open' });
  });

  it.each(['OwedToMe', 'iOwe'] as const)('undoes offsets both ways (%s)', async (direction) => {
    const d = await addDebt({ counterparty: 'Ana', direction, amountALL: 1000 });
    const down = direction === 'OwedToMe' ? 'iOweMore' : 'theyOweMore';
    const up = direction === 'OwedToMe' ? 'theyOweMore' : 'iOweMore';
    for (const [way, remaining] of [[down, 700], [up, 1300]] as const) {
      await settleDebtOffset(d.id, 300, way);
      expect((await debtNow(d.id)).remainingALL).toBe(remaining);
      await deleteDebtEntry((await latest((n) => n.startsWith('Offset'))).id);
      expect((await debtNow(d.id)).remainingALL).toBe(1000);
    }
  });

  it.each(['OwedToMe', 'iOwe'] as const)('writes a debt off and can undo it (%s)', async (direction) => {
    const d = await addDebt({ counterparty: 'Ana', direction, amountALL: 1000 });
    await writeOffDebt(d.id);
    expect(await debtNow(d.id)).toMatchObject({ remainingALL: 0, status: 'resolved' });
    const entry = await latest((n) => n.startsWith('Forgiven'));
    expect(entry).toMatchObject({ walletNeutral: true, isForgiveness: true });
    await deleteDebtEntry(entry.id);
    expect(await debtNow(d.id)).toMatchObject({ remainingALL: 1000, status: 'open' });
  });

  it('keeps what was already repaid when the total is corrected', async () => {
    const d = await lend();
    await settleDebtCash(d.id, 400, 'Cash');
    await updateDebt(d.id, { amountALL: 1500 });
    expect(await debtNow(d.id)).toMatchObject({ amountALL: 1500, remainingALL: 1100 });
    expect((await latest((n) => n.startsWith('Lent'))).amountInALL).toBe(1500);
    expect((await latest((n) => n.startsWith('Repaid'))).amountInALL).toBe(-400);
  });

  it('deletes everything linked to a deleted debt, and nothing else', async () => {
    const d = await lend();
    await settleDebtCash(d.id, 400, 'Cash');
    const other = await buy();
    await deleteDebt(d.id);
    expect((await getExpenses()).map((e) => e.id)).toEqual([other.id]);
  });
});

describe('editing a split purchase', () => {
  const split = { counterparty: 'Ana', direction: 'OwedToMe' as const, amountALL: 400 };

  it('creates, updates and removes the debt with it', async () => {
    const e = await buy();
    await savePurchaseEdit(e.id, { budgetAmountALL: 600 }, split);
    const [d] = await db.debts.toArray();
    expect(d).toMatchObject({ remainingALL: 400, sourceExpenseId: e.id });

    await savePurchaseEdit(e.id, {}, { ...split, amountALL: 500 });
    expect((await debtNow(d.id)).remainingALL).toBe(500);
    expect((await db.expenses.get(e.id))!.budgetAmountALL).toBe(500);

    expect(await savePurchaseEdit(e.id, {}, null)).toBe('saved');
    expect((await debtNow(d.id)).deleted).toBe(true);
    expect((await db.expenses.get(e.id))!.debtId).toBeUndefined();
  });

  it('refuses to drop a debt that has repayments', async () => {
    const e = await buy();
    await savePurchaseEdit(e.id, {}, split);
    const [d] = await db.debts.toArray();
    await settleDebtCash(d.id, 100, 'Cash');
    expect(await savePurchaseEdit(e.id, {}, null)).toBe('has-repayments');
    expect((await debtNow(d.id)).deleted).toBeFalsy();
  });
});

describe('syncing', () => {
  const remote = (over: object) => ({
    localId: 'r1',
    amount: 1,
    currency: 'ALL',
    amountInALL: 1,
    category: 'Groceries',
    timestamp: '2026-03-05T12:00:00.000Z',
    updatedAt: '2026-03-05T12:00:00.000Z',
    ...over,
  });

  it('takes newer changes and ignores older ones', async () => {
    await applyRemoteExpenses([remote({ amount: 1 })]);
    await applyRemoteExpenses([remote({ amount: 2, updatedAt: '2026-03-06T12:00:00.000Z' })]);
    await applyRemoteExpenses([remote({ amount: 3, updatedAt: '2026-03-04T12:00:00.000Z' })]);
    expect(await db.expenses.get('r1')).toMatchObject({ amount: 2, isSynced: true });
  });

  it('applies a deletion, and never adds something already deleted', async () => {
    await applyRemoteExpenses([remote({})]);
    await applyRemoteExpenses([
      remote({ deleted: true, updatedAt: '2026-03-06T12:00:00.000Z' }),
      remote({ localId: 'r2', deleted: true }),
    ]);
    expect(await getExpenses()).toEqual([]);
    expect(await db.expenses.get('r2')).toBeUndefined();
  });

  it('keeps an edit made while the previous version was uploading', async () => {
    const e = await buy();
    await db.expenses.update(e.id, { amount: 2000, updatedAt: '2099-01-01T00:00:00.000Z' });
    await markSyncedIfUnchanged([{ id: e.id, updatedAt: e.updatedAt! }]);
    expect(await getUnsyncedExpenses()).toHaveLength(1);
    await markSyncedIfUnchanged([{ id: e.id, updatedAt: '2099-01-01T00:00:00.000Z' }]);
    expect(await getUnsyncedExpenses()).toHaveLength(0);
  });
});
