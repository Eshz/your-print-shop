'use client';
/* eslint-disable @next/next/no-img-element */
import {useEffect,useRef,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {Sparkles,ShoppingBag,Menu,X,Check,Upload,Plus,Minus,Trash2,Lock,LoaderCircle} from 'lucide-react';
import {Button} from './ui/button';
import {localize} from '@/lib/i18n';
import {templates,findTemplate,type TemplateId} from '@/lib/templates';
import {prepareMockupArtwork,type MockupArtwork} from '@/lib/mockup-artwork';
import {prepareUpload} from '@/lib/prepare-upload';
import {isImageMime,maxSelectedImageBytes} from '@/lib/upload-limits';
import type {DrawingCheck} from '@/lib/drawing-validation';
import {DrawingCheckPanel} from './drawing-check';
import {TemplatePicker} from './template-picker';
import {HeroBenefits} from './hero-benefits';
import {HeroGallery} from './hero-gallery';
import {StorefrontMotion} from './storefront-motion';
import {HomeSections} from './home-sections';
import {ProcessingScreen,type PreviewPhase} from './processing-screen';
import {DrawingProductScene,ProductReveal,type PreviewResult} from './product-reveal';
import {ProductStudio,type GiftSelection,type GiftStudioDraft} from './product-studio';
import {collectionImage} from '@/lib/collection';
import {products,money,total,type ProductId} from '@/lib/products';
type Item={id:string;productId:ProductId;quantity:number;image:string;artworkProduct?:ProductId;print?:MockupArtwork;demo:boolean;uploadId:string;style:string;variant:string;customization?:GiftSelection['customization']};
type UploadData={id:string;url:string};
const copy={en:{shop:'Designs',how:'How it works',faq:'Good questions',hero:<>Their imagination, made real.</>,intro:'AI-generated examples show what your child’s drawing could become.',cta:'Bring a drawing to life',free:'Free preview · No payment needed',eyebrow:'SMALL ARTISTS. BIG POSSIBILITIES.'},he:{shop:'עיצובים',how:'איך זה עובד',faq:'שאלות טובות',hero:<>הדמיון שלהם, הופך למציאות.</>,intro:'הדוגמאות נוצרו בעזרת AI ומראות לאיזו מתנה הציור שלהם יכול להפוך.',cta:'נותנים לציור חיים',free:'תצוגה מקדימה חינם. בלי התחייבות.',eyebrow:'אמנים קטנים. אפשרויות גדולות.'}};
export default function Storefront({showcaseEnabled=false,aiArtworkEnabled=false,productVideoUrl,productVideoCaptionsUrl,productVideoCaptionsLang}:{showcaseEnabled?:boolean;aiArtworkEnabled?:boolean;productVideoUrl?:string;productVideoCaptionsUrl?:string;productVideoCaptionsLang?:string}){const [templateId,setTemplate]=useState<TemplateId>('ceramic-mug');const template=findTemplate(templateId)!;const [check,setCheck]=useState<DrawingCheck|null>(null);const [processing,setProcessing]=useState(false);const [previewResult,setPreviewResult]=useState<PreviewResult|null>(null);const [studioDraft,setStudioDraft]=useState<GiftStudioDraft|null>(null);const previewRequest=useRef<AbortController|null>(null);const [phase,setPhase]=useState<PreviewPhase>(null);const selectedFile=useRef<File|null>(null);const [lang,setLang]=useState<'en'|'he'>('en');const t=copy[lang];const [menu,setMenu]=useState(false);const [open,setOpen]=useState(false);const [view,setView]=useState<'create'|'cart'|'checkout'>('create');const [step,setStep]=useState(0);const [consent,setConsent]=useState(false);const [showInvitation,setShowInvitation]=useState(false);const [invitationCode,setInvitationCode]=useState('');const [local,setLocal]=useState('');const [upload,setUpload]=useState<UploadData|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [productId,setProduct]=useState<ProductId>('ceramic-mug');const [cart,setCart]=useState<Item[]>([]);const [coupon,setCoupon]=useState('');const [couponInput,setCouponInput]=useState('');const [notice,setNotice]=useState('');const input=useRef<HTMLInputElement>(null);const totals=total(cart,coupon);const selectedGift=products.find(p=>p.id===productId)!;const giftImage=collectionImage(productId);const count=cart.reduce((s,i)=>s+i.quantity,0);
const [adaptations,setAdaptations]=useState<Partial<Record<ProductId, PreviewResult>>>({});
const offersAiArtwork=aiArtworkEnabled&&(!!giftImage||productId===template.productId)&&check?.source!=='unconfigured';
const wantsAiArtwork=offersAiArtwork&&showInvitation;
const productExample=giftImage??(showcaseEnabled?`/catalog/${template.sample}.webp`:undefined);
const privacyUrl=lang==='he'?'/privacy?lang=he':'/privacy';
const previewLabel=wantsAiArtwork?(lang==='he'?'ניקוי הציור ויצירת הדמיה':'Clean up drawing and preview')
  :offersAiArtwork||check?.status==='drawing'?(lang==='he'?'הכנת הדגמה':'Create demo preview'):'Check my drawing';
useEffect(()=>()=>previewRequest.current?.abort(),[]);
useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='he'?'rtl':'ltr';},[lang]);
useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(timer);},[notice]);
useEffect(()=>()=>{if(local)URL.revokeObjectURL(local);},[local]);
function start(id?:ProductId){if(id){setStudioDraft(null);setStep(1);setShowInvitation(false);setInvitationCode('');setConsent(false);setProduct(id);const match=templates.find(t=>t.productId===id);if(match)setTemplate(match.id);}setView('create');setOpen(true);setError('');}
function selectTemplate(id:TemplateId){setTemplate(id);setProduct(findTemplate(id)!.productId);setShowInvitation(false);setInvitationCode('');setConsent(false);}
async function chooseFile(file?:File){if(!file)return;setError('');if(upload){setError('Delete your current upload before replacing it.');return;}if(!isImageMime(file.type)||file.size>maxSelectedImageBytes||!file.size){setError('Choose a JPG, PNG or WebP image under 10 MB.');return;}try{selectedFile.current=await prepareUpload(file);}catch{setError('We could not read that image. Try a different photo.');return;}setCheck(null);setLocal(URL.createObjectURL(file));}
function cancelProcessing(){previewRequest.current?.abort();setProcessing(false);setBusy(phase==='uploading');setPhase(null);setStep(1);}
async function requestArtwork(data: UploadData, target: ProductId, unverifiedDemo: boolean, signal: AbortSignal, inStudio = false) {
  const generateArtwork = wantsAiArtwork && !unverifiedDemo;
  if (!inStudio) setPhase(generateArtwork ? 'editing' : 'previewing');
  const response = await fetch('/api/jobs', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      uploadId: data.id, templateId: target === 'stickers' ? 'sticker-universe' : templateId, productId: target,
      unverifiedDemo, generate: generateArtwork, providerConsent: generateArtwork && consent,
      invitationCode: generateArtwork ? invitationCode.trim() : undefined,
    }),
    signal,
  });
  const job = await response.json();
  signal.throwIfAborted();
  if (!response.ok) {
    if (job.check && !inStudio) {
      setCheck(job.check);
      return;
    }
    throw Error(job.error);
  }
  const {imageUrl, demo} = job.mockup ?? {};
  if (typeof imageUrl !== 'string' || job.mockup.productId !== target || demo !== !generateArtwork ||
      job.job?.status !== (generateArtwork ? 'ready' : 'demo_ready') ||
      (generateArtwork && job.job.provider !== 'openai')) {
    throw Error('Your preview could not be loaded. Please try again.');
  }

  if (!inStudio) setPhase('previewing');
  const print = await prepareMockupArtwork(imageUrl, signal, demo);
  signal.throwIfAborted();
  return {imageUrl, demo, print, artworkProduct: target};
}

