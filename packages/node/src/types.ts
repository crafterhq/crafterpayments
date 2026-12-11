/** Public types of the CrafterPayments /v1 API (version 2026-12). */

export type Environment = 'production' | 'development';

export interface CrafterPaymentsConfig {
  /** Pins the API version (`Crafter-Version` header). Default: the version this SDK was built for (`2026-12`). */
  apiVersion?: string;
  /** `production` (api.crafterpayments.com, default) or `development` (dev-api.crafterpayments.com) */
  environment?: Environment;
  /** Overrides the API base URL, including `/v1` (e.g. a local backend). https, or http for localhost. */
  baseUrl?: string;
  /** Per-attempt timeout in milliseconds. Default 30000. */
  timeoutMs?: number;
  /** Retries after a network error, 429 or 5xx (same Idempotency-Key). Default 2. */
  maxRetries?: number;
  /** Custom fetch implementation. Default: global fetch (Node 18+). */
  fetch?: typeof fetch;
  /** Appended to the User-Agent header, e.g. `my-plugin/1.2.0` */
  appInfo?: string;
}

export interface RequestOptions {
  /** Idempotency-Key for POST requests. Generated (UUID) when omitted; reused across retries. */
  idempotencyKey?: string;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}

/** Metadata of the HTTP response, available as the non-enumerable `lastResponse` property of returned objects */
export interface ResponseInfo {
  status: number;
  requestId: string | null;
  /** The API version that served the request (`Crafter-Version` response header) */
  apiVersion: string | null;
  /** true when the API returned a stored response for a repeated Idempotency-Key */
  idempotentReplayed: boolean;
  idempotencyKey: string | null;
}

export type WithResponse<T> = T & { readonly lastResponse?: ResponseInfo };

// ---------------------------------------------------------------- Checkout sessions

export type CheckoutSessionStatus = 'open' | 'processing' | 'complete' | 'expired' | 'canceled';
export type CheckoutSessionPaymentStatus =
  | 'unpaid'
  | 'paid'
  | 'no_payment_required'
  | 'refunded'
  | 'partially_refunded'
  | 'disputed';
export type CheckoutUiMode = 'hosted' | 'embedded';

export interface CheckoutPlayer {
  /** Identity type of the product's delivery (e.g. `minecraft_java`, `steam64`) */
  type: string;
  /** Required for name based types (e.g. Minecraft) */
  username?: string | null;
  /** Required for `steam64`, `cfx`, `roblox` */
  id?: string | null;
  /** Optional Minecraft UUID */
  uuid?: string | null;
}

export interface CheckoutLineItemInput {
  productId: string;
  /** 1-99 */
  quantity: number;
  /**
   * Dynamic price (Business plan, secret key only). Required for a product with `pricing.mode: 'dynamic'`, not
   * allowed for a fixed price product.
   */
  price?: CheckoutLinePrice;
}

/** Unit price of a dynamic price line */
export interface CheckoutLinePrice {
  /** Unit price in the store currency, greater than 0, 2 decimals, between the product's `pricing.min` and `pricing.max`. Final: no discounts, coupons or price deltas apply. */
  amount: number;
  /** 1-120 characters, plain text (no control characters or card numbers); stored on the order line and printed on the receipt and invoice */
  description: string;
}

export type CheckoutPurpose = 'cart' | 'credit_pack' | 'credit_topup';

export interface CheckoutSessionCreateParams {
  /** 1-50 lines. Prices come from your store catalog; only dynamic price products take a `price` on the line. */
  lineItems: CheckoutLineItemInput[];
  customer?: {
    email?: string | null;
    /** Your own customer id (max 128) */
    externalId?: string | null;
    player?: CheckoutPlayer | null;
  };
  /** e.g. `en`, `tr`, `en-US` */
  locale?: string;
  /** Display currency suggestion (ISO 4217, upper case); the server decides */
  currency?: string;
  uiMode?: CheckoutUiMode;
  /** Must be in the store's allowed origins. `{CHECKOUT_SESSION_ID}` is replaced with the session id. */
  successUrl?: string;
  cancelUrl?: string;
  allowCoupons?: boolean;
  couponCode?: string | null;
  /** 900-86400, default 1800 */
  expiresInSeconds?: number;
  /** Your reference (max 200), echoed in webhooks */
  clientReferenceId?: string | null;
  /** Up to 20 keys (`[A-Za-z0-9_.-]{1,40}`), string values up to 500 characters */
  metadata?: Record<string, string>;
}

