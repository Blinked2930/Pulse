// src/components/InsightsView.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
    ListFilter,
    Banknote,
    CreditCard,
    PieChart,
    History,
    PiggyBank,
    TrendingUp,
    TrendingDown,
    ArrowRightLeft,
    Users,
    HandCoins,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery, useConvex } from 'convex/react';
import { useUser } from '@clerk/clerk-react';
import { api } from '../../convex/_generated/api';
import { CATEGORIES, type Category, type ExpenseRecord } from '../types';
import { useExpenses } from '../hooks/useExpenses';
import { useBudgetCycle } from '../hooks/useBudgetCycle';
import { useDebts } from '../hooks/useDebts';
import { useCurrency } from '../hooks/useCurrency';
import { db } from '../db';
import {
    DEFAULT_FILTERS,
    aggregate,
    aggregateByCategory,
    aggregatePaidWith,
    cashFlow,
    totalOutflow,
    spendAgainstBudget,
    filterExpenses,
    getMonthOptions,
    monthLabel,
    type InsightFilters,
} from '../utils/insights';
import { parseLocalDate } from '../utils/budget';
import { normalizeCategory } from '../utils/categoryConfig';
import {
    buildCycleRollup,
    findSelfMember,
    mapDivvyCategory,
    type BridgeCycleRollup,
    type BridgeGroupDetails,
    type BridgeGroupSummary,
} from '../utils/divvyBridge';
import { cn } from '../utils/cn';
import { DebtsPanel } from './DebtsPanel';

type TimeScope = 'cycle' | '30d' | 'all';

const SCOPES: { id: TimeScope; label: string }[] = [
    { id: 'cycle', label: 'This Cycle' },
    { id: '30d', label: 'Last 30 Days' },
    { id: 'all', label: 'All Time' },
];

const CATEGORY_COLORS: Record<Category, { bar: string; text: string; dot: string }> = {
    Groceries: { bar: 'bg-emerald-500', text: 'text-emerald-700', dot: 'bg-emerald-500' },
    'Eating Out': { bar: 'bg-orange-400', text: 'text-orange-700', dot: 'bg-orange-400' },
    'Housing & Bills': { bar: 'bg-amber-400', text: 'text-amber-700', dot: 'bg-amber-400' },
    Transport: { bar: 'bg-cyan-400', text: 'text-cyan-700', dot: 'bg-cyan-400' },
    Shopping: { bar: 'bg-blue-400', text: 'text-blue-700', dot: 'bg-blue-400' },
    Personal: { bar: 'bg-violet-400', text: 'text-violet-700', dot: 'bg-violet-400' },
    'Health & Wellness': { bar: 'bg-teal-400', text: 'text-teal-700', dot: 'bg-teal-400' },
    'Social & Fun': { bar: 'bg-pink-400', text: 'text-pink-700', dot: 'bg-pink-400' },
    Travel: { bar: 'bg-rose-400', text: 'text-rose-700', dot: 'bg-rose-400' },
    Savings: { bar: 'bg-emerald-400', text: 'text-emerald-700', dot: 'bg-emerald-400' },
    Investments: { bar: 'bg-indigo-400', text: 'text-indigo-700', dot: 'bg-indigo-400' },
    Sharing: { bar: 'bg-amber-500', text: 'text-amber-700', dot: 'bg-amber-500' },
    Other: { bar: 'bg-slate-400', text: 'text-slate-700', dot: 'bg-slate-400' },
};

const SectionTitle: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
    <div className="flex items-center gap-1.5 px-1 mb-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
        {icon}
        <h2>{children}</h2>
    </div>
);

const Card: React.FC<{
    children: React.ReactNode;
    className?: string;
    onClick?: () => void;
}> = ({ children, className, onClick }) => (
    <div
        onClick={onClick}
        className={cn(
            'p-4 rounded-2xl bg-white border border-slate-200 shadow-xs',
            onClick && 'cursor-pointer hover:border-emerald-300 transition-colors',
            className
        )}
    >
        {children}
    </div>
);

