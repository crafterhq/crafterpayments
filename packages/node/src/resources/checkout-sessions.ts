import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type {
  CheckoutSession,
  CheckoutSessionCreateParams,
  CreditPackSessionCreateParams,
  CreditTopupSessionCreateParams,
  PayWithCreditsParams,
  PayWithCreditsResult,
  RequestOptions,
  WithResponse,
} from '../types';

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{22,40}$/;

function sessionPath(id: unknown): string {
  if (typeof id !== 'string' || !SESSION_ID.test(id))
    throw new CrafterPaymentsError({
      type: 'invalid_session_id',
      message: 'Invalid checkout session id (expected cs_test_… or cs_live_…).',
    });
  return `/checkout/sessions/${encodeURIComponent(id)}`;
}

/** /v1/checkout/sessions (secret key) */
export class CheckoutSessions {
  constructor(private readonly client: CrafterPayments) {}

  /**
   * Creates a checkout session. Redirect the buyer to `session.url`, or pass `session.clientSecret` to the browser
   * SDK for embedded / popup checkout. Prices come from your catalog; `amountTotal` and `currency` are null until
   * the buyer starts paying (tax depends on their billing country).
   */
  create(params: CheckoutSessionCreateParams, options?: RequestOptions): Promise<WithResponse<CheckoutSession>>;
  /**
   * Creates a store credit top-up session (`purpose: 'credit_pack'`). `customer.externalId` is required; after a
   * successful payment the credits are added to that customer's balance (`checkout.completed` carries `credits`).
   */
  create(params: CreditPackSessionCreateParams, options?: RequestOptions): Promise<WithResponse<CheckoutSession>>;
  /**
   * Creates a free-amount store credit top-up session (`purpose: 'credit_topup'`). `amount` (store currency, at least
   * 0.01) and `customer.externalId` are required; the customer gets `amount` credits after payment.
   */
  create(params: CreditTopupSessionCreateParams, options?: RequestOptions): Promise<WithResponse<CheckoutSession>>;
  create(
    params: CheckoutSessionCreateParams | CreditPackSessionCreateParams | CreditTopupSessionCreateParams,
    options?: RequestOptions,
  ): Promise<WithResponse<CheckoutSession>> {
    if (params && typeof params === 'object' && (params as { purpose?: unknown }).purpose === 'credit_topup') {
      const topup = params as CreditTopupSessionCreateParams;
      if (typeof topup.amount !== 'number' || !(topup.amount >= 0.01))
        throw new CrafterPaymentsError({
          type: 'invalid_options',
          message: 'checkoutSessions.create with purpose "credit_topup" requires { amount } of at least 0.01.',
          param: 'amount',
        });
      if (!topup.customer || typeof topup.customer.externalId !== 'string' || !topup.customer.externalId)
        throw new CrafterPaymentsError({
          type: 'invalid_options',
          message: 'checkoutSessions.create with purpose "credit_topup" requires { customer: { externalId } }.',
          param: 'customer.externalId',
        });
      return this.client.request({ method: 'POST', path: '/checkout/sessions', body: params, options });
    }
    if (params && typeof params === 'object' && (params as { purpose?: unknown }).purpose === 'credit_pack') {
      const pack = params as CreditPackSessionCreateParams;
      if (typeof pack.creditPackId !== 'string' || !pack.creditPackId)
        throw new CrafterPaymentsError({
          type: 'invalid_options',
          message: 'checkoutSessions.create with purpose "credit_pack" requires { creditPackId }.',
          param: 'creditPackId',
        });
      if (!pack.customer || typeof pack.customer.externalId !== 'string' || !pack.customer.externalId)
        throw new CrafterPaymentsError({
          type: 'invalid_options',
          message: 'checkoutSessions.create with purpose "credit_pack" requires { customer: { externalId } }.',
          param: 'customer.externalId',
        });
      return this.client.request({ method: 'POST', path: '/checkout/sessions', body: params, options });
    }
    const cart = params as CheckoutSessionCreateParams;
    if (!cart || typeof cart !== 'object' || !Array.isArray(cart.lineItems))
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'checkoutSessions.create requires { lineItems: [{ productId, quantity }] }.',
      });
    return this.client.request({ method: 'POST', path: '/checkout/sessions', body: params, options });
  }

  /** Retrieves a session (source of truth for status, paymentStatus, amountTotal, orderId) */
  retrieve(id: string, options?: RequestOptions): Promise<WithResponse<CheckoutSession>> {
    return this.client.request({ method: 'GET', path: sessionPath(id), options });
  }

  /** Cancels an open session. Calling it again on a canceled session returns it unchanged. */
  cancel(id: string, options?: RequestOptions): Promise<WithResponse<CheckoutSession>> {
    return this.client.request({ method: 'POST', path: `${sessionPath(id)}/cancel`, options });
  }

  /**
   * Pays a cart session with the customer's store credits (`customer.externalId` must be set on the session).
   * You collect the consents on your own site and send them here, as the card flow does. Idempotent: a second call
   * for the same session returns the same order. Throws `InsufficientCreditsError` (402) when the balance is too low,
   * `409 checkout_session_not_open`, `409 checkout_amount_changed` (when `expectedAmount` differs) and `400` consent errors
   * (`digital_content_waiver_required`, `age_declaration_required`, `pre_contract_confirmation_required`).
   * Renewals: pass `offSession` (`reason`, `consentedAt`, `consentReference`); it is stored on the order as dispute
   * evidence. Without it the call behaves as before.
   */
  payWithCredits(
    id: string,
    body: PayWithCreditsParams,
    options?: RequestOptions,
  ): Promise<WithResponse<PayWithCreditsResult>> {
    if (!body || typeof body !== 'object' || typeof body.billingCountry !== 'string' || !body.billingCountry)
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'checkoutSessions.payWithCredits requires { billingCountry, digitalContentWaiver }.',
        param: 'billingCountry',
      });
    return this.client.request({ method: 'POST', path: `${sessionPath(id)}/pay-credits`, body, options });
  }
}
