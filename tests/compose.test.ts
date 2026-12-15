import { describe, it, expect, vi } from 'vitest';
import { compose, retryGuard, timeoutGuard, breakerGuard } from '../src/compose';
import type { ComposedFn, Guard } from '../src/compose';
import { TimeoutError } from '../src/errors';
import { CircuitOpenError } from '../src/circuit-breaker';
import { sleep } from '../src/sleep';

function recordingBase(log: string[]): ComposedFn<[string], string> {
    return async (signal, tag) => {
        log.push(`base:${tag}:aborted=${signal?.aborted ?? 'none'}`);
        return tag;
    };
}

function mark(name: string, order: string[]): Guard<[], string> {
    return (base) => async (signal) => {
        order.push(`>${name}`);
        const r = await base(signal);
        order.push(`<${name}`);
        return r;
    };
}

describe('compose', () => {
    it('with no guards returns the base unchanged', async () => {
        const log: string[] = [];
        const api = compose(recordingBase(log));
        expect(await api(undefined, 'x')).toBe('x');
        expect(log).toEqual(['base:x:aborted=none']);
    });

    it('applies guards left-to-right (first = outermost)', async () => {
        const order: string[] = [];
        const base: ComposedFn<[], string> = async () => {
            order.push('run');
            return 'ok';
        };
        const api = compose(base, mark('a', order), mark('b', order), mark('c', order));
        await api(undefined);
        expect(order).toEqual(['>a', '>b', '>c', 'run', '<c', '<b', '<a']);
    });

    it('retryGuard retries the base until success', async () => {
        let calls = 0;
        const base: ComposedFn<[number], string> = async (_signal, n) => {
            calls++;
            if (calls < 3) throw new Error('fail');
            return `ok:${n}`;
        };
        const api = compose(base, retryGuard({ retries: 5, delay: 1 }));
        expect(await api(undefined, 7)).toBe('ok:7');
        expect(calls).toBe(3);
    });

    it('timeoutGuard rejects with TimeoutError and aborts the base signal', async () => {
        let sawAborted = false;
        const base: ComposedFn<[], string> = async (signal) => {
            try {
                await sleep(5000, signal);
            } catch {
                sawAborted = signal?.aborted === true;
                throw new Error('inner');
            }
            return 'never';
        };
        const api = compose(base, timeoutGuard(30));
        await expect(api(undefined)).rejects.toBeInstanceOf(TimeoutError);
        expect(sawAborted).toBe(true);
    });

    it('threads an external signal through to the base', async () => {
        const c = new AbortController();
        const base: ComposedFn<[], string> = async (signal) => {
            expect(signal).toBeDefined();
            return 'ok';
        };
        const api = compose(base, retryGuard({ retries: 1, delay: 1 }));
        expect(await api(c.signal)).toBe('ok');
    });

    it('retry outside, timeout inside: each attempt gets its own deadline', async () => {
        let attempts = 0;
        const base: ComposedFn<[], string> = async (signal) => {
            attempts++;
            expect(signal?.aborted).toBe(false);
            if (attempts < 3) {
                await sleep(5000, signal);
                return 'nope';
            }
            return 'done';
        };
        const api = compose(
            base,
            retryGuard({ retries: 5, delay: 1, backoff: 'fixed' }),
            timeoutGuard(20),
        );
        expect(await api(undefined)).toBe('done');
        expect(attempts).toBe(3);
    });

    it('breakerGuard opens the circuit after consecutive failures', async () => {
        let calls = 0;
        const base: ComposedFn<[], string> = async () => {
            calls++;
            throw new Error('down');
        };
        const api = compose(base, breakerGuard({ failureThreshold: 2, resetTimeout: 10_000 }));
        await expect(api(undefined)).rejects.toThrow('down');
        await expect(api(undefined)).rejects.toThrow('down');
        await expect(api(undefined)).rejects.toBeInstanceOf(CircuitOpenError);
        expect(calls).toBe(2);
    });

    it('breaker outside retry: one breaker failure = one exhausted retry chain', async () => {
        let baseCalls = 0;
        const base: ComposedFn<[], string> = async () => {
            baseCalls++;
            throw new Error('boom');
        };
        const api = compose(
            base,
            breakerGuard({ failureThreshold: 2, resetTimeout: 10_000 }),
            retryGuard({ retries: 2, delay: 1 }),
        );
        await expect(api(undefined)).rejects.toThrow('boom');
        await expect(api(undefined)).rejects.toThrow('boom');
        expect(baseCalls).toBe(6);
        await expect(api(undefined)).rejects.toBeInstanceOf(CircuitOpenError);
    });

    it('propagates the base error when all guards give up', async () => {
        const base: ComposedFn<[], string> = async () => {
            throw new Error('root cause');
        };
        const api = compose(base, retryGuard({ retries: 0 }), timeoutGuard(100));
        await expect(api(undefined)).rejects.toThrow('root cause');
    });

    it('compose result is reusable across many calls', async () => {
        const spy = vi.fn(async (_signal: AbortSignal | undefined, n: number) => n * 2);
        const api = compose(spy, retryGuard({ retries: 1, delay: 1 }));
        expect(await api(undefined, 2)).toBe(4);
        expect(await api(undefined, 3)).toBe(6);
        expect(spy).toHaveBeenCalledTimes(2);
    });
});