export interface CheckoutSessionLineItem {
  productId: string;
  name: string;
  quantity: number;
  /** Catalog unit price in `currency` (the store currency); the price you sent for a dynamic line */
  unitAmount: number;
  /** true for a dynamic price line */
  dynamicPrice?: boolean;
  /** The description you sent with a dynamic price line */
  lineDescription?: string;
  currency: string;
  options?: Record<string, string> | null;
}

export interface CheckoutSession {
  id: string;
  object: 'checkout.session';
  livemode: boolean;
  status: CheckoutSessionStatus;
  paymentStatus: CheckoutSessionPaymentStatus;
  uiMode: CheckoutUiMode;
  /** Hosted payment page; redirect the buyer here */
  url: string;
  /** For the browser SDK (embedded / popup). Never log it. */
  clientSecret?: string;
  expiresAt: string;
  createdAt: string;
  storeCurrency: string;
  /** Sum of line items at catalog price in storeCurrency, before coupon and tax */
  amountSubtotal: number;
  /** Final charged amount; null until payment starts (tax depends on the buyer's billing country) */
  amountTotal: number | null;
  /** Charge currency; null until payment starts */
  currency: string | null;
  lineItems: CheckoutSessionLineItem[];
  customer: {
    email?: string | null;
    externalId?: string | null;
    player?: CheckoutPlayer | null;
  } | null;
  clientReferenceId: string | null;
  metadata: Record<string, string>;
  orderId: string | null;
  paymentId: string | null;
  completedAt: string | null;
  /** `credit_pack` / `credit_topup` for a store credit top-up session; `cart` for a normal cart session */
  purpose: CheckoutPurpose;
  /** `credit_pack` sessions: the pack being bought and the credits it grants; null otherwise */
  creditPack: { id: string; credits: number } | null;
  /** `credit_topup` sessions: the free amount and the credits it grants; null otherwise */
  creditTopup?: { amount: number; credits: number } | null;
  /** true when the cart holds credits-only products (crates / keys): pay with `payWithCredits`, a card is refused */
  creditsOnly: boolean;
}

// ---------------------------------------------------------------- Store credits (headless)

/** A credit pack of the store, in the store currency (`GET /v1/credit-packs`, active packs only) */
export interface CreditPack {
  id: string;
  name: string;
  /** Price in `currency` */
  price: number;
  currency: string;
  bonusPercent: number;
  /** Credits the buyer receives, bonus included */
  credits: number;
  active: boolean;
}

export interface CreditPackList {
  data: CreditPack[];
}

/** `GET /v1/customers/{externalId}/credits`. An unknown customer is `exists: false, balance: 0` (still 200). */
export interface CustomerCredits {
  externalId: string;
  currency: string;
  balance: number;
  exists: boolean;
  updatedAt: string | null;
}

/** Buyer of a credit top-up session. `externalId` (your own user id, 1-128 characters, no spaces) is required. */
export interface CreditCustomerInput {
  externalId: string;
  email?: string | null;
  player?: CheckoutPlayer | null;
}

/** `POST /v1/checkout/sessions` with `purpose: 'credit_pack'`: tops up the balance of `customer.externalId` */
export interface CreditPackSessionCreateParams {
  purpose: 'credit_pack';
  creditPackId: string;
  customer: CreditCustomerInput;
  successUrl?: string;
  cancelUrl?: string;
  locale?: string;
  currency?: string;
  uiMode?: CheckoutUiMode;
  clientReferenceId?: string | null;
  metadata?: Record<string, string>;
  expiresInSeconds?: number;
}

/** `POST /v1/checkout/sessions` with `purpose: 'credit_topup'`: tops up `amount` credits (amount x 1) for `customer.externalId` */
export interface CreditTopupSessionCreateParams {
  purpose: 'credit_topup';
  /** Amount in the store currency, at least 0.01 */
  amount: number;
  customer: CreditCustomerInput;
  successUrl?: string;
  cancelUrl?: string;
  locale?: string;
  currency?: string;
  uiMode?: CheckoutUiMode;
  clientReferenceId?: string | null;
  metadata?: Record<string, string>;
  expiresInSeconds?: number;
}

/** A checkout consent as the card flow sends it; you collect it on your own site */
export interface CheckoutConsent {
  accepted: true;
  /** Version of the text shown next to the checkbox */
  textVersion: string;
  /** Locale the consent was given in, e.g. `en`, `pt-BR` */
  locale: string;
}

/** Consent record for a payment you start without the buyer present (a renewal) */
export interface OffSessionConsent {
  reason: 'renewal' | 'auto_topup_spend' | 'other';
  /** When the customer agreed (ISO 8601, must be in the past) */
  consentedAt: string;
  /** Your own reference of the consent (1-100 characters), e.g. the auto-renew record id */
  consentReference: string;
}

