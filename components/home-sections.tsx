'use client';
/* eslint-disable @next/next/no-img-element */
import {useState} from 'react';
import {Palette} from 'lucide-react';
import {Button} from './ui/button';
import {TemplatePicker} from './template-picker';
import {localize} from '@/lib/i18n';
import {collection,giftGroups,collectionImage} from '@/lib/collection';
import {money,type ProductId} from '@/lib/products';
import type {TemplateId} from '@/lib/templates';

type Props={lang:'en'|'he';showcaseEnabled:boolean;templateId:TemplateId;onTemplate:(id:TemplateId)=>void;onStart:(id?:ProductId)=>void};
function Example({asset,alt,enabled}:{asset:string;alt:string;enabled:boolean}) {
  return enabled?<img src={`/catalog/${asset}.webp`} alt={alt} loading="lazy"/>:<div className="home-image-placeholder"><Palette size={44}/><span>Your drawing here</span></div>;
}

const processSteps = [
  {gif:'pick-a-design',image:'/catalog/tea-towel.webp',alt:'Tea towel, mug and tote with sample drawings',title:'Pick a design',description:'Start with something they’ll love.'},
  {gif:'upload-a-drawing',image:'/upload-drawing.webp',alt:'A phone photographing a crayon dinosaur drawing',title:'Upload their drawing',description:'A clear photo is all you need.'},
  {gif:'preview-a-gift',image:'/catalog/metal-keyring.webp',alt:'Drawing engraved on a keyring',title:'Preview, then pick a gift',description:'Try the free demo before you choose.'},
] as const;

export function HomeSections({lang,showcaseEnabled,templateId,onTemplate,onStart}:Props){
  const [processPaused,setProcessPaused]=useState(false);
  return localize(<>
    <section className="section template-section home-section" id="templates">
      <div className="home-section-heading"><h2>What could their drawing become?</h2><p>Pick a design to try.</p></div>
      <TemplatePicker selected={templateId} onSelect={onTemplate} lang={lang} showcaseEnabled={showcaseEnabled}/>
    </section>
    <section className="section how home-section" id="how">
      <div className="home-section-heading"><h2>From drawing to gift</h2><p>Pick a look. Upload. See it first.</p></div>
      <ol className="home-process" role="list">
        {processSteps.map((step,index)=><li key={step.gif}>
          <div className="home-card-media">
            {showcaseEnabled||index===1?<picture className="process-media">
              {!processPaused&&<source media="(prefers-reduced-motion: no-preference)" type="image/gif" srcSet={`/process/${step.gif}.gif`}/>}
              <img src={step.image} alt={step.alt} width={640} height={640} loading="lazy"/>
            </picture>:<Example asset="" alt="" enabled={false}/>}
          </div>
          <h3 className="home-card-title"><span className="process-number">{index+1}.</span> {step.title}</h3>
          <p>{step.description}</p>
        </li>)}
      </ol>
      <button className="process-motion-toggle" type="button" onClick={()=>setProcessPaused(!processPaused)}>
        {processPaused?'Play step animations':'Pause step animations'}
      </button>
    </section>
    <section className="section home-section home-products" id="shop">
      <div className="home-section-heading"><h2>One drawing. Plenty of possibilities.</h2><p>Choose a design first. Pick their gift next.</p></div>
      <div className="featured-formats">{collection.filter(p=>p.id==='ceramic-mug'||p.id==='tote').map(p=><article key={p.id}>
        <button className="home-card-media" onClick={()=>onStart(p.id)} aria-label={`Create ${p.name}`}><Example asset={p.id} alt={`Drawing-based ${p.name} concept`} enabled={showcaseEnabled}/></button>
        <div className="format-content"><div className="format-title"><h3 className="home-card-title">{lang==='he'?p.he:p.name}</h3><span>{money(p.price)}</span></div><Button onClick={()=>onStart(p.id)}>{lang==='he'?'הוספת הציור':'Add their drawing'}</Button></div>
      </article>)}</div>
      <div className="catalog-groups">{giftGroups.map(group =>
        <details className="catalog-group" key={group.en}>
          <summary><img src={collectionImage(group.cover)} width={80} height={80} loading="lazy" alt=""/><span>{lang==='he'?group.he:group.en}</span></summary>
          <div className="catalog-grid">{collection.filter(p => p.group===group.en).map(p =>
            <button type="button" key={p.id} onClick={()=>onStart(p.id)}>
              <img src={collectionImage(p.id)} width={640} height={640} loading="lazy" decoding="async" alt=""/>
              <span>{lang==='he'?p.he:p.name}</span><strong>{money(p.price)}</strong>
            </button>
          )}</div>
        </details>
      )}</div>
    </section>
    <section className="section home-section home-moments" id="gift-ideas">
      <div className="home-section-heading"><h2>For their kind of fun</h2><p>A few ways to put that drawing to good use.</p></div>
      <div className="moments-grid">{[
        {asset:'mug-pair',title:lang==='he'?'קפה בשניים':'Coffee for two',text:lang==='he'?'ציור אחד על שני ספלים.':'One drawing on a matching pair.',product:'mug-pair' as ProductId},
        {asset:'acrylic-keyring',title:lang==='he'?'מתנה קטנה':'A little thank-you',text:lang==='he'?'ציור צבעוני לצרור המפתחות.':'A colorful doodle for their keys.',product:'acrylic-keyring' as ProductId},
        {asset:'framed-print',title:lang==='he'?'אצל סבתא וסבא':'For the grandparents',text:lang==='he'?'הציור האהוב במסגרת.':'Their favorite drawing, framed.',product:'framed-print' as ProductId},
      ].map(moment=><article key={moment.title}><button className="home-card-media" onClick={()=>onStart(moment.product)} aria-label={moment.title}><Example asset={moment.asset} alt={moment.title} enabled={showcaseEnabled}/></button><h3 className="home-card-title">{moment.title}</h3><p>{moment.text}</p></article>)}</div>
    </section>
  </>,lang);
}
