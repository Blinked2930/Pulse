// src/utils/bucketRules.ts
import type { BucketAutoRule, FundingBucket } from '../types';

export interface ResolvedBucketRule {
  bucket: FundingBucket;
  rule: BucketAutoRule;
  updatedRules: BucketAutoRule[];
  didStampStart: boolean;
}

/**
 * Returns the bucket for `entryDate` (YYYY-MM-DD) from the first enabled rule
 * whose window covers `entryDate`, without mutating `effectiveStartDate`.
 */
export function getDefaultBucketForDate(
  rules: BucketAutoRule[] | undefined,
  entryDate: string
): FundingBucket | undefined {
  if (!rules || rules.length === 0 || !entryDate) return undefined;

  for (const rule of rules) {
    if (!rule.enabled || !rule.startDate || !rule.endDate) continue;
    if (entryDate < rule.startDate || entryDate > rule.endDate) continue;

    const effectiveStart =
      rule.effectiveStartDate &&
      rule.effectiveStartDate >= rule.startDate &&
      rule.effectiveStartDate <= rule.endDate
        ? rule.effectiveStartDate
        : rule.startDate;

    if (entryDate >= effectiveStart && entryDate <= rule.endDate) {
      return rule.bucket;
    }
  }

  return undefined;
}

/**
 * Bucket for a Divvy expense dated `entryDate`: any day in an enabled window counts.
 * `effectiveStartDate` is ignored, since it marks the first entry logged in Pulse and
 * a shared expense may come before that.
 */
export function getWindowBucketForDate(
  rules: BucketAutoRule[] | undefined,
  entryDate: string
): FundingBucket | undefined {
  return rules?.find(
    (r) => r.enabled && r.startDate && r.endDate && entryDate >= r.startDate && entryDate <= r.endDate
  )?.bucket;
}

/**
 * Resolves a matching rule for `entryDate` (YYYY-MM-DD) within `[startDate, endDate]`.
 * If `effectiveStartDate` hasn't been stamped yet, stamps it to `entryDate` so the
 * active period starts automatically on the day an entry is logged within the window.
 */
export function resolveBucketForDate(
  rules: BucketAutoRule[] | undefined,
  entryDate: string
): ResolvedBucketRule | null {
  if (!rules || rules.length === 0 || !entryDate) return null;

  for (const rule of rules) {
    if (!rule.enabled || !rule.startDate || !rule.endDate) continue;
    if (entryDate < rule.startDate || entryDate > rule.endDate) continue;

    const existingStart = rule.effectiveStartDate;
    const stampedStart =
      existingStart && existingStart >= rule.startDate && existingStart <= rule.endDate
        ? existingStart
        : entryDate;

    if (entryDate < stampedStart || entryDate > rule.endDate) continue;

    const didStampStart = stampedStart !== existingStart;
    const nextRule: BucketAutoRule = didStampStart
      ? { ...rule, effectiveStartDate: stampedStart }
      : rule;

    const updatedRules = didStampStart
      ? rules.map((r) => (r.id === rule.id ? nextRule : r))
      : rules;

    return {
      bucket: rule.bucket,
      rule: nextRule,
      updatedRules,
      didStampStart,
    };
  }

  return null;
}