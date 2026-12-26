// src/utils/divvyBridge.ts
import {
  type BucketAutoRule,
  type Category,
  type CustomAccount,
  DEFAULT_EXCHANGE_RATES,
  type ExchangeRates,
  type ExpenseRecord,
  FOOD_TYPES,
  type FoodType,
  VENDORS,
  type VendorType,
} from '../types';
import { getSavedRates } from './currency';
import { getWindowBucketForDate } from './bucketRules';
import { toDateInputValue } from './budget';
import { normalizeCategory, categoryToFundingBucket } from './categoryConfig';

export type FundingBucket = 'travel' | 'savings' | 'investments' | 'sharing';

export interface BucketDeltasALL {
  travel: number;
  savings: number;
  investments: number;
  sharing: number;
}

export interface BridgeGroupMember {
  _id: string;
  name: string;
  userId?: string;
}

export interface BridgeGroupExpense {
  _id: string;
  groupId: string;
  groupName: string;
  title: string;
  category?: string;
  vendorType?: string;
  foodType?: string;
  estimatedMeals?: number;
  currency: string;
  amount: number;
  amountInALL: number;
  fxRateToALL?: number;
  paidByMemberId: string;
  payers?: Array<{ memberId: string; amountALL: number; amountGroup?: number }>;
  myPaidALL?: number;
  splitType: 'equal' | 'exact' | 'shares';
  splits: Array<{ memberId: string; amountALL: number; amountGroup?: number }>;
  paidWith?: 'Cash' | 'Card';
  fundingBucket?: FundingBucket;
  customAccountId?: string;
  isBigExpense?: boolean;
  syncToPulse?: boolean;
  pulseSourceExpenseId?: string;
  timestamp: number;
}

export interface BridgeGroupSettlement {
  _id: string;
  groupId: string;
  groupName: string;
  fromMemberId: string;
  toMemberId: string;
  amount?: number;
  amountALL: number;
  fxRateToALL?: number;
  currency: string;
  paidWith?: 'Cash' | 'Card';
  fundingBucket?: FundingBucket;
  timestamp: number;
}

export interface BridgeGroupDetails {
  group: { _id: string; name: string; currency: string; status?: string };
  members: BridgeGroupMember[];
  expenses: Omit<BridgeGroupExpense, 'groupId' | 'groupName'>[];
  settlements: Omit<BridgeGroupSettlement, 'groupId' | 'groupName'>[];
}

export interface BridgeGroupSummary {
  _id: string;
  name: string;
  currency?: string;
  myNetBalanceALL: number;
  myNetBalanceGroup?: number;
  memberCount: number;
  isOwner?: boolean;
}

export interface BridgeMyShare {
  expenseId: string;
  amountALL: number;
  category: Category;
  isBigExpense: boolean;
  paidByMemberId: string;
  paidByMemberName: string;
  youPaid: boolean;
  paidWith: 'Cash' | 'Card';
  timestamp: number;
  groupId: string;
  groupName: string;
  title: string;
}

export interface BridgeCycleRollup {
  expensesYouPaid: BridgeGroupExpense[];
  yourSharesOfExpenses: BridgeMyShare[];
  yourSharesOfOthersExpenses: BridgeMyShare[];
  settlementsOut: BridgeGroupSettlement[];
  settlementsIn: BridgeGroupSettlement[];

  totalExpensesYouPaidALL: number;
  totalExpensesYouPaidCardALL: number;
  totalExpensesYouPaidCashALL: number;
  totalSettlementsOutALL: number;
  totalSettlementsOutCardALL: number;
  totalSettlementsOutCashALL: number;
  totalSettlementsInALL: number;
  totalSettlementsInCardALL: number;
  totalSettlementsInCashALL: number;

  walletDeltaALL: number;
  walletCardDeltaALL: number;
  walletCashDeltaALL: number;

  /** Paid from auxiliary accounts (keyed by account id, native currency). Not in the wallet deltas. */
  customAccountOutflows: Record<string, number>;

  bucketDeltasALL: BucketDeltasALL;
  /** Net amount taken from each stash by settlements (negative = added). */
  settlementBucketSpendALL: BucketDeltasALL;

  totalMyConsumptionALL: number;
  totalMyRegularBudgetShareALL: number;
  totalMyBigExpenseShareALL: number;
  totalMyTravelShareALL: number;
  totalMySavingsShareALL: number;
  totalMyInvestmentsShareALL: number;
  totalMySharingShareALL: number;
  totalYourSharesALL: number;

  categoryTotals: Partial<Record<Category, number>>;
  categoryCounts: Partial<Record<Category, number>>;

  virtualExpenses: ExpenseRecord[];
}

function normalizeVendorType(raw?: string): VendorType | undefined {
  if (!raw) return undefined;
  return VENDORS.find((v) => v.toLowerCase() === raw.trim().toLowerCase());
}

