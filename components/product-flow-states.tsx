'use client';
import {useState} from 'react';
import {ProductReveal} from './product-reveal';
import {ProductStudio,type GiftSelection,type GiftStudioDraft} from './product-studio';
import {money,total} from '@/lib/products';
const fixtureDrawing = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M60 112Q35 99 30 87M60 112Q85 99 90 85M60 112V48" fill="none" stroke="#507854" stroke-width="4" stroke-linecap="round"/><g fill="#eb915e"><ellipse cx="60" cy="25" rx="12" ry="20"/><ellipse cx="60" cy="63" rx="12" ry="18"/><ellipse cx="40" cy="44" rx="20" ry="12"/><ellipse cx="80" cy="44" rx="20" ry="12"/></g><circle cx="60" cy="44" r="11" fill="#f6d86b"/></svg>',
);
export function ProductFlowStates(){
 const [draft,setDraft]=useState<GiftStudioDraft|null>(null);
 const [stage,setStage]=useState<'reveal'|'studio'|'bag'>('reveal'),[lang,setLang]=useState<'en'|'he'>('en'),[coupon,setCoupon]=useState(''),[items,setItems]=useState<GiftSelection[]>([]);
 const result={imageUrl:fixtureDrawing,demo:true},totals=total(items.map(i=>({productId:i.productId,quantity:1})),coupon);
 return <><div className="processing-qa-controls"><b>DEVELOPMENT FIXTURE</b><span>Sample drawing. No upload, generation or order.</span><button onClick={()=>setLang(lang==='en'?'he':'en')}>{lang==='en'?'עברית':'English'}</button><button onClick={()=>setStage('reveal')}>Reveal</button><button onClick={()=>setStage('studio')}>Gift gallery</button></div>
 {stage==='reveal'?<ProductReveal result={result} productId="ceramic-mug" lang={lang} onChoose={()=>setStage('studio')} onDelete={()=>setStage('reveal')}/>:stage==='studio'?<ProductStudio result={result} initialDraft={draft} onDraftChange={setDraft} lang={lang} coupon={coupon} offerKey="lm-qa-product-offer-seen" onCoupon={()=>setCoupon('HELLO10')} onBack={()=>setStage('reveal')} onAdd={next=>{setItems(next);setStage('bag');}}/>:<section className="qa-gift-bag"><h1>QA bag</h1><p role="status">{items.length} gifts added</p>{items.map(i=><p key={i.productId}>{i.productId} · {i.variant}</p>)}<p>Subtotal: {money(totals.subtotal)}</p><p>Discount: {money(totals.discount)}</p><p>Delivery: {money(totals.shipping)}</p><b>Total: {money(totals.total)}</b><button className="button primary" onClick={()=>setStage('studio')}>Back to gifts</button></section>}
 </>;
}
