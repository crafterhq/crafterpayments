import { useCallback, useEffect, useRef, useState } from 'react';
import { toError, useLatest } from './internal';
import type { CrafterPaymentsError } from '@crafterpayments/js';

/** Store credit balance of one of your users (`GET /v1/customers/{externalId}/credits`) */
export interface CustomerCredits {
  externalId: string;
  currency: string;
  balance: number;
  /** `false` for a user without a balance record yet (balance is then `0`) */
  exists: boolean;
  updatedAt: string | null;
}

/** A credit pack of the store (`GET /v1/credit-packs`) */
export interface CreditPack {
  id: string;
  name: string;
  price: number;
  currency: string;
  bonusPercent: number;
  credits: number;
  active: boolean;
}

export interface UseCreditsOptions {
  /**
   * Fetches the balance **from your own server**: the credit endpoints need a secret key, which must never reach the
   * browser. Your route calls `crafter.customers.credits(externalId)` from `@crafterpayments/node` and returns the result.
   */
  load: (externalId: string, context: { signal: AbortSignal }) => Promise<CustomerCredits>;
  /** Set `false` to skip loading (for example while the user is signed out). Default `true`. */
  enabled?: boolean;
}

export interface UseCreditsResult {
  /** The last loaded balance record; `null` before the first load, when there is no `externalId`, or on error. */
  credits: CustomerCredits | null;
  /** Shortcut for `credits?.balance ?? 0` */
  balance: number;
  currency: string | null;
  /** `true` while a load is running (always `true` on the server for an enabled hook). */
  loading: boolean;
  error: CrafterPaymentsError | null;
  /** Loads again, e.g. after a top-up returned to your success page or after paying with credits. */
  refresh: () => Promise<void>;
}

/**
 * Store credit balance of `externalId` (your own user id). Loads in the browser after mount, reloads when
 * `externalId` changes and exposes `refresh()`. Stale responses are ignored and aborted on unmount.
 * Never returns a balance across users: changing `externalId` clears the previous value first.
 */
export function useCredits(externalId: string | null | undefined, options: UseCreditsOptions): UseCreditsResult {
  const enabled = options.enabled !== false && typeof externalId === 'string' && externalId.length > 0;
  const loadRef = useLatest(options.load);
  const [state, setState] = useState<{
    id: string | null;
    credits: CustomerCredits | null;
    loading: boolean;
    error: CrafterPaymentsError | null;
  }>({ id: null, credits: null, loading: enabled, error: null });
  const controller = useRef<AbortController | null>(null);
  const run = useRef(0);

  const fetchCredits = useCallback(
    async (id: string) => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      const ticket = ++run.current;
      setState((prev) => ({ id, credits: prev.id === id ? prev.credits : null, loading: true, error: null }));
      try {
        const credits = await loadRef.current(id, { signal: abort.signal });
        if (ticket === run.current) setState({ id, credits, loading: false, error: null });
      } catch (err) {
        if (ticket === run.current && !abort.signal.aborted) {
          setState({ id, credits: null, loading: false, error: toError(err) });
        }
      }
    },
    [loadRef],
  );

  useEffect(() => {
    if (!enabled) {
      controller.current?.abort();
      run.current++;
      setState({ id: null, credits: null, loading: false, error: null });
      return;
    }
    void fetchCredits(externalId as string);
    return () => {
      controller.current?.abort();
    };
  }, [enabled, externalId, fetchCredits]);

  const refresh = useCallback(async () => {
    if (typeof externalId === 'string' && externalId) await fetchCredits(externalId);
  }, [externalId, fetchCredits]);

  // A render for a new id must not show the previous user's balance
  const current = state.id === (enabled ? externalId : null);
  const credits = current ? state.credits : null;
  return {
    credits,
    balance: credits?.balance ?? 0,
    currency: credits?.currency ?? null,
    loading: enabled ? (current ? state.loading : true) : false,
    error: current ? state.error : null,
    refresh,
  };
}
