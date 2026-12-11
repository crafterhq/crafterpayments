# Changelog

## 0.4.0

Own-system sellers (sellers with their own billing or provisioning system).

- `checkoutSessions.create`: `purpose: 'credit_topup'` with a free `amount`; `price: { amount, description }` on a
  line for dynamic price products (Business plan). `CheckoutPurpose` now includes `credit_topup`; sessions expose
  `creditTopup`.
- `checkoutSessions.payWithCredits`: optional `offSession` consent record (`reason`, `consentedAt`,
  `consentReference`) for renewals.
- `customers.credits.grant(externalId, { amount, reason, note })`: bonus credits. `customers.credits(externalId)` still
  reads the balance.
- `orders.delivery.complete(orderId, { reference?, note? })` and `orders.delivery.fail(orderId, { reason, retryable? })`.
- `products.create` and `products.update` (`ext:<externalId>` ids), including `pricing: { mode, min, max }`.
- New error types (`OwnSystemErrorType`): `price_required`, `price_not_allowed`, `price_out_of_range`,
  `dynamic_price_plan_required`, `dynamic_price_daily_cap`, `delivery_state_conflict`, `product_exists`. The SDK does
  not retry a `dynamic_price_daily_cap` 429.
- Webhook event types `delivery.completed` and `delivery.failed`.
- `orders.delivery.*` return the typed `OrderDelivery` report (`state`, `reference`, `reason`, `retryable`, `reportedAt`); `products.*` return the typed `Product`. `categoryId` is required to create a product and `externalId` cannot be changed. `customers.credits.grant` requires `reason`.
- Error types also include `product_pricing_invalid`, `off_session_consent_invalid`, `credit_grant_limit_exceeded` and `order_not_found`.
- `products.create` / `products.update` accept `ownershipAttested`; new error types `ownership_attestation_required` (`details.games`), `game_product_rule_violation` (`details.violations`) and `store_age_rating_required` (`details.games`).
- `PayWithCreditsParams.preContractConfirmation` is now required in the type (the API always requires it); `ageDeclaration` is required when the store asks for it. New error types `pre_contract_confirmation_required` and `age_declaration_required`.
- The client sends PATCH requests with an `Idempotency-Key` like POST.

## 0.3.0

Headless store credits: `creditPacks.list`, `customers.credits`, `payWithCredits`, `InsufficientCreditsError`.
