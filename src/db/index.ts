// src/db/index.ts
import Dexie, { type Table } from 'dexie';
import type {
  BucketAutoRule,
  BudgetCycle,
  Category,
  Currency,
  CustomAccount,
  DebtDirection,
  DebtRecord,
  ExpenseRecord,
  FoodType,
  FundingBucket,
  PaymentSource,
  TransferDirection,
  TransferRecord,
  VendorType,
} from '../types';
import { convertToALL } from '../utils/currency';
import { normalizeCategory } from '../utils/categoryConfig';
import { exportToCSV as generateCSV, exportToJSON as generateJSON } from '../utils/export';

export class LekFlowDatabase extends Dexie {
  expenses!: Table<ExpenseRecord, string>;
  budgetCycles!: Table<BudgetCycle, string>;
  transfers!: Table<TransferRecord, string>;
  debts!: Table<DebtRecord, string>;

  constructor() {
    super('LekFlowDB');
    this.version(1).stores({
      expenses: 'id, timestamp, category, vendorType, isSynced, amountInALL',
      budgetCycles: 'id, startDate, targetEndDate',
    });
    this.version(2).stores({
      expenses: 'id, timestamp, category, vendorType, isSynced, amountInALL',
      budgetCycles: 'id, startDate, targetEndDate, isSynced, updatedAt',
    });
    this.version(3).stores({
      expenses: 'id, timestamp, category, vendorType, isSynced, amountInALL',
      budgetCycles: 'id, startDate, targetEndDate, isSynced, updatedAt',
      transfers: 'id, timestamp, isSynced, updatedAt',
    });
    this.version(4).stores({
      expenses: 'id, timestamp, category, vendorType, isSynced, amountInALL',
      budgetCycles: 'id, startDate, targetEndDate, isSynced, updatedAt',
      transfers: 'id, timestamp, isSynced, updatedAt',
      debts: 'id, counterpartyKey, status, direction, isSynced, updatedAt',
    });
  }
}

export const db = new LekFlowDatabase();

export interface RemoteExpense {
  _id?: string;
  localId: string;
  amount: number;
  currency: Currency;
  amountInALL: number;
  category: string;
  subcategory?: string;
  vendorType?: string;
  foodType?: string;
  itemName?: string;
  estimatedMeals?: number;
  paidWith?: string;
  fundingBucket?: FundingBucket;
  budgetAmountALL?: number;
  debtId?: string;
  debtRelated?: boolean;
  walletNeutral?: boolean;
  isDebtOrigin?: boolean;
  isBigExpense?: boolean;
  isForgiveness?: boolean;
  timestamp: string;
  updatedAt?: string;
  deleted?: boolean;
}

export interface RemoteBudgetCycle {
  _id?: string;
  localId: string;
  startDate: string;
  targetEndDate: string;
  stipendAmountALL: number;
  startingRaiffeisenBalanceALL: number;
  startingCashALL?: number;
  bufferPoolALL: number;
  travelStashALL: number;
  savingsALL?: number;
  investmentsALL?: number;
  sharingALL?: number;
  plannedBigExpensesALL?: number;
  bucketRules?: BucketAutoRule[];
  customAccounts?: CustomAccount[];
  updatedAt?: string;
  deleted?: boolean;
}

export interface RemoteTransfer {
  _id?: string;
  localId: string;
  amountALL: number;
  direction: string;
  timestamp: string;
  updatedAt?: string;
  deleted?: boolean;
}

export interface RemoteDebt {
  _id?: string;
  localId: string;
  counterparty: string;
  counterpartyKey: string;
  direction: string;
  amountALL: number;
  remainingALL: number;
  note?: string;
  status: string;
  sourceExpenseId?: string;
  myShareAmountALL?: number;
  createdAt: string;
  resolvedAt?: string;
  updatedAt?: string;
  deleted?: boolean;
}

// ---------- Expense helpers ----------

