![DeepSeek Pulse logo](assets/deepseek-pulse-logo.png)

# DeepSeek Pulse

**English** · [Deutsch](README.de.md) · [Русский](README.ru.md) · [中文](README.zh.md)

DeepSeek Pulse is a local plugin bundle for
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). It
continuously shows the current DeepSeek tariff status, the token usage of the
open session as a traceable USD cost estimate — including cache hits and the
costs avoided through them — and, when a DeepSeek account is signed in, the
remaining account balance.

Version 0.5 adds a persistent, local usage ledger and a **Pulse Dashboard** in
the right-hand DSH sidebar. The dashboard aggregates recorded usage across
sessions, periods and workspaces, tracks local budgets, shows the history scan
and exports exact CSV rows. A renderable, self-contained HTML report (or CSV)
can also be produced by the `deepseek_pulse_report` tool.

The current-session breakdown is integrated as a dedicated **DeepSeek Pulse** section in
the host's right-hand session panel (next to “Environment” and the running
activities). There is no floating popup anymore; the compact entry below the
composer remains as an always-visible summary.

**Quick start:** Open **Plugins → Add plugin** in
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), enter the
repository address
`https://github.com/visiongaiatechnology/deepseek-pulse`, and enable the
bundle. See [Installation](#installation-in-deepseek-harness) for details.

## Screenshots

![DeepSeek Pulse in DeepSeek Harness: session section and composer dock on the left, Pulse Dashboard in the right sidebar on the right (synthetic sample data)](assets/screenshots/overview-en.webp)

*Screenshots use synthetic sample data. Left: the DeepSeek Pulse session
section with the composer dock above it. Right: the Pulse Dashboard in the
right-hand sidebar.*

## Usage

In the composer dock, to the right of the built-in statistics pills, there is
a new two-line readout:

```text
Off-peak · $0.4384
Balance $0.96
```

The first line shows the tariff status and estimated session cost; the second
line shows the remaining balance. The status updates once per second; costs
and balance follow new model calls. Balance refreshes during active use are
coalesced (at most once every 15 seconds), so not every token event triggers a
Platform request. Opening the session-panel section and pressing
**Refresh** read the balance immediately.

The **DeepSeek Pulse** section sits in the session panel directly after
“Environment” (`order: 50`) and is rendered by the host like any other
section, with a title, collapse toggle, and drag handle. It contains:

- the current status as a text badge (peak time / off-peak),
- the next tariff change with countdown, local time, and Beijing time,
- a 24-hour tariff rail with peak and off-peak intervals,
- estimated session cost, cache savings, cache-hit rate, and call mix,
- DeepSeek balance with timestamp, refresh button, total, and separate top-up
  and bonus balance,
- priced tokens split into cache miss, cache hit, and output,
- a model note and, for mixed sessions, cost by Flash/Pro,
- the currently applicable USD price list per 1 million tokens.
- a top credit line **“Designed by VisionGaiaTechnology”** above the tariff
  hero, linked to
  <https://visiongaiatechnology.de>.

The section scrolls inside the host panel; the panel toggle in the session
header shows or hides the entire panel. The dock readout is no longer
clickable; it is a plain status line, and its tooltip points to the section in
the session panel. If the holiday calendar for the relevant year is not
bundled, status and detail views carry a `*` and point out the provisional
classification right where they show status and cost. Unpriced calls are
reported both in the dock and in the section.

### Subagent usage

The dock and the Session panel show the combined usage of the current Session
and every local descendant in its DSH subagent tree. The client reads the
existing `subagentCatalog` projection, follows children recursively, and adds
each descendant's own `deepseekPulse` summary view exactly once. When
descendants have usage, the cost card adds a localized line such as
“Subagents included: 3 calls · $0.0123”.

If a descendant's list summary does not yet carry the `deepseekPulse` view
(for example for a Session cached before this plugin version), the client asks
the official DSH session controller once for that Session's full projections
via `ctx.sessions.refreshProjections(id)`. No transcript is fetched by the
plugin for this; the same local projection fold supplies the missing view.

Subagent calls are priced with the tariff and timestamp of that child call,
then summed into cost, buckets, cache efficiency, call counts and model split.
Only after-cut events of fork-seeded children are counted: the inherited parent
prefix is excluded so parent usage is not counted twice. External subagents
without a local DSH Session and descendants whose session summary the client
has not received cannot be included.

### Glass Pulse design

The visual language is a state-tinted glass instrument. A soft ambient field
follows the live tariff state (green for off-peak, amber for peak). The tariff
hero, cost reading, wallet slip, priced-token ledger, current list-price card,
price notes and composer readout use translucent host-token surfaces with
fine borders. Backdrop blur is limited to the focal readings; the ledger and
fine-print cards keep their contrast with solid-translucent sheets. A
`forced-colors` fallback, a no-`backdrop-filter` fallback and
`prefers-reduced-motion` handling are included.
The surfaces are calibrated for the narrow session panel with compact type,
spacing and radii.

## Usage dashboard

DeepSeek Pulse registers a **Pulse Dashboard** tab in DSH's right-hand sidebar
(`@local/deepseek-pulse/dashboard`) and an **Open usage dashboard** button at
the top of the session-panel section. The tab opens next to the chat without
leaving the session. A local, persistent ledger supplies the data, so the
dashboard covers usage beyond the open session.

### Views and controls

- **Period:** Today, 7 days, 30 days, or All time. “Today”, “7 days” and
  “30 days” are local-calendar windows ending now; the time zone is read from
  the browser and validated by the Host. “All time” starts at the earliest
  recorded entry.
- **Scope:** All sessions or This session. “This session” includes the current
  Session and its local subagent tree; “All sessions” covers every recorded
  Session on this Host. Budgets always remain account-wide.
- **Spend chart:** stacked peak/off-peak bars with a legend, exact values in the
  hover title, and an accessible data table. The chart uses daily buckets;
  “All time” switches to weekly buckets above 92 days and monthly buckets above
  730 days. Days and weeks start at local midnight, also across DST changes.
- **Breakdowns:** model, route (provider/model), workspace and session
  rankings. Each group shows calls, tokens and estimated list-price cost;
  subagent usage rolls up into its root session.
- **Coverage card:** recorded sessions and ledger entries, the selected time
  zone, the state of the history scan with a progress bar, and the CSV export.
  Skipped corrupt records and unreadable sessions are reported explicitly
  instead of being hidden.
- **Refresh:** the dashboard reloads every 15 seconds while its tab is visible
  and the document is in the foreground, plus on manual **Refresh ledger** and
  when budgets change. If a silent refresh fails, the last payload stays
  visible with an error banner.

### Persistent usage ledger

The Host owns the ledger; the client only requests aggregates and displays
them. The data lives below the Harness home (`$DSH_HOME/deepseek-pulse`,
default `~/.dsh/deepseek-pulse`):

```text
sessions/<sha256(session-id)>.json   per-session metadata and folded usage entries
budgets.json                         local budget definitions
reports/                             reports and CSV files written by the report tool
```

A session record contains the DSH session id, title, workspace (`cwd`),
origin, parent session id, created time and the folded projection, plus one
entry per usage attempt with timestamp, provider, model, token buckets, turn,
step, sequence, attempt index and the provider of the last route. It stores raw
token counts and timestamps; prices are recalculated at query time, so updating
a tariff also re-prices historic calls. The fold mirrors DSH's `tokenUsage`
replacement rules: a later sample in the same `(turn, step)` slot replaces the
earlier one; `llm/retry-started` and a finished `assistant/attempt` close the
slot so the step's next attempt counts on its own. Fork-inherited events are
not counted again.

Live events are followed through `session/created` and `session/event`. On
startup the Host also backfills existing history by reading the stored DSH
session logs through the official `sessionQuery.listSessions` / `readSession`
services, with three concurrent workers. Session-log file size and modification
time act as signatures, so a restart skips unchanged sessions and resumes where
needed. The scan runs in the background; while it is active, the dashboard and
HTML reports state that totals may be incomplete. Sessions that `sessionQuery`
cannot list or read, and failures for individual sessions, remain visible in
the coverage card. There is no retention limit: ledger files grow with the
number of recorded sessions and entries.

### Budgets

Budgets are account-wide limits in USD over priced usage, independent of the
selected dashboard period and session scope. Each budget has a name, a limit
between $0.01 and $1,000,000 (entered with a dot or comma decimal separator),
and a local-calendar period: daily, weekly, monthly or all time. A budget turns
to a warning state at 80 % and is marked over only when spending strictly
exceeds the limit; the card shows spent vs. limit, the remaining or overrun
amount and a progress bar. Budgets can be added, edited and deleted in the
dashboard and are stored atomically in `budgets.json`. They are local to this
Host and are not synchronized. Unpriced calls are counted separately and do not
contribute to budget spend. At most 12 budgets are supported.

### CSV export

**Export CSV** (in the coverage card) exports one row per ledger entry for the
selected period and scope through the browser download. The file is UTF-8 with
BOM and CRLF line endings, RFC 4180 quoting, and empty cells for absent
metadata. Text cells that begin with `=`, `+`, `-` or `@` (including leading
whitespace) are prefixed with `'` so a spreadsheet does not evaluate them as
formulas. Costs appear both as exact integer nano-USD and as nine-decimal USD;
baseline and cache-savings columns use the same rules. The 28 columns are:

```text
timestamp_utc, local_datetime, local_date, time_zone, session_id, session_title,
root_session_id, workspace, origin, provider, model, model_key, priced,
unpriced_reason, band, provisional, tokens_uncached_input, tokens_cache_read,
tokens_cache_write, tokens_output, cost_usd, cost_nano_usd, baseline_usd,
cache_savings_usd, turn, step, seq, entry_id
```

The filename is stable and filesystem-safe:
`deepseek-pulse-<all|session[-<first 8 id chars>]>-<start>_<end>.csv`, for
example `deepseek-pulse-session-d047a93e-2026-12-31_2026-12-31.csv`.

### Renderable reports

When the DSH tool registry is available, the bundle registers the portable tool
`deepseek_pulse_report`:

| Argument | Values | Default |
|---|---|---|
| `scope` | `all` (all recorded sessions) or `session` (current session tree) | `all` |
| `range` | `today`, `7d`, `30d`, `all` | `30d` |
| `format` | `html` or `csv` | `html` |
| `lang` | `zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt` | `en` |

The tool shares the ledger, analytics and CSV code with the dashboard and
writes the result under `$DSH_HOME/deepseek-pulse/reports/` with a timestamped,
random-suffixed name; it returns the absolute path and a short summary. HTML
reports are self-contained: inline CSS and SVG, no scripts, no external assets,
a restrictive Content-Security-Policy, and HTML-escaped text. They show spend
over time, model/route/session/workspace breakdowns, budget progress, coverage
and a localized generation time. The tool can be called from an agent turn and
the path passed to DSH's `present` tool to display the report. CSV from the
tool uses the same row format as the dashboard export. Session scope needs an
agent session and fails cleanly otherwise. During an active history scan, the
result also carries `backfillRunning` and the rendered text and report warn that
totals may still be incomplete.

![DeepSeek Pulse HTML report preview with synthetic sample data](assets/screenshots/report-en.webp)

*Report preview (synthetic sample data): spend, model and cache breakdowns, and
budget progress from the self-contained HTML report.*

## Languages

The interface is localized for all eight languages available in the DSH
client: **中文, English, 日本語, Español, Français, Deutsch, Русский, Português**.
The texts are registered through the DSH locale service (`ctx.locale`) and
follow the active language change automatically without reloading the plugin.
Numbers, currencies, and dates/times are additionally adapted to the active
document language set by the DSH locale service, using `Intl`. For an external
language that is not bundled, the normal DSH fallback to English applies.

Plugin-manager metadata (title and description) is also available in all eight
languages under `locale/`. `scripts/check-manifest.mjs` checks complete key and
substitution-token parity across all eight dictionaries. The tests verify that
every dashboard and report key (including dynamically composed keys) exists in
all eight languages with matching placeholders, that the HTML report renders
without raw keys in each language, and that all eight plugin-manager
descriptions match the shipped feature set. Formatting and language-selection
checks cover the dashboard helpers as well.

## Cost model

DSH delivers usage buckets already disjointly:
`inputTokens` (cache miss), `cacheReadTokens` (cache hit),
`cacheWriteTokens`, and `outputTokens`. The plugin therefore does not count
cache-hit tokens again as input. For DeepSeek, it calculates:

```text
cost = (input_uncached + cache_write) × cache_miss_price
     + cache_read × cache_hit_price
     + output × output_price
```

`cache_write` is conservatively treated like a cache miss because the DeepSeek
API does not publish a separate cache-write price. Cache savings are the
difference between actual cost and what the usage would have cost if all input
tokens had been billed as cache misses. The cost of each bucket is kept
separately, so the three table rows again add up exactly to the total cost.

Each call is priced with the tariff that applied at the **completion time
recorded in the session log** — not the tariff when the view is opened and not
simply the most recent price sheet. The projection follows the replacement
rules of the DSH `tokenUsage` fold: a later sample at the same `(turn, step)`
position replaces the earlier one; `llm/retry-started` or a finished
`assistant/attempt` closes the slot so the next attempt counts on its own.
Amounts are held as integer nano-USD per token, checked
for addition overflow, and rounded only for display. Very small positive
amounts below one micro-USD are shown as `<…` instead of falsely as zero.

Only the official routes `deepseek-official` and `deepseek-account` and these
documented model names are priced:

- Flash: `deepseek-flash`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp`
- Pro: `deepseek-v4-pro`

Other providers, unknown models, calls before the tariff period, and
unattributable samples are reported as “unpriced” and are never included in the
sum with an invented price.

### Price snapshot and history (USD per 1 million tokens)

Verified on **2026-12-31**. The following rates apply since
**2026-09-10 04:00 UTC**:

| Model | Period | Cache hit | Cache miss | Output |
|---|---|---:|---:|---:|
| Flash | Off-peak | 0.003 | 0.150 | 0.600 |
| Flash | Peak | 0.006 | 0.300 | 1.200 |
| Pro | Off-peak | 0.022 | 0.660 | 1.980 |
| Pro | Peak | 0.044 | 1.320 | 3.960 |

For calls between **2026-08-16 16:00 UTC** and **2026-09-10 04:00 UTC**, the
original V4 price sheet applied; Pro rates were already identical:

| Model | Period | Cache hit | Cache miss | Output |
|---|---|---:|---:|---:|
| Flash | Off-peak | 0.007 | 0.220 | 0.660 |
| Flash | Peak | 0.014 | 0.440 | 1.320 |

Sources:
[DeepSeek API – Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing/),
[V4-Pro GA / first peak prices](https://api-docs.deepseek.com/news/news260813/),
[V4.1-Flash / price reduction from 2026-09-10](https://api-docs.deepseek.com/news/news260910/),
[change log (including continuity of Pro billing)](https://api-docs.deepseek.com/updates/).

Peak time applies Monday through Friday, **09:00–12:00 and 14:00–18:00 Beijing
time** (UTC+8), excluding Chinese statutory public holidays. All other times
are off-peak; off-peak costs half the peak price. The official 2026 and 2027
holiday ranges are compiled in:

- **2026:** January 1–3, February 15–23, April 4–6, May 1–5, June 19–21,
  September 25–27, and October 1–7.
- **2027:** January 1–3, February 5–13, April 3–5, May 1–5, June 9,
  September 15, and October 1–7.

Sources:
[State Council of the PRC – notice on 2026 public holidays](https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm)
and [notice on 2027 public holidays](https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm).
Weekend days designated as working days do not become peak days because the
DeepSeek rule explicitly refers to Monday–Friday, not statutory working days.

### Balance

The balance comes from the official DSH account service
(`ctx.remote.account.getBalance`) and is only returned for a signed-in DeepSeek
account. The response can contain top-up and bonus balances in USD or CNY. The
plugin adds the amounts per currency exactly and shows the total plus the
positive individual items; bonus balance is shown separately only when
positive. The display follows the same two-decimal rule as the DSH account
settings (truncate rather than round, amounts below one cent as `<…`). The
balance is a statement of account and is not subtracted from the cost estimate.
The dock readout and the panel section share a common, non-persisted store, so
the same response feeds both surfaces.

## Limitations

- **List-price estimate, not a bill.** Free allowances, discounts, taxes,
  invoice rounding, and different prices from a third-party endpoint are not
  included. The display calculates in USD, not EUR.
- Only model-token costs are included. Separately billed tool or product APIs
  (for example Search/Fetch API calls of the DSH web tools, OCR, TTS, ASR) are
  not part of the sum.
- The actual billing time of a call can differ from the logged completion
  time. A call that crosses a tariff boundary is therefore an estimate.
- The price list is deliberately static and is not downloaded from the
  network. When prices change, `src/shared/tariff.js` must be updated.
- The holiday calendar is verified for 2026 and 2027. For later years the weekday rule
  remains active, but is marked provisional until
  `src/shared/holiday-calendar.js` is updated.
- Only usage samples already committed to the session log are counted; a
  request that is still running appears only after it completes.
- Subagent totals require DSH session summaries for the local child Sessions.
  External subagents (for example ACP, Codex or Claude Code children) own no
  local DSH Session and are not included. A branch whose summary has not been
  delivered to the client is omitted until DSH supplies it.
- Balance is available only with a signed-in DeepSeek account. A pure API-key
  setup does not see an account balance here. During heavy use, balance
  refreshes are coalesced to an interval of 15 seconds and can therefore lag
  briefly behind the actual value; **Refresh** forces a new request.
- The full breakdown appears only in the chat view when the session panel is
  visible. Other views keep the dock readout.
- The history scan depends on `sessionQuery` and reads DSH session logs from
  disk. Sessions that were never recorded by DSH, or whose logs the service
  cannot list or read, are not included; the coverage card reports failed
  sessions. A large history can take a while to scan, and totals are incomplete
  until the scan finishes. Unchanged logs are skipped on later starts via file
  signatures, but there is no resumable checkpoint beyond those signatures.
- **Local history, not a platform statement.** The ledger contains only usage
  recorded in local DSH session logs and readable through the history scan. It
  is not downloaded from DeepSeek, so its totals and budget progress can differ
  from the DeepSeek platform balance or bill. There is no automatic retention
  limit or pruning; ledger files grow with recorded history.
- Budgets are local to this Host/profile, are not synchronized, and do not send
  notifications or block requests. They measure priced list-price cost only;
  unpriced calls are counted separately and do not reduce the remaining budget.
  A budget period follows the local calendar of the requesting browser, and
  “All time” budgets cover the whole recorded ledger.
- CSV exports, HTML reports and the ledger include session titles and workspace
  paths. Generated reports are not deleted automatically. Treat `reports/` and
  downloaded CSV files as local usage data and remove them when no longer
  needed.
- The report tool is registered only when the DSH tool registry is available.
  HTML reports are static, self-contained files; they do not refresh themselves
  after the history scan completes.
- The dashboard and session panel were visually verified in the dark desktop
  layout; the light theme has been checked against host color-token contrast.
  Light-theme and narrow/touch viewport layouts have not yet been fully
  visually verified.

## Privacy and security

The plugin has no direct browser network primitives (`fetch`, `XMLHttpRequest`,
`WebSocket`), no `eval`, no HTML sinks, and no browser storage. The browser
module loads only `react` and `react/jsx-runtime` from the DSH module table (no
`react-dom` portal anymore). All visible texts go through DSH localization;
the interface uses only the host's alias color tokens.

For the balance, the plugin calls the official DSH Remote
`account/getBalance` through `ctx.remote.account.getBalance(...)`. The request
runs through the local DSH host, which attaches account authorization and
enforces access rights. The plugin itself reads no credentials and only sees the
normalized wallet data in the response. The client metadata expected by DSH
(`version`, `locale`, `timezoneOffsetSeconds`) is produced through the existing
`accountUi` service. The request runs when the view loads, when the panel
section opens, on manual refresh, and coalesced after new usage events; it
contains no prompt content.

The plugin's own session projection `deepseekPulse` contains only model names,
the provider identifier of the last route, token counts, call counters, and
calculated nano-USD amounts. No prompt content is stored.

The persistent ledger stores only the call metadata described under
[Persistent usage ledger](#persistent-usage-ledger): session id, title,
workspace (`cwd`), origin, parent session id, timestamps, provider, model,
token counts and position numbers. It stores no prompt text, responses,
attachments, tool inputs or outputs, or credentials. Backfill reads
the DSH session logs through the Host's `sessionQuery` service and folds only
the usage/tariff events and session metadata; the transcript is not copied into
the ledger. The dashboard and report tool run on the Host and communicate
through the namespaced `deepseekPulse` Remote service (`deepseekPulseUsage`);
requests are validated and unknown fields are rejected. Budgets are stored
locally with name, limit, period and timestamps.

CSV exports, HTML reports and the ledger contain session titles and workspace
paths and are written to local disk (the browser's downloads folder or
`$DSH_HOME/deepseek-pulse/reports/`). The plugin implements no telemetry or
upload. Generated reports are not deleted automatically. The data directory can
be removed while DSH is stopped to reset local history, budgets and generated
reports; the history scan then rebuilds usage from whatever DSH session logs
remain.

HTML reports escape all dynamic text and restrict content with
`default-src 'none'; style-src 'unsafe-inline'; img-src data:`. CSV exports
guard against spreadsheet formula injection, and file writes use an atomic
write-and-rename path. Ledger and budget reads validate their input and report
corrupt records instead of silently trusting them.

## Repository layout

```text
index.js                       Host entry: projection, ledger, Remote service, report tool
cordis.patch.yml               Bundle entry
client.js                      built browser module (do not edit by hand)
locale/                        plugin-manager metadata (8 languages)
assets/deepseek-pulse-logo.png official logo lockup for the READMEs
assets/deepseek-pulse-mark.png official emblem (plugin icon and UI mark)
assets/screenshots/*.webp      README screenshots (synthetic sample data)
README*.md                     documentation (English, German, Russian, Chinese)
src/shared/tariff.js           time-indexed USD prices, model/provider allowlist
src/shared/holiday-calendar.js 2026–2027 PRC public holidays
src/shared/peak-time.js        peak detection, next transition, 24h rail
src/shared/money.js            exact nano-USD parsing and conversion
src/shared/pulse-contract.js   request validation, enums, budget and Remote constants
src/shared/pulse-remote.js     client Remote contribution for the dashboard
src/host/usage.js              event extraction and price calculation
src/host/totals.js             immutable aggregation and overflow check
src/host/schemas.js            parse schemas for projection and checkpoints
src/host/projection.js         session projection `deepseekPulse`
src/host/time.js               DST-safe local day/week/month boundaries
src/host/ledger.js             persistent session ledger, backfill, budgets
src/host/budgets.js            budget validation, periods and status
src/host/analytics.js          dashboard aggregation, scope and coverage
src/host/csv.js                RFC 4180 CSV with formula protection
src/host/report.js             self-contained localized HTML report
src/host/report-tool.js        `deepseek_pulse_report` portable tool
src/host/remote.js             Host Remote service for dashboard, CSV and budgets
src/host/fs-atomic.js          atomic UTF-8 file writes
src/client/index.jsx           client entry, balance Remote, slots and sidebar tab
src/client/dictionary.js       eight locale dictionaries, DSH namespace
src/client/locales/*.js        181 UI texts per language (zh, en, ja, es, fr, de, ru, pt)
src/client/PulseDock.jsx       two-line dock readout
src/client/PulseSection.jsx    session panel embedded in the page
src/client/BalanceSection.jsx  balance block with refresh/error states
src/client/balance.js          validation and exact balance formatting
src/client/balanceStore.js     shared, coalesced balance store
src/client/useDeepSeekBalance.js  React binding to the balance store
src/client/subagentUsage.js     recursive sum of local subagent sessions
src/client/useSessionUsage.js   shared session hook for dock and panel
src/client/PulseDashboard.jsx  right-sidebar dashboard shell, controls, CSV export
src/client/Dashboard*.jsx      chart, breakdowns, budgets, sessions, coverage, icons
src/client/dashboardData.js    chart/formatting/validation helpers
src/client/dashboard.css       dashboard styling (host tokens, reduced motion, forced colors)
src/client/pulseRemote.js      lazy binding to the dashboard Remote contribution
src/client/download.js         safe filename and browser CSV download
src/client/format.js           localized number, time, and currency formats
src/client/styles*.css         modular styling (host tokens)
scripts/build-client.mjs       esbuild bundle for the client loader
scripts/check-manifest.mjs     manifest, locale, and icon checks
test/                          Node tests: tariff, ledger, analytics, CSV, reports, UI helpers, localization
dist/                          local build output directory (not versioned)
```

The bundled `client.js` is a generated artifact; edit the sources under `src/`
and rebuild it.

## Development and updating

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
```

`--ignore-scripts` is sufficient because the platform-specific esbuild binary
is supplied as an optional dependency and no install script is needed.
`pnpm run check` verifies JavaScript syntax, manifest, localization, and runs
all 121 tests. The localization tests check every dashboard and report key in
all eight languages, including the plugin metadata. After changes under
`src/client/`, rebuild and commit `client.js`.

## Installation in DeepSeek Harness

The prerequisite is [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
`^0.4.0-rc.1` (tested with `0.4.0-rc.1`) in a web or desktop profile with the
standard UI packages. The manifest injects `@deepseek-ai/dsh-api-remotes` and
`@deepseek-ai/dsh-client-ui-sidebar-right` for the dashboard Remote and sidebar
tab. The plugin is installed as an npm-capable bundle through normal plugin
management; the prebuilt `client.js` is already in the repository, so no build
step is required on the target system.

### Directly from GitHub via Plugins

1. Open **Plugins → Add plugin** in DeepSeek Harness.
2. Enter the repository address
   `https://github.com/visiongaiatechnology/deepseek-pulse`
   (or `github:visiongaiatechnology/deepseek-pulse`).
3. Install the plugin and enable the bundle. If the host requests a restart,
   restart DeepSeek Harness once.

Important for the GitHub variant:

- The repository must be **public**; otherwise pnpm cannot clone it without
  credentials.
- The package must sit at the **repository root** (`package.json`,
  `cordis.patch.yml`, `index.js`, `client.js`).
- `client.js` must be rebuilt and committed after every source change.
- A GitHub Release with the tarball is recommended for reproducible versions:
  the workflow `.github/workflows/release.yml` runs for a `vX.Y.Z` tag (or can
  be dispatched manually for an existing tag) and attaches the tarball and its
  SHA-256 checksum to the Release.

Alternatively, a tarball can be downloaded from a GitHub Release. The
agent/plugin-manager route accepts `action: install_bundle` with `target` set to
an absolute tarball path or repository URL. The **Add plugin** dialog accepts
a package name, a GitHub repository address, or a local directory path.

### Build and package it yourself

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
pnpm pack --out dist/deepseek-pulse-0.5.0.tgz
```

The tarball contains `index.js`, the prebuilt `client.js`, `src/`, all eight
metadata locales, the icon, patch, README (English, with German, Russian and
Chinese translations), license, and `package.json`, but no tests, development
notes, QA images, or development tools. No npm dependencies are needed at
runtime.

### Publication notes

- The manifest is currently named `@local/deepseek-pulse` (version 0.5.0) and
  is not intended for a public npm release under this scope. For a
  registry/marketplace publication, rename the package to your own public scope
  and remove `private`.
- The license is **Apache License 2.0**; the full text is in
  [`LICENSE`](LICENSE). The source code and documentation are original works of
  this project. The logo and emblem in `assets/` are the official DeepSeek Pulse
  project artwork, supplied by the project owner (VisionGaiaTechnology) and
  published with the project under the same license; provenance and third-party
  content are documented in
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- This independent community plugin is not affiliated with DeepSeek and is not
  endorsed by DeepSeek. DeepSeek names are used only to describe the supported
  API. The DeepSeek Pulse logo identifies this project only; no trademark
  clearance or endorsement by DeepSeek is claimed.

## GitHub and releases

Source code and releases: <https://github.com/visiongaiatechnology/deepseek-pulse>.
The CI at `.github/workflows/ci.yml` builds the client and checks tests, manifest,
and localization on Linux and Windows. The release workflow
`.github/workflows/release.yml` runs for a `vX.Y.Z` tag (or a manual dispatch
for an existing tag) and publishes the tarball and SHA-256 checksum as a GitHub
Release.

Version 0.5.0 adds the persistent usage ledger, the right-sidebar dashboard,
budgets, CSV export and the renderable report tool. Its release artifacts are
`deepseek-pulse-0.5.0.tgz` and `SHA256SUMS.txt`.

To publish a release:

1. Check that `CHANGELOG.md`, `package.json`, and the tag name use the same
   version.
2. Run `git push origin main` and
   `git tag -a v0.5.0 -m "DeepSeek Pulse 0.5.0"`, then
   `git push origin v0.5.0`.
3. Check the CI and Release runs on GitHub.

## More from VisionGaiaTechnology

DeepSeek Pulse is made by [VisionGaiaTechnology](https://visiongaiatechnology.de).
Explore our other products:

### The GeDefense Sovereign Fabric Across Platforms

| Platform | Focus | Repository |
|---|---|---|
| **GeDefense Linux**  | Kernel eBPF/XDP, L7 WAF, Host XDR, `AP-0`–`AP-9` Anti-Spyware | [`visiongaiatechnology/gedefense`](https://github.com/visiongaiatechnology/gedefense) |
| **GeDefense Windows** | Local sovereign Defender/ASR/WFP/App Control, MHX EDR & Evidence | [`visiongaiatechnology/gedefensewin`](https://github.com/visiongaiatechnology/gedefensewin) |
| **GeDefense Android** | Local VPN enforcement, XDR/EDR correlation & encrypted evidence | [`visiongaiatechnology/gedefenseandroid`](https://github.com/visiongaiatechnology/gedefenseandroid) |
| **GeDefense Android TV** | TV/Google TV loopback VPN, traffic map & Kinetic-Lite containment | [`visiongaiatechnology/gedefense_androidtv`](https://github.com/visiongaiatechnology/gedefense_androidtv) |
| **GeDefense WordPress** | AGPL-3.0 WP security suite (ZEUS WAF, AEGIS, TRINITY XDR, HADES) | [`visiongaiatechnology/gedefensewp`](https://github.com/visiongaiatechnology/gedefensewp) |

## License

DeepSeek Pulse is licensed under the **Apache License 2.0**. See
[`LICENSE`](LICENSE) for the full license text.
