# Changelog

All notable changes to DeepSeek Pulse are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-31

### Added

- Chinese public holiday calendar for 2027, based on the State Council notice
  `国办发明电〔2026〕10号` from 2026-11-05. All 29 listed days off are treated
  as off-peak; adjusted working weekends remain off-peak by weekday rule.

### Changed

- Rechecked the DeepSeek Models & Pricing page on 2026-12-31. Prices are
  unchanged; the tariff snapshot date shown in the UI and tests is updated.

## [0.3.1] - 2026-12-27

### Changed

- Compatibility with DeepSeek Harness `0.4.0-rc.1`: the manifest now requires
  `^0.4.0-rc.1`, and the client injects the renamed associated service key
  `remote:account` (property access remains `ctx.remote.account`).

## [0.3.0] - 2026-12-23

### Added

- Subagent-aware session totals: the dock and Session panel include every local
  descendant in the open session's DSH subagent tree, recursively. Each child's
  own projected usage is priced by its own call timestamps and then added to
  the parent view.
- A localized **“Subagents included: … calls · …”** line in the cost card when
  descendant usage is present.
- The `deepseekPulse` view is now exported in DSH session summaries so the
  client can aggregate child usage without reading transcripts or making
  requests.

### Fixed

- Fork-seeded subagents exclude the parent's inherited log prefix
  (`inheritedEventCount`), preventing parent usage from being counted again in
  the child and in the combined tree total. Projection `stateVersion` is 2.

## [0.2.1] - 2026-12-17

### Changed

- Compact Glass Pulse calibration for the narrow session panel: tighter glass
  surfaces, smaller typography, lighter numbers, reduced radii and denser
  ledger rows, so more of the instrument fits at a glance without losing the
  visual hierarchy.

## [0.2.0] - 2026-12-17

### Changed

- **Glass Pulse redesign:** state-tinted ambient field, frosted tariff hero,
  a new 24-hour rail sheet, large cost hero with a cache-hit meter, a separate
  glass wallet slip, glass priced-token and list-price cards, a glass
  price-notes card and a glass composer readout.
- Moved **“Designed by VisionGaiaTechnology”** to the very top of the section.
- Added `forced-colors` and no-`backdrop-filter` fallbacks, plus
  `prefers-reduced-motion` handling for the live status dot and refresh
  control.

### Added

- Cache-hit-rate progress bar based on the existing token totals.

## [0.1.1] - 2026-12-17

### Added

- Footer credit **“Designed by VisionGaiaTechnology”** in the DeepSeek Pulse
  section, linked to <https://visiongaiatechnology.de>. The brand signature is
  kept in English across locales.
- README overview of the GeDefense platform family across Linux, Windows,
  Android, Android TV, and WordPress, with links to each repository.

### Changed

- README fully rewritten in English, with direct links to DeepSeek Harness and
  the published GitHub repository.

### Fixed

- GitHub Actions workflows use `actions/checkout@v6.1.0` to support SHA-256
  repositories. The release workflow also supports manual dispatch for an
  existing release tag.

## [0.1.0] - 2026-12-17

### Added

- Always-visible composer readout with DeepSeek peak/off-peak status, estimated
  session cost in USD, and the remaining DeepSeek account balance.
- Session-panel section **DeepSeek Pulse** with next tariff transition,
  countdown, 24-hour tariff rail, cost breakdown, cache-hit savings, cache-hit
  rate, token buckets, tariff table, and wallet refresh.
- Per-call pricing using the tariff and 2026 Chinese holiday calendar that
  applied at the call's logged completion time. Includes both official Flash
  rate periods (from 2026-08-17 and from 2026-09-10 04:00 UTC) and the
  unchanged Pro rate.
- Disjoint cache-hit, cache-miss/cache-write and output accounting in integer
  nano-USD, with cache savings and cache-hit rate.
- Explicit unpriced handling for unknown models/providers and calls before the
  tariff took effect, plus provisional classification outside the bundled
  holiday calendar year.
- Full UI and plugin-manager metadata in all eight DSH languages: 中文, English,
  日本語, Español, Français, Deutsch, Русский, Português.
- Account balance loaded only through the official DSH account Remote, with a
  shared non-persisted store, 15-second refresh coalescing, and runtime
  validation of wallet payloads.
- Node test suite, manifest/locale checker, and reproducible client build.
- Release tarball and GitHub Actions check/release workflows.

### Security

- No direct browser network primitives, dynamic evaluation, HTML sinks or
  persistent browser storage in plugin runtime code.
- No credentials are read by the plugin; the DSH Host attaches account
  authorization to the balance Remote call.

### Known limitations

- Estimates use public API list prices and are not invoices.
- Only model tokens are included; separately billed tool APIs are excluded.
- Balance requires a signed-in DeepSeek account.
- The holiday calendar is verified for 2026 only; later years are marked
  provisional until updated.
- Full light-theme and narrow/touch viewport visual verification remains open.
