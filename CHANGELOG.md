# Changelog

All notable changes to DeepSeek Pulse are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.5.0] - 2026-12-31

### Added

- Persistent local usage ledger under `$DSH_HOME/deepseek-pulse`. It follows
  live `session/created` and `session/event` traffic and backfills existing DSH
  session logs through `sessionQuery.listSessions` / `readSession`, with
  file-signature skips and visible scan progress. Raw token counts and call
  timestamps are stored; prices are recalculated at query time.
- **Pulse Dashboard** in the right-hand DSH sidebar, plus an **Open usage
  dashboard** button in the DeepSeek Pulse session section. It offers the
  periods Today, 7 days, 30 days and All time; the scopes All sessions and This
  session (including its subagent tree); a stacked peak/off-peak spend chart
  with an accessible data table; model, route, workspace and session
  breakdowns; budget cards; and a coverage card for ledger size, time zone and
  history-scan state.
- Account-wide budgets in USD for daily, weekly, monthly and all-time periods.
  Limits range from $0.01 to $1,000,000, warn at 80 % and are marked over only
  when spending strictly exceeds the limit. Budgets can be added, edited and
  deleted in the dashboard and are stored atomically in `budgets.json`.
- CSV export from the dashboard and the report tool: UTF-8 with BOM, CRLF, RFC
  4180 quoting, spreadsheet formula protection, 28 columns, exact integer
  nano-USD plus nine-decimal USD costs, and stable filenames.
- Portable model tool `deepseek_pulse_report` with `scope`, `range`, `format`
  (`html` or `csv`) and `lang`. It writes timestamped files under
  `$DSH_HOME/deepseek-pulse/reports/`; HTML reports are self-contained,
  localized, CSP-restricted and can be passed to DSH's `present` tool.
- Dashboard, budget, report and plugin-manager metadata strings in all eight
  DSH languages (中文, English, 日本語, Español, Français, Deutsch, Русский,
  Português).
- Official DeepSeek Pulse logo: the transparent emblem is inlined into the
  dock, session panel and sidebar dashboard brand marks and exported as the
  plugin icon; it is embedded in the self-contained HTML reports, and the full
  lockup appears in all four READMEs.
- README translations in German, Russian and Chinese, next to the English
  source, each with a language switcher and the official logo at the top.
- README screenshots for all four languages, rendered from the actual React
  components and the HTML report with synthetic demo data. No real session
  titles, workspaces, usage numbers or balances are shown.
- Tests for ledger folding, backfill, serialization and budgets; DST-safe time
  zones; analytics and scopes; CSV encoding; HTML report escaping and
  rendering; dashboard data helpers; CSV filenames; and localization parity
  across all eight languages. Branding tests verify the bundled emblem, the
  256 KiB icon limit, localized screenshots and structural parity of all four
  READMEs.

### Changed

- The Host entry now registers the ledger, the `deepseekPulseUsage` Remote
  service and the report tool in addition to the `deepseekPulse` projection.
- The manifest is version 0.5.0, describes the dashboard, CSV export and
  reports, and injects the Remote and right-sidebar client packages.
- README (English, with German, Russian and Chinese translations) now includes
  the language switcher, official logo and screenshots; it documents the
  dashboard, ledger, budgets, CSV export, report tool, logo and screenshot
  assets, data handling, limitations and the 0.5.0 release process.

### Fixed

- CSV export filenames no longer repeat a `session-` prefix or produce a double
  hyphen.
- Monthly chart buckets derive their labels from the full bucket date key.
- Stored session records report an unsupported version before field
  validation, so version errors are not masked by a missing-field error.
- A finished `assistant/attempt` closes the replacement slot like DSH
  `tokenMeter`, and the ledger books that attempt's own entry before closing
  it, so later attempts in the same step are not merged.
- Ledger records with timestamps outside the JavaScript `Date` range are
  rejected on load and ignored as usage events; out-of-range contributions are
  reported as unpriced instead of crashing dashboards, CSV exports or reports.
- An attached history scan over an empty session corpus is shown as complete in
  the dashboard coverage card.
- A budget file above the supported maximum of 12 records is capped at 12, and
  the ignored records are reported.
- Atomic file replacement retries transient Windows replace errors and keeps a
  backup during the swap, so the destination is not deleted before the new file
  is in place.
- The Pulse Remote client resolves its mounted namespace through `ctx.get()`
  instead of an undeclared Cordis property access, fixing client
  synchronization (`cannot get property "remote:deepseekPulse" without inject`).
- Dense spend charts no longer truncate multi-character axis labels.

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
