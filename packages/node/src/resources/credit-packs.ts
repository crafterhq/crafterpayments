import type { CrafterPayments } from '../client';
import type { CreditPackList, RequestOptions, WithResponse } from '../types';

/** /v1/credit-packs (secret key, live and test mode) */
export class CreditPacks {
  constructor(private readonly client: CrafterPayments) {}

  /**
   * Lists the store's active credit packs in the store currency: `{ data: [{ id, name, price, currency,
   * bonusPercent, credits, active }] }`. Pro and Business plans; Free gets `403 plan_feature_unavailable`.
   */
  list(options?: RequestOptions): Promise<WithResponse<CreditPackList>> {
    return this.client.request({ method: 'GET', path: '/credit-packs', options });
  }
}
