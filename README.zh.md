![DeepSeek Pulse 标志](assets/deepseek-pulse-logo.png)

# DeepSeek Pulse

[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **中文**

DeepSeek Pulse 是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的本地插件包。
它持续显示当前 DeepSeek 资费状态，并以可追溯的美元成本估算呈现当前打开的会话的 Token 用量（包括缓存
命中以及由此节省的成本）；当已登录 DeepSeek 账户时，还会显示账户剩余余额。

0.5 版本新增了持久化的本地用量账本，以及右侧 DSH 边栏中的 **Pulse 仪表盘**。仪表盘汇总跨会话、时间段
和工作区记录的用量，跟踪本地预算，显示历史扫描，并导出精确的 CSV 数据行。`deepseek_pulse_report` 工具
也可以生成可渲染、自包含的 HTML 报告（或 CSV）。

当前会话明细作为专属的 **DeepSeek Pulse** 区块集成在宿主的右侧会话面板中（位于“环境”和运行中的活动
旁边）。不再有浮动弹窗；输入区下方的紧凑条目仍然保留，作为始终可见的摘要。

**快速开始：** 在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 中打开
**插件 → 添加插件**，输入仓库地址 `https://github.com/visiongaiatechnology/deepseek-pulse`，并启用
该插件包。详情请参阅[安装](#installation-in-deepseek-harness)。

## 截图

![DeepSeek Pulse 在 DeepSeek Harness 中：左侧为会话区块与输入框 Dock，右侧为右侧边栏中的 Pulse 仪表盘（合成演示数据）](assets/screenshots/overview-zh.webp)

*截图使用合成演示数据。左侧：DeepSeek Pulse 会话区块及其上方的输入框 Dock。
右侧：右侧边栏中的 Pulse 仪表盘。*

## 用法

在输入区停靠栏中，内置统计标签的右侧，有一个新的两行读数：

```text
Off-peak · $0.4384
Balance $0.96
```

第一行显示资费状态和估算的会话成本；第二行显示剩余余额。状态每秒更新一次；成本和余额随新的模型调用
更新。活跃使用期间的余额刷新会进行合并（最多每 15 秒一次），因此并非每个 Token 事件都会触发平台请求。
打开会话面板区块以及按下**刷新**都会立即读取余额。

**DeepSeek Pulse** 区块位于会话面板中，紧跟在“环境”之后（`order: 50`），由宿主像其他任何区块一样渲染，
带有标题、折叠开关和拖动手柄。它包含：

- 以文本徽标显示的当前状态（高峰时段/空闲时段），
- 下一次资费变更及倒计时、本地时间和北京时间，
- 带有高峰和空闲区间的 24 小时资费条，
- 估算的会话成本、缓存节省、缓存命中率和调用构成，
- DeepSeek 余额，含时间戳、刷新按钮、总额，以及分别列出的充值和赠送余额，
- 已计价 Token，分为缓存未命中、缓存命中和输出，
- 模型说明；对于混合会话，还显示按 Flash/Pro 拆分的成本，
- 当前适用的每 100 万 Token 美元价目表。
- 资费主视觉区上方的顶部署名行 **“Designed by VisionGaiaTechnology”**，链接指向
  <https://visiongaiatechnology.de>。

该区块在宿主面板内部滚动；会话标题栏中的面板开关可显示或隐藏整个面板。停靠区读数不再可点击，它只是
一行普通状态文本，其工具提示指向会话面板中的区块。如果相关年份的节假日日历未内置，状态视图和详情
视图会带有 `*`，并在显示状态和成本的位置直接指出该归类为暂定。未计价调用会在停靠区和区块中同时
报告。

### 子代理用量

停靠区和会话面板显示当前会话及其 DSH 子代理树中每个本地后代的合计用量。客户端读取现有的
`subagentCatalog` 投影，递归跟随子级，并将每个后代自己的 `deepseekPulse` 摘要视图恰好计入一次。
当后代有用量时，成本卡片会新增一条本地化文本，例如“已包含子代理：3 次调用 · $0.0123”。

如果某个后代的列表摘要尚未携带 `deepseekPulse` 视图（例如该会话是在此插件版本之前缓存的），客户端会
通过 `ctx.sessions.refreshProjections(id)` 向官方 DSH 会话控制器请求一次该会话的完整投影。插件不会为此
获取任何转录内容；缺失的视图由同一个本地投影折叠提供。

子代理调用按其发生时的资费和时间戳计价，然后汇总到成本、Token 分桶、缓存效率、调用次数和模型分布中。
由分叉初始化的子代理只统计分叉点之后的事件：继承的父级前缀会被排除，以免父级用量被重复计入。没有
本地 DSH 会话的外部子代理，以及客户端尚未收到会话摘要的后代，无法纳入统计。

### Glass Pulse 设计

视觉语言是一种随状态着色的玻璃质感仪表。柔和的氛围光场会跟随实时资费状态（空闲时段为绿色，高峰时段为
琥珀色）。资费主视觉区、成本读数、钱包凭条、已计价 Token 账本、当前价目表卡片、价格说明和输入区读数
使用带精细边框、基于宿主 Token 的半透明表面。背景模糊仅用于视觉焦点的读数；账本和细则卡片使用实色半透明
底板以保持对比度。还包含 `forced-colors` 回退、无 `backdrop-filter` 的回退以及对
`prefers-reduced-motion` 的处理。这些表面针对狭窄的会话面板进行了校准，采用紧凑的字号、间距和圆角。

## 用量仪表盘

DeepSeek Pulse 在 DSH 右侧边栏中注册了 **Pulse 仪表盘**标签页（`@local/deepseek-pulse/dashboard`），并在
会话面板区块顶部提供 **打开用量仪表盘**按钮。该标签页在聊天区旁打开，无需离开会话。数据由持久化的
本地账本提供，因此仪表盘覆盖当前打开的会话之外的用量。

### 视图与控件

- **时间段：** 今天、7 天、30 天或全部时间。“今天”“7 天”和“30 天”是以当前时刻为终点的本地日历窗口；
  时区从浏览器读取，并由宿主校验。“全部时间”从最早的已记录条目开始。
- **范围：** 所有会话或当前会话。“当前会话”包括当前会话及其本地子代理树；“所有会话”覆盖此宿主上
  记录的每个会话。预算始终为整个账户范围。
- **支出图表：** 带图例的高峰/空闲堆叠柱，悬停提示中显示精确数值，并提供无障碍数据表。图表使用按日
  分桶；“全部时间”在超过 92 天时切换为按周分桶，超过 730 天时切换为按月分桶。日和周的起点为本地
  午夜，跨夏令时变化时同样如此。
- **分类明细：** 模型、路由（提供商/模型）、工作区和会话排行。每个分组显示调用次数、Token 数量和估算
  的标价成本；子代理用量会汇总到其根会话。
- **覆盖情况卡片：** 已记录的会话和账本记录、所选时区、带进度条的历史扫描状态，以及 CSV 导出。被跳过
  的损坏记录和无法读取的会话会被明确报告，而不是被隐藏。
- **刷新：** 当仪表盘标签页可见且文档位于前台时，仪表盘每 15 秒重新加载一次；此外，也会在手动**刷新账本**
  和预算发生变化时重新加载。如果静默刷新失败，上一次的数据仍会保持可见，并显示错误横幅。

<a id="persistent-usage-ledger"></a>

### 持久化用量账本

账本归宿主所有；客户端只请求聚合数据并显示。数据位于 Harness 主目录下（`$DSH_HOME/deepseek-pulse`，
默认为 `~/.dsh/deepseek-pulse`）：

```text
sessions/<sha256(session-id)>.json   per-session metadata and folded usage entries
budgets.json                         local budget definitions
reports/                             reports and CSV files written by the report tool
```

会话记录包含 DSH 会话 ID、标题、工作区（`cwd`）、来源、父会话 ID、创建时间和折叠后的投影，另含每次
用量尝试对应的一条记录，其中有时间戳、提供商、模型、Token 分桶、轮次、步骤、序号、尝试索引，以及
最后一次路由的提供商。记录中保存原始 Token 数量和时间戳；价格在查询时重新计算，因此更新资费也会对
历史调用重新计价。折叠逻辑与 DSH `tokenUsage` 的替换规则一致：同一 `(turn, step)` 槽位中较晚的样本
会替换较早的样本；`llm/retry-started` 或已到达 `finish` 块的 `assistant/attempt` 会关闭该槽位，使该步骤的下一次尝试单独计数。因分叉继承的事件不会再次计入。

实时事件通过 `session/created` 和 `session/event` 跟踪。启动时，宿主还会执行历史扫描：通过官方
`sessionQuery.listSessions` / `readSession` 服务读取已存储的 DSH 会话日志，并使用三个并发工作线程。
会话日志文件的大小和修改时间用作签名，因此重启时会跳过未变化的会话，并在需要时继续处理。扫描在
后台运行；扫描期间，仪表盘和 HTML 报告会说明合计可能不完整。`sessionQuery` 无法列出或读取的会话，
以及单个会话的失败，都会在覆盖情况卡片中保持可见。没有保留上限：账本文件会随已记录的会话和条目
数量增长。

### 预算

预算是对已计价用量设定的账户级美元限额，与所选仪表盘时间段和会话范围无关。每个预算都有名称、介于
$0.01 到 $1,000,000 之间的限额（输入时小数点可用点号或逗号），以及基于本地日历的周期：每日、每周、
每月或全部时间。预算在达到 80% 时进入警告状态，只有在支出严格超过限额时才会标记为超出；卡片显示
已用金额与限额、剩余金额或超出金额，以及进度条。预算可在仪表盘中添加、编辑和删除，并以原子写入的
方式保存在 `budgets.json` 中。它们仅属于此宿主，不会同步。未计价调用单独计数，不计入预算支出。最多
支持 12 个预算。

### CSV 导出

**导出 CSV**（位于覆盖情况卡片中）会通过浏览器下载，为所选时间段和范围导出每条账本记录一行。文件为
带 BOM 的 UTF-8，使用 CRLF 换行和 RFC 4180 引号规则，缺失的元数据对应空单元格。以 `=`、`+`、`-` 或
`@` 开头（包括带前导空白）的文本单元格会加上前缀 `'`，以免电子表格将其作为公式求值。成本同时以精确的
整数纳美元和九位小数的美元表示；基准成本列和缓存节省列采用相同的规则。28 列如下：

```text
timestamp_utc, local_datetime, local_date, time_zone, session_id, session_title,
root_session_id, workspace, origin, provider, model, model_key, priced,
unpriced_reason, band, provisional, tokens_uncached_input, tokens_cache_read,
tokens_cache_write, tokens_output, cost_usd, cost_nano_usd, baseline_usd,
cache_savings_usd, turn, step, seq, entry_id
```

文件名固定且对文件系统安全：
`deepseek-pulse-<all|session[-<first 8 id chars>]>-<start>_<end>.csv`，例如
`deepseek-pulse-session-d047a93e-2026-12-31_2026-12-31.csv`。

### 可渲染报告

当 DSH 工具注册表可用时，插件包会注册可移植工具 `deepseek_pulse_report`：

| 参数 | 取值 | 默认值 |
|---|---|---|
| `scope` | `all`（所有已记录的会话）或 `session`（当前会话树） | `all` |
| `range` | `today`、`7d`、`30d`、`all` | `30d` |
| `format` | `html` 或 `csv` | `html` |
| `lang` | `zh`、`en`、`ja`、`es`、`fr`、`de`、`ru`、`pt` | `en` |

该工具与仪表盘共用账本、分析和 CSV 代码，并将结果以带时间戳和随机后缀的文件名写入
`$DSH_HOME/deepseek-pulse/reports/`；它会返回绝对路径和一段简短摘要。HTML 报告是自包含的：内联 CSS
和 SVG、无脚本、无外部资源、严格的 Content-Security-Policy，以及经 HTML 转义的文本。报告显示随时间
变化的支出、模型/路由/会话/工作区明细、预算进度、覆盖情况以及本地化的生成时间。该工具可在代理回合
中调用，并将路径传给 DSH 的 `present` 工具以显示报告。工具生成的 CSV 使用与仪表盘导出相同的行格式。
会话范围要求存在代理会话，否则会明确失败。历史扫描进行期间，结果中还会带有 `backfillRunning`，
渲染文本和报告会提示合计可能仍不完整。

![DeepSeek Pulse HTML 报告预览（合成演示数据）](assets/screenshots/report-zh.webp)

*报告预览（合成演示数据）：独立 HTML 报告中的支出、模型与缓存明细以及预算进度。*

## 语言

界面已针对 DSH 客户端提供的全部八种语言完成本地化：**中文、English、日本語、Español、Français、
Deutsch、Русский、Português**。文本通过 DSH 本地化服务（`ctx.locale`）注册，会自动跟随当前语言切换，
无需重新加载插件。数字、货币和日期/时间还会使用 `Intl`，适配 DSH 本地化服务设置的当前文档语言。
对于未内置的外部语言，适用 DSH 通常的英文回退机制。

插件管理器元数据（标题和描述）也在 `locale/` 下以全部八种语言提供。`scripts/check-manifest.mjs` 会检查
全部八个词典之间的键与替换占位符是否完全一致。测试会验证：每个仪表盘和报告键（包括动态组合的键）
都以八种语言存在且占位符匹配；HTML 报告在每种语言下渲染时都不出现原始键；八种插件管理器描述均与
随附的功能集一致。格式化和语言选择检查也覆盖仪表盘辅助函数。

## 成本模型

DSH 提供的用量分桶本身互不重叠：`inputTokens`（缓存未命中）、`cacheReadTokens`（缓存命中）、
`cacheWriteTokens` 和 `outputTokens`。因此，插件不会把缓存命中的 Token 再次计为输入。对于 DeepSeek，
其计算方式为：

```text
cost = (input_uncached + cache_write) × cache_miss_price
     + cache_read × cache_hit_price
     + output × output_price
```

`cache_write` 保守地按缓存未命中处理，因为 DeepSeek API 并未公布单独的缓存写入价格。缓存节省是指
实际成本与“所有输入 Token 均按缓存未命中计费”这一假设下的成本之间的差额。每个分桶的成本分别保留，
因此表格中的三行相加仍精确等于总成本。

每次调用都按**会话日志中记录的完成时刻**所适用的资费计价，而不是按打开视图时的资费，也不只是按最近
的一份价目表计价。投影遵循 DSH `tokenUsage` 折叠的替换规则：同一 `(turn, step)` 位置较晚的样本会
替换较早的样本；`llm/retry-started` 或已到达 `finish` 块的 `assistant/attempt` 会关闭该槽位，使下一次尝试单独计数。金额以每 Token 的整数纳美元保存，
会检查相加是否溢出，并且仅在显示时取整。低于 1 微美元的极小正数以 `<…` 显示，而不会错误地显示为零。

只有官方路由 `deepseek-official` 和 `deepseek-account`，以及以下有文档记录的模型名称会被计价：

- Flash：`deepseek-flash`、`deepseek-v4-flash`、`deepseek-v4-flash-vision-exp`
- Pro：`deepseek-v4-pro`

其他提供商、未知模型、早于资费适用时段的调用以及无法归属的样本会报告为“未计价”，绝不会以虚构的
价格计入合计。

### 价格快照与历史记录（每 100 万 Token 的美元价格）

核查于 **2026-12-31**。以下费率自 **2026-09-10 04:00 UTC** 起适用：

| 模型 | 时段 | 缓存命中 | 缓存未命中 | 输出 |
|---|---|---:|---:|---:|
| Flash | 空闲 | 0.003 | 0.150 | 0.600 |
| Flash | 高峰 | 0.006 | 0.300 | 1.200 |
| Pro | 空闲 | 0.022 | 0.660 | 1.980 |
| Pro | 高峰 | 0.044 | 1.320 | 3.960 |

对于 **2026-08-16 16:00 UTC** 至 **2026-09-10 04:00 UTC** 之间的调用，适用原始 V4 价目表；Pro 费率
当时已相同：

| 模型 | 时段 | 缓存命中 | 缓存未命中 | 输出 |
|---|---|---:|---:|---:|
| Flash | 空闲 | 0.007 | 0.220 | 0.660 |
| Flash | 高峰 | 0.014 | 0.440 | 1.320 |

来源：[DeepSeek API – 模型与定价](https://api-docs.deepseek.com/quick_start/pricing/)、
[V4-Pro GA / 首次高峰定价](https://api-docs.deepseek.com/news/news260813/)、
[V4.1-Flash / 自 2026-09-10 起降价](https://api-docs.deepseek.com/news/news260910/)、
[变更日志（包括 Pro 计费的延续）](https://api-docs.deepseek.com/updates/)。

高峰时段为周一至周五的**北京时间 09:00–12:00 和 14:00–18:00**（UTC+8），不含中国法定节假日。其余
所有时间均为空闲时段；空闲时段的价格是高峰价格的一半。已内置官方 2026 年和 2027 年节假日范围如下：

- **2026：** 1 月 1–3 日、2 月 15–23 日、4 月 4–6 日、5 月 1–5 日、6 月 19–21 日、9 月 25–27 日和
  10 月 1–7 日。
- **2027：** 1 月 1–3 日、2 月 5–13 日、4 月 3–5 日、5 月 1–5 日、6 月 9 日、9 月 15 日和
  10 月 1–7 日。

来源：[中华人民共和国国务院 – 关于 2026 年公共节假日的通知](https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm)
和[关于 2027 年公共节假日的通知](https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm)。
被指定为工作日的周末不会成为高峰日，因为 DeepSeek 的规则明确指周一至周五，而不是法定工作日。

### 余额

余额来自官方 DSH 账户服务（`ctx.remote.account.getBalance`），仅在已登录 DeepSeek 账户时返回。响应
可能包含以美元或人民币计价的充值余额和赠送余额。插件按币种精确合计金额，并显示总额以及各项正值
金额；赠送余额仅在为正时单独显示。显示沿用与 DSH 账户设置相同的两位小数规则（截断而非四舍五入，
低于 1 美分的金额显示为 `<…`）。余额是账户对账单，不会从成本估算中扣除。停靠区读数和面板区块共用
一个非持久化存储，因此同一响应会提供给两个界面。

## 局限

- **标价估算，而非账单。** 免费额度、折扣、税费、发票取整以及第三方端点提供的不同价格均不包含在内。
  显示以美元计算，而非欧元。
- 仅包含模型 Token 成本。单独计费的工具或产品 API（例如 DSH 网页工具的 Search/Fetch API 调用、OCR、
  TTS、ASR）不计入合计。
- 调用的实际计费时间可能与记录的完成时间不同。因此，跨越资费边界的调用属于估算。
- 价目表有意保持静态，不会从网络下载。价格变化时，必须更新 `src/shared/tariff.js`。
- 节假日日历已针对 2026 年和 2027 年核验。对于更晚的年份，工作日规则仍然生效，但在更新
  `src/shared/holiday-calendar.js` 之前会标记为暂定。
- 仅统计已经写入会话日志的用量样本；仍在运行的请求只会在完成后出现。
- 子代理合计需要本地子会话的 DSH 会话摘要。外部子代理（例如 ACP、Codex 或 Claude Code 子代理）没有
  本地 DSH 会话，因此不包含在内。摘要尚未送达客户端的分支会被省略，直到 DSH 提供该摘要。
- 仅当已登录 DeepSeek 账户时才能查看余额。仅使用 API 密钥的配置在此处看不到账户余额。在高强度使用
  期间，余额刷新会合并到 15 秒的间隔，因此可能短暂落后于实际值；点击**刷新**会强制发起新请求。
- 仅当会话面板可见时，聊天视图才会显示完整明细。其他视图保留停靠区读数。
- 历史扫描依赖 `sessionQuery`，并从磁盘读取 DSH 会话日志。DSH 从未记录过的会话，以及服务无法列出
  或读取其日志的会话，均不包含在内；覆盖情况卡片会报告失败的会话。历史记录较多时，扫描可能需要一段
  时间，在扫描完成前合计并不完整。后续启动时会通过文件签名跳过未变化的日志，但除这些签名之外没有
  可恢复的检查点。
- **本地历史记录，而非平台对账单。** 账本只包含记录在本地 DSH 会话日志中、且可通过历史扫描读取的
  用量。它不会从 DeepSeek 下载，因此其合计和预算进度可能与 DeepSeek 平台的余额或账单不同。没有自动
  保留上限或清理机制；账本文件会随已记录的历史增长。
- 预算仅属于此宿主/配置文件，不会同步，也不会发送通知或阻止请求。它们只衡量已计价的标价成本；
  未计价调用单独计数，不会减少剩余预算。预算周期遵循发起请求的浏览器的本地日历，“全部时间”预算
  覆盖整个已记录账本。
- CSV 导出、HTML 报告和账本都包含会话标题与工作区路径。生成的报告不会被自动删除。请将 `reports/`
  和下载的 CSV 文件视为本地用量数据，并在不再需要时删除。
- 仅在 DSH 工具注册表可用时才会注册报告工具。HTML 报告是静态的自包含文件；历史扫描完成后不会自行
  刷新。
- 仪表盘和会话面板已在深色桌面布局中进行视觉验证；浅色主题已依据宿主颜色 Token 的对比度进行检查。
  浅色主题以及窄屏/触摸视口布局尚未经过完整的视觉验证。

## 隐私与安全

插件不使用直接的浏览器网络原语（`fetch`、`XMLHttpRequest`、`WebSocket`），不使用 `eval`，没有 HTML
注入点，也不使用浏览器存储。浏览器模块仅从 DSH 模块表加载 `react` 和 `react/jsx-runtime`（不再使用
`react-dom` 的 portal）。所有可见文本都经过 DSH 本地化；界面只使用宿主的别名颜色 Token。

对于余额，插件通过 `ctx.remote.account.getBalance(...)` 调用官方 DSH Remote 的 `account/getBalance`。
请求经由本地 DSH 宿主发出，由宿主附加账户授权并强制执行访问权限。插件本身不读取任何凭据，只会看到
响应中规范化后的钱包数据。DSH 所需的客户端元数据（`version`、`locale`、`timezoneOffsetSeconds`）通过
现有的 `accountUi` 服务生成。请求会在视图加载时、面板区块打开时、手动刷新时发出，也会在新用量事件
后合并触发；其中不包含提示词内容。

插件自己的会话投影 `deepseekPulse` 只包含模型名称、最后路由的提供商标识、Token 数量、调用计数器和
计算出的纳美元金额。不存储任何提示词内容。

持久化账本只存储[持久化用量账本](#persistent-usage-ledger)中描述的调用元数据：会话 ID、标题、工作区
（`cwd`）、来源、父会话 ID、时间戳、提供商、模型、Token 数量和位置编号。它不存储提示词文本、响应、
附件、工具输入或输出，也不存储凭据。历史扫描通过宿主的 `sessionQuery` 服务读取 DSH 会话日志，只折叠
用量/资费事件和会话元数据；转录内容不会复制到账本中。仪表盘和报告工具运行在宿主上，并通过带命名
空间的 `deepseekPulse` Remote 服务（`deepseekPulseUsage`）通信；请求会经过校验，未知字段会被拒绝。
预算存储在本地，包含名称、限额、周期和时间戳。

CSV 导出、HTML 报告和账本包含会话标题与工作区路径，并写入本地磁盘（浏览器的下载文件夹或
`$DSH_HOME/deepseek-pulse/reports/`）。插件不实施任何遥测或上传。生成的报告不会被自动删除。可以在
DSH 停止时删除数据目录，以重置本地历史、预算和生成的报告；之后历史扫描会根据仍然存在的 DSH 会话
日志重建用量。

HTML 报告会转义所有动态文本，并通过 `default-src 'none'; style-src 'unsafe-inline'; img-src data:` 限制
内容。CSV 导出会防范电子表格公式注入，文件写入采用原子写入并重命名的路径。账本和预算的读取会校验
输入，并报告损坏的记录，而不是静默信任它们。

## 仓库结构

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

随包提供的 `client.js` 是生成的产物；请编辑 `src/` 下的源代码并重新构建。

## 开发与更新

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
```

`--ignore-scripts` 已足够，因为特定平台的 esbuild 二进制文件作为可选依赖提供，不需要安装脚本。
`pnpm run check` 会校验 JavaScript 语法、清单和本地化，并运行全部 121 个测试。本地化测试会检查全部
八种语言中的每个仪表盘和报告键，包括插件元数据。更改 `src/client/` 下的内容后，请重新构建并提交
`client.js`。

<a id="installation-in-deepseek-harness"></a>

## 在 DeepSeek Harness 中安装

前提是在带有标准 UI 包的网页或桌面配置中使用 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
`^0.4.0-rc.1`（已使用 `0.4.0-rc.1` 测试）。清单会注入 `@deepseek-ai/dsh-api-remotes` 和
`@deepseek-ai/dsh-client-ui-sidebar-right`，用于仪表盘 Remote 和侧边栏标签页。该插件通过常规插件管理
以支持 npm 的插件包形式安装；预构建的 `client.js` 已在仓库中，因此目标系统上无需构建步骤。

### 直接通过插件从 GitHub 安装

1. 在 DeepSeek Harness 中打开 **插件 → 添加插件**。
2. 输入仓库地址 `https://github.com/visiongaiatechnology/deepseek-pulse`（或
   `github:visiongaiatechnology/deepseek-pulse`）。
3. 安装插件并启用插件包。如果宿主请求重启，请重启 DeepSeek Harness 一次。

对于 GitHub 方式，请注意：

- 仓库必须为**公开**仓库；否则 pnpm 无法在没有凭据的情况下克隆它。
- 插件包必须位于**仓库根目录**（`package.json`、`cordis.patch.yml`、`index.js`、`client.js`）。
- 每次更改源代码后，都必须重新构建并提交 `client.js`。
- 为实现可复现的版本，建议发布附带压缩包的 GitHub Release：工作流
  `.github/workflows/release.yml` 会在 `vX.Y.Z` 标签上运行（也可以针对现有标签手动触发），并将压缩包
  及其 SHA-256 校验和附加到 Release。

或者，也可以从 GitHub Release 下载压缩包。代理/插件管理器方式接受 `action: install_bundle`，并将
`target` 设为压缩包的绝对路径或仓库 URL。**添加插件**对话框接受包名、GitHub 仓库地址或本地目录路径。

### 自行构建与打包

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm run check
pnpm pack --out dist/deepseek-pulse-0.5.0.tgz
```

压缩包包含 `index.js`、预构建的 `client.js`、`src/`、全部八种语言的元数据本地化文件、图标、补丁、README
（英文版，附德文、俄文和中文译本）、许可证和 `package.json`，但不包含测试、开发说明、QA 图像或开发
工具。运行时不需要任何 npm 依赖。

### 发布说明

- 清单当前命名为 `@local/deepseek-pulse`（版本 0.5.0），不打算以此作用域公开发布到 npm。若要发布到
  注册表/市场，请将包重命名为你自己的公开作用域，并移除 `private`。
- 许可证为 **Apache License 2.0**；完整文本见 [`LICENSE`](LICENSE)。源代码和文档均为本项目的原创作品。
  `assets/` 中的徽标和标志是 DeepSeek Pulse 项目的官方美术作品，由项目所有者（VisionGaiaTechnology）
  提供，并与项目在同一许可下发布；来源和第三方内容详见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
- 这是一个独立的社区插件，与 DeepSeek 无关联，也未获得 DeepSeek 认可。DeepSeek 名称仅用于描述所支持
  的 API。DeepSeek Pulse 徽标仅用于标识本项目；不主张已进行商标检索或已获得 DeepSeek 的认可。

## GitHub 与发布

源代码和发布版本：<https://github.com/visiongaiatechnology/deepseek-pulse>。`.github/workflows/ci.yml`
中的 CI 会在 Linux 和 Windows 上构建客户端，并检查测试、清单和本地化。发布工作流
`.github/workflows/release.yml` 会在 `vX.Y.Z` 标签上运行（或针对现有标签手动触发），并将压缩包和
SHA-256 校验和发布为 GitHub Release。

0.5.0 版本新增持久化用量账本、右侧边栏仪表盘、预算、CSV 导出和可渲染报告工具。其发布产物为
`deepseek-pulse-0.5.0.tgz` 和 `SHA256SUMS.txt`。

发布版本的步骤如下：

1. 检查 `CHANGELOG.md`、`package.json` 和标签名称是否使用相同版本。
2. 运行 `git push origin main` 和 `git tag -a v0.5.0 -m "DeepSeek Pulse 0.5.0"`，然后运行
   `git push origin v0.5.0`。
3. 在 GitHub 上检查 CI 和 Release 的运行情况。

## VisionGaiaTechnology 的其他产品

DeepSeek Pulse 由 [VisionGaiaTechnology](https://visiongaiatechnology.de) 制作。探索我们的其他产品：

### 跨平台的 GeDefense 主权架构

| 平台 | 重点 | 仓库 |
|---|---|---|
| **GeDefense Linux**  | 内核 eBPF/XDP、L7 WAF、主机 XDR、`AP-0`–`AP-9` 反间谍软件 | [`visiongaiatechnology/gedefense`](https://github.com/visiongaiatechnology/gedefense) |
| **GeDefense Windows** | 本地主权 Defender/ASR/WFP/App Control、MHX EDR 与证据 | [`visiongaiatechnology/gedefensewin`](https://github.com/visiongaiatechnology/gedefensewin) |
| **GeDefense Android** | 本地 VPN 强制执行、XDR/EDR 关联与加密证据 | [`visiongaiatechnology/gedefenseandroid`](https://github.com/visiongaiatechnology/gedefenseandroid) |
| **GeDefense Android TV** | TV/Google TV 回环 VPN、流量地图与 Kinetic-Lite 遏制 | [`visiongaiatechnology/gedefense_androidtv`](https://github.com/visiongaiatechnology/gedefense_androidtv) |
| **GeDefense WordPress** | AGPL-3.0 WP 安全套件（ZEUS WAF、AEGIS、TRINITY XDR、HADES） | [`visiongaiatechnology/gedefensewp`](https://github.com/visiongaiatechnology/gedefensewp) |

## 许可证

DeepSeek Pulse 按 **Apache License 2.0** 授权。完整许可证文本见 [`LICENSE`](LICENSE)。
