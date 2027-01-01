// src/utils/currency.ts
import { type Currency, DEFAULT_EXCHANGE_RATES, type ExchangeRates } from '../types';

export const CURRENCIES: { code: Currency; symbol: string; label: string }[] = [
  { code: 'ALL', symbol: 'L', label: 'Albanian Lekë' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'CHF', symbol: 'CHF', label: 'Swiss Franc' },
  { code: 'CAD', symbol: 'CA$', label: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
];

/** Saved rates over the defaults, skipping blanks and zeros left by a half-typed rate. */
export function withDefaultRates(saved: Partial<ExchangeRates>): ExchangeRates {
  const valid = Object.entries(saved).filter(([, rate]) => Number(rate) > 0);
  return { ...DEFAULT_EXCHANGE_RATES, ...Object.fromEntries(valid) } as ExchangeRates;
}

/** The rates set in Settings. Every conversion uses these unless told otherwise. */
export function getSavedRates(): ExchangeRates {
  try {
    return withDefaultRates(JSON.parse(localStorage.getItem('pulse:rates') ?? '{}') ?? {});
  } catch {
    return DEFAULT_EXCHANGE_RATES;
  }
}

/**
 * Rates for editing something already logged: its own currency keeps the rate it was
 * logged at, so correcting a name or date doesn't re-price it.
 */
export function ratesLoggedWith(
  entry: { amount: number; amountInALL: number; currency: Currency },
  current: ExchangeRates
): ExchangeRates {
  const rate = entry.amountInALL / entry.amount;
  return Number.isFinite(rate) && rate > 0 ? { ...current, [entry.currency]: rate } : current;
}

export function convertToALL(
  amount: number,
  currency: Currency,
  rates: ExchangeRates = getSavedRates()
): number {
  if (currency === 'ALL') return Math.round(amount);
  const rate = rates[currency] ?? 1;
  return Math.round(amount * rate);
}

export function convertToALLPrecise(
  amount: number,
  currency: Currency,
  rates: ExchangeRates = getSavedRates()
): number {
  if (currency === 'ALL') return Math.round(amount * 100) / 100;
  const rate = rates[currency] ?? 1;
  return Math.round(amount * rate * 100) / 100;
}

export function convertFromALL(
  amountALL: number,
  currency: Currency = 'ALL',
  rates: ExchangeRates = getSavedRates()
): number {
  if (currency === 'ALL') return Math.round(amountALL);
  const rate = rates[currency] ?? 1;
  return Math.round((amountALL / rate) * 100) / 100;
}

export function formatCurrency(amount: number, currency: Currency = 'ALL'): string {
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: currency === 'ALL' ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(amount);

  switch (currency) {
    case 'ALL':
      return `${formatted} L`;
    case 'EUR':
      return `€${formatted}`;
    case 'USD':
      return `$${formatted}`;
    case 'GBP':
      return `£${formatted}`;
    default:
      return `${formatted} ${currency}`;
  }
}

/** Read one typed number, allowing a decimal comma and thousands separators, as Divvy does. */
function parseTypedNumber(raw: string): number {
  let s = raw;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s)) {
    s = s.replace(/,/g, ''); // 1,200 or 1,200.50
  } else if (/^[1-9]\d{0,2}(\.\d{3})+,\d*$/.test(s) || /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.'); // 1.200,50 or 1.200.000
  } else {
    s = s.replace(',', '.'); // 12,50
  }
  return Number(s);
}

/** Work out what was typed in an amount field: a plain number or a sum. Null if it is neither. */
export function evaluateAmountExpression(input: string): number | null {
  if (!input) return null;

  let src = input
    .replace(/\s+/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/[÷:]/g, '/')
    .replace(/[–—]/g, '-');

  if (!src) return null;

  while (src.length > 0 && /[+\-*/.,]$/.test(src)) {
    src = src.slice(0, -1);
  }
  if (!src) return null;
  if (!/^[0-9+\-*/().,]+$/.test(src)) return null;

  const tokens: Array<number | '+' | '-' | '*' | '/' | '(' | ')'> = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const prev = tokens.length > 0 ? tokens[tokens.length - 1] : null;
    const isUnaryContext = prev === null || prev === '(' || prev === '+' || prev === '-' || prev === '*' || prev === '/';

    if (ch === '-' && isUnaryContext && i + 1 < src.length && (/[0-9.,]/.test(src[i + 1]))) {
      let j = i + 1;
      while (j < src.length && (/[0-9.,]/.test(src[j]))) j++;
      const num = -parseTypedNumber(src.slice(i + 1, j));
      if (Number.isNaN(num)) return null;
      tokens.push(num);
      i = j;
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '(' || ch === ')') {
      tokens.push(ch);
      i++;
    } else if ((ch >= '0' && ch <= '9') || ch === '.' || ch === ',') {
      let j = i;
      while (j < src.length && (/[0-9.,]/.test(src[j]))) j++;
      const raw = src.slice(i, j);
      const num = parseTypedNumber(raw);
      if (Number.isNaN(num)) return null;
      tokens.push(num);
      i = j;
    } else {
      return null;
    }
  }

  const output: Array<number | '+' | '-' | '*' | '/'> = [];
  const ops: Array<'+' | '-' | '*' | '/' | '('> = [];
  const precedence: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };

  for (const tok of tokens) {
    if (typeof tok === 'number') {
      output.push(tok);
    } else if (tok === '(') {
      ops.push(tok);
    } else if (tok === ')') {
      while (ops.length > 0 && ops[ops.length - 1] !== '(') {
        output.push(ops.pop() as '+' | '-' | '*' | '/');
      }
      if (ops.length === 0) return null;
      ops.pop();
    } else {
      while (
        ops.length > 0 &&
        ops[ops.length - 1] !== '(' &&
        precedence[ops[ops.length - 1] as string] >= precedence[tok]
      ) {
        output.push(ops.pop() as '+' | '-' | '*' | '/');
      }
      ops.push(tok);
    }
  }
  while (ops.length > 0) {
    const op = ops.pop();
    if (op === '(') return null;
    output.push(op as '+' | '-' | '*' | '/');
  }

  const stack: number[] = [];
  for (const tok of output) {
    if (typeof tok === 'number') {
      stack.push(tok);
    } else {
      const b = stack.pop();
      const a = stack.pop();
      if (a === undefined || b === undefined) return null;
      switch (tok) {
        case '+': stack.push(a + b); break;
        case '-': stack.push(a - b); break;
        case '*': stack.push(a * b); break;
        case '/':
          if (b === 0) return null;
          stack.push(a / b);
          break;
      }
    }
  }
  if (stack.length !== 1) return null;
  const result = stack[0];
  if (!Number.isFinite(result)) return null;
  return Math.round(result * 100) / 100;
}