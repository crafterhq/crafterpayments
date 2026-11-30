import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type {
  Page,
  RequestOptions,
  Subscription,
  SubscriptionCancelParams,
  SubscriptionListParams,
  WithResponse,
} from '../types';

const SUBSCRIPTION_ID = /^ssub_[A-Za-z0-9]{8,64}$/;

function subscriptionPath(id: unknown): string {
  if (typeof id !== 'string' || !SUBSCRIPTION_ID.test(id))
    throw new CrafterPaymentsError({
      type: 'invalid_subscription_id',
      message: 'Invalid subscription id (expected ssub_…).',
    });
  return `/subscriptions/${encodeURIComponent(id)}`;
}

/** /v1/subscriptions: buyer subscriptions to your recurring products (secret key; records of the key's mode) */
export class Subscriptions {
  constructor(private readonly client: CrafterPayments) {}

  /** One page, newest first. Filter by `status`, `productId` or `customer` (store customer id). */
  list(params: SubscriptionListParams = {}, options?: RequestOptions): Promise<WithResponse<Page<Subscription>>> {
    return this.client.request({
      method: 'GET',
      path: '/subscriptions',
      query: {
        limit: params.limit,
        // An empty cursor asks for the cursor page shape on the first page
        cursor: params.cursor ?? '',
        status: params.status,
        productId: params.productId,
        customer: params.customer,
      },
      options,
    });
  }

  /** Every matching subscription, page by page */
  async *listAll(params: SubscriptionListParams = {}, options?: RequestOptions): AsyncGenerator<Subscription> {
    let cursor: string | undefined = params.cursor;
    for (;;) {
      const page = await this.list({ ...params, cursor }, options);
      for (const item of page.items) yield item;
      if (!page.nextCursor) return;
      cursor = page.nextCursor;
    }
  }

  retrieve(id: string, options?: RequestOptions): Promise<WithResponse<Subscription>> {
    return this.client.request({ method: 'GET', path: subscriptionPath(id), options });
  }

  /**
   * Cancels at the end of the paid period (default), or now with `{ atPeriodEnd: false }` (access removed, nothing
   * refunded). Sends `subscription.cancelled` when the subscription ends.
   */
  cancel(id: string, params: SubscriptionCancelParams = {}, options?: RequestOptions): Promise<WithResponse<Subscription>> {
    return this.client.request({ method: 'POST', path: `${subscriptionPath(id)}/cancel`, body: params, options });
  }

  /** Undoes a scheduled cancellation while the paid period lasts */
  resume(id: string, options?: RequestOptions): Promise<WithResponse<Subscription>> {
    return this.client.request({ method: 'POST', path: `${subscriptionPath(id)}/resume`, options });
  }
}
