# CrafterPayments SDKs

Official client libraries for [CrafterPayments](https://crafterpayments.com) — the Crafter Checkout API.

| Package | Where it runs | Status |
|---|---|---|
| [`@crafterpayments/js`](packages/js) | Browser: redirect, popup and embedded checkout | Preview |
| [`@crafterpayments/react`](packages/react) | React components and hooks (Next.js App Router ready) | Preview |
| [`@crafterpayments/node`](packages/node) | Server (Node.js 18+): checkout sessions, licenses, webhook and return signature verification | Preview |

```bash
npm install @crafterpayments/js      # browser
npm install @crafterpayments/react   # React / Next.js (installs @crafterpayments/js)
npm install @crafterpayments/node    # server
```

Secret keys (`cp_sk_…`) must only be used on your server. Browser packages accept publishable keys (`cp_pk_…`) only.

Docs: https://docs.crafter.net.tr/en/developers · License: MIT

## Releasing

Packages are published to npm by GitHub Actions (`.github/workflows/publish.yml`) with
[provenance](https://docs.npmjs.com/generating-provenance-statements). Bump the version in `packages/<name>/package.json`,
merge to `main`, then create a GitHub Release with the tag `<name>-v<version>` (for example `js-v0.1.0`). Prerelease
versions (`0.2.0-beta.1`) are published under the `next` dist-tag. Release `js` before `react` when both change.
