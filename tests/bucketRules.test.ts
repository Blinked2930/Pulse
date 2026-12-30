import { describe, expect, it } from 'vitest';
import {
  getDefaultBucketForDate,
  getWindowBucketForDate,
  resolveBucketForDate,
} from '../src/utils/bucketRules';
import type { BucketAutoRule } from '../src/types';

const trip: BucketAutoRule = {
  id: 'trip',
  bucket: 'travel',
  startDate: '2026-03-10',
  endDate: '2026-03-20',
  enabled: true,
};

describe('date windows that pick a stash', () => {
  it('covers the first and last day, and nothing outside', () => {
    expect(getDefaultBucketForDate([trip], '2026-03-10')).toBe('travel');
    expect(getDefaultBucketForDate([trip], '2026-03-20')).toBe('travel');
    expect(getDefaultBucketForDate([trip], '2026-03-09')).toBeUndefined();
    expect(getDefaultBucketForDate([trip], '2026-03-21')).toBeUndefined();
  });

  it('does nothing when switched off', () => {
    const off = [{ ...trip, enabled: false }];
    expect(getDefaultBucketForDate(off, '2026-03-15')).toBeUndefined();
    expect(getWindowBucketForDate(off, '2026-03-15')).toBeUndefined();
    expect(resolveBucketForDate(off, '2026-03-15')).toBeNull();
  });

  it('starts on the first entry logged in the window', () => {
    const first = resolveBucketForDate([trip], '2026-03-12')!;
    expect(first.bucket).toBe('travel');
    expect(first.updatedRules[0].effectiveStartDate).toBe('2026-03-12');
    expect(trip.effectiveStartDate).toBeUndefined();

    expect(resolveBucketForDate(first.updatedRules, '2026-03-11')).toBeNull();
    expect(resolveBucketForDate(first.updatedRules, '2026-03-14')?.didStampStart).toBe(false);
  });

  it('counts any day in the window for a Divvy expense', () => {
    const started = [{ ...trip, effectiveStartDate: '2026-03-15' }];
    expect(getDefaultBucketForDate(started, '2026-03-12')).toBeUndefined();
    expect(getWindowBucketForDate(started, '2026-03-12')).toBe('travel');
  });
});
