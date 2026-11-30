import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type {
  DeletedObject,
  Page,
  RequestOptions,
  WebhookEndpoint,
  WebhookEndpointCreateParams,
  WebhookEndpointSecret,
  WebhookEndpointUpdateParams,
  WithResponse,
} from '../types';

const ENDPOINT_ID = /^[A-Za-z0-9_-]{1,64}$/;

function endpointPath(id: unknown): string {
  if (typeof id !== 'string' || !ENDPOINT_ID.test(id))
    throw new CrafterPaymentsError({ type: 'invalid_webhook_endpoint_id', message: 'Invalid webhook endpoint id.' });
  return `/webhooks/endpoints/${encodeURIComponent(id)}`;
}

/**
 * /v1/webhooks/endpoints: your store's webhook endpoints (secret key), the same endpoints as in the dashboard.
 * Verify deliveries with `webhooks.constructEvent` and the endpoint's secret.
 */
export class WebhookEndpoints {
  constructor(private readonly client: CrafterPayments) {}

  list(options?: RequestOptions): Promise<WithResponse<Page<WebhookEndpoint>>> {
    return this.client.request({ method: 'GET', path: '/webhooks/endpoints', options });
  }

  /** The response is the only place the signing `secret` appears; store it */
  create(params: WebhookEndpointCreateParams, options?: RequestOptions): Promise<WithResponse<WebhookEndpoint>> {
    if (!params || typeof params.url !== 'string' || !Array.isArray(params.events))
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'webhookEndpoints.create requires { url, events }.',
      });
    return this.client.request({ method: 'POST', path: '/webhooks/endpoints', body: params, options });
  }

  retrieve(id: string, options?: RequestOptions): Promise<WithResponse<WebhookEndpoint>> {
    return this.client.request({ method: 'GET', path: endpointPath(id), options });
  }

  /** Changes url, events, description or `enabled` */
  update(id: string, params: WebhookEndpointUpdateParams, options?: RequestOptions): Promise<WithResponse<WebhookEndpoint>> {
    return this.client.request({ method: 'POST', path: endpointPath(id), body: params, options });
  }

  del(id: string, options?: RequestOptions): Promise<WithResponse<DeletedObject>> {
    return this.client.request({ method: 'DELETE', path: endpointPath(id), options });
  }

  /** New signing secret; the previous one keeps signing for 24 hours, so you can switch without missing deliveries */
  rotateSecret(id: string, options?: RequestOptions): Promise<WithResponse<WebhookEndpointSecret>> {
    return this.client.request({ method: 'POST', path: `${endpointPath(id)}/rotate_secret`, options });
  }
}
