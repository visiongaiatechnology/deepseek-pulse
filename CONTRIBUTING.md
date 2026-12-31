# Contributing

DeepSeek Pulse targets DeepSeek Harness `^0.4.0-rc.1`. Node.js 24 and
pnpm 11 are recommended for development.

## Local checks

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
```

`--ignore-scripts` is enough because esbuild ships its platform binary as an
optional dependency; no install script is needed. The built browser artifact
`client.js` is committed and must be rebuilt after any file under
`src/client/` changes.

## What a pull request should cover

- Keep source files focused and modular; split a module when it takes on several
  distinct responsibilities. There is no hard line-count target; the ledger,
  report renderer and dashboard stylesheet are deliberately cohesive files.
- Add or update tests for pricing, calendar, projection, ledger/backfill,
  budgets, analytics, CSV/report, balance or locale changes.
- Keep every UI key in all eight dictionaries: `zh`, `en`, `ja`, `es`, `fr`,
  `de`, `ru`, `pt`. `scripts/check-manifest.mjs` verifies key and placeholder
  parity.
- Keep the README languages in sync: update `README.md`, `README.de.md`,
  `README.ru.md` and `README.zh.md` together, including the language switcher at
  the top.
- Keep host-facing text local. Do not add CDN imports, direct browser network
  calls, HTML sinks, or credential handling to the plugin.
- Do not include account balances, conversation content, local machine paths or
  internal development notes in commits, screenshots or release artifacts.
- Rebuild `client.js` with `pnpm run build`; do not edit it by hand.

## License

By contributing, you agree that your contributions are licensed under the
Apache License 2.0 (`LICENSE`).

## Reporting

Use GitHub issues for reproducible bugs and feature requests. Report security
problems privately as described in `SECURITY.md`.
