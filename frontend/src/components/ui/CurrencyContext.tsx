'use client';

import React, { createContext, useContext } from 'react';

export interface CurrencyConfig {
  code: string;
  symbol: string;
}

interface CurrencyContextValue extends CurrencyConfig {
  formatMoney: (value: number, decimals?: number) => string;
  formatCompactMoney: (value: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  code: 'USD',
  symbol: '$',
  formatMoney: (v, d = 0) =>
    `$${v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })}`,
  formatCompactMoney: (v) => `$${Math.round(v / 1000)}k`,
});

export function CurrencyProvider({
  currency,
  children,
}: {
  currency?: CurrencyConfig;
  children: React.ReactNode;
}) {
  const code = currency?.code || 'USD';
  const symbol = currency?.symbol || '$';

  const formatMoney = (value: number, decimals = 0) => {
    const absStr = Math.abs(value).toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return value < 0 ? `-${symbol}${absStr}` : `${symbol}${absStr}`;
  };

  const formatCompactMoney = (value: number) => `${symbol}${Math.round(value / 1000)}k`;

  return (
    <CurrencyContext.Provider value={{ code, symbol, formatMoney, formatCompactMoney }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}
