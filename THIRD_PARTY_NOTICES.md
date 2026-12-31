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
- The DeepSeek Pulse logo and emblem in `assets/` are the official artwork of
  the DeepSeek Pulse project. The project owner, VisionGaiaTechnology, supplied
  the source artwork on 2026-12-31 and directed its use in the application and
  READMEs. The two PNG files in `assets/` are resized copies of that supplied
  file created for this repository. The logo appears in the plugin icon, the
  in-app brand marks, the HTML reports and all four READMEs.
- The logo and emblem are distributed as part of this repository under the
  Apache License 2.0. They identify this independent project; they are not
  DeepSeek corporate marks, and no endorsement by DeepSeek is claimed. The
  Apache-2.0 license does not grant trademark rights in the DeepSeek name. No
  third-party logo or stock artwork is included.
- The README screenshots in `assets/screenshots/` were rendered from this
  project's own components and report output using synthetic sample data. They
  contain no real session titles, workspace paths, usage numbers or balances.

DeepSeek Pulse itself is licensed under the Apache License 2.0. See
[`LICENSE`](LICENSE) for the full license text.

Provenance and license statements in this file record the project's own
information; they are not a legal opinion or an independent trademark
clearance.
