# 决策记录（Decision Log）

本文件按时间顺序记录 AXST 项目在文档模型、审计流水线与历史语料迁移中的关键架构决策，以及对应的兼容策略。决策编号稳定，不随实现重排。

## ADR-001：历史语料只隔离、不删除

- **日期**：2026-11-04
- **状态**：已采纳
- **背景**：`archive/legacy-markdown/` 中的历史 Markdown 包含大量博彩推广、邀请码、导师带赚、收益承诺与渠道引流文案，直接删除会破坏可追溯性与基线校验，留在根目录又会造成误发布风险。
- **决策**：将历史语料统一留在 `archive/legacy-markdown/` 隔离区，并通过 `config/content-sources.json` 的 `riskTerms` / `highRiskTerms` 与 `quarantine` 策略阻止其进入可发布集合；根目录命中词表的新文件自动移入该目录。
- **后果**：所有审计与盘点报告保留原始文件名、字节数与 SHA-256，可随时回溯；代价是隔离目录体积持续存在，且 `--restore` 只能用于受控复核。

## ADR-002：稳定的规范 ID 与原始文件名双向映射

- **日期**：2026-11-04
- **状态**：已采纳
- **背景**：历史报告 `docs/content-inventory.md` 与 `config/content-baseline.json` 以原始文件名作为主键，中文文件名与特殊字符在跨平台引用时易出错。
- **决策**：引入 `axst-legacy-XXXX` / `axst-doc-XXXX` 规范 ID（正则见 `config/schema.json`），由 `src/metadata/id-map.mjs` 维护 `legacyFilename → canonicalId` 映射。加载已有映射时只追加新文件，按 `zh-CN` 排序分配下一个序号，历史映射不允许变更；重跑流水线保证幂等。
- **兼容策略**：保留原始文件名字段和历史报告格式，不重写既有报告；`docs/canonical-documents.md` 提供「历史引用追踪」章节，用于从原始文件名反查规范 ID、归档路径与审核状态。映射表中缺失的归档文件单独列出，不自动删除映射条目。

## ADR-003：分层架构与单一配置源

- **日期**：2026-11-12
- **状态**：已采纳
- **背景**：早期脚本把扫描、风险判定与报告渲染耦合在一起，规则调整需要同时改多处代码，测试难以覆盖边界条件。
- **决策**：拆分为 `src/pipeline/`（scan → parse → dedupe → risk → report）、`src/rules/`、`src/content/`、`src/metadata/`、`src/reporting/` 与 `src/cli/`。所有分类枚举、风险词项、边界限制与审批门禁集中到 `config/schema.json`、`config/content-sources.json` 与 `config/risk-rules.json`，代码仅读取并执行配置。
- **后果**：修改词表或阈值无需改代码；`config/risk-rules.json` 中的规则 ID（`VAL-*`、`RISK-*`）成为配置、错误记录与文档之间的共同引用键。

## ADR-004：单文件错误不中断批次，退出码分层

- **日期**：2026-11-12
- **状态**：已采纳
- **背景**：语料规模达数百份文件，单个文件编码错误或体积超限不应导致整批审计无法产出报告。
- **决策**：`src/pipeline/errors.mjs` 定义结构化错误模型（`stage`、`code`、`filename`、`message`、可选 `cause`）；单文件错误记入 `errors` 数组并继续流水线，批次退出码为 `2`；配置错误或报告写入失败抛出 `AuditError`，退出码为 `1`；无错误为 `0`。
- **兼容策略**：错误 JSON 增加可选 `cause` 字段但不改变既有必填字段；报告按内容比对写入，未变化不触碰磁盘，避免无意义的时间戳抖动。

## ADR-005：高风险规则硬阻断与 medium 人工复核

- **日期**：2026-11-12
- **状态**：已采纳
- **背景**：仅靠「命中风险词」不足以区分渠道推广与正常资讯；需要明确的门禁避免高风险文本被误标为可发布。
- **决策**：`config/risk-rules.json` 的 `approvalGate` 将 `gambling-betting`、`invite-code`、`guaranteed-win`、`mentor-profit`、`recovery` 五类 `high` 级规则设为硬阻断，命中即 `quarantined`；`promotional-channel` 等 `medium` 级规则设为 `pending` 需人工复核；仅无命中方可 `approved`。`rejected` 与 `quarantined` 为永久阻断状态。
- **后果**：高风险营销语料不可能通过自动化进入 `approved` 集合；合规科普如需引用必须脱敏，且不得保留推广词项、域名或邀请码。

