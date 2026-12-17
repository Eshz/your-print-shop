# Little Makes

An original, mobile-first children's artwork gift storefront built with Next.js App Router, TypeScript, Tailwind CSS, shadcn-style Button (Radix Slot/CVA), Radix Dialog and Lucide. ILS pricing; English and Hebrew/RTL storefront and creator controls.

## Run locally

Node 20.9+ required.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000. `npm run lint`, `npm test`, and `npm run build` validate the project. With an unconfigured local demo running, `npm run test:api` checks upload/privacy, template and validation gates using a synthetic image. `npm start` serves the production build.

## What works

Drawing template → consent/upload → private demo preview → product and finish/size → bag → coupon/quantity → order-detail form. HELLO10 discounts 10% (rounded to whole ILS); ₪29 delivery, free from ₪249 after discount. No invented reviews, countdowns, scarcity, automatic email capture, or simulated payment success. The offer can be dismissed. The bag is in memory for the current visit; it does not persist children's images to browser storage.

The storefront uses the 40 generated product examples in `public/catalog/`. The hero displays two continuous, counter-moving rows, with a pause button and support for reduced motion. Upload the intended drawing to view it throughout the page and creator. Private mockups show the generated artwork when available and use the original drawing in demo mode. The gallery places that artwork on the matching blank product photos in `public/mockups/`. Product specifications and prices are proposed catalogue configuration, requiring merchant approval.

## Architecture

- `lib/products.ts`: catalogue and price calculations; server pricing must use this data when checkout is enabled.
- `components/storefront.tsx`: responsive landing page and controlled creator/cart flow.
- `components/ui/button.tsx`: reusable shadcn-style Button; accessible Radix Dialog supplies focus trapping, Escape and restoration.
- `lib/server.ts` stores private drawings in PostgreSQL on Vercel and uses the local filesystem for unconfigured local demos. Sharp checks decoded format, pixel count and file integrity, normalizes orientation and strips metadata.
- `POST /api/uploads` requires consent, allows JPG, PNG and WebP, and caps the file sent to Vercel at 4 MB. The storefront accepts source files up to 10 MB and resizes larger files in the browser before upload. Original and generated image routes require the same secure, HttpOnly session and respond with private, no-store headers.
- `POST /api/jobs` validates ownership and the drawing check. It returns an explicit demo preview by default. Paid edits require separate OpenAI consent, a valid invitation and an atomic PostgreSQL reservation.
- `lib/models.ts`: admin-ready order/payment/artwork status model.
- `POST /api/orders`: deliberately returns 503 configuration_required. The order form does not transmit its contact/address fields. No order is created and no payment is taken.

## Before accepting real orders

### Optional AI artwork

The OpenAI SDK sends the normalized drawing to `/v1/images/edits` using `gpt-image-2.6-sunburst` at medium quality and complexity. The [artwork prompts](lib/artwork-instructions.ts) prioritize recognizable subjects and expressive strokes, remove stray marks, and allow the model to recompose or extend existing motifs for the selected print area. PNG and WebP uploads with alpha retain their transparency in the OpenAI input. The drawing classifier still receives JPEGs.