/** Body of `POST /v1/checkout/sessions/{id}/pay-credits` */
export interface PayWithCreditsParams {
  /** Buyer country, ISO 3166-1 alpha-2 */
  billingCountry: string;
  digitalContentWaiver: CheckoutConsent;
  /** Required when the store requires it (`400 age_declaration_required`) */
  ageDeclaration?: CheckoutConsent;
  /** Always required (`400 pre_contract_confirmation_required`); you collect it on your own site, also for renewals */
  preContractConfirmation: CheckoutConsent;
  /** Fails with `409 checkout_amount_changed` if the amount to charge differs (in the session's currency) */
  expectedAmount?: number;
  /** Coupon code to apply to the cart */
  coupon?: string;
  /** Consent record for off-session payments such as renewals; stored on the order and used as dispute evidence */
  offSession?: OffSessionConsent;
}

export interface PayWithCreditsResult {
  status: 'complete';
  orderId: string;
  paymentMethod: 'credits';
  amount: number;
  currency: string;
  balanceAfter: number;
}

/** Why a balance changed (`customer.credits.updated`) */
export type CreditsUpdateReason = 'topup' | 'purchase' | 'manual';

/** Body of `POST /v1/customers/{externalId}/credits/grant` (bonus credits) */
export interface CreditGrantParams {
  /** Greater than 0, at most 2 decimals, at most the per-call grant limit (default 500 USD equivalent) */
  amount: number;
  reason: 'manual' | 'goodwill' | 'compensation';
  /** Max 200 characters */
  note?: string;
}

/** Same shape as `CustomerCredits` plus the grant that was made */
export interface CreditGrantResult extends CustomerCredits {
  /** `id` is `cg_…` */
  grant: { id: string; amount: number; reason: CreditGrantParams['reason']; createdAt: string };
}

// ---------------------------------------------------------------- Delivery report

export interface DeliveryCompleteParams {
  /** Your own delivery reference, e.g. the server id you provisioned (max 200) */
  reference?: string;
  /** Max 500 */
  note?: string;
}

export interface DeliveryFailParams {
  /** 1-300 characters */
  reason: string;
  /** Default false. A failure reported with `retryable: true` can still be completed later. */
  retryable?: boolean;
}

/** Delivery report of an order (response of `orders.delivery.complete` / `fail`) */
export interface OrderDelivery {
  id: string;
  object: 'order_delivery';
  livemode: boolean;
  state: 'completed' | 'failed';
  reference: string | null;
  note: string | null;
  reason: string | null;
  retryable: boolean | null;
  reportedAt: string;
}

/** `data` of `delivery.completed` and `delivery.failed` */
export interface DeliveryEventData {
  orderId: string;
  websiteId: string;
  state: 'completed' | 'failed';
  reference: string | null;
  note: string | null;
  reason: string | null;
  retryable: boolean | null;
  reportedAt: string;
}

// ---------------------------------------------------------------- Products

export interface ProductPricing {
  mode: 'fixed' | 'dynamic';
  /** Required for `dynamic`, in the store currency; `0 < min <= max` */
  min?: number;
  max?: number;
}

export interface ProductCreateParams {
  name: string;
  description?: string;
  /** Required for fixed price products; defaults to `pricing.min` for dynamic ones */
  price?: number;
  pricing?: ProductPricing;
  categoryId: string;
  /** Your own product id, unique per store; use it as `ext:<externalId>` in update calls */
  externalId?: string;
  active?: boolean;
  taxCategory?: string;
  /**
   * true confirms you own or are licensed for the game content the product sells. Required once per visible product of
   * games that need it, otherwise `400 ownership_attestation_required` (`details.games`).
   */
  ownershipAttested?: boolean;
}

/** Only the fields you send change. `externalId` cannot be changed (400). */
export type ProductUpdateParams = Partial<Omit<ProductCreateParams, 'externalId'>>;

export interface Product {
  id: string;
  object: 'product';
  externalId: string | null;
  name: string;
  price: number;
  pricing: { mode: 'fixed' | 'dynamic'; min: number | null; max: number | null };
  currency: string;
  categoryId: string;
  active: boolean;
  taxCategory: string | null;
  /** Set while the product waits in the compliance review queue */
  reviewStatus: null | 'review' | 'hold';
}

// ---------------------------------------------------------------- Licenses