export async function addExpense(
  expenseData: Omit<ExpenseRecord, 'id' | 'timestamp' | 'isSynced' | 'amountInALL'> & {
    id?: string;
    timestamp?: string;
    isSynced?: boolean;
    amountInALL?: number;
    subcategory?: string;
  }
): Promise<ExpenseRecord> {
  const now = new Date().toISOString();
  const id = expenseData.id || crypto.randomUUID();
  const amountInALL =
    expenseData.amountInALL !== undefined
      ? expenseData.amountInALL
      : convertToALL(expenseData.amount, expenseData.currency);

  const record: ExpenseRecord = {
    ...expenseData,
    id,
    category: normalizeCategory(expenseData.category, {
      vendorType: expenseData.vendorType,
      foodType: expenseData.foodType,
    }),
    amountInALL,
    subcategory: expenseData.subcategory,
    timestamp: expenseData.timestamp || now,
    isSynced: expenseData.isSynced ?? false,
    updatedAt: now,
  };

  await db.expenses.add(record);
  return record;
}

export async function getExpenses(limit?: number): Promise<ExpenseRecord[]> {
  const query = db.expenses
    .orderBy('timestamp')
    .reverse()
    .filter((e) => !e.deleted);
  if (limit) {
    return query.limit(limit).toArray();
  }
  return query.toArray();
}

