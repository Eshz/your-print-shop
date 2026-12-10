'use server';

import {redirect} from 'next/navigation';
import {isProdigiAdmin, signInProdigiAdmin, signOutProdigiAdmin} from '@/lib/prodigi-admin';
import {
  findProdigiProducts, getProdigiIsraelQuote, getProdigiProduct, getProdigiVariant,
  ProdigiError, prodigiId, testProdigiConnection,
} from '@/lib/prodigi';
import {combinationKey, quoteCurrencies, shippingMethods} from '@/lib/prodigi-options';

export type Result<T> = {data: T; error?: never} | {error: string; data?: never};

const adminPath = '/admin/integrations/prodigi';

export async function signIn(_error: string, form: FormData) {
  if (!(await signInProdigiAdmin(form.get('key')))) return 'That access key did not match.';
  redirect(adminPath);
}

export async function signOut() {
  await signOutProdigiAdmin();
  redirect(adminPath);
}

async function withAdmin<T>(operation: () => Promise<T>): Promise<Result<T>> {
  if (!(await isProdigiAdmin())) return {error: 'Your admin session ended. Reload to sign in again.'};
  try {
    return {data: await operation()};
  } catch (error) {
    return {error: error instanceof ProdigiError ? error.message : 'The Prodigi request failed. Try again.'};
  }
}

function validOffset(offset: number) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    throw new ProdigiError('Invalid page.');
  }
  return offset;
}

export async function checkConnection() {
  return withAdmin(async () => {
    await testProdigiConnection();
    return true;
  });
}

export async function browseProducts(search: string, offset: number) {
  return withAdmin(() => {
    if (typeof search !== 'string' || search.length > 100) throw new ProdigiError('Keep searches to 100 characters.');
    return findProdigiProducts(search.trim(), validOffset(offset));
  });
}

export async function browseVariants(id: string, offset: number) {
  return withAdmin(() => getProdigiProduct(id, validOffset(offset)));
}

export async function lookupVariant(sku: string) {
  return withAdmin(() => {
    if (typeof sku !== 'string' || !prodigiId.test(sku.trim())) throw new ProdigiError('Enter a valid Prodigi SKU.');
    return getProdigiVariant(sku.trim());
  });
}

function requiredText(form: FormData, name: string, max: number) {
  const value = form.get(name);
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new ProdigiError('Check the street address, city and postal code.');
  }
  return value.trim();
}

export async function quoteIsrael(sku: string, form: FormData) {
  return withAdmin(async () => {
    if (typeof sku !== 'string' || !prodigiId.test(sku)) throw new ProdigiError('Enter a valid Prodigi SKU.');
    const line1 = requiredText(form, 'street', 100);
    const townOrCity = requiredText(form, 'city', 50);
    const postalOrZipCode = requiredText(form, 'postal', 20);
    const quantityValue = form.get('quantity');
    const quantity = typeof quantityValue === 'string' && /^\d{1,3}$/.test(quantityValue) ? Number(quantityValue) : 0;
    if (quantity < 1 || quantity > 100) throw new ProdigiError('Enter a quantity from 1 to 100.');

    const currencyValue = form.get('currency');
    const currencyCode = quoteCurrencies.find((currency) => currency === currencyValue);
    const shippingValue = form.get('shipping');
    const shippingMethod = Object.keys(shippingMethods).find(
      (method): method is keyof typeof shippingMethods => method === shippingValue,
    );
    if ((currencyValue && !currencyCode) || (shippingValue && !shippingMethod)) {
      throw new ProdigiError('Choose a supported currency and shipping method.');
    }

    const variant = await getProdigiVariant(sku);
    let attributes = {...variant.attributes};
    if (variant.combinations?.length) {
      const choice = form.get('combination');
      const combination = variant.combinations.find(({attributes}) => combinationKey(attributes) === choice);
      if (!combination) throw new ProdigiError('Choose a valid attribute combination.');
      attributes = {...attributes, ...combination.attributes};
    } else {
      attributes = {
        ...attributes,
        ...Object.fromEntries(Object.entries(variant.attributeOptions ?? {}).filter(([, options]) => options.length)
          .map(([attribute, options]) => {
            const choice = form.get(`attribute:${attribute}`);
            if (typeof choice !== 'string' || !options.includes(choice)) {
              throw new ProdigiError('Choose a valid option for each product attribute.');
            }
            return [attribute, choice];
          })),
      };
    }

    const quote = await getProdigiIsraelQuote({
      items: [{catalogueVariantId: variant.id, quantity, attributes}],
      shippingAddress: {line1, townOrCity, postalOrZipCode, countryCode: 'IL'},
      currencyCode,
      shippingMethod,
    });
    return {quote, sku: variant.sku ?? variant.id, quantity, city: townOrCity, shippingMethod};
  });
}
