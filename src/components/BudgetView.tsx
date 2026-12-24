// src/components/BudgetView.tsx
import React, { useState, useRef } from 'react';
import {
  CalendarDays,
  Landmark,
  Pencil,
  PiggyBank,
  RefreshCw,
  Wallet,
  Banknote,
  X,
  Info,
  TriangleAlert,
  CircleCheck,
  Check,
  Search,
  Plus,
  Trash2,
  TrendingUp,
  Users,
  ChevronDown,
  Clock,
} from 'lucide-react';
import type { BucketAutoRule, BudgetCycle, CustomAccount, FundingBucket, PaymentSource } from '../types';
import { addExpense, saveBudgetCycle } from '../db';
import { useBudgetCycle } from '../hooks/useBudgetCycle';
import { useDebts } from '../hooks/useDebts';
import { useExpenses } from '../hooks/useExpenses';
import { useCurrency } from '../hooks/useCurrency';
import { convertToALL, convertFromALL } from '../utils/currency';
import { addDays, toDateInputValue } from '../utils/budget';
import { cn } from '../utils/cn';
import { DebtsPanel } from './DebtsPanel';
import { BigExpensesCard } from './BigExpensesCard';
import { AuditPanel } from './AuditPanel';
import { DebtsAndSharedCard } from './DivvyNetBalancesCard';

type FormMode = 'first' | 'next' | 'edit';
type BucketKey = FundingBucket;

interface FormValues {
  stipend: string;
  startDate: string;
  endDate: string;
  startingBalance: string;
  startingCash: string;
  extraCash: string;
  travelStash: string;
  savings: string;
  investments: string;
  sharing: string;
  plannedBig: string;
}

const inputClass =
  'w-full min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white transition-colors';

const dateInputClass =
  'block w-full min-w-0 max-w-full appearance-none bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-500 focus:bg-white transition-colors';

const Field: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, hint, children }) => (
  <label className="block space-y-1 min-w-0 font-sans">
    <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
      {label}
    </span>
    {children}
    {hint && <span className="block text-[10px] text-slate-400 mt-1">{hint}</span>}
  </label>
);

const BUCKET_META: Array<{
  key: BucketKey;
  label: string;
  cycleField: 'travelStashALL' | 'savingsALL' | 'investmentsALL' | 'sharingALL';
  spentField: 'travelSpent' | 'savingsSpent' | 'investmentsSpent' | 'sharingSpent';
  icon: React.ReactNode;
}> = [
  {
    key: 'travel',
    label: 'Travel / Dream',
    cycleField: 'travelStashALL',
    spentField: 'travelSpent',
    icon: <PiggyBank className="w-4 h-4 text-rose-600" />,
  },
  {
    key: 'savings',
    label: 'Savings',
    cycleField: 'savingsALL',
    spentField: 'savingsSpent',
    icon: <Landmark className="w-4 h-4 text-emerald-600" />,
  },
  {
    key: 'investments',
    label: 'Investments',
    cycleField: 'investmentsALL',
    spentField: 'investmentsSpent',
    icon: <TrendingUp className="w-4 h-4 text-indigo-600" />,
  },
  {
    key: 'sharing',
    label: 'Sharing',
    cycleField: 'sharingALL',
    spentField: 'sharingSpent',
    icon: <Users className="w-4 h-4 text-amber-600" />,
  },
];

const formatRuleDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const BucketRulesManager: React.FC<{
  cycle: BudgetCycle;
}> = ({ cycle }) => {
  const todayStr = toDateInputValue(new Date());
  const [showAdd, setShowAdd] = useState(false);
  const [ruleBucket, setRuleBucket] = useState<FundingBucket>('travel');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(toDateInputValue(addDays(new Date(), 7)));
  const [formError, setFormError] = useState<string | null>(null);

  const rules = cycle.bucketRules ?? [];

  const handleAddRule = async () => {
    setFormError(null);
    if (!startDate || !endDate || endDate < startDate) {
      setFormError('End date must be on or after start date.');
      return;
    }

    const newRule: BucketAutoRule = {
      id: crypto.randomUUID(),
      bucket: ruleBucket,
      startDate,
      endDate,
      enabled: true,
    };

    await saveBudgetCycle({
      ...cycle,
      bucketRules: [...rules, newRule],
    });

    setShowAdd(false);
  };

  const handleToggleRule = async (ruleId: string) => {
    const next = rules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r
    );
    await saveBudgetCycle({
      ...cycle,
      bucketRules: next,
    });
  };

  const handleDeleteRule = async (ruleId: string) => {
    const next = rules.filter((r) => r.id !== ruleId);
    await saveBudgetCycle({
      ...cycle,
      bucketRules: next,
    });
  };

  return (
    <div className="pt-3 border-t border-slate-100 space-y-2 font-sans">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
          <Clock className="w-3 h-3" />
          Auto-assign by date
        </span>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowAdd((v) => !v);
          }}
          className="text-[10px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          {showAdd ? 'Close' : 'Add dates'}
        </button>
      </div>

      {showAdd && (
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
          <Field label="Default Bucket">
            <select
              value={ruleBucket}
              onChange={(e) => setRuleBucket(e.target.value as FundingBucket)}
              className="w-full min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
            >
              {BUCKET_META.map((b) => (
                <option key={b.key} value={b.key}>
                  {b.label}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Window start">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={dateInputClass}
              />
            </Field>
            <Field label="Window end">
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={dateInputClass}
              />
            </Field>
          </div>

          <p className="text-[10px] text-slate-400 leading-snug">
            New entries in this window use this bucket, from the first day you log something. Your
            share of Divvy expenses dated in the window counts too, while the rule is on.
          </p>

          {formError && <p className="text-[10px] text-rose-600 font-semibold">{formError}</p>}

          <button
            type="button"
            onClick={handleAddRule}
            className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer transition-colors"
          >
            Save Rule
          </button>
        </div>
      )}

      {rules.map((r) => {
        const meta = BUCKET_META.find((b) => b.key === r.bucket) ?? BUCKET_META[0];
        return (
          <div
            key={r.id}
            className={cn(
              'p-2.5 rounded-2xl border flex items-center justify-between gap-2 text-xs',
              r.enabled
                ? 'bg-slate-50 border-slate-200'
                : 'bg-slate-50/50 border-slate-200/60 opacity-60'
            )}
          >
            <div className="min-w-0">
              <p className="font-bold text-slate-900 truncate">{meta.label}</p>
              <p className="text-[10px] font-mono text-slate-500 truncate">
                {formatRuleDay(r.effectiveStartDate ?? r.startDate)} to {formatRuleDay(r.endDate)}
                {r.effectiveStartDate && ', started'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleToggleRule(r.id)}
                className={cn(
                  'px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer',
                  r.enabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-500'
                )}
              >
                {r.enabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteRule(r.id)}
                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const MoneyBucketsModal: React.FC<{
  isOpen: boolean;
  initialBucket: BucketKey;
  onClose: () => void;
  cycle: BudgetCycle;
  bucketBalances: Record<BucketKey, number>;
  freeToSpend: number;
}> = ({ isOpen, initialBucket, onClose, cycle, bucketBalances, freeToSpend }) => {
  const [selectedBucket, setSelectedBucket] = useState<BucketKey>(initialBucket);
  const [amountStr, setAmountStr] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const { currency, format } = useCurrency();

  React.useEffect(() => {
    if (isOpen) {
      setSelectedBucket(initialBucket);
      setAmountStr('');
    }
  }, [isOpen, initialBucket]);

  if (!isOpen) return null;

  const meta = BUCKET_META.find((b) => b.key === selectedBucket) ?? BUCKET_META[0];
  const currentBalance = bucketBalances[selectedBucket] ?? 0;
  const parsedInput = parseFloat(amountStr.replace(/,/g, '.'));
  const hasAmount = !Number.isNaN(parsedInput) && parsedInput > 0;
  const amountALL = hasAmount ? convertToALL(parsedInput, currency) : 0;

  const exceedsBalance = amountALL > currentBalance + 0.5;
  const exceedsFree = amountALL > freeToSpend + 0.5;

  const moveMoney = async (direction: 1 | -1) => {
    if (!hasAmount || isSaving || (direction === -1 && exceedsBalance)) return;
    setIsSaving(true);
    try {
      const delta = amountALL * direction;
      await saveBudgetCycle({
        ...cycle,
        [meta.cycleField]: Math.max(0, (cycle[meta.cycleField] ?? 0) + delta),
        bufferPoolALL: cycle.bufferPoolALL - delta,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl p-5 shadow-xl space-y-4 font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center">
              {meta.icon}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{meta.label}</h3>
              <p className="text-[11px] text-slate-500">{format(freeToSpend)} free to spend</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {BUCKET_META.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setSelectedBucket(b.key)}
              className={cn(
                'py-2 px-2.5 rounded-xl border text-xs font-bold text-left cursor-pointer transition-all',
                selectedBucket === b.key
                  ? 'bg-indigo-50 border-indigo-400 text-indigo-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              )}
            >
              <span className="block truncate">{b.label}</span>
              <span className="block font-mono font-semibold text-[11px] opacity-80">
                {format(bucketBalances[b.key])}
              </span>
            </button>
          ))}
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void moveMoney(1);
          }}
        >
          <Field label={`Amount (${currency})`}>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              autoFocus
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0"
              className={cn(inputClass, 'py-3 text-2xl font-bold')}
            />
          </Field>
          <div className="grid grid-cols-4 gap-1.5">
            {(currency === 'ALL' ? [500, 1000, 2000, 5000] : [5, 10, 20, 50]).map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => setAmountStr(String((hasAmount ? parsedInput : 0) + step))}
                className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-mono font-semibold text-slate-600 cursor-pointer transition-colors"
              >
                +{step}
              </button>
            ))}
          </div>
          {hasAmount && (
            <p className={cn('text-[11px] leading-relaxed', exceedsFree ? 'text-amber-700' : 'text-slate-500')}>
              {exceedsFree
                ? `Adding this is ${format(amountALL - freeToSpend)} more than you have free to spend.`
                : `Adding this leaves ${format(freeToSpend - amountALL)} free to spend.`}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => void moveMoney(-1)}
              disabled={isSaving || !hasAmount || exceedsBalance}
              className="py-3 rounded-2xl bg-white border border-slate-200 text-slate-600 text-sm font-semibold cursor-pointer hover:bg-slate-50 disabled:opacity-50"
            >
              Take out
            </button>
            <button
              type="submit"
              disabled={isSaving || !hasAmount}
              className="py-3 rounded-2xl bg-emerald-600 text-white text-sm font-bold cursor-pointer hover:bg-emerald-700 disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ReconcileRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  estimated: number;
  paidWith: PaymentSource;
}> = ({ icon, label, estimated, paidWith }) => {
  const [actualStr, setActualStr] = useState('');
  const [isReconciling, setIsReconciling] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const dismissedValueRef = useRef<string | null>(null);
  const { currency, format } = useCurrency();

  const parsedActual = parseFloat(actualStr.replace(/,/g, '.'));
  const hasActual = actualStr.trim() !== '' && !Number.isNaN(parsedActual);
  const actualALL = hasActual ? convertToALL(parsedActual, currency) : 0;
  const varianceALL = hasActual ? actualALL - estimated : 0;
  const matches = hasActual && Math.abs(varianceALL) < 1;
  const amountToLogALL = hasActual ? estimated - actualALL : 0;
  const hasDiscrepancy = hasActual && !matches && Math.abs(amountToLogALL) >= 1;

  const handleReconcile = async () => {
    if (!hasDiscrepancy) return;
    setIsReconciling(true);
    await addExpense({
      amount: amountToLogALL,
      currency: 'ALL',
      category: 'Other',
      paidWith,
      itemName: 'Balance Reconciliation',
    });
    setActualStr('');
    setShowDialog(false);
    dismissedValueRef.current = null;
    setIsReconciling(false);
  };

  const handleBlur = () => {
    if (!hasDiscrepancy) return;
    if (dismissedValueRef.current === actualStr) return;
    setShowDialog(true);
  };

  return (
    <div className="space-y-2 font-sans">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
        {icon}
        <span>{label}</span>
      </div>
      <div>
        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Expected</p>
        <p className="text-base font-mono font-bold text-slate-900">{format(estimated)}</p>
      </div>
      <input
        type="number"
        inputMode="decimal"
        step="any"
        value={actualStr}
        onChange={(e) => setActualStr(e.target.value)}
        onBlur={handleBlur}
        placeholder={`Actual (${currency})`}
        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white"
      />

      {hasActual && matches && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1.5">
          <CircleCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Matches</span>
        </div>
      )}

      {hasActual && !matches && (
        <div className="flex flex-col gap-1.5 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
          <div className="flex items-start gap-1.5">
            <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              {varianceALL < 0
                ? `${format(Math.abs(varianceALL))} less than expected.`
                : `${format(varianceALL)} more than expected.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowDialog(true)}
            className="bg-amber-100 hover:bg-amber-200 text-amber-800 py-1 px-2 rounded-lg font-bold transition-colors text-center cursor-pointer text-[10px]"
          >
            Log {format(Math.abs(amountToLogALL))}
          </button>
        </div>
      )}

      {showDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
          onClick={() => {
            dismissedValueRef.current = actualStr;
            setShowDialog(false);
          }}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <TriangleAlert className="w-5 h-5 text-amber-500" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">Log a {label} discrepancy?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Pulse expects {format(estimated)} in {label.toLowerCase()}, but you entered {format(actualALL)}.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Effect on balance</p>
              <p className={cn('text-lg font-mono font-bold mt-0.5', amountToLogALL > 0 ? 'text-rose-600' : 'text-emerald-600')}>
                {amountToLogALL > 0 ? '−' : '+'}
                {format(Math.abs(amountToLogALL))}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  dismissedValueRef.current = actualStr;
                  setShowDialog(false);
                }}
                className="py-2.5 rounded-2xl bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer hover:bg-slate-50"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={handleReconcile}
                disabled={isReconciling}
                className="py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 hover:bg-emerald-700"
              >
                <Check className="w-3.5 h-3.5" />
                {isReconciling ? 'Logging…' : 'Log it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const CustomAccountsManager: React.FC<{
  cycle: BudgetCycle;
  liveAccounts: CustomAccount[];
}> = ({ cycle, liveAccounts }) => {
  const { currency: defaultCurrency, format } = useCurrency();
  const [showAddForm, setShowAddForm] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [accountCurrency, setAccountCurrency] = useState<string>(defaultCurrency);
  const [accountNativeBalance, setAccountNativeBalance] = useState('');

  React.useEffect(() => {
    setAccountCurrency(defaultCurrency);
  }, [defaultCurrency]);

  const customAccounts = cycle.customAccounts || [];

  const handleAddAccount = async () => {
    if (!accountName.trim() || !accountNativeBalance) return;
    const newAcc: CustomAccount = {
      id: crypto.randomUUID(),
      name: accountName.trim(),
      currency: accountCurrency,
      nativeBalance: parseFloat(accountNativeBalance) || 0,
      lastUpdated: new Date().toISOString(),
    };

    await saveBudgetCycle({
      ...cycle,
      customAccounts: [...customAccounts, newAcc],
    });

    setAccountName('');
    setAccountNativeBalance('');
    setShowAddForm(false);
  };

  const handleUpdateBalance = async (accId: string, newBalanceStr: string) => {
    const val = parseFloat(newBalanceStr);
    if (Number.isNaN(val)) return;
    // Blurring without a change must not reset lastUpdated: that would drop
    // the Divvy expenses already deducted from this account.
    if (liveAccounts.find((acc) => acc.id === accId)?.nativeBalance === val) return;

    const updated = customAccounts.map((acc) =>
      acc.id === accId
        ? { ...acc, nativeBalance: val, lastUpdated: new Date().toISOString() }
        : acc
    );

    await saveBudgetCycle({
      ...cycle,
      customAccounts: updated,
    });
  };

  const handleDeleteAccount = async (accId: string) => {
    const filtered = customAccounts.filter((acc) => acc.id !== accId);
    await saveBudgetCycle({
      ...cycle,
      customAccounts: filtered,
    });
  };

  return (
    <div className="pt-3 border-t border-slate-100 space-y-2.5 font-sans">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
          Auxiliary Accounts ({customAccounts.length})
        </p>
        <button
          type="button"
          onClick={() => setShowAddForm(!showAddForm)}
          className="text-[10px] font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          {showAddForm ? 'Close' : 'Add Account'}
        </button>
      </div>

      {showAddForm && (
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <Field label="Account name">
            <input
              type="text"
              placeholder="e.g., Wise, BKT, Chase"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              className="w-full min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-sans text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Currency">
              <select
                value={accountCurrency}
                onChange={(e) => setAccountCurrency(e.target.value)}
                className="w-full min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-500 transition-colors"
              >
                <option value="ALL">ALL (L)</option>
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </Field>
            <Field label="Balance">
              <input
                type="number"
                inputMode="decimal"
                step="any"
                placeholder="0"
                value={accountNativeBalance}
                onChange={(e) => setAccountNativeBalance(e.target.value)}
                className="w-full min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </Field>
          </div>
          <button
            type="button"
            onClick={handleAddAccount}
            className="w-full py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer transition-colors"
          >
            Save Account
          </button>
        </div>
      )}

      {liveAccounts.map((acc) => {
        const converted = convertToALL(acc.nativeBalance, acc.currency);
        return (
          <div
            key={acc.id}
            className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{acc.name}</p>
              <p className="text-[10px] text-slate-400 font-mono">
                Native: {acc.nativeBalance} {acc.currency}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right">
                <input
                  type="number"
                  step="any"
                  key={acc.nativeBalance}
                  defaultValue={acc.nativeBalance}
                  onBlur={(e) => handleUpdateBalance(acc.id, e.target.value)}
                  className="w-20 px-2 py-1 rounded-lg bg-white border border-slate-200 font-mono text-xs font-bold text-right text-slate-900 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                  ≈ {format(converted)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteAccount(acc.id)}
                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface CycleFormProps {
  title: string;
  submitLabel: string;
  notice?: string;
  initial: FormValues;
  mustStartAfter?: string;
  onSubmit: (values: Omit<BudgetCycle, 'id'>) => Promise<void>;
  onCancel?: () => void;
}

const CycleForm: React.FC<CycleFormProps> = ({
  title,
  submitLabel,
  notice,
  initial,
  mustStartAfter,
  onSubmit,
  onCancel,
}) => {
  const [values, setValues] = useState<FormValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const { currency } = useCurrency();

  const update = (key: keyof FormValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const stipendInput = parseFloat(values.stipend);
    if (!stipendInput || stipendInput <= 0) {
      setError('Enter your stipend amount.');
      return;
    }
    if (!values.startDate || !values.endDate) {
      setError('Pick both a start date and a next payday date.');
      return;
    }
    if (values.endDate <= values.startDate) {
      setError('The next payday must be after the start date.');
      return;
    }
    if (mustStartAfter && values.startDate <= mustStartAfter) {
      setError('The new cycle must start after the current one started.');
      return;
    }

    try {
      setIsSaving(true);
      await onSubmit({
        startDate: values.startDate,
        targetEndDate: values.endDate,
        stipendAmountALL: convertToALL(stipendInput, currency),
        startingRaiffeisenBalanceALL: convertToALL(parseFloat(values.startingBalance) || 0, currency),
        startingCashALL: convertToALL(parseFloat(values.startingCash) || 0, currency),
        bufferPoolALL: convertToALL(parseFloat(values.extraCash) || 0, currency),
        travelStashALL: convertToALL(parseFloat(values.travelStash) || 0, currency),
        savingsALL: convertToALL(parseFloat(values.savings) || 0, currency),
        investmentsALL: convertToALL(parseFloat(values.investments) || 0, currency),
        sharingALL: convertToALL(parseFloat(values.sharing) || 0, currency),
        plannedBigExpensesALL: convertToALL(parseFloat(values.plannedBig) || 0, currency),
      });
    } catch (err) {
      console.error('Failed to save budget cycle:', err);
      setError('Could not save. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4 font-sans"
    >
      <h2 className="text-base font-bold text-slate-900">{title}</h2>

      {notice && (
        <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
          {notice}
        </p>
      )}

      <Field label={`Stipend (${currency})`}>
        <input
          type="number"
          inputMode="decimal"
          step="any"
          value={values.stipend}
          onChange={update('stipend')}
          placeholder="0"
          className={inputClass}
        />
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label="Cycle start">
          <input
            type="date"
            value={values.startDate}
            onChange={update('startDate')}
            className={dateInputClass}
          />
        </Field>
        <Field label="Next payday">
          <input
            type="date"
            value={values.endDate}
            onChange={update('endDate')}
            className={dateInputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label={`Bank at start (${currency})`} hint="Raiffeisen balance when cycle starts.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.startingBalance}
            onChange={update('startingBalance')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
        <Field label={`Cash at start (${currency})`} hint="Cash in your pocket when cycle starts.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.startingCash}
            onChange={update('startingCash')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label={`Travel / Dream (${currency})`} hint="Held back from Free to spend.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.travelStash}
            onChange={update('travelStash')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
        <Field label={`Savings (${currency})`} hint="Reserve / savings bucket.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.savings}
            onChange={update('savings')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label={`Investments (${currency})`} hint="Investment bucket balance.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.investments}
            onChange={update('investments')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
        <Field label={`Sharing (${currency})`} hint="Shared fronting / reimbursement bucket.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.sharing}
            onChange={update('sharing')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label={`Budget Additions (${currency})`} hint="Legacy field. Real extra money belongs in Bank/Cash at start.">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.extraCash}
            onChange={update('extraCash')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
        <Field
          label={`Planned big expenses (${currency})`}
          hint="Rent, utilities, insurance — total for the whole cycle."
        >
          <input
            type="number"
            inputMode="decimal"
            step="any"
            value={values.plannedBig}
            onChange={update('plannedBig')}
            placeholder="0"
            className={inputClass}
          />
        </Field>
      </div>

      {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

      <div className="space-y-2 pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="w-full py-3 rounded-2xl font-bold text-sm bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer transition-all disabled:opacity-60 shadow-sm"
        >
          {submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 rounded-2xl text-xs font-semibold text-slate-500 hover:text-slate-900 bg-slate-50 border border-slate-200 cursor-pointer transition-colors"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
};

const InfoModal: React.FC<{ title: string; description: string; onClose: () => void }> = ({ title, description, onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm" onClick={onClose}>
    <div className="w-full max-w-xs bg-white border border-slate-200 rounded-3xl p-5 shadow-xl space-y-3 font-sans" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between"><h3 className="text-base font-bold text-slate-900">{title}</h3><button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100"><X className="w-4 h-4" /></button></div>
      <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
      <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-100">Got it</button>
    </div>
  </div>
);

const StatTile: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  negative?: boolean;
  onClick?: () => void;
  showInfo?: boolean;
}> = ({ icon, label, value, sub, negative, onClick, showInfo }) => (
  <div onClick={onClick} className={cn('p-3 rounded-2xl bg-white border border-slate-200 shadow-sm min-w-0 relative font-sans', onClick && 'cursor-pointer hover:border-emerald-300 transition-colors')}>
    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
      <div className="flex items-center gap-1.5 truncate">{icon} <span className="truncate">{label}</span></div>
      {showInfo && <Info className="w-3 h-3 text-slate-400" />}
    </div>
    <p className={cn('text-base sm:text-lg font-mono font-bold tracking-tight truncate', negative ? 'text-rose-600' : 'text-slate-900')}>{value}</p>
    {sub && <p className="text-[10px] text-slate-400 mt-0.5 truncate">{sub}</p>}
  </div>
);

export const BudgetView: React.FC = () => {
  const { cycle, stats, isLoading } = useBudgetCycle();
  const { openDebts } = useDebts();
  const { expenses } = useExpenses();
  const { currency, format } = useCurrency();

  const [formMode, setFormMode] = useState<FormMode | null>(null);
  const [isDebtsOpen, setIsDebtsOpen] = useState(false);
  const [selectedCounterparty, setSelectedCounterparty] = useState<string | null>(null);
  const [bucketModalState, setBucketModalState] = useState<{ open: boolean; bucket: BucketKey }>({
    open: false,
    bucket: 'travel',
  });
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<{ title: string; description: string } | null>(null);

  if (isLoading) return <div className="w-full max-w-md mx-auto px-4 py-10 text-center text-xs text-slate-500 font-sans">Loading…</div>;

  const today = new Date();

  const formatInputFromALL = (amountALL: number): string => {
    const converted = convertFromALL(amountALL, currency);
    return String(currency === 'ALL' ? Math.round(converted) : Math.round(converted * 100) / 100);
  };

  const saveCycle = (mode: FormMode) => async (values: Omit<BudgetCycle, 'id'>) => {
    if (mode === 'edit' && cycle) {
      await saveBudgetCycle({ ...cycle, ...values });
    } else {
      const now = new Date().toISOString();
      await saveBudgetCycle({
        id: crypto.randomUUID(),
        ...values,
        bucketRules: (mode === 'next' && cycle?.bucketRules) || [],
        customAccounts:
          mode === 'next' && stats
            ? stats.auxAccounts.map((acc) => ({ ...acc, lastUpdated: now }))
            : [],
      });
    }
    setFormMode(null);
  };

  const handleOpenDebtsPanel = (counterpartyName?: string | unknown) => {
    if (typeof counterpartyName === 'string' && counterpartyName.trim().length > 0) {
      setSelectedCounterparty(counterpartyName.trim());
    } else {
      setSelectedCounterparty(null);
    }
    setIsDebtsOpen(true);
  };

  if (!cycle || !stats) {
    return (
      <div className="w-full max-w-md mx-auto px-3 sm:px-4 py-4 font-sans">
        <CycleForm
          key={`first-${currency}`}
          title="Set up your first cycle"
          submitLabel="Start tracking"
          notice="A cycle runs from one stipend to the next. Track bank, cash, and money buckets separately."
          initial={{
            stipend: '',
            startDate: toDateInputValue(today),
            endDate: toDateInputValue(addDays(today, 30)),
            startingBalance: '',
            startingCash: '',
            extraCash: '0',
            travelStash: '0',
            savings: '0',
            investments: '0',
            sharing: '0',
            plannedBig: '0',
          }}
          onSubmit={saveCycle('first')}
        />
      </div>
    );
  }

  const bucketBalances: Record<BucketKey, number> = {
    travel: stats.dreamsBalance,
    savings: stats.savingsBalance,
    investments: stats.investmentsBalance,
    sharing: stats.sharingBalance,
  };

  const totalBucketsBalance =
    bucketBalances.travel +
    bucketBalances.savings +
    bucketBalances.investments +
    bucketBalances.sharing;

  if (formMode === 'edit') {
    return (
      <div className="w-full max-w-md mx-auto px-3 sm:px-4 py-4 font-sans">
        <CycleForm
          key={`edit-${currency}`}
          title="Edit cycle"
          submitLabel="Save changes"
          initial={{
            stipend: formatInputFromALL(cycle.stipendAmountALL),
            startDate: cycle.startDate,
            endDate: cycle.targetEndDate,
            startingBalance: formatInputFromALL(cycle.startingRaiffeisenBalanceALL),
            startingCash: formatInputFromALL(cycle.startingCashALL ?? 0),
            extraCash: formatInputFromALL(cycle.bufferPoolALL),
            travelStash: formatInputFromALL(cycle.travelStashALL),
            savings: formatInputFromALL(cycle.savingsALL ?? 0),
            investments: formatInputFromALL(cycle.investmentsALL ?? 0),
            sharing: formatInputFromALL(cycle.sharingALL ?? 0),
            plannedBig: formatInputFromALL(cycle.plannedBigExpensesALL ?? 0),
          }}
          onSubmit={saveCycle('edit')}
          onCancel={() => setFormMode(null)}
        />
      </div>
    );
  }

  if (formMode === 'next') {
    const newStashALL = stats.dreamsBalance + stats.projectedSurplus;
    return (
      <div className="w-full max-w-md mx-auto px-3 sm:px-4 py-4 font-sans">
        <CycleForm
          key={`next-${currency}`}
          title="Start next cycle"
          submitLabel="Start new cycle"
          notice={
            stats.projectedSurplus > 0
              ? `${format(stats.projectedSurplus)} left over from this cycle moves into your travel stash.`
              : 'No surplus this cycle, so nothing moves into your travel stash.'
          }
          mustStartAfter={cycle.startDate}
          initial={{
            stipend: formatInputFromALL(cycle.stipendAmountALL),
            startDate: toDateInputValue(today),
            endDate: toDateInputValue(addDays(today, 30)),
            startingBalance: formatInputFromALL(stats.estimatedBankBalance),
            startingCash: formatInputFromALL(stats.estimatedCashBalance),
            extraCash: '0',
            travelStash: formatInputFromALL(newStashALL),
            savings: formatInputFromALL(stats.savingsBalance),
            investments: formatInputFromALL(stats.investmentsBalance),
            sharing: formatInputFromALL(stats.sharingBalance),
            plannedBig: formatInputFromALL(cycle.plannedBigExpensesALL ?? 0),
          }}
          onSubmit={saveCycle('next')}
          onCancel={() => setFormMode(null)}
        />
      </div>
    );
  }

  const barColor =
    stats.percentConsumed >= 90
      ? 'bg-rose-500'
      : stats.percentConsumed >= 70
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  const walletTotal = stats.walletTotal;
  const receivables = stats.receivablesALL;
  const payables = stats.payablesALL;
  const grandTotal = stats.netWorthALL;

  return (
    <div className="w-full max-w-md mx-auto px-3 sm:px-4 py-4 space-y-3.5 font-sans">
      {infoModal && <InfoModal title={infoModal.title} description={infoModal.description} onClose={() => setInfoModal(null)} />}
      <DebtsPanel
        isOpen={isDebtsOpen}
        onClose={() => {
          setIsDebtsOpen(false);
          setSelectedCounterparty(null);
        }}
        initialCounterparty={selectedCounterparty}
      />
      <MoneyBucketsModal
        isOpen={bucketModalState.open}
        initialBucket={bucketModalState.bucket}
        onClose={() => setBucketModalState((prev) => ({ ...prev, open: false }))}
        cycle={cycle}
        bucketBalances={bucketBalances}
        freeToSpend={stats.freeToSpend}
      />
      <AuditPanel isOpen={isAuditOpen} onClose={() => setIsAuditOpen(false)} />

      {stats.isPaydayReached && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 text-xs flex items-center justify-between gap-3 shadow-sm">
          <span className="font-medium">Payday date reached. Ready for the next cycle?</span>
          <button
            type="button"
            onClick={() => setFormMode('next')}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-500 text-white font-bold cursor-pointer hover:bg-amber-600 transition-colors shadow-sm"
          >
            Start
          </button>
        </div>
      )}

      {/* 1. Primary Daily Allowance Card */}
      <div className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
            Left to spend today
          </p>
          <button onClick={() => setInfoModal({ title: 'Left to Spend Today', description: 'Your daily allowance is your free-to-spend money divided by the days left. If you overspend, this number shrinks to keep you on track. Unpaid rent and bills are held back first.' })}>
            <Info className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
        <p
          className={cn(
            'mt-1 text-3xl sm:text-4xl font-mono font-extrabold tracking-tight leading-tight',
            stats.leftToday < 0 ? 'text-rose-600' : 'text-emerald-600'
          )}
        >
          {format(stats.leftToday)}
        </p>
        <p className="text-[11px] text-slate-400 mt-1">
          of {format(stats.dailyAllowance)} today ·{' '}
          {format(stats.consumedToday)} spent
        </p>

        <div className="mt-3.5">
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={cn('h-full rounded-full transition-all', barColor)}
              style={{ width: `${stats.percentConsumed}%` }}
            />
          </div>
          <div className="flex justify-between mt-1.5 text-[10px] font-mono text-slate-400">
            <span>{format(stats.consumed)} spent</span>
            <span>{format(stats.cycleBudget)} budget</span>
          </div>
        </div>
      </div>

      {/* 2. Money Buckets */}
      <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Money Buckets</h3>
          <span className="text-xs font-mono font-bold text-slate-700">{format(totalBucketsBalance)}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {BUCKET_META.map((b) => {
            const allocated = cycle[b.cycleField] ?? 0;
            const spent = stats[b.spentField];
            const overspent = spent - allocated;
            return (
              <button
                key={b.key}
                type="button"
                aria-label={`Move money for ${b.label}`}
                onClick={() => setBucketModalState({ open: true, bucket: b.key })}
                className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-left min-w-0 cursor-pointer hover:border-emerald-300 active:bg-slate-100 transition-colors"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  {b.icon}
                  <span className="truncate flex-1">{b.label}</span>
                  <Plus className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                </span>
                <span className="block mt-1.5 text-base font-mono font-bold text-slate-900 truncate">
                  {format(bucketBalances[b.key])}
                </span>
                <span className={cn('block text-[10px] truncate', overspent > 0.5 ? 'text-rose-600' : 'text-slate-500')}>
                  {overspent > 0.5
                    ? `overspent by ${format(overspent)}`
                    : spent > 0
                      ? `${format(spent)} spent`
                      : allocated > 0
                        ? 'nothing spent yet'
                        : 'empty'}
                </span>
              </button>
            );
          })}
        </div>

        <BucketRulesManager cycle={cycle} />
      </div>

      {/* 3. Key Cycle & Balance Stats */}
      <div className="grid grid-cols-2 gap-2.5">
        <StatTile
          icon={<Wallet className="w-3.5 h-3.5 text-emerald-600" />}
          label="Free to spend"
          value={format(stats.freeToSpend)}
          sub="after bills & buckets"
          negative={stats.freeToSpend < 0}
          showInfo
          onClick={() => setInfoModal({ title: 'Free to Spend', description: 'Wallet total minus unpaid rent/bills, amounts you owe, and money held in buckets.' })}
        />
        <StatTile
          icon={<CalendarDays className="w-3.5 h-3.5 text-cyan-600" />}
          label="To payday"
          value={stats.isPaydayReached ? 'Today' : `${stats.daysLeft} day${stats.daysLeft === 1 ? '' : 's'}`}
          sub={`day ${stats.dayNumber} of ${stats.totalDays}`}
          showInfo
          onClick={() => setInfoModal({ title: 'Days Left', description: 'Days remaining until your target next payday.' })}
        />
        <StatTile
          icon={<RefreshCw className="w-3.5 h-3.5 text-amber-600" />}
          label="Buffer pool"
          value={format(stats.bufferPool)}
          sub="unspent from logged days"
          showInfo
          onClick={() => setInfoModal({ title: 'Buffer Pool', description: 'Money saved by spending less than the daily burn rate.' })}
        />
        <StatTile
          icon={<TrendingUp className="w-3.5 h-3.5 text-indigo-600" />}
          label="Net worth"
          value={format(grandTotal)}
          sub="wallet + debts"
          negative={grandTotal < 0}
          showInfo
          onClick={() => setInfoModal({ title: 'Net Worth', description: 'Wallet total (bank + cash + auxiliary accounts) plus owed to you minus what you owe.' })}
        />
      </div>

      {/* 4. Debts & Shared Balances */}
      <div>
        <DebtsAndSharedCard
          localDebts={openDebts}
          onOpenDebtsPanel={handleOpenDebtsPanel}
        />
      </div>

      {/* 5. Planned Big Expenses */}
      <BigExpensesCard cycle={cycle} expenses={expenses} />

      {/* 6. Account Reconciliation */}
      <div className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-1 border-b border-slate-100">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Account Reconciliation</h4>
          <span className="text-[10px] text-slate-400">Live Balances</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <ReconcileRow icon={<Landmark className="w-3 h-3" />} label="Raiffeisen Bank" estimated={stats.estimatedBankBalance} paidWith="Card" />
          <ReconcileRow icon={<Banknote className="w-3 h-3" />} label="Physical Cash" estimated={stats.estimatedCashBalance} paidWith="Cash" />
        </div>

        <CustomAccountsManager cycle={cycle} liveAccounts={stats.auxAccounts} />
      </div>

      {/* 7. Where Is My Money Breakdown */}
      <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-3">
        <button
          type="button"
          onClick={() => setIsBreakdownOpen((prev) => !prev)}
          aria-expanded={isBreakdownOpen}
          className="w-full flex items-center gap-2 text-left cursor-pointer"
        >
          <span className="flex-1 text-xs font-bold text-slate-500 uppercase tracking-wider">
            Where is my money?
          </span>
          <span className="text-xs font-mono font-bold text-slate-700">{format(walletTotal)}</span>
          <ChevronDown
            className={cn('w-4 h-4 text-slate-400 transition-transform', isBreakdownOpen && 'rotate-180')}
          />
        </button>

        {isBreakdownOpen && (
          <>
        <div className="space-y-1.5 text-[11px] font-mono">
          <div className="flex justify-between">
            <span className="text-slate-500">Bank</span>
            <span className="text-slate-900">{format(stats.estimatedBankBalance)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">+ Cash</span>
            <span className="text-slate-900">{format(stats.estimatedCashBalance)}</span>
          </div>
          {stats.auxAccountsTotal !== 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">+ Auxiliary accounts</span>
              <span className="text-slate-900">{format(stats.auxAccountsTotal)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-slate-100">
            <span className="text-slate-700 font-semibold">= Wallet total</span>
            <span className="text-slate-900 font-bold">{format(walletTotal)}</span>
          </div>
        </div>

        <div className="space-y-1.5 text-[11px] font-mono pt-2 border-t border-slate-100">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider font-sans">Free to spend</p>
          <div className="flex justify-between">
            <span className="text-slate-500">Wallet total</span>
            <span className="text-slate-900">{format(walletTotal)}</span>
          </div>
          {stats.unpaidBig > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− Rent/bills still to pay</span>
              <span className="text-slate-900">{format(stats.unpaidBig)}</span>
            </div>
          )}
          {payables > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− You owe</span>
              <span className="text-rose-600">{format(payables)}</span>
            </div>
          )}
          {stats.travelStashHeld > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− Travel stash (held back)</span>
              <span className="text-slate-900">{format(stats.travelStashHeld)}</span>
            </div>
          )}
          {stats.savingsHeld > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− Savings (held back)</span>
              <span className="text-slate-900">{format(stats.savingsHeld)}</span>
            </div>
          )}
          {stats.investmentsHeld > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− Investments (held back)</span>
              <span className="text-slate-900">{format(stats.investmentsHeld)}</span>
            </div>
          )}
          {stats.sharingHeld > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− Sharing (held back)</span>
              <span className="text-slate-900">{format(stats.sharingHeld)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-slate-100">
            <span className="text-slate-700 font-semibold">= Free to spend</span>
            <span className={cn('font-bold', stats.freeToSpend < 0 ? 'text-rose-600' : 'text-emerald-600')}>{format(stats.freeToSpend)}</span>
          </div>
        </div>

        <div className="space-y-1.5 text-[11px] font-mono pt-2 border-t border-slate-100">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider font-sans">Net worth</p>
          <div className="flex justify-between">
            <span className="text-slate-500">Wallet total</span>
            <span className="text-slate-900">{format(walletTotal)}</span>
          </div>
          {receivables > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">+ Owed to you</span>
              <span className="text-slate-900">{format(receivables)}</span>
            </div>
          )}
          {payables > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-500">− You owe</span>
              <span className="text-rose-600">{format(payables)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-slate-100">
            <span className="text-slate-700 font-semibold">= Net worth</span>
            <span className="text-slate-900 font-bold">{format(grandTotal)}</span>
          </div>
        </div>

            <button
              type="button"
              onClick={() => setIsAuditOpen(true)}
              className="w-full pt-3 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              Check the calculations
            </button>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => setFormMode('edit')}
          className="py-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" />
          Edit cycle
        </button>
        <button
          type="button"
          onClick={() => setFormMode('next')}
          className="py-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Next cycle
        </button>
      </div>
    </div>
  );
};