const ChipRow: React.FC<{
    label: string;
    options: { value: string; label: string }[];
    selected: string;
    onSelect: (value: string) => void;
}> = ({ label, options, selected, onSelect }) => (
    <div>
        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">{label}</p>
        <div className="flex flex-wrap gap-1.5">
            {[{ value: 'all', label: 'All' }, ...options].map((opt) => {
                const isSelected = opt.value === selected;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onSelect(opt.value)}
                        className={cn(
                            'px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer',
                            isSelected
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                                : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                        )}
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    </div>
);

const Metric: React.FC<{ label: string; value: string }> = ({ label, value }) => (
    <div>
        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
        <p className="mt-0.5 text-base font-mono font-bold text-slate-900 tracking-tight">{value}</p>
    </div>
);

const CategoryBreakdown: React.FC<{
    expenses: ExpenseRecord[];
    sharedCategoryTotals?: Partial<Record<Category, number>>;
    sharedCategoryCounts?: Partial<Record<Category, number>>;
}> = ({ expenses, sharedCategoryTotals, sharedCategoryCounts }) => {
    const stats = useMemo(() => {
        const local = aggregateByCategory(expenses);
        const totals = new Map<Category, { total: number; count: number }>();
        for (const row of local) {
            const cat = normalizeCategory(row.category);
            const prev = totals.get(cat) ?? { total: 0, count: 0 };
            totals.set(cat, { total: prev.total + row.total, count: prev.count + row.count });
        }
        if (sharedCategoryTotals) {
            for (const [cat, amount] of Object.entries(sharedCategoryTotals) as [Category, number][]) {
                if ((amount ?? 0) <= 0 && (sharedCategoryCounts?.[cat] ?? 0) <= 0) continue;
                const prev = totals.get(cat) ?? { total: 0, count: 0 };
                totals.set(cat, {
                    total: prev.total + (amount ?? 0),
                    count: prev.count + (sharedCategoryCounts?.[cat] ?? 0),
                });
            }
        }
        const grand = Array.from(totals.values()).reduce((s, v) => s + v.total, 0);
        return Array.from(totals.entries())
            .map(([category, v]) => ({
                category,
                total: v.total,
                count: v.count,
                percent: grand > 0 ? (v.total / grand) * 100 : 0,
            }))
            .sort((a, b) => b.total - a.total);
    }, [expenses, sharedCategoryTotals, sharedCategoryCounts]);
    const { format } = useCurrency();

    const hasShared =
        sharedCategoryTotals &&
        Object.values(sharedCategoryTotals).some((v) => (v ?? 0) > 0);

    if (stats.length === 0) {
        return <Card><p className="text-xs text-slate-500">Log some expenses to see where your money went.</p></Card>;
    }

    const grandTotal = stats.reduce((s, c) => s + c.total, 0);

    return (
        <Card className="space-y-3 font-sans">
            {hasShared && (
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-1">
                    <Users className="w-3 h-3 shrink-0" />
                    <span>Includes your share of shared-group spending</span>
                </div>
            )}
            <div className="flex items-baseline justify-between">
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Total</span>
                <span className="text-base font-mono font-bold text-slate-900">{format(grandTotal)}</span>
            </div>

            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                {stats.map((c) => (
                    <div key={c.category} className={cn('h-full', CATEGORY_COLORS[c.category]?.bar || CATEGORY_COLORS.Other.bar)} style={{ width: `${c.percent}%` }} />
                ))}
            </div>

            <div className="space-y-1.5">
                {stats.map((c) => {
                    const color = CATEGORY_COLORS[c.category] || CATEGORY_COLORS.Other;
                    return (
                        <div key={c.category} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className={cn('w-2 h-2 rounded-full shrink-0', color.dot)} />
                                <span className={cn('font-semibold truncate', color.text)}>{c.category}</span>
                                <span className="text-[10px] text-slate-400 font-mono">{c.count}×</span>
                            </div>
                            <div className="flex items-center gap-2.5 font-mono shrink-0">
                                <span className="text-[10px] text-slate-400">{c.percent.toFixed(0)}%</span>
                                <span className="font-bold text-slate-900 text-[11px]">{format(c.total)}</span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </Card>
    );
};

const SpendPaceCard: React.FC<{
    timeScope: TimeScope;
    sharedConsumedALL?: number;
}> = ({ timeScope, sharedConsumedALL = 0 }) => {
    const { stats } = useBudgetCycle();
    const { format } = useCurrency();

    if (!stats) {
        return (
            <Card>
                <p className="text-xs text-slate-500">Set up a budget cycle to see your spending pace.</p>
            </Card>
        );
    }

    const effectiveConsumed = stats.consumed + sharedConsumedALL;
    const daysElapsed = stats.dayNumber;
    const daysTotal = stats.totalDays;
    const projectedByNow = (stats.cycleBudget / daysTotal) * daysElapsed;
    const pace = projectedByNow > 0 ? (effectiveConsumed / projectedByNow) * 100 : 0;
    const isOverPace = pace > 100;
    const barWidth = Math.min(100, Math.max(0, pace));

    return (
        <Card className="space-y-3 font-sans">
            <div className="flex items-start justify-between">
                <div>
                    <div className="flex items-center gap-1.5">
                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Pace</p>
                        {timeScope !== 'cycle' && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 font-medium">
                                Current cycle
                            </span>
                        )}
                    </div>
                    <p className={cn(
                        'text-lg font-mono font-bold mt-0.5 flex items-center gap-1',
                        isOverPace ? 'text-rose-600' : 'text-emerald-600'
                    )}>
                        {isOverPace ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                        {pace.toFixed(0)}%
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                        {isOverPace ? 'ahead of' : 'behind'} pace by {format(Math.abs(effectiveConsumed - projectedByNow))}
                    </p>
                </div>
                <div className="text-right">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Day</p>
                    <p className="text-sm font-mono font-bold text-slate-900">{daysElapsed} of {daysTotal}</p>
                </div>
            </div>

            <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden relative">
                    <div className="absolute top-0 bottom-0 w-px bg-slate-400 z-10" style={{ left: `${(daysElapsed / daysTotal) * 100}%` }} />
                    <div
                        className={cn('h-full rounded-full transition-all', isOverPace ? 'bg-rose-500' : 'bg-emerald-500')}
                        style={{ width: `${barWidth}%` }}
                    />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                    <span>{format(effectiveConsumed)} spent</span>
                    <span>{format(projectedByNow)} expected</span>
                </div>
            </div>
        </Card>
    );
};

const PaymentBehaviorCard: React.FC<{
    expenses: ExpenseRecord[];
    sharedCardALL?: number;
    sharedCashALL?: number;
}> = ({ expenses, sharedCardALL = 0, sharedCashALL = 0 }) => {
    const paidWith = useMemo(() => {
        const base = aggregatePaidWith(expenses);
        const cash = base.cash + sharedCashALL;
        const card = base.card + sharedCardALL;
        const total = cash + card;
        return {
            cash,
            card,
            cashPct: total > 0 ? (cash / total) * 100 : 0,
            cardPct: total > 0 ? (card / total) * 100 : 0,
        };
    }, [expenses, sharedCashALL, sharedCardALL]);
    const { format } = useCurrency();

    if (paidWith.cash + paidWith.card === 0) {
        return (
            <Card>
                <p className="text-xs text-slate-500">Log some expenses to see your cash vs card habits.</p>
            </Card>
        );
    }

    return (
        <Card className="space-y-3 font-sans">
            <div className="flex items-baseline justify-between">
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Cash vs Card</span>
                <span className="text-base font-mono font-bold text-slate-900">{format(paidWith.cash + paidWith.card)}</span>
            </div>

            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                <div className="h-full bg-teal-400" style={{ width: `${paidWith.cashPct}%` }} />
                <div className="h-full bg-rose-400" style={{ width: `${paidWith.cardPct}%` }} />
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="p-2 rounded-xl bg-teal-50/50 border border-teal-100">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-teal-700 uppercase tracking-wider">
                        <Banknote className="w-3 h-3" />
                        Cash
                    </div>
                    <p className="text-sm font-mono font-bold text-teal-800 mt-0.5">{format(paidWith.cash)}</p>
                    <p className="text-[10px] text-teal-600 font-mono">{paidWith.cashPct.toFixed(0)}%</p>
                </div>
                <div className="p-2 rounded-xl bg-rose-50/50 border border-rose-100">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-rose-700 uppercase tracking-wider">
                        <CreditCard className="w-3 h-3" />
                        Card
                    </div>
                    <p className="text-sm font-mono font-bold text-rose-800 mt-0.5">{format(paidWith.card)}</p>
                    <p className="text-[10px] text-rose-600 font-mono">{paidWith.cardPct.toFixed(0)}%</p>
                </div>
            </div>
        </Card>
    );
};

const CashFlowCard: React.FC<{
    expenses: ExpenseRecord[];
    sharedInALL?: number;
    sharedOutALL?: number;
}> = ({ expenses, sharedInALL = 0, sharedOutALL = 0 }) => {
    const { format } = useCurrency();
    const base = useMemo(() => cashFlow(expenses), [expenses]);
    const inALL = base.inALL + sharedInALL;
    const outALL = base.outALL + sharedOutALL;
    const netALL = inALL - outALL;

    return (
        <Card className="space-y-3 font-sans">
            <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                    Cash Flow (Loans & Repayments)
                </span>
                <span className={cn('text-base font-mono font-bold', netALL >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                    {netALL > 0 ? '+' : ''}{format(netALL)}
                </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 uppercase tracking-wider mb-1">
                        <ArrowRightLeft className="w-3 h-3" />
                        In
                    </div>
                    <p className="text-sm font-mono font-bold text-emerald-800">{format(inALL)}</p>
                    <p className="text-[10px] text-emerald-600">Repayments received</p>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-100">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-rose-700 uppercase tracking-wider mb-1">
                        <ArrowRightLeft className="w-3 h-3" />
                        Out
                    </div>
                    <p className="text-sm font-mono font-bold text-rose-800">{format(outALL)}</p>
                    <p className="text-[10px] text-rose-600">Loans & shared advances</p>
                </div>
            </div>
        </Card>
    );
};

const CycleHistorySection: React.FC = () => {
    const { format } = useCurrency();

    const allCycles = useLiveQuery(
        () => db.budgetCycles.orderBy('startDate').reverse().filter((c) => !c.deleted).toArray(),
        []
    );

    if (!allCycles || allCycles.length <= 1) {
        return (
            <Card>
                <p className="text-xs text-slate-500">
                    No past cycles yet. Once you start your next cycle, your surplus and rollovers will appear here.
                </p>
            </Card>
        );
    }

    const pastCycles = allCycles.slice(1);

    return (
        <Card className="p-0 overflow-hidden divide-y divide-slate-100 font-sans">
            {pastCycles.map((cycle) => {
                const surplus = cycle.bufferPoolALL + cycle.travelStashALL;
                return (
                    <div key={cycle.id} className="p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-bold text-slate-900">
                                    {new Date(cycle.startDate).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                                </p>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                    {new Date(cycle.startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – {new Date(cycle.targetEndDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                                </p>
                            </div>
                            <div className="text-right">
                                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Stipend</p>
                                <p className="text-sm font-mono font-bold text-slate-900">{format(cycle.stipendAmountALL)}</p>
                            </div>
                        </div>

                        {surplus > 0 && (
                            <div className="flex items-center gap-2 bg-emerald-50 rounded-xl p-2.5 border border-emerald-100">
                                <PiggyBank className="w-4 h-4 text-emerald-600 shrink-0" />
                                <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-bold text-emerald-800">
                                        Saved {format(surplus)}
                                    </p>
                                    <div className="flex items-center gap-3 mt-1 text-[10px] text-emerald-700 font-mono">
                                        <span>Buffer: {format(cycle.bufferPoolALL)}</span>
                                        <span>Travel Stash: {format(cycle.travelStashALL)}</span>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                );
            })}
        </Card>
    );
};

function filterByScope(
    expenses: ExpenseRecord[],
    scope: TimeScope,
    cycleStart?: string
): ExpenseRecord[] {
    const now = Date.now();

    return expenses
        .filter((e) => {
            if (e.deleted) return false;
            const when = new Date(e.timestamp).getTime();

            if (scope === 'all') return true;

            if (scope === '30d') {
                return now - when <= 30 * 24 * 60 * 60 * 1000;
            }

            if (cycleStart) {
                const cycleMs = parseLocalDate(cycleStart).getTime();
                return when >= cycleMs;
            }
            return true;
        })
        .map((e) => ({
            ...e,
            category: normalizeCategory(e.category, { vendorType: e.vendorType, foodType: e.foodType }),
        }));
}

function getScopeStartMs(scope: TimeScope, cycleStart?: string): number {
    if (scope === 'all') return 0;
    if (scope === '30d') return Date.now() - 30 * 24 * 60 * 60 * 1000;
    return cycleStart ? parseLocalDate(cycleStart).getTime() : 0;
}

export const InsightsView: React.FC = () => {
    const { expenses } = useExpenses();
    const { cycle } = useBudgetCycle();
    const { openDebts } = useDebts();
    const { format } = useCurrency();
    const [timeScope, setTimeScope] = useState<TimeScope>('cycle');
    const [filters, setFilters] = useState<InsightFilters>(DEFAULT_FILTERS);
    const [isDebtsPanelOpen, setIsDebtsPanelOpen] = useState(false);

    const convex = useConvex();
    const groupSummaries: BridgeGroupSummary[] =
        useQuery((api as any).groups?.getMyGroups, {}) || [];

    const { user } = useUser();
    const clerkUserId = user?.id ?? null;
    const displayNames = useMemo(() => {
        const arr: string[] = [];
        if (user?.fullName) arr.push(user.fullName);
        if (user?.firstName && user?.lastName) arr.push(`${user.firstName} ${user.lastName}`);
        if (user?.firstName) arr.push(user.firstName);
        if (user?.username) arr.push(user.username);
        return arr;
    }, [user]);

    const [groupDetailsById, setGroupDetailsById] = useState<Record<string, BridgeGroupDetails | null>>({});
    useEffect(() => {
        let cancelled = false;
        if (groupSummaries.length === 0) {
            setGroupDetailsById({});
            return;
        }
        (async () => {
            const next: Record<string, BridgeGroupDetails | null> = {};
            for (const g of groupSummaries) {
                try {
                    const d: any = await convex.query(
                        (api as any).groups.getGroupDetails,
                        { groupId: g._id as any }
                    );
                    next[g._id] = d ?? null;
                } catch {
                    next[g._id] = null;
                }
            }
            if (!cancelled) setGroupDetailsById(next);
        })();
        return () => {
            cancelled = true;
        };
    }, [convex, groupSummaries.map((g) => g._id).join('|')]);

    const cycleStartMs = cycle ? parseLocalDate(cycle.startDate).getTime() : 0;
    const activeScopeStartMs = useMemo(
        () => getScopeStartMs(timeScope, cycle?.startDate),
        [timeScope, cycle?.startDate]
    );

    const selfMemberIdByGroupId = useMemo(() => {
        const map: Record<string, string> = {};
        for (const g of groupSummaries) {
            const details = groupDetailsById[g._id];
            if (!details) continue;
            const self = findSelfMember(details.members, clerkUserId, displayNames);
            if (self) map[g._id] = self._id;
        }
        return map;
    }, [groupSummaries, groupDetailsById, clerkUserId, displayNames]);

    const cycleRollup: BridgeCycleRollup = useMemo(
        () =>
            buildCycleRollup({
                groupSummaries,
                groupDetailsById,
                cycleStartMs,
                clerkUserId,
                displayNames,
            }),
        [groupSummaries, groupDetailsById, cycleStartMs, clerkUserId, displayNames]
    );

    const rollup: BridgeCycleRollup = useMemo(
        () =>
            buildCycleRollup({
                groupSummaries,
                groupDetailsById,
                cycleStartMs: activeScopeStartMs,
                clerkUserId,
                displayNames,
            }),
        [groupSummaries, groupDetailsById, activeScopeStartMs, clerkUserId, displayNames]
    );

    const computeSharedConsumption = (r: BridgeCycleRollup): {
        myShareOfPaidALL: number;
        totalConsumptionALL: number;
        categoryTotals: Partial<Record<Category, number>>;
        categoryCounts: Partial<Record<Category, number>>;
    } => {
        let myShareOfPaidALL = 0;
        const categoryTotals: Partial<Record<Category, number>> = {};
        const categoryCounts: Partial<Record<Category, number>> = {};

        for (const exp of r.expensesYouPaid) {
            const selfId = selfMemberIdByGroupId[exp.groupId];
            const mySplit = selfId ? exp.splits.find((s) => s.memberId === selfId) : undefined;
            const myShare = mySplit ? mySplit.amountALL : 0;
            myShareOfPaidALL += myShare;
            if (myShare > 0) {
                const cat = mapDivvyCategory(exp.category);
                categoryTotals[cat] = (categoryTotals[cat] ?? 0) + myShare;
                categoryCounts[cat] = (categoryCounts[cat] ?? 0) + 1;
            }
        }

        for (const share of r.yourSharesOfOthersExpenses) {
            if (share.amountALL > 0) {
                categoryTotals[share.category] = (categoryTotals[share.category] ?? 0) + share.amountALL;
                categoryCounts[share.category] = (categoryCounts[share.category] ?? 0) + 1;
            }
        }

        return {
            myShareOfPaidALL,
            totalConsumptionALL: myShareOfPaidALL + r.totalYourSharesALL,
            categoryTotals,
            categoryCounts,
        };
    };

    const cycleSharedStats = useMemo(
        () => computeSharedConsumption(cycleRollup),
        [cycleRollup, selfMemberIdByGroupId]
    );

    const scopedSharedStats = useMemo(
        () => computeSharedConsumption(rollup),
        [rollup, selfMemberIdByGroupId]
    );

    const debtOverview = useMemo(() => {
        const byPerson = new Map<string, number>();
        for (const d of openDebts) {
            const rec = d as typeof d & { divvyExpenseId?: string; divvyGroupId?: string };
            if (rec.divvyExpenseId || rec.divvyGroupId) continue;
            const prev = byPerson.get(d.counterpartyKey) ?? 0;
            byPerson.set(
                d.counterpartyKey,
                prev + (d.direction === 'OwedToMe' ? d.remainingALL : -d.remainingALL)
            );
        }

        let personalOwedToMe = 0;
        let personalIOwe = 0;
        for (const net of byPerson.values()) {
            if (net > 0) personalOwedToMe += net;
            else if (net < 0) personalIOwe += Math.abs(net);
        }

        let sharedOwedToMe = 0;
        let sharedIOwe = 0;
        for (const g of groupSummaries) {
            const net = g.myNetBalanceALL ?? 0;
            if (net > 0) sharedOwedToMe += net;
            else if (net < 0) sharedIOwe += Math.abs(net);
        }

        const owedToMe = personalOwedToMe + sharedOwedToMe;
        const iOwe = personalIOwe + sharedIOwe;
        return {
            peopleCount: byPerson.size,
            groupCount: groupSummaries.length,
            personalNet: personalOwedToMe - personalIOwe,
            sharedNet: sharedOwedToMe - sharedIOwe,
            owedToMe,
            iOwe,
            netPosition: owedToMe - iOwe,
        };
    }, [openDebts, groupSummaries]);

    const scopedExpenses = useMemo(
        () => filterByScope(expenses, timeScope, cycle?.startDate),
        [expenses, timeScope, cycle?.startDate]
    );

    const virtualDivvyExpenses = useMemo<ExpenseRecord[]>(() => {
        const items: ExpenseRecord[] = [];
        for (const exp of rollup.expensesYouPaid) {
            const selfId = selfMemberIdByGroupId[exp.groupId];
            const mySplit = selfId ? exp.splits.find((s) => s.memberId === selfId) : undefined;
            const myShare = mySplit ? mySplit.amountALL : 0;
            if (myShare <= 0) continue;
            items.push({
                id: `divvy-paid-${exp._id}`,
                amount: myShare,
                currency: 'ALL',
                amountInALL: myShare,
                category: mapDivvyCategory(exp.category),
                itemName: `${exp.title} (${exp.groupName})`,
                paidWith: 'Card',
                timestamp: new Date(exp.timestamp).toISOString(),
                isSynced: true,
            });
        }
        for (const share of rollup.yourSharesOfOthersExpenses) {
            if (share.amountALL <= 0) continue;
            items.push({
                id: `divvy-share-${share.groupId}-${share.timestamp}-${share.title}`,
                amount: share.amountALL,
                currency: 'ALL',
                amountInALL: share.amountALL,
                category: share.category,
                itemName: `${share.title} (${share.groupName})`,
                paidWith: 'Card',
                timestamp: new Date(share.timestamp).toISOString(),
                isSynced: true,
            });
        }
        return items;
    }, [rollup, selfMemberIdByGroupId]);

    const combinedExplorableExpenses = useMemo(
        () => [...scopedExpenses, ...virtualDivvyExpenses],
        [scopedExpenses, virtualDivvyExpenses]
    );

    const filtered = useMemo(
        () => filterExpenses(combinedExplorableExpenses, filters),
        [combinedExplorableExpenses, filters]
    );
    const filteredAgg = useMemo(() => aggregate(filtered), [filtered]);
    const monthOptions = useMemo(
        () => getMonthOptions(combinedExplorableExpenses),
        [combinedExplorableExpenses]
    );
    const outflow = useMemo(() => totalOutflow(scopedExpenses), [scopedExpenses]);
    const spendBudget = useMemo(() => spendAgainstBudget(scopedExpenses), [scopedExpenses]);

    const sharedOutflowForRange = useMemo(
        () =>
            rollup.totalExpensesYouPaidALL +
            rollup.totalSettlementsOutALL -
            rollup.totalSettlementsInALL,
        [rollup]
    );

    const sharedCardALL = useMemo(() => {
        let sum = 0;
        for (const e of rollup.expensesYouPaid) {
            if ((e.paidWith ?? 'Card') === 'Card') sum += e.myPaidALL ?? e.amountInALL;
        }
        for (const s of rollup.settlementsOut) if ((s.paidWith ?? 'Cash') === 'Card') sum += s.amountALL;
        for (const s of rollup.settlementsIn) if ((s.paidWith ?? 'Cash') === 'Card') sum -= s.amountALL;
        return Math.max(0, sum);
    }, [rollup]);

    const sharedCashALL = useMemo(() => {
        let sum = 0;
        for (const e of rollup.expensesYouPaid) {
            if (e.paidWith === 'Cash') sum += e.myPaidALL ?? e.amountInALL;
        }
        for (const s of rollup.settlementsOut) if ((s.paidWith ?? 'Cash') === 'Cash') sum += s.amountALL;
        for (const s of rollup.settlementsIn) if ((s.paidWith ?? 'Cash') === 'Cash') sum -= s.amountALL;
        return Math.max(0, sum);
    }, [rollup]);

    const sharedIn = useMemo(() => rollup.totalSettlementsInALL, [rollup]);
    const sharedOut = useMemo(() => {
        const frontedForOthersALL = Math.max(
            0,
            rollup.totalExpensesYouPaidALL - scopedSharedStats.myShareOfPaidALL
        );
        return rollup.totalSettlementsOutALL + frontedForOthersALL;
    }, [rollup, scopedSharedStats.myShareOfPaidALL]);

    const update = (key: keyof InsightFilters) => (value: string) =>
        setFilters((prev) => ({ ...prev, [key]: value }));

    const hasActiveFilters = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

    return (
        <div className="w-full max-w-md mx-auto px-4 py-4 space-y-6 font-sans">
            <DebtsPanel
                isOpen={isDebtsPanelOpen}
                onClose={() => setIsDebtsPanelOpen(false)}
            />

            <div className="-mx-4 px-4 pt-1 pb-2">
                <div className="flex items-center p-1 rounded-2xl bg-slate-100 border border-slate-200">
                    {SCOPES.map((s) => {
                        const active = timeScope === s.id;
                        return (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => setTimeScope(s.id)}
                                className={cn(
                                    'flex-1 py-2 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer',
                                    active
                                        ? 'bg-white text-emerald-700 shadow-xs'
                                        : 'text-slate-500 hover:text-slate-700'
                                )}
                            >
                                {s.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <section>
                <SectionTitle icon={<HandCoins className="w-3.5 h-3.5 text-slate-400" />}>
                    Debts Overview
                </SectionTitle>
                <Card
                    onClick={() => setIsDebtsPanelOpen(true)}
                    className="space-y-3"
                >
                    <div className="grid grid-cols-3 gap-2 pb-3 border-b border-slate-100">
                        <div>
                            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">I Owe</span>
                            <p className="text-sm font-mono font-bold text-rose-600 mt-0.5">
                                {format(debtOverview.iOwe)}
                            </p>
                        </div>
                        <div>
                            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Owed to Me</span>
                            <p className="text-sm font-mono font-bold text-emerald-600 mt-0.5">
                                {format(debtOverview.owedToMe)}
                            </p>
                        </div>
                        <div>
                            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Net Position</span>
                            <p className={cn('text-sm font-mono font-bold mt-0.5', debtOverview.netPosition >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                                {debtOverview.netPosition > 0 ? '+' : ''}{format(debtOverview.netPosition)}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between text-slate-500">
                            <span>Personal Debts ({debtOverview.peopleCount})</span>
                            <span className={cn('font-mono font-bold', debtOverview.personalNet >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                                {debtOverview.personalNet > 0 ? '+' : ''}{format(debtOverview.personalNet)}
                            </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-500">
                            <span className="inline-flex items-center gap-1">
                                <Users className="w-3 h-3 text-slate-400" />
                                Divvy Groups ({debtOverview.groupCount})
                            </span>
                            <span className={cn('font-mono font-bold', debtOverview.sharedNet >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                                {debtOverview.sharedNet > 0 ? '+' : ''}{format(debtOverview.sharedNet)}
                            </span>
                        </div>
                    </div>
                </Card>
            </section>

            <section>
                <SectionTitle icon={<TrendingUp className="w-3.5 h-3.5 text-slate-400" />}>
                    Spend Pace
                </SectionTitle>
                <SpendPaceCard
                    timeScope={timeScope}
                    sharedConsumedALL={cycleSharedStats.totalConsumptionALL}
                />
            </section>

            <section>
                <SectionTitle icon={<PieChart className="w-3.5 h-3.5 text-slate-400" />}>
                    Outflow & Budget
                </SectionTitle>
                <Card className="space-y-2">
                    <div className="flex items-baseline justify-between">
                        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Budgeted spend</span>
                        <span className="text-lg font-mono font-bold text-slate-900">
                            {format(spendBudget + scopedSharedStats.totalConsumptionALL)}
                        </span>
                    </div>
                    {scopedSharedStats.totalConsumptionALL > 0 && (
                        <div className="space-y-1 text-[10px] text-slate-500">
                            <div className="flex items-center justify-between">
                                <span>Local personal</span>
                                <span className="font-mono">{format(spendBudget)}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1">
                                    <Users className="w-3 h-3 text-slate-400" />
                                    Your share in shared groups
                                </span>
                                <span className="font-mono">{format(scopedSharedStats.totalConsumptionALL)}</span>
                            </div>
                        </div>
                    )}
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                        {timeScope === 'cycle'
                            ? 'Regular consumption this cycle (matches the "spent" number on the Budget tab, including your share of group expenses). Excludes rent, loans, and reconciliation corrections.'
                            : timeScope === '30d'
                                ? 'Regular consumption across the last 30 days, including your share of group expenses. Excludes rent, loans, and reconciliation corrections.'
                                : 'Regular consumption across all logged time, including your share of group expenses. Excludes rent, loans, and reconciliation corrections.'}
                    </p>
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Total outflow</span>
                        <span className="text-sm font-mono font-bold text-slate-700">{format(outflow + sharedOutflowForRange)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>Local</span>
                        <span className="font-mono">{format(outflow)}</span>
                    </div>
                    {sharedOutflowForRange !== 0 && (
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                                <Users className="w-3 h-3 text-slate-400" />
                                Via shared groups
                            </span>
                            <span className="font-mono">{format(sharedOutflowForRange)}</span>
                        </div>
                    )}
                    <p className="text-[10px] text-slate-400">
                        Every penny that left your wallet, including rent, shared-group spending, and settlements. Excludes loans and reconciliation.
                    </p>
                </Card>
            </section>

            <section>
                <SectionTitle icon={<Banknote className="w-3.5 h-3.5 text-slate-400" />}>
                    Cash vs Card
                </SectionTitle>
                <PaymentBehaviorCard
                    expenses={scopedExpenses}
                    sharedCardALL={sharedCardALL}
                    sharedCashALL={sharedCashALL}
                />
            </section>

            <section>
                <SectionTitle icon={<ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />}>
                    Cash Flow
                </SectionTitle>
                <CashFlowCard
                    expenses={scopedExpenses}
                    sharedInALL={sharedIn}
                    sharedOutALL={sharedOut}
                />
            </section>

            <section>
                <SectionTitle icon={<PieChart className="w-3.5 h-3.5 text-slate-400" />}>
                    Where your money went
                </SectionTitle>
                <CategoryBreakdown
                    expenses={scopedExpenses}
                    sharedCategoryTotals={scopedSharedStats.categoryTotals}
                    sharedCategoryCounts={scopedSharedStats.categoryCounts}
                />
            </section>

            <section>
                <SectionTitle icon={<ListFilter className="w-3.5 h-3.5 text-slate-400" />}>
                    Explore your data
                </SectionTitle>
                <Card className="space-y-4">
                    <ChipRow
                        label="Category"
                        options={CATEGORIES.map((c) => ({ value: c, label: c }))}
                        selected={filters.category}
                        onSelect={update('category')}
                    />
                    <ChipRow
                        label="Payment Source"
                        options={[{ value: 'Cash', label: 'Cash' }, { value: 'Card', label: 'Card' }]}
                        selected={filters.paidWith}
                        onSelect={update('paidWith')}
                    />
                    {monthOptions.length > 0 && (
                        <ChipRow
                            label="Month"
                            options={monthOptions
                                .slice(0, 6)
                                .map((m) => ({ value: m, label: monthLabel(m) }))}
                            selected={filters.month}
                            onSelect={update('month')}
                        />
                    )}

                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={() => setFilters(DEFAULT_FILTERS)}
                            className="text-[11px] text-emerald-600 hover:underline cursor-pointer"
                        >
                            Clear filters
                        </button>
                    )}

                    <div className="pt-3 border-t border-slate-100">
                        {filtered.length === 0 ? (
                            <p className="text-xs text-slate-500">
                                No expenses match these filters.
                            </p>
                        ) : (
                            <div className="grid grid-cols-2 gap-4">
                                <Metric label="Total" value={format(filteredAgg.total)} />
                                <Metric label="Entries" value={String(filteredAgg.count)} />
                                <Metric label="Average" value={format(filteredAgg.average)} />
                            </div>
                        )}
                    </div>
                </Card>
                <p className="text-[10px] text-slate-400 px-1 mt-2">
                    Totals use each expense's value converted to your current currency, including your share of shared-group expenses.
                </p>
            </section>

            <section>
                <SectionTitle icon={<History className="w-3.5 h-3.5 text-slate-400" />}>
                    Past Cycles
                </SectionTitle>
                <CycleHistorySection />
            </section>
        </div>
    );
};