// src/hooks/useCurrency.ts
import { useState, useEffect } from 'react';
import type { Currency, ExchangeRates } from '../types';
import { DEFAULT_EXCHANGE_RATES } from '../types';
import { formatCurrency as baseFormat, withDefaultRates } from '../utils/currency';

export function useCurrency() {
    const [currency, setCurrency] = useState<Currency>(() => {
        const saved = localStorage.getItem('pulse:currency');
        return (saved as Currency) || 'ALL';
    });
    
    const [rates, setRates] = useState<ExchangeRates>(() => {
        const saved = localStorage.getItem('pulse:rates');
        return saved ? withDefaultRates(JSON.parse(saved)) : DEFAULT_EXCHANGE_RATES;
    });

    useEffect(() => {
        const handleChange = () => {
            const savedCurrency = localStorage.getItem('pulse:currency');
            const savedRates = localStorage.getItem('pulse:rates');
            if (savedCurrency) setCurrency(savedCurrency as Currency);
            if (savedRates) setRates(withDefaultRates(JSON.parse(savedRates)));
        };
        window.addEventListener('pulse:currency-changed', handleChange);
        return () => window.removeEventListener('pulse:currency-changed', handleChange);
    }, []);

    const format = (amountInALL: number) => {
        // Convert the amount from ALL to the target currency
        const converted = currency === 'ALL' ? amountInALL : amountInALL / (rates[currency] ?? 1);

        // Format with the correct symbol
        return baseFormat(converted, currency);
    };

    return { currency, format, rates };
}