'use client';

import {useActionState, useState, useTransition} from 'react';
import {ArrowDown, ArrowUpRight, Cable, Search, ShieldCheck} from 'lucide-react';
import type {CataloguePage, Money, Product, Variant} from '@/lib/prodigi';
import {combinationKey, quoteCurrencies, shippingMethods} from '@/lib/prodigi-options';
import {browseProducts, browseVariants, checkConnection, lookupVariant, quoteIsrael, signIn, type Result} from './actions';
import {catalogueResources, catalogueUrl} from './catalogue-resources';
import styles from './prodigi.module.css';

const primary = 'button primary';
const secondary = 'button outline';

export function AdminSignIn() {
  const [error, action, pending] = useActionState(signIn, '');
  return (
    <form action={action} className={styles.signInForm}>
      <p>Enter your admin access key to continue.</p>
      <label>Admin access key<input name="key" type="password" autoComplete="current-password" required maxLength={128} /></label>
      <Feedback error={error} />
      <button className={primary} disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

function Feedback({error}: {error?: string}) {
  return error ? <p role="alert" className={styles.error}>{error}</p> : null;
}

function useProdigiRequest<T>() {
  const [result, setResult] = useState<Result<T>>();
  const [pending, startTransition] = useTransition();
  function run(request: () => Promise<Result<T>>) {
    startTransition(async () => {
      try {
        setResult(await request());
      } catch {
        setResult({error: 'The request could not be completed. Try again.'});
      }
    });
  }
  return {data: result?.data, error: result?.error, pending, run};
}

function Connection({issue}: {issue: string | null}) {
  const {data, error, pending, run} = useProdigiRequest<boolean>();
  const status = issue ? 'Setup required' : pending ? 'Checking…' : data ? 'Connected' : error ? 'Connection failed' : 'Awaiting connection test';

  return (
    <section className={styles.connection} aria-labelledby="connection-title">
      <div className={styles.statusIcon}><Cable size={22} aria-hidden="true" /></div>
      <div className={styles.statusCopy}>
        <h2 id="connection-title">API connection</h2>
        <div role="status" className={styles.connectionStatus}>
          <span className={data && !pending ? styles.online : issue || error ? styles.offline : ''} aria-hidden="true" />
          {status}
        </div>
        <Feedback error={issue ?? (pending ? undefined : error)} />
      </div>
      <div className={styles.connectionActions}>
        <span className={styles.lock}><ShieldCheck size={17} aria-hidden="true" /> Fulfillment disabled</span>
        <button className={secondary} disabled={pending || !!issue} onClick={() => run(checkConnection)}>Test Connection</button>
      </div>
    </section>
  );
}

function Pager<T>({page, pending, onPage}: {page: CataloguePage<T>; pending: boolean; onPage: (offset: number) => void}) {
  const {data, offset, limit, total} = page;
  const hasPrevious = offset > 0;
  const hasNext = data.length > 0 && (total == null || offset + limit < total);
  if (!hasPrevious && !hasNext) return null;
  return (
    <div className={styles.pager}>
      <button className={secondary} disabled={pending || !hasPrevious} onClick={() => onPage(Math.max(0, offset - limit))}>Previous</button>
      <span>{data.length ? `${offset + 1}–${offset + data.length}${total == null ? '' : ` of ${total}`}` : 'End of results'}</span>
      <button className={secondary} disabled={pending || !hasNext} onClick={() => onPage(offset + limit)}>Next</button>
    </div>
  );
}

function Catalogue({disabled, onSku, skuPending}: {disabled: boolean; skuPending: boolean; onSku: (sku: string) => void}) {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [productId, setProductId] = useState<string>();
  const {data, error, pending, run} = useProdigiRequest<CataloguePage<Product>>();
  const details = useProdigiRequest<{product: Product; variants: CataloguePage<Variant>}>();

  function loadProduct(id: string, offset = 0) {
    setProductId(id);
    details.run(() => browseVariants(id, offset));
  }

  function search(value: string) {
    setQuery(value);
    setSubmittedQuery(value);
    setProductId(undefined);
    run(() => browseProducts(value, 0));
  }

  return (
    <section className={styles.panel} aria-labelledby="catalogue-title">
      <div className={styles.sectionTop}>
        <div>
          <h2 id="catalogue-title">Print catalogue</h2>
          <p>Browse Prodigi’s product families and orderable SKUs.</p>
        </div>
        <a className={styles.textLink} href={catalogueUrl} target="_blank" rel="noreferrer">Official catalogue <ArrowUpRight size={16} aria-hidden="true" /></a>
      </div>
      <ul className={styles.catalogueCards} aria-label="Official Prodigi product photography">
        {catalogueResources.map((resource) => (
          <li key={resource.name} className={styles.catalogueCard}>
            <a href={resource.page} target="_blank" rel="noreferrer" aria-label={`${resource.name} on Prodigi (opens in a new tab)`}>
              {/* The supplier hosts these reference photos. The browser only requests the public image. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resource.image} alt="" width={360} height={220} loading="lazy" referrerPolicy="no-referrer" />
              {resource.name} <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <button type="button" className={styles.cardAction} disabled={disabled || pending} onClick={() => search(resource.search)}>Find in API</button>
          </li>
        ))}
      </ul>
      <form className={styles.inlineForm} onSubmit={(event) => {event.preventDefault(); search(query);}}>
        <label>Search products<input type="search" maxLength={100} placeholder="e.g. fine art or canvas" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <button className={primary} disabled={disabled || pending}><Search size={17} aria-hidden="true" />{query.trim() ? 'Search' : 'Browse all'}</button>
      </form>
      {pending ? <p role="status">Loading products…</p> : <Feedback error={error} />}
      {!pending && data && (
        <div className={styles.resultGroup}>
          {data.data.length ? (
            <ul className={styles.resultList} aria-label="Prodigi products">
              {data.data.map((product) => (
                <li key={product.id}>
                  <button type="button" aria-pressed={productId === product.id} disabled={details.pending} onClick={() => loadProduct(product.id)}>
                    <span><b>{product.name}</b><small>{product.category ?? product.id}</small></span>
                    <ArrowDown size={17} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p role="status">No products found on this page.</p>}
          <Pager page={data} pending={pending} onPage={(offset) => run(() => browseProducts(submittedQuery, offset))} />
        </div>
      )}
      {productId && (details.pending ? <p role="status">Loading product and variants…</p> : <Feedback error={details.error} />)}
      {!details.pending && details.data && productId && (
        <ProductDetails data={details.data} onSku={onSku} skuPending={skuPending} onPage={(offset) => loadProduct(productId, offset)} />
      )}
    </section>
  );
}

function ProductDetails({data, onPage, onSku, skuPending}: {
  data: {product: Product; variants: CataloguePage<Variant>};
  onPage: (offset: number) => void;
  onSku: (sku: string) => void;
  skuPending: boolean;
}) {
  return (
    <section className={styles.productDetails} aria-label="Product details">
      <h3>{data.product.name}</h3>
      {data.product.description && <p>{data.product.description}</p>}
      {(data.product.manufacturingRegions?.length || data.product.shipsTo?.length) ? (
        <dl className={styles.specs}>
          <Spec label="Made in" value={data.product.manufacturingRegions?.join(', ')} />
          <Spec label="Ships to" value={data.product.shipsTo?.join(', ')} />
        </dl>
      ) : null}
      {Object.keys(data.product.attributes ?? {}).length > 0 && (
        <details className={styles.disclosure}>
          <summary>Product attributes</summary>
          <dl className={styles.specs}>{Object.entries(data.product.attributes ?? {}).map(([name, values]) => <Spec key={name} label={name} value={values.join(', ')} />)}</dl>
        </details>
      )}
      <h4>Available SKUs</h4>
      {data.variants.data.length ? (
        <ul className={styles.resultList} aria-label="Prodigi variants">
          {data.variants.data.map((variant) => (
            <li key={variant.id}>
              <button type="button" disabled={skuPending} onClick={() => onSku(variant.id)}>
                <span><b>{variant.sku ?? variant.id}</b><small>{variant.name}</small></span>
                <ArrowDown size={17} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : <p>No SKUs found on this page.</p>}
      <Pager page={data.variants} pending={false} onPage={onPage} />
    </section>
  );
}

function Spec({label, value}: {label: string; value?: string}) {
  return value ? <div><dt>{label}</dt><dd>{value}</dd></div> : null;
}

function describeOptions(attributes: Record<string, string>) {
  return Object.entries(attributes).map(([name, value]) => `${name}: ${value}`).join(' · ');
}

function VariantDetails({variant}: {variant: Variant}) {
  const {width, height} = variant.dimensions ?? {};
  const {minHours, maxHours} = variant.productionTime ?? {};
  return (
    <div className={styles.productDetails}>
      <h3>{variant.name}</h3>
      <dl className={styles.specs}>
        <Spec label="SKU" value={variant.sku ?? variant.id} />
        <Spec label="Size" value={[variant.sizeLabel?.metric, variant.sizeLabel?.imperial].filter(Boolean).join(' / ')} />
        <Spec label="Physical dimensions" value={width?.mm != null && height?.mm != null ? `${width.mm} × ${height.mm} mm` : undefined} />
        <Spec label="Production target" value={minHours && maxHours ? `${minHours === maxHours ? minHours : `${minHours}–${maxHours}`} hours` : undefined} />
        <Spec label="Made in" value={variant.manufacturingRegions?.join(', ')} />
        <Spec label="Ships to" value={variant.shipsTo?.join(', ')} />
        <Spec label="SKU attributes" value={describeOptions(variant.attributes ?? {})} />
      </dl>
      <h4>Print areas</h4>
      {variant.printAreas?.length ? (
        <ul className={styles.printAreas}>
          {variant.printAreas.map((area) => (
            <li key={area.name}>
              <b>{area.name}</b>
              <span>{[
                area.required ? 'Required' : 'Optional',
                area.widthMm != null && area.heightMm != null && `${area.widthMm} × ${area.heightMm} mm`,
                area.recommendedDpi != null && `${area.recommendedDpi} DPI recommended`,
              ].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      ) : <p>Prodigi did not publish print-area specifications for this SKU.</p>}
    </div>
  );
}

function money(value?: Money) {
  return value ? `${value.currency} ${value.amount}` : '—';
}

function QuoteForm({variant}: {variant: Variant}) {
  const {data, error, pending, run} = useProdigiRequest<NonNullable<Awaited<ReturnType<typeof quoteIsrael>>['data']>>();
  const combinations = variant.combinations ?? [];
  const currentChoice = combinations.find(({attributes}) => Object.entries(attributes)
    .every(([key, value]) => variant.attributes?.[key] === value));
  return (
    <div className={styles.quote}>
      <h3>Quote for Israel</h3>
      <p>Use a test delivery address. Prodigi returns estimates in the quoted currency.</p>
      <form onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => quoteIsrael(variant.id, form));
      }}>
        <div className={styles.fields}>
          <label>Street address<input name="street" required maxLength={100} /></label>
          <label>City<input name="city" required maxLength={50} /></label>
          <label>Postal code<input name="postal" required maxLength={20} /></label>
          <label>Quantity<input name="quantity" type="number" required min={1} max={100} defaultValue={1} /></label>
          <label>Currency<select name="currency"><option value="">Account currency</option>{quoteCurrencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
          <label>Shipping method<select name="shipping"><option value="">Cheapest available</option>{Object.entries(shippingMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {combinations.length > 0 ? (
            <label className={styles.wideField}>Attribute combination
              <select name="combination" defaultValue={currentChoice && combinationKey(currentChoice.attributes)}>
                {combinations.map(({attributes}) => {
                  const value = combinationKey(attributes);
                  return <option key={value} value={value}>{describeOptions(attributes) || 'Default'}</option>;
                })}
              </select>
            </label>
          ) : Object.entries(variant.attributeOptions ?? {}).filter(([, options]) => options.length).map(([name, options]) => (
            <label key={name}>{name}
              <select name={`attribute:${name}`} defaultValue={variant.attributes?.[name]}>
                {options.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
          ))}
        </div>
        <button className={primary} disabled={pending}>{pending ? 'Getting quote…' : 'Get sandbox quote'}</button>
      </form>
      <Feedback error={pending ? undefined : error} />
      {data && !pending && (
        <div className={styles.quoteResult} aria-live="polite">
          <h4>Quote for {data.quantity} × {data.sku}</h4>
          <p>{data.city}, Israel · {data.shippingMethod ? shippingMethods[data.shippingMethod] : 'Cheapest available shipping'}</p>
          <dl className={styles.totals}>
            <Spec label="Production" value={money(data.quote.items)} />
            <Spec label="Shipping" value={money(data.quote.shipping)} />
            <Spec label="Estimated tax" value={money(data.quote.tax)} />
            <Spec label="Total" value={money(data.quote.total)} />
          </dl>
          {data.quote.shippingOptions?.length ? (
            <details className={styles.disclosure}>
              <summary>Shipping options</summary>
              <div className={styles.table}>
                <table>
                  <thead><tr><th scope="col">Method</th><th scope="col">Production</th><th scope="col">Shipping</th><th scope="col">Tax</th><th scope="col">Total</th></tr></thead>
                  <tbody>{data.quote.shippingOptions.map((option, index) => (
                    <tr key={`${option.method}/${option.carrier}/${index}`}>
                      <th scope="row">{shippingMethods[option.method as keyof typeof shippingMethods] ?? option.method}{option.carrier && <small>{option.carrier}</small>}</th>
                      <td>{money(option.items)}</td><td>{money(option.cost)}</td><td>{money(option.tax)}</td><td>{money(option.total)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          ) : null}
          {data.quote.warnings?.map((warning) => <p key={warning.code}>{warning.message}</p>)}
        </div>
      )}
    </div>
  );
}

export function ProdigiDashboard({configurationIssue}: {configurationIssue: string | null}) {
  const [sku, setSku] = useState('');
  const lookup = useProdigiRequest<Variant>();

  function loadSku(value: string) {
    setSku(value);
    lookup.run(() => lookupVariant(value));
  }

  return (
    <div className={styles.dashboard}>
      <Connection issue={configurationIssue} />
      <Catalogue disabled={!!configurationIssue} skuPending={lookup.pending} onSku={(value) => {
        loadSku(value);
        const field = document.getElementById('prodigi-sku');
        field?.focus({preventScroll: true});
        field?.scrollIntoView({block: 'center'});
      }} />
      <section className={styles.panel} aria-labelledby="sku-title">
        <div className={styles.sectionTop}><div><h2 id="sku-title">SKU &amp; quote</h2><p>Check print specs and get a production and shipping estimate.</p></div></div>
        <form className={styles.inlineForm} onSubmit={(event) => {event.preventDefault(); loadSku(sku);}}>
          <label>Prodigi SKU<input id="prodigi-sku" value={sku} onChange={(event) => setSku(event.target.value)} placeholder="e.g. GLOBAL-FAP-16x24" required maxLength={180} /></label>
          <button className={primary} disabled={!!configurationIssue || lookup.pending}>Look up SKU</button>
        </form>
        {lookup.pending ? <p role="status">Loading SKU…</p> : <Feedback error={lookup.error} />}
        {!lookup.pending && lookup.data && <><VariantDetails variant={lookup.data} /><QuoteForm key={lookup.data.id} variant={lookup.data} /></>}
      </section>
    </div>
  );
}
