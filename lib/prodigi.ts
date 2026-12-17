import 'server-only';

import type {quoteCurrencies, shippingMethods} from './prodigi-options';

const apiBase = 'https://api.prodigi.com/v5';
const pageSize = 12;
export const prodigiId = /^[A-Za-z0-9~_-]{1,180}$/;
type Attributes = Record<string, string>;

export type Product = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  attributes?: Record<string, string[]>;
  manufacturingRegions?: string[];
  shipsTo?: string[];
};

export type Variant = {
  id: string;
  sku: string;
  name: string;
  catalogueProductId?: string | null;
  sizeLabel?: {metric?: string; imperial?: string};
  dimensions?: {width?: {mm?: number}; height?: {mm?: number}};
  attributes?: Attributes;
  attributeOptions?: Record<string, string[]>;
  combinations?: {attributes: Attributes}[];
  manufacturingRegions?: string[];
  shipsTo?: string[];
  productionTime?: {minHours: number; maxHours: number};
  printAreas?: {name: string; required: boolean; widthMm?: number; heightMm?: number; recommendedDpi?: number}[];
};

export type CataloguePage<T> = {
  data: T[];
  total?: number | null;
  offset: number;
  limit: number;
};

export type Money = {amount: string; currency: string};
type ShippingOption = {method: string; carrier?: string; cost?: Money; items?: Money; tax?: Money; total?: Money};
export type OrderQuote = {
  items: Money;
  shipping: Money;
  tax: Money;
  total: Money;
  shippingOptions?: ShippingOption[];
  warnings?: {code: string; message: string}[];
};

type QuoteRequest = {
  items: {catalogueVariantId: string; quantity: number; attributes?: Attributes}[];
  shippingAddress: {line1: string; townOrCity: string; postalOrZipCode: string; countryCode: 'IL'};
  shippingMethod?: keyof typeof shippingMethods;
  currencyCode?: typeof quoteCurrencies[number];
};

type CataloguePath = '/catalogue/products' | '/catalogue/search'
  | `/catalogue/products/${string}` | `/catalogue/variants/${string}`;

export class ProdigiError extends Error {}

export function prodigiConfigurationIssue() {
  if (process.env.PRODIGI_MODE !== 'sandbox' || process.env.PRODIGI_LIVE_ORDERS_ENABLED !== 'false') {
    return 'Set PRODIGI_MODE to sandbox and PRODIGI_LIVE_ORDERS_ENABLED to false.';
  }
  if (process.env.PRODIGI_API_URL?.trim().replace(/\/$/, '') !== apiBase) {
    return 'Set PRODIGI_API_URL to https://api.prodigi.com/v5.';
  }
  if (!/^sandbox_[A-Za-z0-9_-]+$/.test(process.env.PRODIGI_API_KEY?.trim() ?? '')) {
    return 'Set PRODIGI_API_KEY to a v5 key issued by the Prodigi sandbox dashboard.';
  }
  return null;
}

async function request<T>(
  operation: {path: CataloguePath; query?: URLSearchParams} | {path: '/quotes/order'; quote: QuoteRequest},
): Promise<T> {
  const issue = prodigiConfigurationIssue();
  if (issue) throw new ProdigiError(issue);

  const url = new URL(apiBase + operation.path);
  if ('query' in operation && operation.query) url.search = operation.query.toString();

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'quote' in operation ? 'POST' : 'GET',
      body: 'quote' in operation ? JSON.stringify(operation.quote) : undefined,
      headers: {
        Accept: 'application/json',
        'X-API-Key': process.env.PRODIGI_API_KEY!.trim(),
        ...('quote' in operation ? {'Content-Type': 'application/json'} : {}),
      },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new ProdigiError('Could not reach Prodigi Sandbox. Try again.');
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new ProdigiError('Prodigi rejected the sandbox key. Check the key in Vercel.');
    }
    if (response.status === 404) throw new ProdigiError('Prodigi could not find that product or SKU.');
    if (response.status === 429) throw new ProdigiError('Prodigi’s rate limit was reached. Try again later.');
    if ('quote' in operation && response.status === 422) {
      throw new ProdigiError('Prodigi has no quote for this SKU, address and shipping selection.');
    }
    if ('quote' in operation && response.status === 400) {
      throw new ProdigiError('Prodigi could not quote this request. Check the address, SKU and options.');
    }
    throw new ProdigiError(`Prodigi returned HTTP ${response.status}. Try again later.`);
  }

  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || !('data' in payload) || payload.data == null) {
    throw new ProdigiError('Prodigi returned an unexpected response.');
  }
  return payload as T;
}

function catalogueSegment(id: string) {
  if (typeof id !== 'string' || !prodigiId.test(id)) throw new ProdigiError('Enter a valid Prodigi product ID or SKU.');
  return encodeURIComponent(id);
}

function pagination(offset: number) {
  return new URLSearchParams({limit: String(pageSize), offset: String(offset)});
}

export async function testProdigiConnection() {
  const result = await request<CataloguePage<Product>>({
    path: '/catalogue/products',
    query: new URLSearchParams({limit: '1', offset: '0'}),
  });
  if (!Array.isArray(result.data)) throw new ProdigiError('Prodigi returned an unexpected catalogue response.');
}

export function findProdigiProducts(search: string, offset: number) {
  const query = pagination(offset);
  if (search) query.set('q', search);
  return request<CataloguePage<Product>>({path: search ? '/catalogue/search' : '/catalogue/products', query});
}

export async function getProdigiProduct(id: string, offset: number) {
  const path = `/catalogue/products/${catalogueSegment(id)}` as const;
  const [product, variants] = await Promise.all([
    request<{data: Product}>({path}),
    request<CataloguePage<Variant>>({path: `${path}/variants`, query: pagination(offset)}),
  ]);
  return {product: product.data, variants};
}

export async function getProdigiVariant(sku: string) {
  const result = await request<{data: Variant}>({path: `/catalogue/variants/${catalogueSegment(sku)}`});
  return result.data;
}

export async function getProdigiIsraelQuote(input: QuoteRequest) {
  // Force the destination here as well as in the action that assembles the quote.
  const quote = {...input, shippingAddress: {...input.shippingAddress, countryCode: 'IL' as const}};
  const {data} = await request<{data: OrderQuote}>({path: '/quotes/order', quote});
  if (![data.items, data.shipping, data.tax, data.total].every(
    (amount) => amount && typeof amount.amount === 'string' && /^-?\d+(\.\d+)?$/.test(amount.amount)
      && typeof amount.currency === 'string' && /^[A-Z]{3}$/.test(amount.currency),
  )) {
    throw new ProdigiError('Prodigi returned a quote without a complete cost breakdown.');
  }
  return data;
}
