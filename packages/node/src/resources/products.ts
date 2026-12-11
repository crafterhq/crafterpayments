import { CrafterPaymentsError } from '../errors';
import type { CrafterPayments } from '../client';
import type { Product, ProductCreateParams, ProductUpdateParams, RequestOptions, WithResponse } from '../types';

function productPath(id: unknown): string {
  if (typeof id !== 'string' || !id.trim() || /\s/.test(id))
    throw new CrafterPaymentsError({
      type: 'invalid_product_id',
      message: 'Product id must be a Crafter product id or "ext:<externalId>".',
    });
  return `/products/${encodeURIComponent(id)}`;
}

/** /v1/products (secret key, Pro and Business). Same validation as the dashboard product editor. */
export class Products {
  constructor(private readonly client: CrafterPayments) {}

  /**
   * Creates a product. `externalId` is unique per store: creating one that exists throws 409 `product_exists`.
   * Dynamic price products (`pricing.mode: 'dynamic'`) need `min` and `max` and the Business plan. Products go through the dashboard validation, including the compliance review (`reviewStatus`).
   */
  create(params: ProductCreateParams, options?: RequestOptions): Promise<WithResponse<Product>> {
    if (!params || typeof params !== 'object' || typeof params.name !== 'string' || !params.name.trim())
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'products.create requires { name }.',
        param: 'name',
      });
    if (typeof params.categoryId !== 'string' || !params.categoryId)
      throw new CrafterPaymentsError({
        type: 'invalid_options',
        message: 'products.create requires { categoryId }.',
        param: 'categoryId',
      });
    return this.client.request({ method: 'POST', path: '/products', body: params, options });
  }

  /** Updates a product (only the fields you send). `id` is the Crafter product id or `ext:<externalId>`; `externalId` cannot be changed. */
  update(id: string, params: ProductUpdateParams, options?: RequestOptions): Promise<WithResponse<Product>> {
    const path = productPath(id);
    if (!params || typeof params !== 'object')
      throw new CrafterPaymentsError({ type: 'invalid_options', message: 'products.update requires a params object.' });
    return this.client.request({ method: 'PATCH', path, body: params, options });
  }
}
