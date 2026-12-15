import { retry, type RetryOptions } from './retry';
import { timeout, type TimeoutOptions } from './timeout';
import { circuitBreaker, type CircuitBreakerOptions } from './circuit-breaker';

/**
 * The function shape a composed pipeline expects from its base.
 * The base MUST accept an optional AbortSignal as its FIRST argument and
 * forward it to cancellable work (fetch, fs, sockets). Every guard in the
 * pipeline threads that signal down to the base, so a deadline or an
 * external abort really cancels the underlying operation instead of just
 * ignoring it.
 */
export type ComposedFn<A extends unknown[], R> = (
    signal: AbortSignal | undefined,
    ...args: A
) => Promise<R>;

/**
 * A guard wraps one ComposedFn and returns a ComposedFn with extra behavior.
 * Guards apply left-to-right after the base: the FIRST guard listed becomes
 * the OUTERMOST layer and intercepts the call first.
 */
export type Guard<A extends unknown[], R> = (base: ComposedFn<A, R>) => ComposedFn<A, R>;

/**
 * Curried retry for use inside compose. The wrapped base receives the
 * pipeline's signal as its first argument.
 */
export function retryGuard<A extends unknown[], R>(options: RetryOptions = {}): Guard<A, R> {
    return (base) =>
        (signal, ...args) =>
            retry((ctx) => base(ctx.signal, ...args), { ...options, signal });
}

/**
 * Curried timeout for use inside compose. Produces a deadline signal that
 * is also cancelled by any external signal handed to the composed function,
 * and forwards the merged signal to the base so the work is actually aborted.
 */
export function timeoutGuard<A extends unknown[], R>(
    ms: number,
    options: TimeoutOptions = {},
): Guard<A, R> {
    return (base) =>
        (signal, ...args) =>
            timeout((innerSignal) => base(innerSignal, ...args), ms, { ...options, signal });
}

/**
 * Curried circuitBreaker for use inside compose. The breaker is built ONCE
 * per composed function (not per call), so its closed/open/half-open state
 * survives across invocations. The signal is forwarded untouched to the base.
 */
export function breakerGuard<A extends unknown[], R>(
    options: CircuitBreakerOptions = {},
): Guard<A, R> {
    return (base) => {
        const broken = circuitBreaker(
            (signal: AbortSignal | undefined, ...args: A) => base(signal, ...args),
            options,
        );
        return (signal, ...args) => broken(signal, ...args);
    };
}

/**
 * Compose guards around a base into a single reusable, abort-aware wrapper.
 * compose(base, a, b, c) equals a(b(c(base))), so the FIRST guard listed is
 * the OUTERMOST layer and runs first on each call. The result is called with
 * an (optional) AbortSignal followed by the base's own arguments.
 *
 * A and R are inferred from base, which is why base comes first: guards then
 * land in a position with a known expected type and resolve correctly.
 *
 * @example
 *   const request = (signal, url) => fetch(url, { signal }).then(r => r.json());
 *   const api = compose(
 *     request,
 *     retryGuard({ retries: 3, backoff: 'exponential' }),
 *     timeoutGuard(5000),
 *   );
 *   const data = await api(controller.signal, 'https://api.example.com/x');
 */
export function compose<A extends unknown[], R>(
    base: ComposedFn<A, R>,
    ...guards: Guard<A, R>[]
): ComposedFn<A, R> {
    return guards.reduceRight<ComposedFn<A, R>>((acc, guard) => guard(acc), base);
}
