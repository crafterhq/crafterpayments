import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type { CreditGrantParams, CreditGrantResult, CustomerCredits, RequestOptions, WithResponse } from '../types';

const EXTERNAL_ID = /^\S{1,128}$/;
const GRANT_REASONS = ['manual', 'goodwill', 'compensation'];

function creditsPath(externalId: unknown): string {
  if (typeof externalId !== 'string' || !EXTERNAL_ID.test(externalId))
    throw new CrafterPaymentsError({
      type: 'invalid_external_id',
      message: 'externalId must be 1-128 characters without whitespace.',
      param: 'externalId',
    });
  return `/customers/${encodeURIComponent(externalId)}/credits`;
}

/** `customers.credits(externalId)` reads the balance; `customers.credits.grant(externalId, params)` adds bonus credits */
export interface CustomerCreditsApi {
  /**
   * Store credit balance of one of your users. An unknown `externalId` is not an error: it returns
   * `{ exists: false, balance: 0 }`. Test mode keys read the separate test balance.
   * Storefront accounts of the same person have their own balance; the two are never merged.
   */
  (externalId: string, options?: RequestOptions): Promise<WithResponse<CustomerCredits>>;
  /**
   * Grants BONUS credits (never paid balance) to a customer, for example an SLA credit or goodwill. Returns the
   * balance plus `grant`. `amount` must be greater than 0 with at most 2 decimals and within the per-call limit
   * (`400 credit_grant_limit_exceeded`, `details.max`). `reason` is required. The SDK sends
   * an Idempotency-Key (generated unless you pass `options.idempotencyKey`). Do not use a grant to refund a paid
   * order: use `refunds.create`.
   */
  grant(
    externalId: string,
    params: CreditGrantParams,
    options?: RequestOptions,
  ): Promise<WithResponse<CreditGrantResult>>;
}

/** /v1/customers (secret key): customers identified by your own user id (`externalId`) */
export class Customers {
  readonly credits: CustomerCreditsApi;

  constructor(private readonly client: CrafterPayments) {
    const read = (externalId: string, options?: RequestOptions): Promise<WithResponse<CustomerCredits>> =>
      client.request({ method: 'GET', path: creditsPath(externalId), options });
    const grant = (
      externalId: string,
      params: CreditGrantParams,
      options?: RequestOptions,
    ): Promise<WithResponse<CreditGrantResult>> => {
      const path = creditsPath(externalId);
      if (!params || typeof params !== 'object' || typeof params.amount !== 'number' || !(params.amount > 0))
        throw new CrafterPaymentsError({
          type: 'invalid_options',
          message: 'customers.credits.grant requires { amount } greater than 0.',
          param: 'amount',
        });
      if (!GRANT_REASONS.includes(params.reason))
        throw new CrafterPaymentsError({
          type: 'invalid_options',
          message: 'reason must be "manual", "goodwill" or "compensation".',
          param: 'reason',
        });
      return client.request({ method: 'POST', path: `${path}/grant`, body: params, options });
    };
    this.credits = Object.assign(read, { grant });
  }
}