function normalizeFoodType(raw?: string): FoodType | undefined {
  if (!raw) return undefined;
  return FOOD_TYPES.find((f) => f.toLowerCase() === raw.trim().toLowerCase());
}

/**
 * Repairs old records whose lek amount was never converted. Uses fixed rates, like the
 * server's copy of this repair, so past entries don't move when rates are edited.
 */
function normalizeExpenseAmounts(
  exp: Omit<BridgeGroupExpense, 'groupId' | 'groupName'>,
  rates: ExchangeRates
): {
  amountInALL: number;
  splits: Array<{ memberId: string; amountALL: number; amountGroup?: number }>;
  payers?: Array<{ memberId: string; amountALL: number; amountGroup?: number }>;
} {
  const cur = (exp.currency || 'ALL').trim().toUpperCase();
  if (cur === 'ALL') {
    return { amountInALL: exp.amountInALL, splits: exp.splits, payers: exp.payers };
  }
  const rate = rates[cur];
  if (rate && rate !== 1 && Math.abs(exp.amountInALL - exp.amount) < 0.001) {
    const fixedTotal = Math.round(exp.amount * rate * 100) / 100;
    const fixedSplits = exp.splits.map((s) => ({
      ...s,
      amountALL: Math.round(s.amountALL * rate * 100) / 100,
    }));
    const fixedPayers = exp.payers?.map((p) => ({
      ...p,
      amountALL: Math.round(p.amountALL * rate * 100) / 100,
    }));
    return { amountInALL: fixedTotal, splits: fixedSplits, payers: fixedPayers };
  }
  return { amountInALL: exp.amountInALL, splits: exp.splits, payers: exp.payers };
}

function normalizeSettlementAmountALL(
  set: Omit<BridgeGroupSettlement, 'groupId' | 'groupName'>,
  rates: ExchangeRates
): number {
  const cur = (set.currency || 'ALL').trim().toUpperCase();
  if (cur === 'ALL') return set.amountALL;
  const rate = rates[cur];
  if (
    rate &&
    rate !== 1 &&
    (set.amount === undefined || Math.abs(set.amountALL - set.amount) < 0.001)
  ) {
    return Math.round((set.amount ?? set.amountALL) * rate * 100) / 100;
  }
  return set.amountALL;
}

