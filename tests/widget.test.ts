// @vitest-environment edge-runtime
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api } from '../convex/_generated/api';
import schema from '../convex/schema';
import script from '../scriptable/pulse-left-today.js?raw';
import { computeBudgetStats } from '../src/utils/budget';
import type { BudgetCycle, ExpenseRecord } from '../src/types';

const modules = import.meta.glob('../convex/**/*.*s');
const snapshot = { day: '2026-12-31', endDate: '2027-01-15', totalDays: 30, cycleBudgetALL: 60000, remainingALL: 20000, consumedTodayALL: 500, currency: 'ALL', rate: 1 };
const hash = async (key: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))), (b) => b.toString(16).padStart(2, '0')).join('');

describe('the widget key', () => {
  const setup = () => {
    const t = convexTest(schema, modules);
    const get = (key?: string) => t.fetch('/widget', { method: 'GET', headers: key ? { 'X-Widget-Key': key } : {} });
    return { t, get, ana: t.withIdentity({ subject: 'ana' }), ben: t.withIdentity({ subject: 'ben' }) };
  };
  const [first, second, bens] = ['a', 'b', 'c'].map((c) => c.repeat(64));

  it('saves nothing until the widget is on, and needs a sign-in to turn on', async () => {
    const { t, ana } = setup();
    await ana.mutation(api.widget.saveSnapshot, { snapshot });
    expect(await ana.query(api.widget.isOn, {})).toBe(false);
    await expect(t.mutation(api.widget.setKey, { keyHash: await hash(first) })).rejects.toThrow('Sign in first');
  });

  it('opens only its own numbers, until it is replaced or turned off', async () => {
    const { get, ana, ben } = setup();
    await ana.mutation(api.widget.setKey, { keyHash: await hash(first) });
    await ben.mutation(api.widget.setKey, { keyHash: await hash(bens) });
    await ana.mutation(api.widget.saveSnapshot, { snapshot });
    expect((await (await get(first)).json()).snapshot).toEqual(snapshot);
    expect((await (await get(bens)).json()).snapshot).toBeNull();
    for (const bad of [undefined, 'short', 'z'.repeat(64)]) expect((await get(bad)).status).toBe(401);

    await ana.mutation(api.widget.setKey, { keyHash: await hash(second) });
    expect((await get(first)).status).toBe(401);
    expect((await get(second)).status).toBe(200);
    await ana.mutation(api.widget.turnOff, {});
    expect((await get(second)).status).toBe(401);
  });
});

it('the script works out the same numbers as Pulse, also on days Pulse was not opened', () => {
  const part = script.slice(script.indexOf('const SYMBOLS'), script.indexOf('async function askForKey'));
  const { leftToday } = new Function(`${part}; return { leftToday };`)();
  const cycle = { startDate: '2026-12-16', targetEndDate: '2027-01-15', stipendAmountALL: 50000, startingRaiffeisenBalanceALL: 9000, startingCashALL: 1000, bufferPoolALL: 0, travelStashALL: 5000 } as BudgetCycle;
  const spent = (amount: number, when: Date) => ({ id: when.toISOString(), amount, amountInALL: amount, currency: 'ALL', category: 'Groceries', timestamp: when.toISOString() }) as unknown as ExpenseRecord;

  for (const today of [0, 700, 9000]) {
    const expenses = [spent(21000, new Date(2026, 11, 20, 12)), spent(today, new Date(2026, 11, 31, 9))];
    const at = (when: Date) => computeBudgetStats(cycle, expenses, [], [], undefined, when);
    const s = at(new Date(2026, 11, 31, 15));
    const saved = { ...snapshot, totalDays: s.totalDays, cycleBudgetALL: s.cycleBudget, remainingALL: s.remaining, consumedTodayALL: s.consumedToday };
    for (const when of [new Date(2026, 11, 31, 15), new Date(2027, 0, 1, 8), new Date(2027, 0, 10, 8), new Date(2027, 0, 15, 8), new Date(2027, 0, 17, 8)]) {
      const pulse = at(when), widget = leftToday(saved, when);
      expect(widget.left).toBeCloseTo(pulse.leftToday);
      expect(widget.allowance).toBeCloseTo(pulse.dailyAllowance);
      expect(widget.days).toBe(pulse.daysLeft);
    }
  }
});