export interface LicenseVerifyParams {
  licenseKey: string;
  productId: string;
  /** Device or domain; required to activate */
  fingerprint?: string;
  /** Activation label shown in the dashboard */
  label?: string;
  /** Registers `fingerprint` as an activation (respects the activation limit) */
  activate?: boolean;
}

export type LicenseInvalidReason = 'not_found' | 'revoked' | 'expired' | 'activation_limit';

export type LicenseVerifyResult =
  | {
      valid: true;
      status: 'active';
      productId: string;
      expiresAt: string | null;
      activations: { used: number; max: number | null };
      customer: { id: string };
    }
  | {
      valid: false;
      reason: LicenseInvalidReason;
      activations?: { used: number; max: number | null };
    };

export interface LicenseDeactivateParams {
  licenseKey: string;
  productId: string;
  fingerprint: string;
}

export type LicenseDeactivateResult =
  | { success: true; activations: { used: number; max: number | null } }
  | { success: false; reason: 'not_found' };

// ---------------------------------------------------------------- Lists

/** Cursor page of a list endpoint. Pass `nextCursor` as `cursor` for the next page; null on the last page. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  /** Number of matching items; only on the first page */
  total?: number;
}

export interface ListParams {
  /** 1-100, default 20 */
  limit?: number;
  cursor?: string;
}

export interface DeletedObject {
  id: string;
  object: string;
  deleted: true;
}

// ---------------------------------------------------------------- Subscriptions

export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'expired';

export interface Subscription {
  /** `ssub_…` */
  id: string;
  object: 'subscription';
  livemode: boolean;
  status: SubscriptionStatus;
  /** A cancellation is scheduled for `currentPeriodEnd` */
  cancelAtPeriodEnd: boolean;
  product: { id: string; name: string; image: string | null };
  buyer: { userId: string; username: string | null; emailMasked: string | null };
  /** Price per period in the buyer's currency */
  amount: number;
  currency: string;
  /** Price per period in the store currency */
  storeAmount: number;
  storeCurrency: string;
  interval: 'month' | 'year';
  intervalCount: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  /** Next charge, or the next retry while past due; null when nothing will be charged */
  nextChargeAt: string | null;
  /** While past due: access ends at this time unless a retry succeeds */
  graceEndsAt: string | null;
  cancelEffectiveAt: string | null;
  canceledAt: string | null;
  endedAt: string | null;
  lastOrderId: string | null;
  failedAttempts: number;
  lastErrorCode: string | null;
  createdAt: string;
  [key: string]: unknown;
}

export interface SubscriptionListParams extends ListParams {
  status?: SubscriptionStatus;
  productId?: string;
  /** Store customer id */
  customer?: string;
}

export interface SubscriptionCancelParams {
  /**
   * true (default): no further charge, access until the end of the paid period.
   * false: ends now and removes the access; nothing is refunded (use `refunds.create`).
   */
  atPeriodEnd?: boolean;
}

// ---------------------------------------------------------------- Refunds

export type RefundStatus = 'pending' | 'succeeded' | 'failed';

export interface RefundCreateParams {
  orderId: string;
  /** Amount in the order currency; defaults to the whole refundable remainder */
  amount?: number;
  /** Internal note (max 500), not shown to the buyer */
  reason?: string;
}

export interface Refund {
  /** `spr_…` */
  id: string;
  object: 'refund';
  livemode: boolean;
  orderId: string;
  amount: number;
  currency: string;
  status: RefundStatus;
  reason: string | null;
  /** Taken from your store balance */
  storeDeduction: number;
  /** Processing fee kept by your store */
  feeRetained: number;
  createdAt: string | null;
  completedAt: string | null;
}

// ---------------------------------------------------------------- Webhook endpoints

export interface WebhookEndpoint {
  id: string;
  object: 'webhook_endpoint';
  url: string;
  events: WebhookEventType[];
  description: string | null;
  enabled: boolean;
  /** Body version, e.g. `2026-12` */
  format: string;
  createdAt: string | null;
  updatedAt: string | null;
  /** Signing secret: only in the `create` response. Store it; it is never shown again. */
  secret?: string;
}

export interface WebhookEndpointCreateParams {
  /** Public HTTPS URL */
  url: string;
  events: WebhookEventType[];
  description?: string;
}

export interface WebhookEndpointUpdateParams {
  url?: string;
  events?: WebhookEventType[];
  description?: string | null;
  enabled?: boolean;
}

export interface WebhookEndpointSecret {
  id: string;
  object: 'webhook_endpoint_secret';
  /** New signing secret (returned once) */
  secret: string;
  /** The previous secret keeps signing until this time */
  previousSecretExpiresAt: string | null;
}

