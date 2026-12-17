'use client';
/* eslint-disable @next/next/no-img-element */
import {useEffect,useRef,type CSSProperties} from 'react';
import {Button} from './ui/button';
import type {MockupArtwork} from '@/lib/mockup-artwork';
import {productMockup} from '@/lib/product-mockups';
import {products} from '@/lib/products';
import type {ProductId} from '@/lib/products';

export type ArtworkAppearance={background:string;border:number};
export type PreviewResult={imageUrl:string;demo:boolean;print?:MockupArtwork;artworkProduct?:ProductId};
export function DrawingProductScene({imageUrl,artworkProduct,productId='stickers',lang='en',appearance,print,demo=true}:{
  artworkProduct?:ProductId;
  imageUrl:string;productId?:ProductId;lang?:'en'|'he';appearance?:ArtworkAppearance;print?:MockupArtwork;demo?:boolean;
}){
  const cushion=productId==='cushion',magnets=productId==='magnets';
  const mockup=productMockup(productId);
  const product=products.find(item=>item.id===productId)!;
  const name=lang==='he'?product.he:product.name;
  const label=lang==='he'?`${name} עם ${demo?'הציור המקורי':'העיצוב שלכם'}`:`${name} with your ${demo?'original drawing':'generated artwork'}`;
  if(mockup){
    const background=appearance?.background==='#fffef9'?undefined:appearance?.background;
    const displayUrl=print?(mockup.curved?print.curved:print.flat):imageUrl;
    const printClass=mockup.engraved?' is-engraved':!demo||background==='#243f35'?' is-color-print':'';
    return <div className="catalog-mockup" role="img" aria-label={label}
      style={{backgroundImage:`url("/mockups/${productId}.webp")`}}>
      {mockup.areas.map(([x,y,width,height,rotation=0])=>
        <div key={x} className={`mockup-print${printClass}`}
          style={{left:`${x}%`,top:`${y}%`,width:`${width}%`,height:`${height}%`,rotate:`${rotation}deg`,
            backgroundColor:background,padding:`${(appearance?.border??0)*width/100}%`}}>
          <img src={displayUrl} alt="" loading="lazy"/>
        </div>)}
    </div>;
  }
  return <div className={`drawing-product-scene scene-${productId}`} style={appearance?{'--art-paper':appearance.background,'--art-border':`${appearance.border}%`} as CSSProperties:undefined} role="img" aria-label={label}>
    <div className={`drawing-product ${cushion?'drawing-cushion':magnets?'drawing-story-board':productId==='pajamas'?'drawing-garment':'drawing-sheet'}`}>
      {productId==='stickers' && artworkProduct!=='stickers'
        ? <div className="sticker-repeats">{[0,1,2,3,4,5].map(i=><img key={i} src={print?.flat??imageUrl} alt=""/>)}</div>
        : productId==='pajamas'?<><div className="garment-shirt"><img src={imageUrl} alt=""/></div><div className="garment-pants"><span/><span/></div></>:magnets?<div className="drawing-story-pieces">{[0,1,2,3].map(i=><div key={i}><img src={imageUrl} alt=""/></div>)}</div>:<img src={imageUrl} alt=""/>}
    </div>
  </div>;
}
export function ProductReveal({result,productId,lang='en',onChoose,onDelete,busy=false}:{result:PreviewResult;productId:ProductId;lang?:'en'|'he';onChoose:()=>void;onDelete:()=>void;busy?:boolean}){
  const title=useRef<HTMLHeadingElement>(null),he=lang==='he';
  useEffect(()=>{title.current?.focus();},[]);
  return <section className="product-reveal" dir={he?'rtl':'ltr'} aria-labelledby="product-reveal-title">
    <h2 ref={title} tabIndex={-1} id="product-reveal-title">{result.demo?(he?'ההדמיה שלכם מוכנה':'Your demo is ready'):(he?'העיצוב שלכם מוכן':'Your design is ready')}</h2>
    {result.demo&&<p className="reveal-subtitle">{he?'הציור המקורי שלכם, בהדמיית מוצר.':'Your original drawing, shown on a product.'}</p>}
    <div className="product-reveal-visual"><DrawingProductScene {...result} productId={productId} lang={lang}/></div>
    <Button className="reveal-choose" onClick={onChoose}>{he?'הצגת הדמיות מתנה':'See gift mockups'}</Button>
    <details className="reveal-details">
      <summary>{he?'על התצוגה והציור שלכם':'About your preview'}</summary>
      <p>{result.demo?(he?'זו הדגמה עם התמונה המקורית שלכם.':'This demo uses your original photo.'):(he?'הורידו את העיצוב כקובץ PNG שקוף.':'Download the cleaned artwork as a transparent PNG.')}</p>
      {!result.demo&&<p><a href={result.imageUrl} download={`little-makes-${productId}.png`}>{he?'הורדת PNG':'Download artwork PNG'}</a></p>}
      <button disabled={busy} onClick={onDelete}>{he?'מחיקת הציור':'Delete drawing'}</button>
    </details>
  </section>;
}