export function mapDivvyCategory(
  raw?: string,
  hints?: { vendorType?: VendorType; foodType?: FoodType }
): Category {
  return normalizeCategory(raw, hints);
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function findSelfMember(
  members: BridgeGroupMember[],
  clerkUserId: string | null | undefined,
  displayNames: string[]
): BridgeGroupMember | null {
  if (clerkUserId) {
    const byId = members.find((m) => m.userId === clerkUserId);
    if (byId) return byId;
  }
  const candidateNames = displayNames
    .map((n) => normalizeName(n ?? ''))
    .filter((n) => n.length > 0);
  if (candidateNames.length > 0) {
    for (const m of members) {
      if (candidateNames.includes(normalizeName(m.name))) return m;
    }
  }
  const byAnon = members.find((m) => !m.userId || m.userId === 'anonymous');
  return byAnon ?? null;
}

interface RollupInput {
  groupSummaries?: BridgeGroupSummary[];
  groupDetailsList?: BridgeGroupDetails[];
  groupDetailsById?: Record<string, BridgeGroupDetails | null | undefined>;
  cycleStartMs: number;
  clerkUserId: string | null | undefined;
  displayNames: string[];
  customAccounts?: CustomAccount[];
  /** Date windows that send everything logged in them to a bucket. */
  bucketRules?: BucketAutoRule[];
  /** For accounts paying in another currency. Logged amounts keep the rate they had. */
  rates?: ExchangeRates;
}

export function buildCycleRollup(input: RollupInput): BridgeCycleRollup {
  const rates = input.rates ?? getSavedRates();
  const result: BridgeCycleRollup = {
    expensesYouPaid: [],
    yourSharesOfExpenses: [],
    yourSharesOfOthersExpenses: [],
    settlementsOut: [],
    settlementsIn: [],

    totalExpensesYouPaidALL: 0,
    totalExpensesYouPaidCardALL: 0,
    totalExpensesYouPaidCashALL: 0,
    totalSettlementsOutALL: 0,
    totalSettlementsOutCardALL: 0,
    totalSettlementsOutCashALL: 0,
    totalSettlementsInALL: 0,
    totalSettlementsInCardALL: 0,
    totalSettlementsInCashALL: 0,

    walletDeltaALL: 0,
    walletCardDeltaALL: 0,
    walletCashDeltaALL: 0,

    customAccountOutflows: {},

    bucketDeltasALL: {
      travel: 0,
      savings: 0,
      investments: 0,
      sharing: 0,
    },
    settlementBucketSpendALL: { travel: 0, savings: 0, investments: 0, sharing: 0 },

    totalMyConsumptionALL: 0,
    totalMyRegularBudgetShareALL: 0,
    totalMyBigExpenseShareALL: 0,
    totalMyTravelShareALL: 0,
    totalMySavingsShareALL: 0,
    totalMyInvestmentsShareALL: 0,
    totalMySharingShareALL: 0,
    totalYourSharesALL: 0,

    categoryTotals: {},
    categoryCounts: {},
    virtualExpenses: [],
  };

  const accountsById = new Map((input.customAccounts ?? []).map((a) => [a.id, a]));

  const detailsList: BridgeGroupDetails[] = [];
  if (Array.isArray(input.groupDetailsList) && input.groupDetailsList.length > 0) {
    detailsList.push(...input.groupDetailsList);
  } else if (input.groupSummaries && input.groupDetailsById) {
    for (const summary of input.groupSummaries) {
      const d = input.groupDetailsById[summary._id];
      if (d) detailsList.push(d);
    }
  }

  for (const details of detailsList) {
    const self = findSelfMember(details.members, input.clerkUserId, input.displayNames);
    if (!self) continue;

    const memberNameById = new Map<string, string>();
    for (const m of details.members) memberNameById.set(m._id, m.name);

    for (const exp of details.expenses) {
      if (exp.timestamp < input.cycleStartMs) continue;

      const normalized = normalizeExpenseAmounts(exp, DEFAULT_EXCHANGE_RATES);
      const myPaidALL =
        Array.isArray(normalized.payers) && normalized.payers.length > 0
          ? normalized.payers
              .filter((p) => p.memberId === self._id)
              .reduce((s, p) => s + Math.max(0, p.amountALL), 0)
          : exp.paidByMemberId === self._id
            ? normalized.amountInALL
            : 0;
      const youPaid = myPaidALL > 0;
      // Leaving an expense out of Pulse is the payer's choice for their own budget, not yours.
      if (youPaid && exp.syncToPulse === false) continue;
      const source: 'Cash' | 'Card' = exp.paidWith === 'Cash' ? 'Cash' : 'Card';
      const vendorType = normalizeVendorType(exp.vendorType);
      const foodType = normalizeFoodType(exp.foodType);
      const category = mapDivvyCategory(exp.category, { vendorType, foodType });
      const isBig = Boolean(exp.isBigExpense);
      // The stash on an expense is the payer's own choice; it says nothing about yours.
      const bucket =
        (youPaid ? exp.fundingBucket : undefined) ??
        getWindowBucketForDate(input.bucketRules, toDateInputValue(new Date(exp.timestamp))) ??
        categoryToFundingBucket(category);
      const estimatedMeals =
        typeof exp.estimatedMeals === 'number' && exp.estimatedMeals > 0
          ? exp.estimatedMeals
          : undefined;

      const yourSplit = normalized.splits.find((s) => s.memberId === self._id);
      const myShareALL = yourSplit ? Math.max(0, yourSplit.amountALL) : 0;

      if (youPaid) {
        const enriched: BridgeGroupExpense = {
          ...exp,
          amountInALL: normalized.amountInALL,
          myPaidALL,
          splits: normalized.splits,
          payers: normalized.payers,
          paidWith: source,
          groupId: details.group._id,
          groupName: details.group.name,
        };
        result.expensesYouPaid.push(enriched);
        result.totalExpensesYouPaidALL += myPaidALL;
        const account = exp.customAccountId ? accountsById.get(exp.customAccountId) : undefined;
        // On a co-paid expense an unknown id may be the other payer's account, so
        // it still hits this wallet. On one you paid alone it is an account you deleted.
        const paidAlone = myPaidALL >= normalized.amountInALL - 0.01;
        if (account) {
          // The stored balance already includes anything paid before it was last updated.
          const updatedMs = account.lastUpdated ? new Date(account.lastUpdated).getTime() : 0;
          if (exp.timestamp > updatedMs) {
            const native =
              exp.currency === account.currency && normalized.amountInALL > 0
                ? exp.amount * (myPaidALL / normalized.amountInALL)
                : myPaidALL / (rates[account.currency] ?? 1);
            result.customAccountOutflows[account.id] =
              (result.customAccountOutflows[account.id] ?? 0) + native;
          }
        } else if (exp.customAccountId && paidAlone) {
          // Deleted account: its balance is gone, and the bank never paid for this.
        } else if (source === 'Cash') {
          result.totalExpensesYouPaidCashALL += myPaidALL;
        } else {
          result.totalExpensesYouPaidCardALL += myPaidALL;
        }
      }

      if (myShareALL > 0) {
        const paidByName =
          Array.isArray(normalized.payers) && normalized.payers.length > 1
            ? normalized.payers
                .filter((p) => p.amountALL > 0)
                .map((p) => memberNameById.get(p.memberId) ?? 'Someone')
                .join(' & ')
            : memberNameById.get(exp.paidByMemberId) ?? 'Someone';
        const shareEntry: BridgeMyShare = {
          expenseId: exp._id,
          amountALL: myShareALL,
          category,
          isBigExpense: isBig,
          paidByMemberId: exp.paidByMemberId,
          paidByMemberName: paidByName,
          youPaid,
          paidWith: source,
          timestamp: exp.timestamp,
          groupId: details.group._id,
          groupName: details.group.name,
          title: exp.title,
        };

        result.yourSharesOfExpenses.push(shareEntry);
        if (!youPaid) {
          result.yourSharesOfOthersExpenses.push(shareEntry);
          result.totalYourSharesALL += myShareALL;
        }

        result.totalMyConsumptionALL += myShareALL;
        result.categoryTotals[category] = (result.categoryTotals[category] ?? 0) + myShareALL;
        result.categoryCounts[category] = (result.categoryCounts[category] ?? 0) + 1;

        if (bucket === 'travel') {
          result.totalMyTravelShareALL += myShareALL;
          result.bucketDeltasALL.travel -= myShareALL;
        } else if (bucket === 'savings') {
          result.totalMySavingsShareALL += myShareALL;
          result.bucketDeltasALL.savings -= myShareALL;
        } else if (bucket === 'investments') {
          result.totalMyInvestmentsShareALL += myShareALL;
          result.bucketDeltasALL.investments -= myShareALL;
        } else if (bucket === 'sharing') {
          result.totalMySharingShareALL += myShareALL;
          result.bucketDeltasALL.sharing -= myShareALL;
        } else if (isBig) {
          result.totalMyBigExpenseShareALL += myShareALL;
        } else {
          result.totalMyRegularBudgetShareALL += myShareALL;
        }

        result.virtualExpenses.push({
          id: `divvy_${exp._id}`,
          amount: myShareALL,
          currency: 'ALL',
          amountInALL: myShareALL,
          budgetAmountALL: myShareALL,
          category,
          vendorType,
          foodType,
          estimatedMeals,
          itemName: `${exp.title} (${details.group.name})`,
          paidWith: source,
          fundingBucket: bucket,
          walletNeutral: true,
          isBigExpense: isBig && !bucket,
          timestamp: new Date(exp.timestamp).toISOString(),
          isSynced: true,
        });
      }
    }

    for (const set of details.settlements) {
      if (set.timestamp < input.cycleStartMs) continue;

      const normalizedAmountALL = normalizeSettlementAmountALL(set, DEFAULT_EXCHANGE_RATES);
      const source: 'Cash' | 'Card' = set.paidWith === 'Cash' ? 'Cash' : 'Card';
      const bucket = set.fundingBucket;

      if (bucket) {
        if (set.toMemberId === self._id) {
          result.bucketDeltasALL[bucket] += normalizedAmountALL;
          result.settlementBucketSpendALL[bucket] -= normalizedAmountALL;
        } else if (set.fromMemberId === self._id) {
          result.bucketDeltasALL[bucket] -= normalizedAmountALL;
          result.settlementBucketSpendALL[bucket] += normalizedAmountALL;
        }
      }

      const enriched: BridgeGroupSettlement = {
        ...set,
        amountALL: normalizedAmountALL,
        paidWith: source,
        groupId: details.group._id,
        groupName: details.group.name,
      };

      if (set.fromMemberId === self._id) {
        result.settlementsOut.push(enriched);
        result.totalSettlementsOutALL += normalizedAmountALL;
        if (source === 'Cash') {
          result.totalSettlementsOutCashALL += normalizedAmountALL;
        } else {
          result.totalSettlementsOutCardALL += normalizedAmountALL;
        }
      } else if (set.toMemberId === self._id) {
        result.settlementsIn.push(enriched);
        result.totalSettlementsInALL += normalizedAmountALL;
        if (source === 'Cash') {
          result.totalSettlementsInCashALL += normalizedAmountALL;
        } else {
          result.totalSettlementsInCardALL += normalizedAmountALL;
        }
      }
    }
  }

  result.walletCardDeltaALL =
    -result.totalExpensesYouPaidCardALL -
    result.totalSettlementsOutCardALL +
    result.totalSettlementsInCardALL;

  result.walletCashDeltaALL =
    -result.totalExpensesYouPaidCashALL -
    result.totalSettlementsOutCashALL +
    result.totalSettlementsInCashALL;

  result.walletDeltaALL = result.walletCardDeltaALL + result.walletCashDeltaALL;

  return result;
}

export function walletDeltaFromRollup(rollup: BridgeCycleRollup): number {
  return rollup.walletDeltaALL;
}