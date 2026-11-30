import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type { Refund, RefundCreateParams, RequestOptions, WithResponse } from '../types';

const REFUND_ID = /^spr_[A-Za-z0-9]{8,64}$/;

/** /v1/refunds: refunds of CrafterPayments orders (secret key), the same rules as the dashboard refund */
export class Refunds {
  constructor(private readonly client: CrafterPayments) {}

  /**
   * Refunds an order, in full unless `amount` is given. Retrying with the same `idempotencyKey` returns the same
   * refund instead of refunding twice (the SDK reuses its generated key on automatic retries).
   */
  create(params: RefundCreateParams, options?: RequestOptions): Promise<WithResponse<Refund>> {
    if (!params || typeof params !== 'object' || typeof params.orderId !== 'string' || !params.orderId)
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'refunds.create requires { orderId }.',
      });
    return this.client.request({ method: 'POST', path: '/refunds', body: params, options });
  }

  retrieve(id: string, options?: RequestOptions): Promise<WithResponse<Refund>> {
    if (typeof id !== 'string' || !REFUND_ID.test(id))
      throw new CrafterPaymentsError({ type: 'invalid_refund_id', message: 'Invalid refund id (expected spr_…).' });
    return this.client.request({ method: 'GET', path: `/refunds/${encodeURIComponent(id)}`, options });
  }
}
