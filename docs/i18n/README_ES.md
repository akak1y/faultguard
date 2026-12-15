[EN](../../README.md) | [RU](README_RU.md) | [ZH](README_ZH-CN.md) | ES | [JA](README_JA.md) | [PT-BR](README_PT-BR.md) | [FR](README_FR.md)

# 🛡️ faultguard

> Primitivos asíncronos tolerantes a fallos para JavaScript y TypeScript.

Hecho para todo lo que habla con el mundo exterior: clientes HTTP, workers,
consumidores de colas, acceso a base de datos. Todo servicio reintenta, impone
tiempos límite y limita la concurrencia — y cada desarrollador reescribe esos
bucles a mano, con errores sutiles. `faultguard` te da bloques probados y
componibles que simplemente funcionan. Nacido en producción.

## ✨ Características

- 🔁 `retry` con backoff exponencial / lineal / fijo, jitter, predicado `retryIf` y cancelación
- ⏱️ `timeout` que realmente cancela el trabajo vía `AbortController`
- 🔌 `circuitBreaker` (closed → open → half-open) para dejar de golpear un servicio caído
- 🧵 `pool` con concurrencia limitada y resultados en orden
- 🚦 `semaphore` para límites manuales sobre un recurso fijo
- 🧩 Soporte nativo de `AbortController` en todos los primitivos
- 🧱 `compose()` + `retryGuard` / `timeoutGuard` / `breakerGuard` para construir un cliente reforzado
- ⚡ Cero dependencias en runtime, < 5 KB, tree-shakeable
- 🟦 Tipos completos de TypeScript, ESM + CJS listos para usar
- 🌐 Node ≥ 18, Deno, Bun, navegadores y edge runtimes

## 📦 Instalación

```bash
npm install faultguard
```

Funciona como ESM o CJS:

```ts
import { retry, timeout } from 'faultguard'; // ESM
const { retry } = require('faultguard'); // CJS
```

## 🚀 Inicio rápido

```ts
import { retry } from 'faultguard';

const data = await retry(
    async ({ signal }) => {
        const res = await fetch('https://api.example.com/data', { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    },
    {
        retries: 5,
        delay: 500,
        backoff: 'exponential',
        jitter: true,
        retryIf: (err) => (err as Error).message !== 'HTTP 404',
        onRetry: (err, n) => console.warn(`Retry #${n}:`, (err as Error).message),
    },
);
```

## 🧱 Construye un cliente reforzado

Apila guards alrededor de una función base. La base recibe la señal de anulación
primero, y compose la atraviesa por cada capa, de modo que un plazo o una anulación
externa realmente cancela el `fetch` subyacente en lugar de dejarlo huérfano. El
orden es de fuera hacia dentro: el primer guard listado intercepta la llamada primero.

```ts
import { compose, retryGuard, timeoutGuard, breakerGuard } from 'faultguard';

// base MUST accept (signal, ...args) and forward signal to cancellable work
const request = (signal: AbortSignal | undefined, url: string) =>
    fetch(url, { signal }).then((r) => r.json());

const api = compose(
    request,
    retryGuard({ retries: 3, backoff: 'exponential', jitter: true }), // outer
    timeoutGuard(5_000), // per-attempt deadline
    breakerGuard({ failureThreshold: 5, resetTimeout: 30_000 }), // inner
);

const ctrl = new AbortController();
const data = await api(ctrl.signal, 'https://api.example.com/data');
```

Cambia el orden para cambiar el significado. Pon `retryGuard` por encima de
`timeoutGuard` para dar a cada reintento su propio plazo, o por debajo para
compartir un plazo global entre todos los reintentos. Tú decides; el tipo no
cambia en ambos casos.

## 📚 Documentación

- [Primeros pasos](../getting-started.md)
- [Referencia de API](../api-reference.md)
- [Patrones y recetas](../patterns.md)

## 🧪 Desarrollo

```bash
npm install
npm run dev      // build en modo watch
npm run test     // vitest en modo watch
npm run check    // lint + format + typecheck + test
npm run build    // build de producción (ESM + CJS + dts)
```

## 🛣️ Hoja de ruta

- Jitter decorrelacionado y estrategias de backoff personalizadas
- `fallback` / `bulkhead` / limitador de tasa
- Peticiones hedged (corre N intentos, toma el primer éxito)

## 📄 Licencia

MIT © akak1y
