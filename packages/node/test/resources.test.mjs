import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SK, mockFetch, v1Error } from './helpers.mjs';

const mod = await import('../dist/index.mjs');
const { CrafterPayments } = mod;

const client = (fetch) => new CrafterPayments(SK, { fetch, maxRetries: 0 });
const SUB = 'ssub_' + 'a1b2c3d4e5f6a1b2c3d4e5f6';
const REFUND = 'spr_' + '0123456789abcdef01234567';

const subscription = (overrides = {}) => ({
  id: SUB,
  object: 'subscription',
  livemode: false,
  status: 'active',
  cancelAtPeriodEnd: false,
  product: { id: 'prod_1', name: 'VIP', image: null },
  buyer: { userId: 'u_1', username: 'Steve', emailMasked: 's***@example.test' },
  amount: 4.99,
  currency: 'USD',
  storeAmount: 4.99,
  storeCurrency: 'USD',
  interval: 'month',
  intervalCount: 1,
  currentPeriodStart: '2026-12-01T00:00:00.000Z',
  currentPeriodEnd: '2027-01-01T00:00:00.000Z',
  nextChargeAt: '2027-01-01T00:00:00.000Z',
  graceEndsAt: null,
  cancelEffectiveAt: null,
  canceledAt: null,
  endedAt: null,
  lastOrderId: 'order_1',
  failedAttempts: 0,
  lastErrorCode: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

test('subscriptions.list sends filters as query parameters', async () => {
  const fetch = mockFetch([{ body: { items: [subscription()], nextCursor: null, total: 1 } }]);
  const page = await client(fetch).subscriptions.list({ customer: 'u_1', status: 'active', limit: 10 });
  assert.equal(page.items[0].id, SUB);
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/subscriptions');
  assert.equal(url.searchParams.get('customer'), 'u_1');
  assert.equal(url.searchParams.get('status'), 'active');
  assert.equal(url.searchParams.get('limit'), '10');
  assert.equal(url.searchParams.has('productId'), false);
  assert.equal(fetch.calls[0].init.method, 'GET');
  assert.equal(fetch.calls[0].headers['Idempotency-Key'], undefined);
});

test('subscriptions.listAll follows nextCursor', async () => {
  const fetch = mockFetch([
    { body: { items: [subscription()], nextCursor: 'c2' } },
    { body: { items: [subscription({ id: 'ssub_' + 'f'.repeat(24) })], nextCursor: null } },
  ]);
  const ids = [];
  for await (const sub of client(fetch).subscriptions.listAll({ status: 'active' })) ids.push(sub.id);
  assert.equal(ids.length, 2);
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('cursor'), 'c2');
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('status'), 'active');
});