async function adaptArtwork(target: ProductId, signal: AbortSignal) {
  if (!upload || !wantsAiArtwork || !consent || !invitationCode.trim()) throw Error('AI artwork requires your permission.');
  const result = await requestArtwork(upload, target, false, signal, true);
  signal.throwIfAborted();
  if (result) setAdaptations(previous => ({...previous, [target]: result}));
}

async function generate(data: UploadData, unverifiedDemo: boolean, signal: AbortSignal) {
  const result = await requestArtwork(data, productId, unverifiedDemo, signal);
  if (!result) return;
  setStudioDraft(null);
  setAdaptations({});
  setPreviewResult(result);
  setStep(2);
}
async function preview(){if((!selectedFile.current&&!upload)||!consent||busy||(wantsAiArtwork&&!invitationCode.trim()))return;const controller=new AbortController();previewRequest.current=controller;setProcessing(true);setBusy(true);setError('');try{let data=upload;if(!data){setPhase('uploading');const form=new FormData();form.append('image',selectedFile.current!);form.append('consent','true');const r=await fetch('/api/uploads',{method:'POST',body:form});data=await r.json();if(!r.ok)throw Error((data as unknown as {error:string}).error);if(controller.signal.aborted){setUpload(data);const removed=await fetch(`/api/uploads/${data!.id}`,{method:'DELETE'});if(removed.ok)setUpload(null);else setError('Could not delete the cancelled upload. Use Delete drawing to retry.');controller.signal.throwIfAborted();}setUpload(data);}setPhase('checking');const r=await fetch('/api/validation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uploadId:data!.id}),signal:controller.signal});const validation=await r.json();controller.signal.throwIfAborted();if(!r.ok)throw Error(validation.error);setCheck(validation.check);if(validation.check.status==='drawing'&&(!wantsAiArtwork||invitationCode.trim()))await generate(data!,false,controller.signal);}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Something went wrong. Try again.');}finally{if(previewRequest.current===controller){setBusy(false);setPhase(null);setProcessing(false);previewRequest.current=null;}}}
async function previewUnverified(){if(!upload||!consent)return;const controller=new AbortController();previewRequest.current=controller;setProcessing(true);setBusy(true);setError('');try{await generate(upload,true,controller.signal);}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Something went wrong. Try again.');}finally{if(previewRequest.current===controller){setBusy(false);setPhase(null);setProcessing(false);previewRequest.current=null;}}}
async function removeUpload(){if(upload){const r=await fetch(`/api/uploads/${upload.id}`,{method:'DELETE'});if(!r.ok){setError('Deletion failed. Please try again.');return;}setCart(c=>c.filter(i=>i.uploadId!==upload.id));}setUpload(null);setLocal('');setCheck(null);setPreviewResult(null);setAdaptations({});setStudioDraft(null);selectedFile.current=null;setStep(1);setShowInvitation(false);setInvitationCode('');setConsent(false);if(input.current)input.current.value='';setNotice('Drawing deleted.');}
function addGifts(items: GiftSelection[]) {
  if (!upload || !previewResult) return;
  const additions = items.map(item => {
    const design = adaptations[item.productId] ?? previewResult;
    return {
      id: crypto.randomUUID(), productId: item.productId, quantity: 1, image: design.imageUrl,
      print: design.print, demo: design.demo, artworkProduct: design.artworkProduct,
      uploadId: upload.id, style: '', variant: item.variant, customization: item.customization,
    };
  });
  setCart(current => [...current, ...additions]);
  setView('cart');
  setError('');
  setNotice('Added to your bag.');
}
return localize(<><StorefrontMotion/><a className="skip" href="#main">Skip to content</a><header><a className="logo" href="#" aria-label="Little Makes home"><span className="logo-mark">✳</span>little makes</a><nav aria-label="Main navigation"><a href="#templates">{t.shop}</a><a href="#shop">Gifts</a><a href="#how">{t.how}</a><a href="#faq">{t.faq}</a></nav><div className="header-actions"><button className="language" onClick={()=>setLang(lang==='en'?'he':'en')}>{lang==='en'?'עברית':'English'}</button><button className="bag" aria-label={`Open bag, ${count} items`} onClick={()=>{setView('cart');setError('');setOpen(true);}}><ShoppingBag size={22}/><span>{count}</span></button><button className="menu-button" aria-label="Toggle navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button></div></header>{menu&&<nav className="mobile-menu"><a href="#templates" onClick={()=>setMenu(false)}>{t.shop}</a><a href="#shop" onClick={()=>setMenu(false)}>Gifts</a><a href="#how" onClick={()=>setMenu(false)}>{t.how}</a><a href="#faq" onClick={()=>setMenu(false)}>{t.faq}</a></nav>}
<main id="main"><section className="hero"><div className="hero-copy"><h1>{t.hero}</h1><p className="intro">{t.intro}</p><Button onClick={()=>start()}>{t.cta}</Button><HeroBenefits lang={lang}/></div><HeroGallery lang={lang}/></section>
<HomeSections lang={lang} showcaseEnabled={showcaseEnabled} templateId={templateId} onTemplate={id=>{selectTemplate(id);setStep(1);setView('create');setOpen(true);}} onStart={start}/>
<section className="section faq" id="faq"><div><h2>Got questions?</h2></div><div>{[['Can I see it before I buy?',aiArtworkEnabled?'Yes. Upload a drawing for a free demo. With an invitation code, you can also create AI artwork.':'Yes. Upload a drawing to see it in a free demo product layout.'],['Will it still look like their drawing?','Templates start with their own characters, shapes and colors. The provided concepts show the intended results. In demo mode, the preview uses the original image without inventing new artwork.'],['What drawings work best?','Use a clear, well-lit photo or scan, with the whole drawing visible. JPG, PNG and WebP files up to 10 MB are supported. Avoid names, faces and other personal information.'],['How do delivery and returns work?','Planned delivery is within Israel, with ₪29 delivery and free delivery from ₪249 after discounts. Final lead times, returns terms and production availability must be confirmed before live orders open.'],['Who can see my child’s artwork?','Uploads are stored outside the public website and require your private browser session. We strip metadata. You can delete the drawing from the creator; it is not sent to an external generator in demo mode.']].map(([q,a])=><details key={q}><summary>{q}<Plus size={18}/></summary><p>{a}</p></details>)}</div></section>
<section className="final-cta"><h2>Make their drawing a gift.</h2><Button onClick={()=>start()}>{t.cta}<Sparkles size={18}/></Button></section></main><footer><a href="#" className="logo"><span className="logo-mark">✳</span>little makes</a><div><button onClick={()=>setNotice('Demo store · ordering isn’t open yet.')}>Store information</button><button onClick={()=>start()}>Manage your drawing</button><span>© {new Date().getFullYear()} Little Makes</span></div></footer><div className="sticky-cta"><Button onClick={()=>start()}>{t.cta}</Button></div>
<Dialog.Root open={open} onOpenChange={next=>{if(!next&&processing)cancelProcessing();setOpen(next);}}><Dialog.Portal><Dialog.Overlay className="dialog-overlay"/><Dialog.Content className={`dialog-content ${processing?'create-item-screen processing-dialog':view==='create'&&step>=1?`create-item-screen ${step===2?'reveal-dialog':step===3?'studio-dialog':''}`:''}`} aria-describedby="dialog-description"><div className="dialog-top"><div><Dialog.Title>{view==='cart'?'Your bag':view==='checkout'?'Delivery details':step>=1?'little makes':'Let’s make a gift'}</Dialog.Title><p id="dialog-description">{view==='create'?'Start with their drawing. The preview is free.':'Demo store · No payment'}</p></div><Dialog.Close className="icon-button" aria-label="Close"><X/></Dialog.Close></div>{processing?<ProcessingScreen lang={lang} phase={phase} videoUrl={productVideoUrl} captionsUrl={productVideoCaptionsUrl} captionsLang={productVideoCaptionsLang} showcaseEnabled={showcaseEnabled} onCancel={cancelProcessing}/>:view==='create'?<><ol className={`progress ${step>=1?'item-progress':''}`}>{['Template','Upload','Preview','Product'].map((s,i)=><li key={s} className={step>=i?'active':''}><span>{step>i?<Check size={12}/>:i+1}</span>{s}</li>)}</ol>{step===0&&<div className="dialog-body template-picker-body"><h2>Choose a template.</h2><p className="creator-value">What would they love?</p>{showcaseEnabled&&<div className={`selected-template-visual ${template.color}`}><img src={`/catalog/${template.sample}.webp`} alt={lang==='he'?template.he:template.name}/></div>}<TemplatePicker selected={templateId} onSelect={selectTemplate} lang={lang} showcaseEnabled={showcaseEnabled} compact/><Button onClick={()=>setStep(1)}>Upload their drawing</Button></div>}{step===1&&<div className="dialog-body item-body">
{check?.status==='not_drawing'?<DrawingCheckPanel check={check} lang={lang} busy={busy} presentation="screen" image={local||upload?.url} onRetry={preview} onReplace={removeUpload} onDemo={previewUnverified}/>:<div className="item-layout">
  <div className={`item-visual ${!local&&productExample?'product-example':template.color}`}>
    {local?<img src={local} alt="Selected drawing preview"/>:productExample
      ?<img src={productExample} alt={lang==='he'?selectedGift.he:selectedGift.name}/>
      :<div className="home-image-placeholder"><Upload size={42}/><span>Your drawing here</span></div>}
  </div>
  <div className="item-content"><h2>Let’s make something with their drawing.</h2><p className="item-subtitle">{giftImage?(lang==='he'?selectedGift.he:selectedGift.name):(lang==='he'?template.benefitHe:template.benefit)}</p>
  <label className="item-upload"
    onDragOver={e=>e.preventDefault()}
    onDrop={e=>{e.preventDefault();if(!upload&&!busy)chooseFile(e.dataTransfer.files[0]);}}>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>chooseFile(e.target.files?.[0])} disabled={!!upload||busy}/>
    {local?<Check size={26} aria-hidden="true"/>:<Upload size={26} aria-hidden="true"/>}
    <b>{local?'Drawing selected':'Upload their drawing'}</b>
    <span>{local?'Ready when you are.':'JPG, PNG or WebP, up to 10 MB.'}</span>
    {!local&&<img className="item-upload-illustration" src="/upload-corner.webp" width={320} height={290} alt=""/>}
  </label>
  {local&&<button className="text-button" disabled={busy} onClick={removeUpload}><Trash2 size={15}/>Delete drawing</button>}
  {offersAiArtwork&&<button type="button" className="text-button item-invitation-toggle" aria-expanded={wantsAiArtwork}
    disabled={busy} onClick={()=>{setShowInvitation(!wantsAiArtwork);setInvitationCode('');setConsent(false);setError('');}}>
    {wantsAiArtwork?(lang==='he'?'שימוש בתצוגת הדגמה':'Use demo preview'):(lang==='he'?'ניקוי הציור ב־AI (קוד הזמנה)':'Clean up with AI (invitation code)')}
  </button>}
  {wantsAiArtwork&&
    <label className="field">{lang==='he'?'קוד הזמנה ל־AI':'AI invitation code'}
      <input type="password" autoComplete="off" spellCheck={false} maxLength={64} disabled={busy} value={invitationCode}
        onChange={event=>{setInvitationCode(event.target.value);setError('');}}/>
    </label>}
  <div className="item-consent">
    <label className="consent">
      <input type="checkbox" checked={consent} disabled={busy} onChange={event=>setConsent(event.target.checked)}/>
      <span>{wantsAiArtwork
        ?(lang==='he'?'מלאו לי 18, יש לי רשות, ואני מסכים לשלוח את הציור ל־OpenAI ליצירת תצוגה.':'I’m an adult with permission and agree to send this drawing to OpenAI for my preview.')
        :<span>I’m an adult with permission and agree to private preview processing.</span>}</span>
    </label>
    <a href={privacyUrl} target="_blank" rel="noopener noreferrer">{lang==='he'?'פרטיות':'Privacy'}</a>
  </div>
  {check&&<DrawingCheckPanel check={check} lang={lang} busy={busy||!consent} onRetry={preview} onReplace={removeUpload} onDemo={previewUnverified}/>}
  {(!check||busy||check.status==='drawing')&&<Button disabled={!local||!consent||busy||(wantsAiArtwork&&!invitationCode.trim())} onClick={preview}>{busy?<><LoaderCircle className="spin" size={18}/>{phase==='uploading'?'Saving your private upload…':phase==='checking'?'Checking for a drawing…':'Preparing your private preview…'}</>:previewLabel}</Button>}
  <button className="text-button item-change-template" disabled={busy} onClick={()=>setStep(0)}>Try another design</button>
  </div>
</div>}
</div>}{step===2&&previewResult&&<ProductReveal result={previewResult} productId={productId} lang={lang} onChoose={()=>setStep(3)} onDelete={removeUpload} busy={busy}/>}{step===3&&previewResult&&<ProductStudio result={previewResult} initialProduct={productId} adaptations={adaptations} onAdapt={previewResult.demo?undefined:adaptArtwork} initialDraft={studioDraft} onDraftChange={setStudioDraft} lang={lang} coupon={coupon} onCoupon={()=>setCoupon('HELLO10')} onAdd={addGifts} onBack={()=>setStep(2)}/>}</>:view==='cart'?<div className="dialog-body">{cart.length===0?<div className="empty"><ShoppingBag size={42}/><h2>Your bag is empty.</h2><p>Let’s make something with their drawing.</p><Button onClick={()=>start()}>Create your first gift</Button></div>:<>{cart.map(item=>{const p=products.find(p=>p.id===item.productId)!;const c=item.customization;const variantCopy=lang==='he'&&c?[c.size==='Standard'?'רגיל':c.size.replace('Age','גיל'),c.background==='#f3e6cc'?'שמנת':c.background==='#243f35'?'ירוק':'לבן',c.border===0?'ללא שוליים':c.border===3?'שוליים קטנים':c.border===7?'שוליים בינוניים':'שוליים רחבים'].join(' · '):item.variant;return <div className="cart-line" key={item.id}><div className="cart-thumb"><DrawingProductScene imageUrl={item.image} artworkProduct={item.artworkProduct} productId={item.productId} lang={lang} appearance={item.customization} print={item.print} demo={item.demo}/></div><div><h3>{lang==='he'?p.he:p.name}</h3><small>{[lang==='he'?templates.find(t=>t.name===item.style)?.he||item.style:item.style,variantCopy].filter(Boolean).join(' · ')}</small><div className="quantity"><button aria-label={`Decrease ${p.name} quantity`} onClick={()=>setCart(c=>c.flatMap(x=>x.id===item.id?x.quantity>1?[{...x,quantity:x.quantity-1}]:[]:[x]))}><Minus size={14}/></button><span>{item.quantity}</span><button aria-label={`Increase ${p.name} quantity`} disabled={item.quantity>=10} onClick={()=>setCart(c=>c.map(x=>x.id===item.id?{...x,quantity:x.quantity+1}:x))}><Plus size={14}/></button><button aria-label={`Remove ${p.name}`} onClick={()=>setCart(c=>c.filter(x=>x.id!==item.id))}><Trash2 size={14}/></button></div></div><b>{money(p.price*item.quantity)}</b></div>})}<details className="coupon-disclosure"><summary>Have a code?</summary><form className="coupon" onSubmit={e=>{e.preventDefault();if(couponInput.toUpperCase()==='HELLO10'){setCoupon('HELLO10');setError('');}else setError('Invalid code. Try HELLO10.');}}><input aria-label="Coupon code" placeholder="Discount code" value={couponInput} onChange={e=>setCouponInput(e.target.value)}/><Button variant="outline" disabled={!couponInput.trim()}>Apply</Button></form>{error&&<p role="alert" className="coupon-error">{error}</p>}</details>{coupon&&<p className="coupon-applied"><Check size={15}/> HELLO10 · 10% off</p>}<div className="totals"><p><span>Subtotal</span><b>{money(totals.subtotal)}</b></p>{totals.discount>0&&<p><span>Discount</span><b>−{money(totals.discount)}</b></p>}<p><span>Delivery in Israel</span><b>{totals.shipping?money(totals.shipping):'Free'}</b></p><p className="grand-total"><span>Total</span><b>{money(totals.total)}</b></p></div><Button onClick={()=>{setView('checkout');setError('');}}>Continue to order details <Lock size={16}/></Button><button className="text-button" onClick={()=>start()}>Make another gift</button></>}</div>:<form className="dialog-body checkout" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const r=await fetch('/api/orders',{method:'POST'});const d=await r.json();setError(d.error);}catch{setError('Could not connect. Your bag is still here.');}finally{setBusy(false);}}}><p className="inline-note">Just a demo. Your details won’t be sent. No payment.</p><div className="field-grid"><label className="field">Full name<input required autoComplete="name"/></label><label className="field">Email<input type="email" required autoComplete="email"/></label><label className="field">Phone<input type="tel" required autoComplete="tel"/></label><label className="field">City<input required autoComplete="address-level2"/></label></div><label className="field">Street and house number<input required autoComplete="street-address"/></label><label className="field">Postal code<input required autoComplete="postal-code"/></label><label className="field">Gift note (optional)<textarea maxLength={300} placeholder="Write a message"/></label><p className="grand-total">Order total <b>{money(totals.total)}</b></p><Button disabled={busy}>{busy?<LoaderCircle className="spin"/>:'Check ordering availability'}</Button><button type="button" className="text-button" onClick={()=>{setView('cart');setError('');}}>Back to bag</button></form>}{error&&view!=='cart'&&<p role="alert" className="error">{error}</p>}</Dialog.Content></Dialog.Portal></Dialog.Root>{notice&&<div className="toast" role="status"><span>{notice}</span><button onClick={()=>setNotice('')} aria-label="Dismiss message"><X size={18}/></button></div>}</>,lang);
}
