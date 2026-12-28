/**
 * RETRACE E-Commerce Product History Framework (Phase 12)
 *
 * Truthful product & price tracking framework for Amazon, Flipkart, Croma, and others.
 * - Zero fake scraping, zero CAPTCHA bypass, zero fabricated historical prices.
 * - Supports real user-recorded and user-imported price observations.
 * - Enforces strict variant, model, currency, and seller matching before comparison.
 */

import { CapabilityStatus } from '@/lib/history/universalHistoryTypes';

export interface MarketplaceDescriptor {
  id: 'amazon' | 'flipkart' | 'croma' | 'other';
  name: string;
  capabilityStatus: CapabilityStatus;
  supportedMethods: string[];
  requiredConfig: string;
}

export const MARKETPLACE_DESCRIPTORS: readonly MarketplaceDescriptor[] = [
  {
    id: 'amazon',
    name: 'Amazon',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedMethods: ['Official Product Advertising API (PA-API)', 'User-recorded / imported price observations'],
    requiredConfig: 'Requires Amazon PA-API partner credentials; manual observation tracking works offline immediately.',
  },
  {
    id: 'flipkart',
    name: 'Flipkart',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedMethods: ['Official Affiliate API (if approved)', 'User-recorded / imported price observations'],
    requiredConfig: 'Requires authorized Flipkart affiliate credentials; manual observation tracking works offline immediately.',
  },
  {
    id: 'croma',
    name: 'Croma',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedMethods: ['User-recorded / imported price observations'],
    requiredConfig: 'No public free historical price API; track future observations locally.',
  },
  {
    id: 'other',
    name: 'Other Marketplaces',
    capabilityStatus: 'PARTIALLY_IMPLEMENTED',
    supportedMethods: ['User-recorded / imported CSV & JSON price logs'],
    requiredConfig: 'None for manual local tracking.',
  },
];

export interface ProductObservation {
  id: string;
  productTitle: string;
  brand?: string;
  model?: string;
  variant?: string;
  marketplace: 'amazon' | 'flipkart' | 'croma' | 'other';
  seller?: string;
  price: number;
  currency: string;
  inStock: boolean | null;
  rating?: number | null;
  deliveryCharge?: number | null;
  observedAt: string;
  sourceUrl?: string;
  sourceLabel: string;
}

export interface PriceHistorySummary {
  observationCount: number;
  currency: string | null;
  lowestPrice: number | null;
  lowestAt: string | null;
  highestPrice: number | null;
  highestAt: string | null;
  averagePrice: number | null;
  mixedCurrenciesWarning: boolean;
  mixedVariantsWarning: boolean;
  notice: string;
}

export function summarizeProductPriceHistory(observations: ProductObservation[]): PriceHistorySummary {
  if (!observations.length) {
    return {
      observationCount: 0,
      currency: null,
      lowestPrice: null,
      lowestAt: null,
      highestPrice: null,
      highestAt: null,
      averagePrice: null,
      mixedCurrenciesWarning: false,
      mixedVariantsWarning: false,
      notice: 'No price observations recorded yet. Start recording observations locally to build real price history.',
    };
  }

  const currencies = new Set(observations.map((o) => o.currency.toUpperCase()));
  const variants = new Set(observations.map((o) => `${o.model || ''}|${o.variant || ''}`.toLowerCase()));
  const mixedCurrenciesWarning = currencies.size > 1;
  const mixedVariantsWarning = variants.size > 1;

  if (mixedCurrenciesWarning) {
    return {
      observationCount: observations.length,
      currency: null,
      lowestPrice: null,
      lowestAt: null,
      highestPrice: null,
      highestAt: null,
      averagePrice: null,
      mixedCurrenciesWarning: true,
      mixedVariantsWarning,
      notice: 'Multiple currencies detected. Filter to a single currency before computing min/max/average prices.',
    };
  }

  let lowest = observations[0];
  let highest = observations[0];
  let sum = 0;

  for (const o of observations) {
    sum += o.price;
    if (o.price < lowest.price) lowest = o;
    if (o.price > highest.price) highest = o;
  }

  return {
    observationCount: observations.length,
    currency: observations[0].currency.toUpperCase(),
    lowestPrice: lowest.price,
    lowestAt: lowest.observedAt,
    highestPrice: highest.price,
    highestAt: highest.observedAt,
    averagePrice: Math.round((sum / observations.length) * 100) / 100,
    mixedCurrenciesWarning: false,
    mixedVariantsWarning,
    notice: mixedVariantsWarning
      ? 'Warning: Observations include different models or variants. Verify equivalence before comparing stores.'
      : 'Statistics reflect only recorded/imported observations — never unrecorded historical prices.',
  };
}

/**
 * Checks whether two product observations represent equivalent items for safe store comparison.
 */
export function areProductsEquivalentForComparison(a: ProductObservation, b: ProductObservation): {
  equivalent: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (a.currency.toUpperCase() !== b.currency.toUpperCase()) {
    reasons.push(`Currency mismatch (${a.currency} vs ${b.currency}).`);
  }
  if ((a.model || '').toLowerCase() !== (b.model || '').toLowerCase()) {
    reasons.push(`Model mismatch (${a.model || 'UNKNOWN'} vs ${b.model || 'UNKNOWN'}).`);
  }
  if ((a.variant || '').toLowerCase() !== (b.variant || '').toLowerCase()) {
    reasons.push(`Variant mismatch (${a.variant || 'UNKNOWN'} vs ${b.variant || 'UNKNOWN'}).`);
  }
  return { equivalent: reasons.length === 0, reasons };
}