export async function deleteExpense(id: string): Promise<void> {
  const expense = await db.expenses.get(id);
  if (!expense) return;

  if (expense.debtId) {
    await deleteDebt(expense.debtId);
    return;
  }

  const linkedDebts = await db.debts
    .filter((d) => !d.deleted && d.sourceExpenseId === id)
    .toArray();
  for (const d of linkedDebts) {
    await deleteDebt(d.id);
  }

  await db.expenses.update(id, {
    deleted: true,
    isSynced: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function updateExpense(
  id: string,
  updates: Partial<Omit<ExpenseRecord, 'id'>>
): Promise<void> {
  const existing = await db.expenses.get(id);
  if (!existing || existing.deleted) return;

  const amount = updates.amount ?? existing.amount;
  const currency = updates.currency ?? existing.currency;
  const amountInALL =
    updates.amountInALL ??
    (updates.amount !== undefined || updates.currency !== undefined
      ? convertToALL(amount, currency)
      : existing.amountInALL);

  await db.expenses.update(id, {
    ...updates,
    category: updates.category
      ? normalizeCategory(updates.category, {
          vendorType: updates.vendorType ?? existing.vendorType,
          foodType: updates.foodType ?? existing.foodType,
        })
      : existing.category,
    amountInALL,
    updatedAt: new Date().toISOString(),
    isSynced: false,
  });
}

export async function getUnsyncedExpenses(): Promise<ExpenseRecord[]> {
  return db.expenses.filter((e) => !e.isSynced).toArray();
}

export async function markSyncedIfUnchanged(
  entries: { id: string; updatedAt: string; convexId?: string }[]
): Promise<void> {
  await db.transaction('rw', db.expenses, async () => {
    for (const entry of entries) {
      const current = await db.expenses.get(entry.id);
      if (!current) continue;

      const currentUpdatedAt = current.updatedAt ?? current.timestamp;
      if (currentUpdatedAt === entry.updatedAt) {
        await db.expenses.update(entry.id, {
          isSynced: true,
          convexId: entry.convexId,
        });
      }
    }
  });
}

export async function applyRemoteExpenses(remote: RemoteExpense[]): Promise<void> {
  await db.transaction('rw', db.expenses, async () => {
    for (const r of remote) {
      const local = await db.expenses.get(r.localId);
      const remoteUpdatedAt = r.updatedAt ?? r.timestamp;

      if (local) {
        const localUpdatedAt = local.updatedAt ?? local.timestamp;
        if (remoteUpdatedAt <= localUpdatedAt) continue;
      } else if (r.deleted) {
        continue;
      }

      await db.expenses.put({
        id: r.localId,
        convexId: r._id ?? local?.convexId,
        amount: r.amount,
        currency: r.currency,
        amountInALL: r.amountInALL,
        category: normalizeCategory(r.category, {
          vendorType: r.vendorType as VendorType | undefined,
          foodType: r.foodType as FoodType | undefined,
        }),
        subcategory: r.subcategory,
        vendorType: r.vendorType as VendorType | undefined,
        foodType: r.foodType as FoodType | undefined,
        itemName: r.itemName,
        estimatedMeals: r.estimatedMeals,
        paidWith: r.paidWith as PaymentSource | undefined,
        fundingBucket: r.fundingBucket,
        budgetAmountALL: r.budgetAmountALL,
        debtId: r.debtId,
        debtRelated: r.debtRelated,
        walletNeutral: r.walletNeutral,
        isDebtOrigin: r.isDebtOrigin,
        isBigExpense: r.isBigExpense,
        isForgiveness: r.isForgiveness,
        timestamp: r.timestamp,
        updatedAt: remoteUpdatedAt,
        deleted: r.deleted,
        isSynced: true,
      });
    }
  });
}

export async function getHistoricalItemNames(): Promise<string[]> {
  const items = await db.expenses
    .filter((e) => !e.deleted && Boolean(e.itemName && e.itemName.trim().length > 0))
    .toArray();

  const namesSet = new Set<string>();
  for (const item of items) {
    if (item.itemName) {
      namesSet.add(item.itemName.trim());
    }
  }
  return Array.from(namesSet);
}

// ---------- Transfer helpers ----------

export async function addTransfer(data: {
  amountALL: number;
  direction: TransferDirection;
  timestamp?: string;
}): Promise<TransferRecord> {
  const now = new Date().toISOString();
  const record: TransferRecord = {
    id: crypto.randomUUID(),
    amountALL: data.amountALL,
    direction: data.direction,
    timestamp: data.timestamp || now,
    isSynced: false,
    updatedAt: now,
  };
  await db.transfers.add(record);
  return record;
}

export async function getTransfers(): Promise<TransferRecord[]> {
  return db.transfers
    .orderBy('timestamp')
    .reverse()
    .filter((t) => !t.deleted)
    .toArray();
}

export async function deleteTransfer(id: string): Promise<void> {
  await db.transfers.update(id, {
    deleted: true,
    isSynced: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function updateTransfer(
  id: string,
  updates: Partial<Omit<TransferRecord, 'id'>>
): Promise<void> {
  const existing = await db.transfers.get(id);
  if (!existing || existing.deleted) return;
  await db.transfers.update(id, {
    ...updates,
    isSynced: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function getUnsyncedTransfers(): Promise<TransferRecord[]> {
  return db.transfers.filter((t) => !t.isSynced).toArray();
}

export async function markTransfersSyncedIfUnchanged(
  entries: { id: string; updatedAt: string; convexId?: string }[]
): Promise<void> {
  await db.transaction('rw', db.transfers, async () => {
    for (const entry of entries) {
      const current = await db.transfers.get(entry.id);
      if (!current) continue;

      const currentUpdatedAt = current.updatedAt ?? current.timestamp;
      if (currentUpdatedAt === entry.updatedAt) {
        await db.transfers.update(entry.id, {
          isSynced: true,
          convexId: entry.convexId,
        });
      }
    }
  });
}

export async function applyRemoteTransfers(remote: RemoteTransfer[]): Promise<void> {
  await db.transaction('rw', db.transfers, async () => {
    for (const r of remote) {
      const local = await db.transfers.get(r.localId);
      const remoteUpdatedAt = r.updatedAt ?? r.timestamp;

      if (local) {
        const localUpdatedAt = local.updatedAt ?? local.timestamp;
        if (remoteUpdatedAt <= localUpdatedAt) continue;
      } else if (r.deleted) {
        continue;
      }

      await db.transfers.put({
        id: r.localId,
        convexId: r._id ?? local?.convexId,
        amountALL: r.amountALL,
        direction: r.direction as TransferDirection,
        timestamp: r.timestamp,
        updatedAt: remoteUpdatedAt,
        deleted: r.deleted,
        isSynced: true,
      });
    }
  });
}

// ---------- Debt helpers ----------

function normalizeKey(name: string): string {
  return name.trim().toLowerCase();
}

async function applyDebtDelta(
  debt: DebtRecord,
  expense: Omit<ExpenseRecord, 'id' | 'timestamp' | 'isSynced' | 'amountInALL' | 'currency' | 'category'> & {
    amount: number;
    amountInALL: number;
    category?: Category;
    timestamp?: string;
  },
  deltaRemaining: number
): Promise<void> {
  const now = new Date().toISOString();
  const wasResolved = debt.status === 'resolved';

  await addExpense({
    currency: 'ALL',
    category: expense.category ?? 'Other',
    itemName: expense.itemName,
    amount: expense.amount,
    amountInALL: expense.amountInALL,
    paidWith: expense.paidWith,
    debtId: debt.id,
    debtRelated: true,
    walletNeutral: expense.walletNeutral,
    isDebtOrigin: expense.isDebtOrigin,
    isForgiveness: expense.isForgiveness,
    budgetAmountALL: expense.budgetAmountALL,
    timestamp: expense.timestamp ?? now,
  });

  const newRemaining = debt.remainingALL + deltaRemaining;
  const isResolved = newRemaining <= 0;

  await db.debts.update(debt.id, {
    remainingALL: Math.max(0, newRemaining),
    status: isResolved ? 'resolved' : 'open',
    resolvedAt: isResolved ? now : (wasResolved ? undefined : debt.resolvedAt),
    isSynced: false,
    updatedAt: now,
  });
}

export async function addDebt(data: {
  counterparty: string;
  direction: DebtDirection;
  amountALL: number;
  note?: string;
  sourceExpenseId?: string;
  timestamp?: string;
  moveWalletWith?: PaymentSource;
  purchaseDetails?: { category: Category; itemName?: string; fundingBucket?: FundingBucket };
  myShareAmountALL?: number;
}): Promise<DebtRecord> {
  const now = new Date().toISOString();
  const record: DebtRecord = {
    id: crypto.randomUUID(),
    counterparty: data.counterparty.trim(),
    counterpartyKey: normalizeKey(data.counterparty),
    direction: data.direction,
    amountALL: data.amountALL,
    remainingALL: data.amountALL,
    note: data.note,
    status: 'open',
    sourceExpenseId: data.sourceExpenseId,
    myShareAmountALL: data.myShareAmountALL,
    createdAt: data.timestamp ?? now,
    isSynced: false,
    updatedAt: now,
  };
  await db.debts.add(record);

  if (data.moveWalletWith && !data.sourceExpenseId) {
    const signedAmount = data.direction === 'iOwe' ? -data.amountALL : data.amountALL;

    const baseName = data.direction === 'iOwe'
      ? `Borrowed from ${record.counterparty}`
      : `Lent to ${record.counterparty}`;
    const itemName = data.note ? `${baseName} (${data.note})` : baseName;

    await addExpense({
      amount: signedAmount,
      currency: 'ALL',
      category: 'Other',
      itemName: itemName,
      paidWith: data.moveWalletWith,
      debtId: record.id,
      debtRelated: true,
      isDebtOrigin: true,
      timestamp: data.timestamp ?? now,
    });
  } else if (data.purchaseDetails) {
    const myShare = data.myShareAmountALL ?? data.amountALL;
    const fullItemName = data.purchaseDetails.itemName || `Bought by ${record.counterparty}`;

    await addExpense({
      amount: myShare,
      currency: 'ALL',
      category: normalizeCategory(data.purchaseDetails.category),
      itemName: fullItemName,
      fundingBucket: data.purchaseDetails.fundingBucket,
      budgetAmountALL: myShare,
      debtId: record.id,
      walletNeutral: true,
      timestamp: data.timestamp ?? now,
    });
  }

  return record;
}

export async function getDebts(): Promise<DebtRecord[]> {
  return db.debts
    .orderBy('createdAt')
    .reverse()
    .filter((d) => !d.deleted)
    .toArray();
}

export async function getOpenDebts(): Promise<DebtRecord[]> {
  return db.debts.filter((d) => !d.deleted && d.status === 'open').toArray();
}

export async function getDebt(id: string): Promise<DebtRecord | undefined> {
  const d = await db.debts.get(id);
  return d && !d.deleted ? d : undefined;
}

export async function updateDebt(id: string, updates: Partial<DebtRecord>): Promise<void> {
  const existing = await db.debts.get(id);
  if (!existing || existing.deleted) return;

  const newCounterparty = updates.counterparty ?? existing.counterparty;
  const newKey = normalizeKey(newCounterparty);
  const now = new Date().toISOString();
  const newAmount = updates.amountALL ?? existing.amountALL;
  const amountChanged = newAmount !== existing.amountALL;

  // Keep what has already been repaid: the remainder moves by the same amount as the total.
  const derived: Partial<DebtRecord> = {};
  if (amountChanged && updates.remainingALL === undefined) {
    const remainingALL = Math.max(0, existing.remainingALL + newAmount - existing.amountALL);
    derived.remainingALL = remainingALL;
    derived.status = remainingALL > 0 ? 'open' : 'resolved';
    derived.resolvedAt = remainingALL > 0 ? undefined : existing.resolvedAt ?? now;
    if (existing.myShareAmountALL !== undefined) derived.myShareAmountALL = newAmount;
  }

  await db.debts.update(id, {
    ...derived,
    ...updates,
    counterparty: newCounterparty,
    counterpartyKey: newKey,
    isSynced: false,
    updatedAt: now,
  });

  if (!amountChanged) return;

  const linkedExps = await db.expenses
    .filter((e) => !e.deleted && (e.debtId === id || e.id === existing.sourceExpenseId))
    .toArray();
  for (const e of linkedExps) {
    if (e.id === existing.sourceExpenseId) {
      // Split purchase: the total stays, only your own share changes.
      await updateExpense(e.id, { budgetAmountALL: Math.max(0, e.amountInALL - newAmount) });
    } else if (e.isDebtOrigin) {
      // Loan: money in is negative, money out is positive.
      const signed = existing.direction === 'iOwe' ? -newAmount : newAmount;
      await updateExpense(e.id, { amount: signed, currency: 'ALL', amountInALL: signed });
    } else if (e.walletNeutral && !e.debtRelated && !e.isForgiveness) {
      // Something they bought for you: the debt is the purchase.
      await updateExpense(e.id, {
        amount: newAmount,
        currency: 'ALL',
        amountInALL: newAmount,
        budgetAmountALL: newAmount,
      });
    }
    // Repayments, offsets and write-offs are history and keep their own amounts.
  }
}

/**
 * Save an edit to a purchase and keep its debt in step: create, update, replace or remove it.
 * `target` is who owes whom after the edit, or null when nobody does.
 */
export async function savePurchaseEdit(
  expenseId: string,
  updates: Partial<Omit<ExpenseRecord, 'id'>>,
  target: { counterparty: string; direction: DebtDirection; amountALL: number; note?: string } | null
): Promise<'saved' | 'has-repayments'> {
  return db.transaction('rw', db.expenses, db.debts, async () => {
    const expense = await db.expenses.get(expenseId);
    if (!expense || expense.deleted) return 'saved';
    const existing = await db.debts
      .filter((d) => !d.deleted && (d.id === expense.debtId || d.sourceExpenseId === expenseId))
      .first();

    if (existing && target && existing.direction === target.direction) {
      await updateExpense(expenseId, updates);
      await updateDebt(existing.id, {
        counterparty: target.counterparty,
        amountALL: target.amountALL,
      });
      return 'saved';
    }

    if (existing) {
      // Dropping a debt that was partly repaid would leave the repayment with nothing to belong to.
      const linked = await db.expenses
        .filter((e) => !e.deleted && e.debtId === existing.id && e.id !== expenseId)
        .count();
      if (linked > 0) return 'has-repayments';
      await db.debts.update(existing.id, {
        deleted: true,
        isSynced: false,
        updatedAt: new Date().toISOString(),
      });
    }

    const debt = target
      ? await addDebt({
          ...target,
          sourceExpenseId: target.direction === 'OwedToMe' ? expenseId : undefined,
          myShareAmountALL: target.direction === 'iOwe' ? target.amountALL : undefined,
          timestamp: updates.timestamp ?? expense.timestamp,
        })
      : undefined;
    await updateExpense(expenseId, { ...updates, debtId: debt?.id });
    return 'saved';
  });
}

/** Undo one repayment, offset or write-off and put its amount back on the debt. */
export async function deleteDebtEntry(expenseId: string): Promise<void> {
  await db.transaction('rw', db.expenses, db.debts, async () => {
    const entry = await db.expenses.get(expenseId);
    if (!entry || entry.deleted) return;
    if (entry.isDebtOrigin || !(entry.debtRelated || entry.isForgiveness)) {
      // The loan or purchase itself, not a repayment: it goes together with its debt.
      await deleteExpense(expenseId);
      return;
    }
    const now = new Date().toISOString();
    const debt = entry.debtId ? await getDebt(entry.debtId) : undefined;
    if (debt) {
      // How the entry moved the remaining debt when it was logged.
      const moved = entry.isForgiveness
        ? -Math.abs(entry.amount)
        : debt.direction === 'OwedToMe'
          ? entry.amount
          : -entry.amount;
      const remainingALL = Math.max(0, debt.remainingALL - moved);
      await db.debts.update(debt.id, {
        remainingALL,
        status: remainingALL > 0 ? 'open' : 'resolved',
        resolvedAt: remainingALL > 0 ? undefined : debt.resolvedAt ?? now,
        isSynced: false,
        updatedAt: now,
      });
    }
    await db.expenses.update(expenseId, { deleted: true, isSynced: false, updatedAt: now });
  });
}

export async function deleteDebt(id: string): Promise<void> {
  const debt = await db.debts.get(id);
  if (!debt || debt.deleted) return;

  const now = new Date().toISOString();

  await db.debts.update(id, {
    deleted: true,
    isSynced: false,
    updatedAt: now,
  });

  const linkedExpenses = await db.expenses
    .filter((e) => !e.deleted && (e.debtId === id || (debt.sourceExpenseId ? e.id === debt.sourceExpenseId : false)))
    .toArray();
  for (const e of linkedExpenses) {
    await db.expenses.update(e.id, {
      deleted: true,
      isSynced: false,
      updatedAt: now,
    });
  }
}

export async function hasLinkedExpenses(debt: DebtRecord): Promise<boolean> {
  if (debt.sourceExpenseId || debt.myShareAmountALL !== undefined) return true;
  const count = await db.expenses
    .filter((e) => !e.deleted && e.debtId === debt.id)
    .count();
  return count > 0;
}

export async function hasLinkedDebt(expenseId: string, debtId?: string): Promise<boolean> {
  if (debtId) return true;
  const count = await db.debts
    .filter((d) => !d.deleted && (d.sourceExpenseId === expenseId || d.id === debtId))
    .count();
  return count > 0;
}

export async function settleDebtCash(
  debtId: string,
  amountALL: number,
  paidWith: PaymentSource
): Promise<void> {
  const debt = await getDebt(debtId);
  if (!debt || debt.status !== 'open') return;

  const clamped = Math.min(amountALL, debt.remainingALL);
  if (clamped <= 0) return;

  const signedAmount = debt.direction === 'OwedToMe' ? -clamped : clamped;

  const baseName = debt.direction === 'OwedToMe'
    ? `Repaid by ${debt.counterparty}`
    : `Repaid to ${debt.counterparty}`;
  const itemName = debt.note ? `${baseName} (${debt.note})` : baseName;

  await addExpense({
    amount: signedAmount,
    currency: 'ALL',
    category: 'Other',
    itemName: itemName,
    paidWith,
    debtId: debt.id,
    debtRelated: true,
    walletNeutral: false,
  });

  const newRemaining = debt.remainingALL - clamped;
  const isResolved = newRemaining <= 0;
  const now = new Date().toISOString();
  await db.debts.update(debt.id, {
    remainingALL: Math.max(0, newRemaining),
    status: isResolved ? 'resolved' : 'open',
    resolvedAt: isResolved ? now : undefined,
    isSynced: false,
    updatedAt: now,
  });
}

export async function settleDebtOffset(
  debtId: string,
  amountALL: number,
  direction: 'iOweMore' | 'theyOweMore'
): Promise<void> {
  const debt = await getDebt(debtId);
  if (!debt) return;
  if (amountALL <= 0) return;

  const debtPaysDown = (debt.direction === 'OwedToMe' && direction === 'iOweMore')
    || (debt.direction === 'iOwe' && direction === 'theyOweMore');

  const deltaRemaining = debtPaysDown
    ? -Math.min(amountALL, debt.remainingALL)
    : amountALL;

  const appliedAmount = Math.abs(deltaRemaining);
  if (appliedAmount <= 0) return;

  const expenseAmount = direction === 'iOweMore' ? -appliedAmount : appliedAmount;

  const baseName = `Offset from ${debt.counterparty}`;
  const itemName = debt.note ? `${baseName} (${debt.note})` : baseName;

  await applyDebtDelta(
    debt,
    {
      amount: expenseAmount,
      amountInALL: appliedAmount,
      itemName,
      walletNeutral: true,
    },
    deltaRemaining
  );
}

export async function settleDebtNonCash(
  debtId: string,
  amountALL: number,
  _paidWith?: PaymentSource
): Promise<void> {
  const debt = await getDebt(debtId);
  if (!debt || debt.status !== 'open') return;

  const direction: 'iOweMore' | 'theyOweMore' =
    debt.direction === 'OwedToMe' ? 'iOweMore' : 'theyOweMore';

  await settleDebtOffset(debtId, amountALL, direction);
}

export async function writeOffDebt(debtId: string): Promise<void> {
  const debt = await getDebt(debtId);
  if (!debt || debt.status !== 'open') return;
  const amount = debt.remainingALL;
  if (amount <= 0) return;

  const isIOwe = debt.direction === 'iOwe';

  const baseName = isIOwe
    ? `Forgiven by ${debt.counterparty}`
    : `Forgiven to ${debt.counterparty}`;
  const itemName = debt.note ? `${baseName} (${debt.note})` : baseName;

  await addExpense({
    amount: isIOwe ? -amount : amount,
    currency: 'ALL',
    category: 'Other',
    itemName,
    walletNeutral: true,
    isForgiveness: true,
    debtId: debt.id,
  });

  const now = new Date().toISOString();
  await db.debts.update(debt.id, {
    remainingALL: 0,
    status: 'resolved',
    resolvedAt: now,
    isSynced: false,
    updatedAt: now,
  });
}

export async function getCounterparties(): Promise<string[]> {
  const all = await db.debts.filter((d) => !d.deleted).toArray();
  const map = new Map<string, { name: string; count: number; latest: number }>();

  for (const d of all) {
    const key = d.counterpartyKey;
    const existing = map.get(key);
    const ts = new Date(d.createdAt).getTime();
    if (existing) {
      existing.count += 1;
      if (ts > existing.latest) existing.latest = ts;
    } else {
      map.set(key, { name: d.counterparty, count: 1, latest: ts });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || b.latest - a.latest)
    .map((m) => m.name);
}

export async function getUnsyncedDebts(): Promise<DebtRecord[]> {
  return db.debts.filter((d) => !d.isSynced).toArray();
}

export async function markDebtsSyncedIfUnchanged(
  entries: { id: string; updatedAt: string; convexId?: string }[]
): Promise<void> {
  await db.transaction('rw', db.debts, async () => {
    for (const entry of entries) {
      const current = await db.debts.get(entry.id);
      if (!current) continue;

      const currentUpdatedAt = current.updatedAt ?? current.createdAt;
      if (currentUpdatedAt === entry.updatedAt) {
        await db.debts.update(entry.id, {
          isSynced: true,
          convexId: entry.convexId,
        });
      }
    }
  });
}

export async function applyRemoteDebts(remote: RemoteDebt[]): Promise<void> {
  await db.transaction('rw', db.debts, async () => {
    for (const r of remote) {
      const local = await db.debts.get(r.localId);
      const remoteUpdatedAt = r.updatedAt ?? r.createdAt;

      if (local) {
        const localUpdatedAt = local.updatedAt ?? local.createdAt;
        if (remoteUpdatedAt <= localUpdatedAt) continue;
      } else if (r.deleted) {
        continue;
      }

      await db.debts.put({
        id: r.localId,
        convexId: r._id ?? local?.convexId,
        counterparty: r.counterparty,
        counterpartyKey: r.counterpartyKey,
        direction: r.direction as DebtDirection,
        amountALL: r.amountALL,
        remainingALL: r.remainingALL,
        note: r.note,
        status: r.status as 'open' | 'resolved',
        sourceExpenseId: r.sourceExpenseId,
        myShareAmountALL: r.myShareAmountALL,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
        updatedAt: remoteUpdatedAt,
        deleted: r.deleted,
        isSynced: true,
      });
    }
  });
}

// ---------- Budget cycle helpers ----------

export async function saveBudgetCycle(cycle: BudgetCycle): Promise<void> {
  const now = new Date().toISOString();
  await db.budgetCycles.put({
    ...cycle,
    isSynced: false,
    // Always bump: callers spread the stored cycle, and a stale updatedAt makes
    // other devices ignore the edit.
    updatedAt: now,
  });
}

export async function getCurrentBudgetCycle(): Promise<BudgetCycle | undefined> {
  return db.budgetCycles
    .orderBy('startDate')
    .reverse()
    .filter((c) => !c.deleted)
    .first();
}

export async function getAllBudgetCycles(): Promise<BudgetCycle[]> {
  return db.budgetCycles.orderBy('startDate').reverse().filter((c) => !c.deleted).toArray();
}

export async function getUnsyncedBudgetCycles(): Promise<BudgetCycle[]> {
  return db.budgetCycles.filter((c) => !c.isSynced).toArray();
}

export async function markBudgetCyclesSyncedIfUnchanged(
  entries: { id: string; updatedAt: string; convexId?: string }[]
): Promise<void> {
  await db.transaction('rw', db.budgetCycles, async () => {
    for (const entry of entries) {
      const current = await db.budgetCycles.get(entry.id);
      if (!current) continue;

      const currentUpdatedAt = current.updatedAt ?? current.startDate;
      if (currentUpdatedAt === entry.updatedAt) {
        await db.budgetCycles.update(entry.id, {
          isSynced: true,
          convexId: entry.convexId,
        });
      }
    }
  });
}

export async function applyRemoteBudgetCycles(remote: RemoteBudgetCycle[]): Promise<void> {
  await db.transaction('rw', db.budgetCycles, async () => {
    for (const r of remote) {
      const local = await db.budgetCycles.get(r.localId);
      const remoteUpdatedAt = r.updatedAt ?? r.startDate;

      if (local) {
        const localUpdatedAt = local.updatedAt ?? local.startDate;
        if (remoteUpdatedAt <= localUpdatedAt) continue;
      } else if (r.deleted) {
        continue;
      }

      await db.budgetCycles.put({
        id: r.localId,
        convexId: r._id ?? local?.convexId,
        startDate: r.startDate,
        targetEndDate: r.targetEndDate,
        stipendAmountALL: r.stipendAmountALL,
        startingRaiffeisenBalanceALL: r.startingRaiffeisenBalanceALL,
        startingCashALL: r.startingCashALL,
        bufferPoolALL: r.bufferPoolALL,
        travelStashALL: r.travelStashALL,
        savingsALL: r.savingsALL,
        investmentsALL: r.investmentsALL,
        sharingALL: r.sharingALL,
        plannedBigExpensesALL: r.plannedBigExpensesALL,
        // Older clients omit bucketRules; clearing them sends [].
        bucketRules: r.bucketRules ?? local?.bucketRules,
        customAccounts: r.customAccounts,
        updatedAt: remoteUpdatedAt,
        deleted: r.deleted,
        isSynced: true,
      });
    }
  });
}

// ---------- Export helpers ----------

export async function exportToCSV(): Promise<string> {
  const [exps, dbt, trf, cyc] = await Promise.all([
    db.expenses.toArray(),
    db.debts.toArray(),
    db.transfers.toArray(),
    db.budgetCycles.toArray(),
  ]);
  return generateCSV(exps, dbt, trf, cyc);
}

export async function exportToJSON(): Promise<string> {
  const [exps, dbt, trf, cyc] = await Promise.all([
    db.expenses.toArray(),
    db.debts.toArray(),
    db.transfers.toArray(),
    db.budgetCycles.toArray(),
  ]);
  return generateJSON(exps, dbt, trf, cyc);
}