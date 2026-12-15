[EN](../../README.md) | [RU](README_RU.md) | [ZH](README_ZH-CN.md) | [ES](README_ES.md) | [JA](README_JA.md) | [PT-BR](README_PT-BR.md) | FR

# 🛡️ faultguard

> Primitives asynchrones tolérants aux pannes pour JavaScript et TypeScript.

Conçu pour tout ce qui communique avec l'extérieur : clients HTTP, workers,
consommateurs de files, accès base de données. Chaque service réessaie, impose
des délais et limite la concurrence — et chaque développeur réécrit ces boucles
à la main, avec des bugs subtils. `faultguard` fournit des blocs éprouvés et
composables qui fonctionnent simplement. Né en production.

## ✨ Fonctionnalités

- 🔁 `retry` avec backoff exponentiel / linéaire / fixe, jitter, prédicat `retryIf` et annulation
- ⏱️ `timeout` qui annule réellement le travail via `AbortController`
- 🔌 `circuitBreaker` (closed → open → half-open) pour cesser de solliciter un service en panne
- 🧵 `pool` avec concurrence bornée et ordre des résultats préservé
- 🚦 `semaphore` pour une limite manuelle sur une ressource fixe
- 🧩 Prise en charge native d'`AbortController` dans tous les primitives
- 🧱 `compose()` + `retryGuard` / `timeoutGuard` / `breakerGuard` pour construire un client renforcé
- ⚡ Zéro dépendance runtime, < 5 KB, tree-shakeable
- 🟦 Types TypeScript complets, ESM + CJS prêts à l'emploi
- 🌐 Node ≥ 18, Deno, Bun, navigateurs et edge runtimes

## 📦 Installation

```bash
npm install faultguard
```

Fonctionne en ESM ou en CJS :

```ts
import { retry, timeout } from 'faultguard'; // ESM
const { retry } = require('faultguard'); // CJS
```

## 🚀 Démarrage rapide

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

## 🧱 Construis un client renforcé

Empilez des guards autour d'une fonction de base. La base reçoit d'abord le signal
d'annulation, et compose le propage à travers chaque couche, si bien qu'un délai ou
une annulation externe annule réellement le `fetch` sous-jacent au lieu de
l'orpheliner. L'ordre est de l'extérieur vers l'intérieur : le premier guard listé
intercepte l'appel en premier.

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

Inversez l'ordre pour changer le sens. Placez `retryGuard` au-dessus de
`timeoutGuard` pour donner à chaque réessai son propre délai, ou en dessous pour
partager un délai global entre tous les réessais. À vous de voir ; le type reste
identique dans les deux cas.

## 📚 Documentation

- [Premiers pas](../getting-started.md)
- [Référence API](../api-reference.md)
- [Motifs et recettes](../patterns.md)

## 🧪 Développement

```bash
npm install
npm run dev      // build en mode watch
npm run test     // vitest en mode watch
npm run check    // lint + format + typecheck + test
npm run build    // build de production (ESM + CJS + dts)
```

## 🛣️ Feuille de route

- Jitter décorrélé et stratégies de backoff personnalisées
- `fallback` / `bulkhead` / limiteur de débit
- Requêtes hedged (lance N tentatives, prend le premier succès)

## 📄 Licence

MIT © akak1y
