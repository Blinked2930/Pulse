// @vitest-environment edge-runtime
// Runs the real Convex functions against an in-memory database. Nothing live is touched.
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api } from '../convex/_generated/api';
import schema from '../convex/schema';

const modules = import.meta.glob('../convex/**/*.*s');

const row = (over: object = {}) => ({
  localId: 'local-1',
  amount: 100,
  currency: 'ALL',
  amountInALL: 100,
  category: 'Groceries',
  timestamp: '2026-03-05T12:00:00.000Z',
  updatedAt: '2026-03-05T12:00:00.000Z',
  ...over,
});

const setup = () => {
  const t = convexTest(schema, modules);
  return { t, ana: t.withIdentity({ subject: 'ana' }), ben: t.withIdentity({ subject: 'ben' }) };
};

describe('backing up expenses', () => {
  it('saves, then updates the same row', async () => {
    const { ana } = setup();
    await ana.mutation(api.expenses.upsertExpense, row());
    await ana.mutation(api.expenses.upsertExpense, row({ amount: 200, updatedAt: '2026-03-06T12:00:00.000Z' }));
    expect(await ana.query(api.expenses.getRemoteExpenses)).toMatchObject([{ amount: 200, userId: 'ana' }]);
  });

  it('does not let an old phone overwrite a newer edit', async () => {
    const { ana } = setup();
    await ana.mutation(api.expenses.upsertExpense, row());
    await ana.mutation(api.expenses.upsertExpense, row({ amount: 5, updatedAt: '2026-03-01T12:00:00.000Z' }));
    expect(await ana.query(api.expenses.getRemoteExpenses)).toMatchObject([{ amount: 100 }]);
  });

  it('keeps each person\'s expenses private', async () => {
    const { t, ana, ben } = setup();
    await ana.mutation(api.expenses.upsertExpense, row());
    expect(await ben.query(api.expenses.getRemoteExpenses)).toEqual([]);
    expect(await t.query(api.expenses.getRemoteExpenses)).toEqual([]);
    await expect(
      ben.mutation(api.expenses.upsertExpense, row({ amount: 1, updatedAt: '2027-01-01T00:00:00.000Z' }))
    ).rejects.toThrow('belongs to another user');
  });

  it('saves nothing when signed out', async () => {
    const { t } = setup();
    expect(await t.mutation(api.expenses.upsertExpense, row())).toBeNull();
    expect(await t.run((ctx) => ctx.db.query('expenses').take(1))).toEqual([]);
  });
});
