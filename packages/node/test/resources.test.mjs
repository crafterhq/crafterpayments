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
const PAY_BODY = { billingCountry: 'DE', digitalContentWaiver: CONSENT, expectedAmount: 10, coupon: 'WINTER' };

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
