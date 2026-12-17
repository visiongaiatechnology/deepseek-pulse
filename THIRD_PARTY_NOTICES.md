# Third-party notices

DeepSeek Pulse is an independent project and is not affiliated with or endorsed
by DeepSeek.

## Runtime

No third-party source code, artwork, fonts or scripts are bundled into the
runtime package. The built browser file imports only `react` and
`react/jsx-runtime` from the DeepSeek Harness host module table; those packages
are not redistributed here.

## Development

- `esbuild` (MIT License, Copyright (c) 2020 Evan Wallace) is used only as a
  development dependency to build `client.js`. It is not included in the
  release tarball or plugin runtime.

## Referenced data

- DeepSeek API prices and release notes are referenced from the official
  DeepSeek API documentation. Links and verification dates are documented in
  the README and `src/shared/tariff.js`.
- Chinese public-holiday dates are referenced from the official notice of the
  General Office of the State Council of the People's Republic of China and are
  documented in `src/shared/holiday-calendar.js`.
- The DeepSeek Pulse icon is an original vector drawing created for this
  project. No third-party logo is included.

DeepSeek Pulse itself is licensed under the Apache License 2.0. See
[`LICENSE`](LICENSE) for the full license text.