test('subscriptions.retrieve / cancel / resume hit the right routes', async () => {
  const fetch = mockFetch([
    { body: subscription() },
    { body: subscription({ cancelAtPeriodEnd: true }) },
    { body: subscription({ status: 'canceled' }) },
    { body: subscription() },
  ]);
  const c = client(fetch);
  await c.subscriptions.retrieve(SUB);
  const scheduled = await c.subscriptions.cancel(SUB);
  assert.equal(scheduled.cancelAtPeriodEnd, true);
  await c.subscriptions.cancel(SUB, { atPeriodEnd: false });
  await c.subscriptions.resume(SUB);
  assert.deepEqual(
    fetch.calls.map((call) => `${call.init.method} ${new URL(call.url).pathname}`),
    [
      `GET /v1/subscriptions/${SUB}`,
      `POST /v1/subscriptions/${SUB}/cancel`,
      `POST /v1/subscriptions/${SUB}/cancel`,
      `POST /v1/subscriptions/${SUB}/resume`,
    ],
  );
  assert.deepEqual(fetch.calls[1].body, {});
  assert.deepEqual(fetch.calls[2].body, { atPeriodEnd: false });
  assert.match(fetch.calls[3].headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  assert.throws(() => c.subscriptions.retrieve('sub_123'), { type: 'invalid_subscription_id' });
});

test('refunds.create is idempotent and retrieve validates the id', async () => {
  const refund = {
    id: REFUND,
    object: 'refund',
    livemode: false,
    orderId: 'order_1',
    amount: 4.99,
    currency: 'USD',
    status: 'succeeded',
    reason: null,
    storeDeduction: 4.2,
    feeRetained: 0.45,
    createdAt: '2026-12-01T00:00:00.000Z',
    completedAt: '2026-12-01T00:00:01.000Z',
  };
  const fetch = mockFetch([{ status: 201, body: refund }, { body: refund }]);
  const c = client(fetch);
  const created = await c.refunds.create({ orderId: 'order_1' }, { idempotencyKey: 'refund-order_1' });
  assert.equal(created.status, 'succeeded');
  assert.equal(fetch.calls[0].headers['Idempotency-Key'], 'refund-order_1');
  assert.deepEqual(fetch.calls[0].body, { orderId: 'order_1' });
  await c.refunds.retrieve(REFUND);
  assert.equal(new URL(fetch.calls[1].url).pathname, `/v1/refunds/${REFUND}`);
  assert.throws(() => c.refunds.retrieve('re_1'), { type: 'invalid_refund_id' });
  assert.throws(() => c.refunds.create({}), { type: 'invalid_options' });
});

test('refund errors keep the API type', async () => {
  const fetch = mockFetch([{ status: 400, body: v1Error('refund_amount_invalid', 'Too much.', { details: { max: 2 } }) }]);
  await assert.rejects(client(fetch).refunds.create({ orderId: 'order_1', amount: 5 }), (error) => {
    assert.equal(error.type, 'refund_amount_invalid');
    assert.equal(error.status, 400);
    return true;
  });
});

test('webhookEndpoints: create, update, delete and rotate', async () => {
  const endpoint = {
    id: 'wh_1',
    object: 'webhook_endpoint',
    url: 'https://example.test/hook',
    events: ['subscription.renewed'],
    description: null,
    enabled: true,
    format: '2026-12',
    createdAt: null,
    updatedAt: null,
  };
  const fetch = mockFetch([
    { body: { items: [endpoint], nextCursor: null, total: 1 } },
    { status: 201, body: { ...endpoint, secret: 'whsec_test' } },
    { body: { ...endpoint, enabled: false } },
    { body: { id: 'wh_1', object: 'webhook_endpoint', deleted: true } },
    { body: { id: 'wh_1', object: 'webhook_endpoint_secret', secret: 'whsec_new', previousSecretExpiresAt: null } },
  ]);
  const c = client(fetch);
  await c.webhookEndpoints.list();
  const created = await c.webhookEndpoints.create({ url: endpoint.url, events: ['subscription.renewed'] });
  assert.equal(created.secret, 'whsec_test');
  await c.webhookEndpoints.update('wh_1', { enabled: false });
  const deleted = await c.webhookEndpoints.del('wh_1');
  assert.equal(deleted.deleted, true);
  const rotated = await c.webhookEndpoints.rotateSecret('wh_1');
  assert.equal(rotated.secret, 'whsec_new');
  assert.deepEqual(
    fetch.calls.map((call) => `${call.init.method} ${new URL(call.url).pathname}`),
    [
      'GET /v1/webhooks/endpoints',
      'POST /v1/webhooks/endpoints',
      'POST /v1/webhooks/endpoints/wh_1',
      'DELETE /v1/webhooks/endpoints/wh_1',
      'POST /v1/webhooks/endpoints/wh_1/rotate_secret',
    ],
  );
  assert.equal(fetch.calls[3].headers['Idempotency-Key'], undefined);
  assert.equal(fetch.calls[3].init.body, undefined);
  assert.throws(() => c.webhookEndpoints.retrieve('../x'), { type: 'invalid_webhook_endpoint_id' });
});

// ---------------------------------------------------------------- Store credits (headless)

const PACK = { id: 'pack_1', name: '500 credits', price: 5, currency: 'USD', bonusPercent: 10, credits: 550, active: true };
const CSID = 'cs_test_' + 'Ab12Cd34Ef56Gh78Ij90Kl12';

test('creditPacks.list GETs /v1/credit-packs', async () => {
  const fetch = mockFetch([{ body: { data: [PACK] } }]);
  const res = await client(fetch).creditPacks.list();
  assert.deepEqual(res.data, [PACK]);
  assert.equal(new URL(fetch.calls[0].url).pathname, '/v1/credit-packs');
  assert.equal(fetch.calls[0].init.method, 'GET');
  assert.equal(fetch.calls[0].headers['Idempotency-Key'], undefined);
});

test('customers.credits GETs the balance and encodes the external id', async () => {
  const body = { externalId: 'user 42', currency: 'USD', balance: 12.5, exists: true, updatedAt: '2026-12-09T10:00:00.000Z' };
  const fetch = mockFetch([{ body }, { body: { externalId: 'u_9', currency: 'USD', balance: 0, exists: false, updatedAt: null } }]);
  const c = client(fetch);
  assert.throws(() => c.customers.credits('user 42'), { type: 'invalid_external_id' }); // whitespace is not allowed
  const res = await c.customers.credits('user/42?x');
  assert.equal(res.balance, 12.5);
  assert.equal(new URL(fetch.calls[0].url).pathname, '/v1/customers/user%2F42%3Fx/credits');
  const unknown = await c.customers.credits('u_9');
  assert.equal(unknown.exists, false);
  assert.equal(unknown.balance, 0);
});

test('customers.credits validates the external id before any request', () => {
  const fetch = mockFetch([]);
  const c = client(fetch);
  assert.throws(() => c.customers.credits(''), { type: 'invalid_external_id' });
  assert.throws(() => c.customers.credits('x'.repeat(129)), { type: 'invalid_external_id' });
  assert.throws(() => c.customers.credits(undefined), { type: 'invalid_external_id' });
  assert.equal(fetch.calls.length, 0);
});

test('checkoutSessions.create sends a credit_pack top-up session', async () => {
  const session = { id: CSID, object: 'checkout.session', purpose: 'credit_pack', creditPack: { id: 'pack_1', credits: 550 } };
  const fetch = mockFetch([{ body: session }]);
  const params = {
    purpose: 'credit_pack',
    creditPackId: 'pack_1',
    customer: { externalId: 'user_42', email: 'buyer@example.test' },
    successUrl: 'https://shop.example.test/ok',
    cancelUrl: 'https://shop.example.test/cancel',
  };
  const res = await client(fetch).checkoutSessions.create(params);
  assert.equal(res.creditPack.credits, 550);
  assert.equal(new URL(fetch.calls[0].url).pathname, '/v1/checkout/sessions');
  assert.deepEqual(fetch.calls[0].body, params);
  assert.ok(fetch.calls[0].headers['Idempotency-Key']);
});

test('checkoutSessions.create credit_pack requires creditPackId and customer.externalId', () => {
  const fetch = mockFetch([]);
  const c = client(fetch);
  assert.throws(() => c.checkoutSessions.create({ purpose: 'credit_pack', customer: { externalId: 'u' } }), { param: 'creditPackId' });
  assert.throws(() => c.checkoutSessions.create({ purpose: 'credit_pack', creditPackId: 'p', customer: {} }), {
    param: 'customer.externalId',
  });
  assert.throws(() => c.checkoutSessions.create({ purpose: 'credit_pack', creditPackId: 'p' }), { param: 'customer.externalId' });
  assert.equal(fetch.calls.length, 0);
});

const CONSENT = { accepted: true, textVersion: 'v1', locale: 'en' };
const PAY_BODY = { billingCountry: 'DE', digitalContentWaiver: CONSENT, preContractConfirmation: CONSENT, expectedAmount: 10, coupon: 'WINTER' };

test('checkoutSessions.payWithCredits POSTs the consents and returns the order', async () => {
  const result = { status: 'complete', orderId: 'order_1', paymentMethod: 'credits', amount: 10, currency: 'USD', balanceAfter: 40 };
  const fetch = mockFetch([{ body: result }]);
  const res = await client(fetch).checkoutSessions.payWithCredits(CSID, PAY_BODY, { idempotencyKey: 'pay-1' });
  assert.equal(res.balanceAfter, 40);
  assert.equal(new URL(fetch.calls[0].url).pathname, `/v1/checkout/sessions/${CSID}/pay-credits`);
  assert.equal(fetch.calls[0].init.method, 'POST');
  assert.deepEqual(fetch.calls[0].body, PAY_BODY);
  assert.equal(fetch.calls[0].headers['Idempotency-Key'], 'pay-1');
});

test('checkoutSessions.payWithCredits validates the session id and body', () => {
  const c = client(mockFetch([]));
  assert.throws(() => c.checkoutSessions.payWithCredits('nope', PAY_BODY), { type: 'invalid_session_id' });
  assert.throws(() => c.checkoutSessions.payWithCredits(CSID, {}), { param: 'billingCountry' });
});

test('402 insufficient_credits becomes InsufficientCreditsError with balance, required and currency', async () => {
  const fetch = mockFetch([
    {
      status: 402,
      body: v1Error('insufficient_credits', 'Not enough credits.', { details: { balance: 3, required: 10, currency: 'USD' } }),
    },
  ]);
  await assert.rejects(client(fetch).checkoutSessions.payWithCredits(CSID, PAY_BODY), (error) => {
    assert.ok(error instanceof mod.InsufficientCreditsError);
    assert.ok(error instanceof mod.CrafterPaymentsError);
    assert.equal(error.type, 'insufficient_credits');
    assert.equal(error.status, 402);
    assert.equal(error.balance, 3);
    assert.equal(error.required, 10);
    assert.equal(error.currency, 'USD');
    assert.equal(error.requestId, 'req_123');
    return true;
  });
});

test('other credit errors keep their generic classes', async () => {
  const cases = [
    [409, 'checkout_session_not_open', mod.CrafterPaymentsConflictError],
    [409, 'random_reward_credits_only', mod.CrafterPaymentsConflictError],
    [409, 'credit_pack_inactive', mod.CrafterPaymentsConflictError],
    [404, 'credit_pack_not_found', mod.CrafterPaymentsNotFoundError],
    [400, 'digital_content_waiver_required', mod.CrafterPaymentsInvalidRequestError],
    [400, 'age_declaration_required', mod.CrafterPaymentsInvalidRequestError],
    [400, 'pre_contract_confirmation_required', mod.CrafterPaymentsInvalidRequestError],
    [409, 'checkout_amount_changed', mod.CrafterPaymentsConflictError],
    [400, 'customer_external_id_required', mod.CrafterPaymentsInvalidRequestError],
    [403, 'balance_top_up_unavailable', mod.CrafterPaymentsPermissionError],
    [422, 'topup_amount_out_of_range', mod.CrafterPaymentsInvalidRequestError],
    [403, 'plan_feature_unavailable', mod.CrafterPaymentsPermissionError],
  ];
  for (const [status, type, Klass] of cases) {
    const fetch = mockFetch([{ status, body: v1Error(type, 'x') }]);
    await assert.rejects(client(fetch).checkoutSessions.payWithCredits(CSID, PAY_BODY), (error) => {
      assert.ok(error instanceof Klass, type);
      assert.ok(!(error instanceof mod.InsufficientCreditsError));
      assert.equal(error.type, type);
      return true;
    });
  }
});

test('a 402 with another type is not an InsufficientCreditsError', async () => {
  const fetch = mockFetch([{ status: 402, body: v1Error('payment_required', 'x') }]);
  await assert.rejects(client(fetch).creditPacks.list(), (error) => {
    assert.ok(!(error instanceof mod.InsufficientCreditsError));
    return true;
  });
});

// ---------------------------------------------------------------- Own-system sellers

test('checkoutSessions.create sends a dynamic price line as given', async () => {
  const body = {
    lineItems: [{ productId: 'prod_1', quantity: 1, price: { amount: 349.9, description: 'VPS-4 · Istanbul · 1 month' } }],
    customer: { externalId: 'u_1' },
    successUrl: 'https://example.com/ok',
  };
  const fetch = mockFetch([{ body: { id: CSID, object: 'checkout.session' } }]);
  await client(fetch).checkoutSessions.create(body);
  assert.deepEqual(fetch.calls[0].body, body);
});

test('checkoutSessions.create sends a credit_topup session and validates amount and customer', async () => {
  const fetch = mockFetch([{ body: { id: CSID, purpose: 'credit_topup', creditPack: null, creditTopup: { amount: 25.5, credits: 25.5 } } }]);
  const c = client(fetch);
  const res = await c.checkoutSessions.create({ purpose: 'credit_topup', amount: 25.5, customer: { externalId: 'u_1' } });
  assert.equal(res.creditTopup.credits, 25.5);
  assert.deepEqual(fetch.calls[0].body, { purpose: 'credit_topup', amount: 25.5, customer: { externalId: 'u_1' } });
  assert.throws(() => c.checkoutSessions.create({ purpose: 'credit_topup', customer: { externalId: 'u' } }), { param: 'amount' });
  assert.throws(() => c.checkoutSessions.create({ purpose: 'credit_topup', amount: 0, customer: { externalId: 'u' } }), { param: 'amount' });
  assert.throws(() => c.checkoutSessions.create({ purpose: 'credit_topup', amount: 5 }), { param: 'customer.externalId' });
});

test('checkoutSessions.payWithCredits passes the offSession consent record', async () => {
  const offSession = { reason: 'renewal', consentedAt: '2026-12-01T10:00:00Z', consentReference: 'autorenew-123' };
  const fetch = mockFetch([{ body: { status: 'complete', orderId: 'order_1', paymentMethod: 'credits', amount: 10, currency: 'USD', balanceAfter: 5 } }]);
  await client(fetch).checkoutSessions.payWithCredits(CSID, { ...PAY_BODY, offSession });
  assert.deepEqual(fetch.calls[0].body.offSession, offSession);
});

test('customers.credits.grant POSTs the grant and keeps the balance read working', async () => {
  const result = {
    externalId: 'user/42', currency: 'USD', balance: 30, exists: true, updatedAt: '2026-12-11T10:00:00Z',
    grant: { id: 'cg_1', amount: 25, reason: 'goodwill', createdAt: '2026-12-11T10:00:00Z' },
  };
  const fetch = mockFetch([{ body: result }, { body: { externalId: 'user/42', balance: 30, exists: true } }]);
  const c = client(fetch);
  const res = await c.customers.credits.grant('user/42', { amount: 25, reason: 'goodwill', note: 'SLA credit' }, { idempotencyKey: 'g-1' });
  assert.equal(res.grant.id, 'cg_1');
  assert.equal(fetch.calls[0].init.method, 'POST');
  assert.equal(new URL(fetch.calls[0].url).pathname, '/v1/customers/user%2F42/credits/grant');
  assert.deepEqual(fetch.calls[0].body, { amount: 25, reason: 'goodwill', note: 'SLA credit' });
  assert.equal(fetch.calls[0].headers['Idempotency-Key'], 'g-1');
  await c.customers.credits('user/42');
  assert.equal(new URL(fetch.calls[1].url).pathname, '/v1/customers/user%2F42/credits');
  assert.equal(fetch.calls[1].init.method, 'GET');
});

test('customers.credits.grant validates before any request', () => {
  const c = client(mockFetch([]));
  assert.throws(() => c.customers.credits.grant('user 1', { amount: 5, reason: 'manual' }), { type: 'invalid_external_id' });
  assert.throws(() => c.customers.credits.grant('u', { amount: 0, reason: 'manual' }), { param: 'amount' });
  assert.throws(() => c.customers.credits.grant('u', { amount: -1, reason: 'manual' }), { param: 'amount' });
  assert.throws(() => c.customers.credits.grant('u', { amount: 5, reason: 'refund' }), { param: 'reason' });
  assert.throws(() => c.customers.credits.grant('u', { amount: 5 }), { param: 'reason' });
});

test('orders.delivery.complete and fail POST to the delivery endpoints', async () => {
  const report = (state, extra = {}) => ({ id: 'od_1', object: 'order_delivery', livemode: false, state, reference: null, note: null, reason: null, retryable: null, reportedAt: '2026-12-11T10:00:00Z', ...extra });
  const fetch = mockFetch([{ body: report('completed', { reference: 'srv-1' }) }, { body: report('failed', { reason: 'No capacity', retryable: true }) }]);
  const c = client(fetch);
  const done = await c.orders.delivery.complete('order_1', { reference: 'srv-1', note: 'ok' });
  const failed = await c.orders.delivery.fail('order_1', { reason: 'No capacity', retryable: true });
  assert.equal(done.state, 'completed');
  assert.equal(failed.retryable, true);
  assert.equal(new URL(fetch.calls[0].url).pathname, '/v1/orders/order_1/delivery/complete');
  assert.deepEqual(fetch.calls[0].body, { reference: 'srv-1', note: 'ok' });
  assert.equal(new URL(fetch.calls[1].url).pathname, '/v1/orders/order_1/delivery/fail');
  assert.deepEqual(fetch.calls[1].body, { reason: 'No capacity', retryable: true });
  assert.ok(fetch.calls[0].headers['Idempotency-Key']);
});

test('orders.delivery validates the order id and the failure reason', () => {
  const c = client(mockFetch([]));
  assert.throws(() => c.orders.delivery.complete(''), { type: 'invalid_order_id' });
  assert.throws(() => c.orders.delivery.fail('order_1', {}), { param: 'reason' });
  assert.throws(() => c.orders.delivery.fail('order_1', { reason: '' }), { param: 'reason' });
  assert.throws(() => c.orders.delivery.fail('order_1', { reason: 'x'.repeat(301) }), { param: 'reason' });
});

test('409 delivery_state_conflict is a CrafterPaymentsConflictError', async () => {
  const fetch = mockFetch([{ status: 409, body: v1Error('delivery_state_conflict', 'Order already failed.') }]);
  await assert.rejects(client(fetch).orders.delivery.complete('order_1'), (e) => {
    assert.ok(e instanceof mod.CrafterPaymentsConflictError);
    assert.equal(e.type, 'delivery_state_conflict');
    return true;
  });
});

test('products.create POSTs and products.update PATCHes with ext: ids and an Idempotency-Key', async () => {
  const fetch = mockFetch([{ body: { id: 'prod_1', name: 'VPS-4' } }, { body: { id: 'prod_1', name: 'VPS-4', active: false } }]);
  const c = client(fetch);
  const params = { name: 'VPS-4', categoryId: 'cat_1', externalId: 'vps-4', pricing: { mode: 'dynamic', min: 10, max: 5000 } };
  await c.products.create(params);
  await c.products.update('ext:vps-4', { active: false });
  assert.equal(fetch.calls[0].init.method, 'POST');
  assert.equal(new URL(fetch.calls[0].url).pathname, '/v1/products');
  assert.deepEqual(fetch.calls[0].body, params);
  assert.equal(fetch.calls[1].init.method, 'PATCH');
  assert.equal(decodeURIComponent(new URL(fetch.calls[1].url).pathname), '/v1/products/ext:vps-4');
  assert.deepEqual(fetch.calls[1].body, { active: false });
  assert.ok(fetch.calls[1].headers['Idempotency-Key']);
  assert.equal(fetch.calls[1].headers['Content-Type'], 'application/json');
});

test('products.create and update pass ownershipAttested and ownership errors map to a 400 error', async () => {
  const fetch = mockFetch([
    { body: { id: 'prod_1', name: 'A' } },
    { body: { id: 'prod_1', name: 'A' } },
    { status: 400, body: v1Error('ownership_attestation_required', 'msg', { details: { games: ['minecraft'] } }) },
  ]);
  const c = client(fetch);
  await c.products.create({ name: 'A', categoryId: 'cat_1', ownershipAttested: true });
  await c.products.update('prod_1', { ownershipAttested: true });
  assert.equal(fetch.calls[0].body.ownershipAttested, true);
  assert.equal(fetch.calls[1].body.ownershipAttested, true);
  await assert.rejects(c.products.create({ name: 'A', categoryId: 'cat_1' }), (e) => e instanceof mod.CrafterPaymentsInvalidRequestError && e.type === 'ownership_attestation_required' && e.details.games[0] === 'minecraft');
});

test('products validates its input and maps product_exists to a conflict error', async () => {
  const c = client(mockFetch([{ status: 409, body: v1Error('product_exists', 'Exists.') }]));
  assert.throws(() => c.products.create({}), { param: 'name' });
  assert.throws(() => c.products.create({ name: 'A' }), { param: 'categoryId' });
  assert.throws(() => c.products.update('', { active: true }), { type: 'invalid_product_id' });
  await assert.rejects(c.products.create({ name: 'A', categoryId: 'cat_1', externalId: 'a' }), (e) => e instanceof mod.CrafterPaymentsConflictError && e.type === 'product_exists');
});

test('dynamic price errors map to the usual classes and the daily cap 429 is not retried', async () => {
  const cases = [
    [400, 'price_required', mod.CrafterPaymentsInvalidRequestError],
    [400, 'price_not_allowed', mod.CrafterPaymentsInvalidRequestError],
    [400, 'price_out_of_range', mod.CrafterPaymentsInvalidRequestError],
    [403, 'dynamic_price_plan_required', mod.CrafterPaymentsPermissionError],
  ];
  for (const [status, type, Class] of cases) {
    const fetch = mockFetch([{ status, body: v1Error(type, 'msg') }]);
    await assert.rejects(client(fetch).checkoutSessions.create({ lineItems: [{ productId: 'p', quantity: 1 }] }), (e) => e instanceof Class && e.type === type);
  }
  const fetch = mockFetch([{ status: 429, body: v1Error('dynamic_price_daily_cap', 'Cap reached.'), headers: { 'retry-after': '0' } }]);
  const retrying = new CrafterPayments(SK, { fetch, maxRetries: 2 });
  await assert.rejects(retrying.checkoutSessions.create({ lineItems: [{ productId: 'p', quantity: 1 }] }), (e) => e instanceof mod.CrafterPaymentsRateLimitError && e.type === 'dynamic_price_daily_cap');
  assert.equal(fetch.calls.length, 1);
});