Browsing the gallery reuses the first design. Open another gift’s preview to request a dedicated OpenAI edit from the original drawing. For example, the sticker sheet starts with six repeats of the first design. **Make individual stickers with OpenAI** separates the subjects and turns selected details into smaller stickers. Each new edit uses one design from the invitation’s allowance. The gallery and bag use the resulting artwork for that gift. Its private PNG is available in the preview. [OpenAI model documentation](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst) · [Image generation guide](https://developers.openai.com/api/docs/guides/image-generation)

#### Set up after review

1. Provision private PostgreSQL with encryption at rest and a TLS-verified connection. Apply [the artwork schema](db/001-artwork.sql), then set `DATABASE_URL` for Vercel. A managed pooled URL is suitable. Give the app role only the table access it needs. Keep migration, invitation management and retention credentials restricted to operators. Use separate databases for preview and production.
2. Set `ARTWORK_PROVIDER=openai` and configure the existing HTTPS drawing classifier with `DRAWING_VALIDATION_URL` and `DRAWING_VALIDATION_KEY`. Keep the configured `OPENAI_API_KEY`, and set `OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst`. Use server-only environment variables. Review both providers’ handling and retention of drawings before enabling paid generation.
3. Enable Vercel Fluid Compute or use a plan that supports the route’s 300-second duration. The provider call has a 220-second deadline and zero SDK retries. The upload body is capped at 4.2 MB including multipart overhead. Large PNG downloads use a streaming response. [Vercel function limits](https://vercel.com/docs/functions/limitations) · [Vercel payload guidance](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions)
4. From a trusted local shell with the operator’s `DATABASE_URL` set, run `npm run invite` once per person. The command writes the code into a gitignored, owner-readable file in `.private/`. Share the code privately. Codes expire after 30 days. Rotate with `npm run invite -- <user-uuid>` to preserve quota history. Revoke by setting the matching `lm_generation_access.revoked_at` to `now()`.
5. Schedule `DELETE FROM lm_uploads WHERE expires_at <= now();` through the database scheduler or an operator job. Expired uploads become inaccessible at 24 hours. Deletion cascades to generated PNGs and drawing checks. The spend ledger keeps request metadata for accounting.
6. The database switch starts off. Once the reviewed deployment and provider settings are ready, run `UPDATE lm_generation_control SET enabled = true WHERE id = 1;`. Set it to `false` to stop new paid requests immediately across instances. Already admitted calls can finish and existing private downloads remain available.

#### Limits and spend

The ledger enforces 5 paid requests per invitation holder per UTC day, 15 across all users per UTC day, 50 per UTC month and three admissions in a rolling minute. One request per invitation holder may run at a time. The same upload and product reuse a finished result. A lost response or ambiguous failure keeps its reservation and blocks another submission of that same edit. The six-minute lease covers the function deadline and leaves a brief buffer before another edit from that person can start. A provider HTTP 429 releases the charge, applies a shared cooldown and returns a retry time for a manual retry.

The application reserves **$0.40 per edit** against a **cumulative $8** budget before calling OpenAI, including pending requests. The reservation adds headroom for one bounded reference image, prompt and medium-quality PNG. Reconciliation charges reported uncached text and image input tokens plus output tokens at the configured model’s rates. Missing usage or ambiguous failures retain the full reservation. An observed cost above the reservation closes the switch for operator review. The app meters this deployment's Images API calls using current model prices and estimated reservations. OpenAI’s prepaid balance remains the provider-side spending control. Keep the ledger across deploys. [OpenAI pricing](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst)

For a local mock integration run, build the app and run `TEST_DATABASE_URL=<disposable-postgres-url> npm run test:generation`. It starts two local app instances, isolates the schema, and substitutes local provider responses for OpenAI and the drawing classifier. The unconfigured demo continues to work locally with no key or database. Online ordering still returns a configuration-required response.

## Reference review

Reviewed EverTiles homepage and its creation page before implementation. Adapted the broad sequence (gallery, style, upload, free preview, product, checkout) and persistent CTA. Observed a seasonal sale strip at creation entry. Original Little Makes brand, copy, CSS product templates and decorative symbols; no reference images, logos, source code or testimonials copied. No children’s artwork is in public assets.

## Verification

Validated lint, production compilation and TypeScript, three catalogue/pricing tests, and HTTP checks for consent enforcement, session isolation, image normalization, demo jobs, deletion and disabled ordering. Visually inspected desktop, 390px and 320px layouts plus the mobile upload sheet and Hebrew mode. Native file-picker automation was unavailable in the in-app browser; upload processing was tested directly over HTTP with a synthetic image. No child image was used in tests.

## Drawing templates and input recognition

The journey now starts with `lib/templates.ts`: drawing-first sticker, shaped-cushion and storytelling templates. The generation adapter keeps layout and preservation prompts in server-only modules. The demo does not claim it has extracted characters, created new expressions or produced a finished manufacturing file.


`POST /api/validation` checks session ownership and calls the `DrawingValidator` abstraction. `DRAWING_VALIDATION_URL` must be an HTTPS endpoint; `DRAWING_VALIDATION_KEY` is sent only as a server-side Bearer token. Its JSON request contains `image: { mimeType: "image/jpeg", base64: "..." }`, `task: "classify_child_drawing"` and the classification instructions. Its response must be `{ kind: "drawing" | "not_drawing" | "uncertain", confidence: 0..1, issue?: "no_drawing" | "blurry" | "too_dark" | "cropped" | "multiple_pages" }`. No recognition provider is configured by default and no external image request is made without both settings. Use only a contracted, private provider with no training and appropriate deletion/retention terms.

Confident non-drawings block preview and ask for the original artwork. Ambiguous/poor-quality images request a clearer photo without blaming the drawing. Provider timeouts, malformed responses and outages do not approve an image. Unconfigured recognition is explicitly labelled and requires a separate **Continue with unverified demo** action. That override is accepted only for an unconfigured provider, never for a rejection or outage. `/api/jobs` independently enforces the decision; changing client state cannot bypass a configured check. Vision decisions are cached privately for one hour per immutable upload/provider endpoint, and removed with the upload. Unconfigured/error results remain retryable.

Review the labelled development-only UI fixtures at http://127.0.0.1:3000/qa/drawing-checks for accepted, non-drawing, uncertain, blurry, outage and unconfigured states in English/Hebrew. These fixtures are not classifications of a real uploaded image. They return a not-found page in production.

## Purchase-flow design review (24 November 2026)

Reviewed EverTiles with its public sample photo through style selection, upload, generation progress, generated-preview selection, product controls, cart, promo-code error and address/payment-entry intent. No personal/address/card data was entered and no payment was made. The review observed dominant product visuals, short reassurance rows, a compact cart total, coupon entry opened on request, an inline invalid-code message, and a separate address step before payment. A dismissible email-discount offer appeared later in the cart; its precise trigger was not established.

Applied to Little Makes: a dominant selected-template visual, compact template choices and one-line benefits; concise upload/preview titles; short inline drawing-check messages with expandable detail; coupon entry collapsed until requested; short auto-dismissing success notifications; no timed promotional interruption. Important errors remain visible, and demo disclosures/consent/deletion/validation gates remain available. The design direction is also recorded in AGENTS.md for future work.

The revised 390px flow was also exercised in the browser with a synthetic image: upload/consent, unconfigured-recognition notice, explicit unverified demo, product selection, bag, invalid-code correction to HELLO10 and order-detail entry. The synthetic upload was deleted afterward.

## Visual simplification (24 November 2026)

Upright, single-color headings; shorter hero/section copy; annotation-free hero; complete mobile template rows; fewer product badges. The placeholder before/after section appears only after a real upload exists. Product examples use contain-fit layouts and safe margins. Tested at 320px/390px and in Hebrew RTL.


### Processing video

The processing screen uses actual upload/check/generation stages, an indeterminate progress bar while work runs, and a ready state only after the server returns a ready job. It never invents percentage progress or delays readiness to make someone watch. “See my demo” opens the original-image demo immediately once ready. Cancelling aborts checking/generation requests and keeps the drawing available. An in-flight upload is allowed to finish so its returned private object can be deleted; a future remote provider needs its own durable cancellation adapter.

Set `PRODUCT_VIDEO_URL` to a rights-cleared customer how-to video (a public HTTPS URL or an owned `/videos/*.mp4` file), and `PRODUCT_VIDEO_CAPTIONS_URL` to its WebVTT captions. Set `PRODUCT_VIDEO_CAPTIONS_LANG` to their language code (for example `he` or `en`). Both values are intentionally sent to the browser and must not contain secrets. Supply permission to use the customer's likeness and testimonial, accurate product claims, and captions in the spoken language. No reference-site video, actor, or fabricated endorsement is included. Without media, the screen clearly says a customer video has not been added. Video errors never block the preview. Playback starts muted, with pause/play, sound and skip controls.

`/qa/processing` is a development-only UI fixture for reviewing working and ready states. It performs no upload or generation.

### Product reveal and gift studio

After a ready result, the reveal shows one large private mockup and leads to the gift gallery. Every product uses the chosen artwork. Current original-image mockups remain explicitly labelled demo layouts; they do not claim character extraction, generated variants or a manufacturing proof.

The floating toolbar opens visual size, background, border and preview panels. Background/border apply across the gallery; only existing catalogue sizes are offered, and clothing requires a size before adding. One selection per product is added to the bag; quantities can be changed there. Selected customization is preserved in each item's variant and customization data.

The editor offers existing HELLO10 (10% off) after 1.4 seconds of idle viewing, once per session. Starting edits suppresses the interruption. Dismissal is remembered. Claiming applies the code to the shared cart; no email is collected or sent and no expiry is invented. The development-only `/qa/product-flow` route uses a labelled generated product example to review reveal, selection, visual controls and discount behavior without uploading or placing orders.

### Local media and Git

Generated product photos live in `public/catalog/`. Customer uploads are private and excluded from Git.

## Prodigi Sandbox

Visit `/admin/integrations/prodigi` to test the connection, search the v5 catalogue, inspect SKU and print-area details, and request production, shipping and tax estimates for Israel. The public catalogue links provide product photography, templates and file requirements where Prodigi publishes them.

- Set the server-only `PRODIGI_API_KEY` to a v5 key issued by the Prodigi sandbox dashboard. The key must begin with `sandbox_`.
- Set `PRODIGI_API_URL=https://api.prodigi.com/v5`, `PRODIGI_MODE=sandbox`, and `PRODIGI_LIVE_ORDERS_ENABLED=false`. V5 uses the same API URL for both environments, and the issued key determines the environment.
- Generate a separate admin key with `openssl rand -base64 32` and store it as `PRODIGI_ADMIN_ACCESS_KEY` in Vercel for the deployment serving the admin page. Use this key to sign in. It is independent of the storefront session and Prodigi API key. The admin session expires after eight hours. Rotating the access key invalidates all admin sessions.
- Use a test street address, city and postal code in Israel. Prodigi determines SKU availability for the address and returns costs in the account currency or selected supported currency. Quotes are estimates, and the UI displays Prodigi’s returned currency and amount.

The client is limited to catalogue GETs and the v5 order quote endpoint. It sends no customer artwork, creates no orders and submits no fulfillment jobs. See the [Prodigi v5 documentation](https://www.prodigi.com/print-api/docs/) and [official product catalogue](https://www.prodigi.com/products/).
