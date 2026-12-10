export const quoteCurrencies = ['AUD', 'EUR', 'GBP', 'USD'] as const;

export const shippingMethods = {
  budget: 'Budget',
  standard: 'Standard',
  standardplus: 'Standard Plus',
  express: 'Express',
  overnight: 'Overnight',
} as const;

export function combinationKey(attributes: Record<string, string>) {
  return JSON.stringify(Object.entries(attributes).sort(([first], [second]) => first.localeCompare(second)));
}
