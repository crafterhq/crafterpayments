import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type { CustomerCredits, RequestOptions, WithResponse } from '../types';

const EXTERNAL_ID = /^\S{1,128}$/;

/** /v1/customers (secret key): customers identified by your own user id (`externalId`) */
export class Customers {
  constructor(private readonly client: CrafterPayments) {}

  /**
   * Store credit balance of one of your users. An unknown `externalId` is not an error: it returns
   * `{ exists: false, balance: 0 }`. Test mode keys read the separate test balance.
   * Storefront accounts of the same person have their own balance; the two are never merged.
   */
  credits(externalId: string, options?: RequestOptions): Promise<WithResponse<CustomerCredits>> {
    if (typeof externalId !== 'string' || !EXTERNAL_ID.test(externalId))
      throw new CrafterPaymentsError({
        type: 'invalid_external_id',
        message: 'externalId must be 1-128 characters without whitespace.',
        param: 'externalId',
      });
    return this.client.request({
      method: 'GET',
      path: `/customers/${encodeURIComponent(externalId)}/credits`,
      options,
    });
  }
}
