# @crafterpayments/node

Server SDK for the [CrafterPayments](https://crafterpayments.com) Checkout API (`/v1`, API version `2026-12`).

- Checkout sessions: create, retrieve, cancel
- License key verification: verify, deactivate
- Subscriptions: list, retrieve, cancel, resume
- Refunds: create, retrieve
- Own-system sellers: dynamic price lines, off-session credit payments, credit grants, delivery report, products API
- Webhook endpoints: list, create, retrieve, update, delete, rotate the secret
- Webhook signature verification (`X-Crafter-Signature`) and signed return verification (`cp_sig`)
- Automatic `Idempotency-Key` on every POST, safe retries with backoff, typed errors
- Node.js 18+, zero runtime dependencies, ESM + CommonJS + TypeScript types

> Status: **Preview** (0.x). The API surface may still change before 1.0.

## Install

```bash
npm install @crafterpayments/node
```

## Quick start

```ts
import { CrafterPayments } from '@crafterpayments/node';

const crafter = new CrafterPayments(process.env.CRAFTER_SECRET_KEY!, {
  apiVersion: '2026-12', // pins the Crafter-Version header (default: 2026-12)
  // environment: 'production' | 'development',  // default 'production'
  // timeoutMs: 30_000,
  // maxRetries: 2,
});

const session = await crafter.checkoutSessions.create({
  lineItems: [{ productId: 'YOUR_PRODUCT_ID', quantity: 1 }],
  customer: { email: 'buyer@example.com', externalId: 'user_123' },
  successUrl: 'https://shop.example.com/thanks?session_id={CHECKOUT_SESSION_ID}',
  cancelUrl: 'https://shop.example.com/cart',
  clientReferenceId: 'order-42',
  metadata: { cartId: 'c_981' },
});

// Redirect the buyer to the hosted payment page
console.log(session.url);
```

Secret keys (`cp_sk_test_…`, `cp_sk_live_…`) are created in the dashboard under **Headless and API**. They must
only ever live on your server. The constructor rejects publishable keys (`cp_pk_…`): those belong in the browser
SDK, [`@crafterpayments/js`](../js).

Prices always come from your store catalog, so there is no price field. `amountTotal` and `currency` are `null` until
the buyer starts paying, because tax is calculated on the payment page from the billing country. Use
`amountSubtotal` (catalog prices in `storeCurrency`) for display before that.

### Configuration

| Option | Default | |
|---|---|---|
| `apiVersion` | `'2026-12'` | Sent as `Crafter-Version`. An unsupported version fails with `crafter_version_unsupported`. |
| `environment` | `'production'` | `production` → `https://api.crafterpayments.com/v1`, `development` → `https://dev-api.crafterpayments.com/v1` |
| `baseUrl` | | Overrides the base URL (including `/v1`). https, or http for localhost. |
| `timeoutMs` | `30000` | Per attempt |
| `maxRetries` | `2` | Retries after network errors, timeouts, 429 and 5xx |
| `fetch` | global `fetch` | Custom fetch implementation |
| `appInfo` | | Appended to the User-Agent, e.g. `my-plugin/1.2.0` |

### API

```ts
crafter.checkoutSessions.create(params, options?)   // POST /v1/checkout/sessions
crafter.checkoutSessions.retrieve(id, options?)     // GET  /v1/checkout/sessions/:id
crafter.checkoutSessions.cancel(id, options?)       // POST /v1/checkout/sessions/:id/cancel
crafter.checkoutSessions.payWithCredits(id, body, options?) // POST /v1/checkout/sessions/:id/pay-credits
crafter.creditPacks.list(options?)                  // GET  /v1/credit-packs
crafter.customers.credits(externalId, options?)     // GET  /v1/customers/:externalId/credits
crafter.licenses.verify(params, options?)           // POST /v1/licenses/verify
crafter.licenses.deactivate(params, options?)       // POST /v1/licenses/deactivate

crafter.subscriptions.list(params?, options?)       // GET  /v1/subscriptions
crafter.subscriptions.listAll(params?, options?)    // async iterator over every page
crafter.subscriptions.retrieve(id, options?)        // GET  /v1/subscriptions/:id
crafter.subscriptions.cancel(id, params?, options?) // POST /v1/subscriptions/:id/cancel
crafter.subscriptions.resume(id, options?)          // POST /v1/subscriptions/:id/resume

crafter.refunds.create(params, options?)            // POST /v1/refunds
crafter.refunds.retrieve(id, options?)              // GET  /v1/refunds/:id

crafter.webhookEndpoints.list(options?)             // GET    /v1/webhooks/endpoints
crafter.webhookEndpoints.create(params, options?)   // POST   /v1/webhooks/endpoints
crafter.webhookEndpoints.retrieve(id, options?)     // GET    /v1/webhooks/endpoints/:id
crafter.webhookEndpoints.update(id, params, options?) // POST /v1/webhooks/endpoints/:id
crafter.webhookEndpoints.del(id, options?)          // DELETE /v1/webhooks/endpoints/:id
crafter.webhookEndpoints.rotateSecret(id, options?) // POST   /v1/webhooks/endpoints/:id/rotate_secret
```

`options`: `{ idempotencyKey?, timeoutMs?, maxRetries?, signal? }`.

Every returned object has a non-enumerable `lastResponse` with `requestId`, `apiVersion`, `idempotencyKey` and
`idempotentReplayed`.

### Subscriptions, refunds and webhook endpoints

```ts
// Subscriptions of one customer (cursor pages: { items, nextCursor })
for await (const sub of crafter.subscriptions.listAll({ customer: 'u_123', status: 'active' })) {
  console.log(sub.id, sub.product.name, sub.currentPeriodEnd);
}

// Stop renewing at the end of the paid period (default), or end now with { atPeriodEnd: false }
await crafter.subscriptions.cancel('ssub_…');
await crafter.subscriptions.resume('ssub_…'); // undo while the paid period lasts

// Refund an order in full (or pass amount); the same idempotencyKey never refunds twice
const refund = await crafter.refunds.create({ orderId: 'order_…', reason: 'duplicate' }, { idempotencyKey: 'refund-order_…' });
console.log(refund.status); // pending | succeeded | failed

// Webhook endpoint: the secret is returned once
const endpoint = await crafter.webhookEndpoints.create({
  url: 'https://example.com/crafter/webhook',
  events: ['subscription.created', 'subscription.renewed', 'subscription.cancelled'],
});
saveSecret(endpoint.secret);
```

Subscriptions and refunds work with live keys on live records and with test keys on test records. A refund follows
the dashboard rules (CrafterPayments orders only; the store share is taken from your available balance).

### Store credits (headless)

Let your own users top up store credits and pay with them without a Crafter account. You identify the buyer with your
own user id (`externalId`, 1-128 characters, no spaces); the balance lives in the store's credit system. Pro and
Business plans (Free gets `403 plan_feature_unavailable`); test keys use a separate test balance. A storefront account of the
same person has its own balance: balances are never merged.

```ts
import { InsufficientCreditsError } from '@crafterpayments/node';

// 1. Active packs, in the store currency
const { data: packs } = await crafter.creditPacks.list();

// 2. Balance of one of your users (unknown id: { exists: false, balance: 0 })
const credits = await crafter.customers.credits('user_42');
console.log(credits.balance, credits.currency);

// 3. Top up: redirect the buyer to session.url; the credits arrive after payment
const topUp = await crafter.checkoutSessions.create({
  purpose: 'credit_pack',
  creditPackId: packs[0].id,
  customer: { externalId: 'user_42', email: 'buyer@example.com' },
  successUrl: 'https://example.com/wallet?session={CHECKOUT_SESSION_ID}',
  cancelUrl: 'https://example.com/wallet',
});

// 4. Pay a cart session with credits (the session needs customer.externalId)
const consent = { accepted: true, textVersion: 'v1', locale: 'en' } as const;
try {
  const paid = await crafter.checkoutSessions.payWithCredits(cartSession.id, {
    billingCountry: 'DE',
    digitalContentWaiver: consent,
    preContractConfirmation: consent, // always required
    // ageDeclaration: consent, // when the store requires it
    // expectedAmount and coupon are optional; expectedAmount guards against a changed price (409 checkout_amount_changed)
  });
  console.log(paid.orderId, paid.balanceAfter);
} catch (error) {
  if (error instanceof InsufficientCreditsError) {
    console.log(`Balance ${error.balance} ${error.currency}, ${error.required} needed`); // offer a top-up
  }
  throw error;
}
```

The withdrawal waiver for a credit top-up is collected on the hosted payment page, not in the create body. With a test key, `payWithCredits` returns an `orderId` like `test_order_<uuid>` and delivers nothing.

`payWithCredits` is idempotent: a second call for the same session returns the same order. Cart sessions that hold
random-reward products (crates, keys) are credits-only (`session.creditsOnly`): they need `customer.externalId` and a
card payment is refused with `409 random_reward_credits_only`. Fees are charged once, at top-up; paying with credits
has no fee.

Webhooks: `checkout.completed` of a top-up session has `data.purpose === 'credit_pack'` and
`data.credits = { packId, amount, credits, balanceAfter }`; `customer.credits.updated` has
`{ externalId, currency, balance, delta, reason: 'topup' | 'purchase' | 'manual', orderId?, sessionId? }`.

### Own-system sellers

For sellers that run their own billing or provisioning system (hosting, SaaS, licences) and use CrafterPayments as the
payment rail. There is no "debit credits" call: spending credits is a dynamic price checkout session plus
`payWithCredits`, so tax, invoice, refund and dispute evidence stay in one path.

```ts
// Dynamic price line (Business plan, secret key only). The product needs pricing.mode 'dynamic' with min and max.
const session = await crafter.checkoutSessions.create({
  lineItems: [
    {
      productId: 'prod_hosting',
      quantity: 1,
      price: { amount: 349.9, description: 'VPS-4 · Istanbul · 1 month' }, // description: 1-120 characters
    },
  ],
  customer: { externalId: 'user_42', email: 'buyer@example.com' },
  successUrl: 'https://example.com/orders?session={CHECKOUT_SESSION_ID}',
});

// Renewal without the buyer present: pay with credits and attach the consent record
await crafter.checkoutSessions.payWithCredits(session.id, {
  billingCountry: 'TR',
  digitalContentWaiver: { accepted: true, textVersion: 'v1', locale: 'tr' },
  preContractConfirmation: { accepted: true, textVersion: 'v1', locale: 'tr' },
  offSession: {
    reason: 'renewal', // 'renewal' | 'auto_topup_spend' | 'other'
    consentedAt: '2026-12-01T10:00:00Z', // must be in the past
    consentReference: 'autorenew-123', // 1-100 characters
  },
});

// Free-amount top-up
await crafter.checkoutSessions.create({
  purpose: 'credit_topup',
  amount: 100,
  customer: { externalId: 'user_42' },
  successUrl: 'https://example.com/wallet',
});

// Bonus credits (never paid balance). A refund of a paid order is crafter.refunds.create, not a grant.
const granted = await crafter.customers.credits.grant('user_42', { amount: 25, reason: 'goodwill', note: 'SLA credit' });
console.log(granted.balance, granted.grant.id);

// After you provisioned the order (delivery.requested webhook), report the result. Idempotent.
await crafter.orders.delivery.complete(orderId, { reference: 'srv-1042' });
await crafter.orders.delivery.fail(orderId, { reason: 'Out of capacity', retryable: true });

// Products; id is the Crafter id or 'ext:<externalId>'
await crafter.products.create({
  name: 'VPS-4',
  categoryId: 'cat_…',
  externalId: 'vps-4',
  pricing: { mode: 'dynamic', min: 10, max: 5000 },
});
await crafter.products.update('ext:vps-4', { active: false });
```

New error `type` values (see `OwnSystemErrorType`): `price_required`, `price_not_allowed`, `price_out_of_range`,
`dynamic_price_plan_required` (403), `dynamic_price_daily_cap` (429, not retried by the SDK), `delivery_state_conflict`
(409), `product_exists` (409), `product_pricing_invalid`, `off_session_consent_invalid`, `credit_grant_limit_exceeded` (400, `details.max`).
The new routes need a Pro or Business plan; dynamic prices need Business. Completing a delivery after a failure works only if the failure was reported with `retryable: true`. New webhook events: `delivery.completed` and `delivery.failed`.

### Idempotency and retries

Every POST carries an `Idempotency-Key`. When you do not pass one the SDK generates a UUID, and every retry of that
call reuses the same key, so a session is never created twice. Pass your own key to make the call idempotent across
processes as well (for example your order id):

```ts
await crafter.checkoutSessions.create(params, { idempotencyKey: `order-${order.id}` });
```

The same key with a different body fails with `idempotency_key_reused`. Only network errors, timeouts, `429` (the
`Retry-After` delay is honoured) and `5xx` are retried; other errors are thrown immediately.

### Errors

API errors are thrown as subclasses of `CrafterPaymentsError` built from the `/v1` error body
`{ error: { type, message, param, details, requestId } }`:

```ts
import { CrafterPaymentsError, CrafterPaymentsNotFoundError } from '@crafterpayments/node';

try {
  await crafter.checkoutSessions.cancel(id);
} catch (error) {
  if (error instanceof CrafterPaymentsError) {
    console.log(error.type, error.status, error.requestId, error.param, error.details);
    if (error.type === 'checkout_session_not_open') {
      // already paid, expired or canceled
    }
  }
  throw error;
}
```

| Class | Status | Examples of `type` |
|---|---|---|
| `CrafterPaymentsAuthenticationError` | 401 | `api_key_invalid` |
| `CrafterPaymentsPermissionError` | 403 | `api_key_wrong_type`, `api_key_exposed`, `plan_feature_unavailable` |
| `CrafterPaymentsInvalidRequestError` | 400, 422 | `validation_failed`, `checkout_line_items_invalid`, `checkout_return_url_not_allowed` |
| `CrafterPaymentsNotFoundError` | 404 | `checkout_session_not_found` |
| `CrafterPaymentsConflictError` | 409 | `checkout_session_not_open`, `checkout_payment_in_progress`, `idempotency_key_reused` |
| `InsufficientCreditsError` | 402 | `insufficient_credits` (`error.balance`, `error.required`, `error.currency`) |
| `CrafterPaymentsRateLimitError` | 429 | `too_many_requests` (`error.retryAfter` in seconds), `dynamic_price_daily_cap` |
| `CrafterPaymentsAPIError` | 5xx | `internal_server_error` |
| `CrafterPaymentsConnectionError` | none | `connection_error`, `timeout`, `request_aborted` |
| `CrafterPaymentsSignatureVerificationError` | none | `webhook_signature_mismatch`, `webhook_timestamp_outside_tolerance` |

Branch on `type`; `message` is meant for humans and may change. Include `requestId` when contacting support
(support@crafterpayments.com).

## Express

```ts
import express from 'express';
import { CrafterPayments } from '@crafterpayments/node';

const app = express();
const crafter = new CrafterPayments(process.env.CRAFTER_SECRET_KEY!);

app.post('/checkout', express.json(), async (req, res, next) => {
  try {
    const session = await crafter.checkoutSessions.create({
      lineItems: [{ productId: req.body.productId, quantity: 1 }],
      successUrl: 'https://shop.example.com/thanks?session_id={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://shop.example.com/cart',
    });
    res.redirect(303, session.url);
  } catch (error) {
    next(error);
  }
});
```

## Next.js (App Router route handler)

```ts
// app/api/checkout/route.ts
import { CrafterPayments } from '@crafterpayments/node';

export const runtime = 'nodejs';
const crafter = new CrafterPayments(process.env.CRAFTER_SECRET_KEY!);

export async function POST(request: Request) {
  const { productId } = await request.json();
  const session = await crafter.checkoutSessions.create({
    lineItems: [{ productId, quantity: 1 }],
    successUrl: `${process.env.APP_URL}/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${process.env.APP_URL}/cart`,
  });
  // For embedded or popup checkout, return session.clientSecret to @crafterpayments/js instead
  return Response.json({ url: session.url });
}
```

## Webhooks

Create an endpoint in the dashboard and copy its secret (`whsec_…`). Each delivery is signed:

```
X-Crafter-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
```

`constructEvent` checks the signature with a constant-time comparison, rejects signatures older (or newer) than
`toleranceSec` (default 300 seconds) and returns the parsed event. The signature covers the exact bytes, so pass
the **raw** request body, never a parsed and re-serialized object.

Events: `checkout.completed`, `checkout.expired`, `customer.credits.updated`, `order.paid`, `order.refunded`, `order.delivery_failed`,
`order.chargeback`, `delivery.requested`, and for recurring products `subscription.created`, `subscription.renewed`,
`subscription.cancelled`, `subscription.payment_failed`, `subscription.past_due`. Deliveries are retried (up to 6 attempts) with the same `id` (also sent as
`X-Crafter-Delivery`), so deduplicate on `event.id`. Respond with a 2xx quickly and do slow work afterwards.

Subscription events share one `data` shape (`SubscriptionEventData`): `subscriptionId`, `productId`,
`customer.id`, `status` (`active`, `past_due`, `canceled`, `expired`), `cancelAtPeriodEnd`, `interval`,
`intervalCount`, `amount` / `currency` (buyer currency), `storeAmount` / `storeCurrency`, `currentPeriodStart`,
`currentPeriodEnd`, `nextChargeAt`, `orderId` (the order the event is about; null for `cancelled`), `failedAttempts`,
`failureCode`, `graceEndsAt`, `canceledAt`, `canceledBy`, `endedAt`, `createdAt`.

| Event | When |
| --- | --- |
| `subscription.created` | The first order was paid and delivered |
| `subscription.renewed` | A renewal was charged and delivered; the period advanced |
| `subscription.payment_failed` | A renewal charge failed (every attempt; retries on day 1, 3 and 5) |
| `subscription.past_due` | First failure of a period; access is kept until `graceEndsAt` |
| `subscription.cancelled` | The subscription ended: `canceled` or `expired` (unpaid). A cancellation scheduled for the period end is sent when the period ends |

```ts
if (event.event === 'subscription.cancelled') revokePerks(event.data.customer.id, event.data.productId);
```

### Express

```ts
app.post('/webhooks/crafter', express.raw({ type: 'application/json' }), (req, res) => {
  let event;
  try {
    event = CrafterPayments.webhooks.constructEvent(
      req.body, // Buffer, thanks to express.raw
      req.header('x-crafter-signature'),
      process.env.CRAFTER_WEBHOOK_SECRET!,
    );
  } catch (error) {
    return res.status(400).send('Invalid signature');
  }

  if (event.event === 'checkout.completed') {
    const { checkoutSession, orderId, amount, currency } = event.data;
    // Fulfil the order for checkoutSession.clientReferenceId (deduplicate on event.id)
  }
  res.sendStatus(200);
});
```

Register the webhook route **before** any global `app.use(express.json())`, or the body arrives already parsed.

### Next.js

```ts
// app/api/webhooks/crafter/route.ts
import { CrafterPayments } from '@crafterpayments/node';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = await request.text(); // raw body
  try {
    const event = CrafterPayments.webhooks.constructEvent(
      body,
      request.headers.get('x-crafter-signature'),
      process.env.CRAFTER_WEBHOOK_SECRET!,
    );
    if (event.event === 'checkout.completed') {
      // fulfil the order
    }
    return new Response(null, { status: 200 });
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }
}
```

### Rotating the endpoint secret

Pass both secrets while you switch over; a signature matching either one is accepted:

```ts
CrafterPayments.webhooks.constructEvent(body, header, [process.env.CRAFTER_WEBHOOK_SECRET!, process.env.CRAFTER_WEBHOOK_SECRET_OLD!]);
```

### Testing your handler

```ts
import { generateTestHeader } from '@crafterpayments/node';

const payload = JSON.stringify({ event: 'checkout.completed', id: 'test_1', version: '2026-12', createdAt: new Date().toISOString(), data: {} });
const header = generateTestHeader({ payload, secret: 'whsec_test' });
```

## Signed return (`cp_sig`)

After payment the buyer is sent to your `successUrl` / `cancelUrl` with `session_id`, `cp_status`
(`complete`, `processing`, `canceled`, `expired`), `cp_ts` and `cp_sig`. Verify them on your server with the store's
return signing secret (`crs_…`, dashboard → Headless and API):

```ts
import { verifyReturnSignature } from '@crafterpayments/node';

app.get('/thanks', async (req, res) => {
  const result = verifyReturnSignature(req.query, process.env.CRAFTER_RETURN_SECRET!); // or the full URL
  if (!result) return res.redirect('/cart');
  // result = { sessionId, status, timestamp }; default tolerance 600 seconds
  const session = await crafter.checkoutSessions.retrieve(result.sessionId);
  res.render('thanks', { session });
});
```

A valid `cp_sig` only proves the buyer was redirected by Crafter. **Never fulfil an order from the return
parameters**: use the `checkout.completed` webhook or `checkoutSessions.retrieve()` as the source of truth.

## Test mode

Use a test secret key (`cp_sk_test_…`). Test sessions (`cs_test_…`) are separate from live data, never move money
and send webhooks with `livemode: false`. On the hosted payment page, pay with the test card
`4242 4242 4242 4242`, any future expiry date and any CVC. Switch to a `cp_sk_live_…` key to go live; `crafter.livemode`
tells you which mode a client is in.

## License

MIT
