import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type {
  DeliveryCompleteParams,
  DeliveryFailParams,
  OrderDelivery,
  RequestOptions,
  WithResponse,
} from '../types';

function orderPath(id: unknown): string {
  if (typeof id !== 'string' || !id.trim() || /\s/.test(id))
    throw new CrafterPaymentsError({ type: 'invalid_order_id', message: 'orderId must be a non-empty string.' });
  return `/orders/${encodeURIComponent(id)}/delivery`;
}

/** Delivery report of orders delivered by your own system (secret key) */
export class OrderDeliveries {
  constructor(private readonly client: CrafterPayments) {}

  /**
   * Reports that you delivered the order (`delivery.completed` webhook). Idempotent: reporting the same state
   * again returns the stored report. Completing after a failure report is allowed only if that failure was
   * `retryable: true`; otherwise 409 `delivery_state_conflict`. 404 `order_not_found` unless the order is completed.
   */
  complete(
    orderId: string,
    params: DeliveryCompleteParams = {},
    options?: RequestOptions,
  ): Promise<WithResponse<OrderDelivery>> {
    return this.client.request({ method: 'POST', path: `${orderPath(orderId)}/complete`, body: params, options });
  }

  /**
   * Reports that delivery failed (`delivery.failed` webhook). `reason` is 1-300 characters. Idempotent. Throws 409
   * `delivery_state_conflict` after a completed report. `retryable` defaults to false.
   */
  fail(orderId: string, params: DeliveryFailParams, options?: RequestOptions): Promise<WithResponse<OrderDelivery>> {
    const path = orderPath(orderId);
    if (
      !params ||
      typeof params !== 'object' ||
      typeof params.reason !== 'string' ||
      params.reason.length < 1 ||
      params.reason.length > 300
    )
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'orders.delivery.fail requires { reason } of 1-300 characters.',
        param: 'reason',
      });
    return this.client.request({ method: 'POST', path: `${path}/fail`, body: params, options });
  }
}

/** /v1/orders */
export class Orders {
  /** `orders.delivery.complete()` / `orders.delivery.fail()` */
  readonly delivery: OrderDeliveries;

  constructor(client: CrafterPayments) {
    this.delivery = new OrderDeliveries(client);
  }
}
