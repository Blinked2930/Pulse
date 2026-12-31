import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  convertFromALL,
  convertToALL,
  convertToALLPrecise,
  evaluateAmountExpression,
  formatCurrency,
  getSavedRates,
  ratesLoggedWith,
  withDefaultRates,
} from '../src/utils/currency';
import { DEFAULT_EXCHANGE_RATES as RATES } from '../src/types';

afterEach(() => vi.unstubAllGlobals());

describe('converting currencies', () => {
  it('converts to whole lek', () => {
    expect(convertToALL(12.34, 'EUR', RATES)).toBe(1234);
    expect(convertToALL(99.6, 'ALL', RATES)).toBe(100);
  });

  it('keeps cents when asked to', () => {
    expect(convertToALLPrecise(1.2345, 'EUR', RATES)).toBe(123.45);
    expect(convertToALLPrecise(99.456, 'ALL', RATES)).toBe(99.46);
  });

  it('converts back from lek', () => {
    expect(convertFromALL(1234, 'EUR', RATES)).toBe(12.34);
    expect(convertFromALL(900, 'USD', RATES)).toBe(10);
  });
});

describe('saved rates', () => {
  it('ignores a blank or zero rate left half-typed', () => {
    const rates = withDefaultRates({ EUR: 0, USD: 95, GBP: NaN });
    expect(rates).toMatchObject({ EUR: 100, USD: 95, GBP: 118 });
  });

  it('uses the rates from Settings', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"EUR":98}' });
    expect(getSavedRates().EUR).toBe(98);
    expect(convertToALL(10, 'EUR')).toBe(980);
  });

  it('falls back to the defaults if the saved rates are damaged', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'not json' });
    expect(getSavedRates()).toEqual(RATES);
  });

  it('keeps the original rate when editing an old entry', () => {
    const old = { amount: 10, amountInALL: 1050, currency: 'EUR' };
    expect(ratesLoggedWith(old, RATES)).toEqual({ ...RATES, EUR: 105 });
    expect(ratesLoggedWith({ ...old, amount: 0 }, RATES)).toEqual(RATES);
  });
});

describe('typing sums into the amount field', () => {
  it.each([
    ['250', 250],
    ['100+50*2', 200],
    ['(100+50)*2', 300],
    ['100-20-30', 50],
    ['900÷3', 300],
    ['3×150', 450],
    ['12,50', 12.5],
    ['1,200', 1200],
    ['1,200.50', 1200.5],
    ['1.200,50', 1200.5],
    ['1,200+300', 1500],
    ['1,', 1],
    ['-5+10', 5],
    ['10/3', 3.33],
    ['120+', 120],
  ])('%s is %d', (input, result) => {
    expect(evaluateAmountExpression(input)).toBe(result);
  });

  it.each(['', '+', 'abc', '5/0', '(5', '5)', '1.2.3'])('rejects "%s"', (input) => {
    expect(evaluateAmountExpression(input)).toBeNull();
  });
});

it('formats money', () => {
  expect(formatCurrency(1234.6)).toBe('1,235 L');
  expect(formatCurrency(12.5, 'EUR')).toBe('€12.5');
  expect(formatCurrency(5, 'CHF')).toBe('5 CHF');
});