// ---------------------------------------------------------------- Webhooks

export type WebhookEventType =
  | 'checkout.completed'
  | 'customer.credits.updated'
  | 'checkout.expired'
  | 'order.paid'
  | 'order.refunded'
  | 'order.delivery_failed'
  | 'order.chargeback'
  | 'delivery.requested'
  | 'delivery.completed'
  | 'delivery.failed'
  | 'subscription.created'
  | 'subscription.renewed'
  | 'subscription.cancelled'
  | 'subscription.payment_failed'
  | 'subscription.past_due';

/** `data` of every `subscription.*` event */
export interface SubscriptionEventData {
  subscriptionId: string;
  websiteId: string;
  productId: string;
  productName: string | null;
  customer: { id: string | null };
  status: SubscriptionStatus;
  cancelAtPeriodEnd: boolean;
  interval: 'month' | 'year';
  intervalCount: number;
  /** Price per period in the buyer's currency */
  amount: number;
  currency: string;
  storeAmount: number;
  storeCurrency: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextChargeAt: string | null;
  /** First order (created), renewal order (renewed), failed renewal order (payment_failed, past_due); null for cancelled */
  orderId: string | null;
  failedAttempts: number;
  failureCode: string | null;
  graceEndsAt: string | null;
  canceledAt: string | null;
  canceledBy: 'buyer' | 'store' | 'system' | null;
  endedAt: string | null;
  createdAt: string | null;
}

export type SubscriptionEventType = Extract<WebhookEventType, `subscription.${string}`>;

export interface CheckoutSessionRef {
  id: string;
  clientReferenceId?: string | null;
  metadata?: Record<string, string>;
}

export interface CheckoutCompletedData {
  checkoutSession: CheckoutSessionRef;
  orderId: string | null;
  paymentId: string | null;
  websiteId: string;
  amount: number;
  currency: string;
  customer: { externalId: string | null; email: string | null; player: CheckoutPlayer | null };
  basket: Array<{ id: string; name: string; quantity: number; price: number }>;
  deliveryStatus: string;
  /** `credit_pack` / `credit_topup` for a credit top-up session; absent or `cart` otherwise */
  purpose?: CheckoutPurpose;
  /** Credit top-up sessions only */
  credits?: CheckoutCompletedCredits;
}

/** `credits` of a completed top-up session: what was bought and the balance afterwards */
export interface CheckoutCompletedCredits {
  packId: string;
  /** Amount paid, in `currency` of the event */
  amount: number;
  /** Credits added to the balance */
  credits: number;
  balanceAfter: number;
}

/** `data` of `customer.credits.updated` */
export interface CustomerCreditsUpdatedData {
  externalId: string;
  currency: string;
  /** Balance after the change */
  balance: number;
  /** Signed change: positive for top-ups and refunds, negative for purchases */
  delta: number;
  reason: CreditsUpdateReason;
  orderId?: string;
  sessionId?: string;
}

export interface CheckoutExpiredData {
  checkoutSession: CheckoutSessionRef;
  websiteId: string;
  expiresAt: string;
}

export interface OrderChargebackData {
  chargebackId: string;
  status: 'opened' | 'won' | 'lost';
  orderId: string;
  paymentId: string;
  websiteId: string;
  amount: number;
  currency: string;
  reason: string | null;
  checkoutSession: { id: string } | null;
}

interface WebhookEventBase<T extends string, D> {
  event: T;
  /** Delivery id (same as the `X-Crafter-Delivery` header). Deduplicate on it: retries reuse the id. */
  id: string;
  /** Payload version, e.g. `2026-12` */
  version: string;
  createdAt: string;
  livemode?: boolean;
  data: D;
}

export type WebhookEvent =
  | WebhookEventBase<'checkout.completed', CheckoutCompletedData>
  | WebhookEventBase<'checkout.expired', CheckoutExpiredData>
  | WebhookEventBase<'customer.credits.updated', CustomerCreditsUpdatedData>
  | WebhookEventBase<'order.chargeback', OrderChargebackData>
  | WebhookEventBase<SubscriptionEventType, SubscriptionEventData>
  | WebhookEventBase<'delivery.completed' | 'delivery.failed', DeliveryEventData>
  | WebhookEventBase<'order.paid' | 'order.refunded' | 'order.delivery_failed' | 'delivery.requested', Record<string, any>>;

// ---------------------------------------------------------------- Signed return

export type ReturnStatus = 'complete' | 'processing' | 'canceled' | 'expired';
