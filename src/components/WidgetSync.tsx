import { useEffect } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { useBudgetCycle } from '../hooks/useBudgetCycle';
import { useCurrency } from '../hooks/useCurrency';
import { toDateInputValue } from '../utils/budget';

/** Keeps the iPhone widget's numbers up to date while Pulse is open. */
export function WidgetSync() {
    // Only people with the widget on pay for the budget math below.
    return useQuery(api.widget.isOn) ? <Saver /> : null;
}

function Saver() {
    const { cycle, stats } = useBudgetCycle();
    const { currency, rates } = useCurrency();
    const save = useMutation(api.widget.saveSnapshot);
    // The hook counts Divvy as empty until these arrive, which would save a wrong amount.
    const groups = useQuery(api.groups.getMyGroups, {});
    const details = useQuery(api.groups.getAllMyGroupDetails, {});
    const isReady = groups !== undefined && details !== undefined;

    const snapshot = cycle && stats && isReady
        ? JSON.stringify({
            day: toDateInputValue(new Date()),
            endDate: cycle.targetEndDate,
            totalDays: stats.totalDays,
            cycleBudgetALL: stats.cycleBudget,
            remainingALL: stats.remaining,
            consumedTodayALL: stats.consumedToday,
            currency,
            rate: currency === 'ALL' ? 1 : rates[currency] ?? 1,
        })
        : null;

    useEffect(() => {
        if (!snapshot) return;
        // Expenses arrive in bursts while syncing, so wait for them to settle.
        const id = setTimeout(() => {
            save({ snapshot: JSON.parse(snapshot) }).catch((err) => console.error('Saving the widget numbers failed:', err));
        }, 1500);
        return () => clearTimeout(id);
    }, [snapshot, save]);

    return null;
}
