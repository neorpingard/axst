# 变更日志（CHANGELOG）

本文件记录 AXST 项目的版本变更、破坏性变更与兼容策略。版本号遵循语义化版本（MAJOR.MINOR.PATCH），日期采用 `YYYY-MM-DD`。当前阶段日期：2026-12-12。

## [1.0.0] - 2026-12-12 — 文档体系与贡献规范完善

本版本固化内容准入与审核治理，补齐使用文档与决策记录，并明确历史语料隔离策略带来的破坏性变更。

### 新增

- `README.md`：完整使用指南，包含安装与运行环境、快速开始（审计流水线、规范 ID 目录、内容盘点）、审计输出解读（三份报告字段、汇总指标与退出码）、内容准入与高风险术语摘要、测试命令。
- `CONTRIBUTING.md`：新增 Markdown 五步审核流程、高风险术语拒绝清单（按 `riskPatterns` 分类，含不可豁免说明）、归档隔离与恢复流程、代码与文档更新要求。
- `docs/workflows.md`：标准命令手册，覆盖 `scan → parse → dedupe → risk → report` 流水线、规范 ID 映射、盘点隔离与恢复、退出码与故障排查。
- `docs/decision-log.md`：ADR-001 至 ADR-007 决策记录，说明历史语料隔离、规范 ID 映射、分层架构、错误模型、审批门禁、双 CLI 入口与文档治理的背景和迁移路径。
- 本 `CHANGELOG.md`：集中记录破坏性变更与兼容策略。

### 破坏性变更（BREAKING）

1. **历史营销语料不再属于可发布内容**：`archive/legacy-markdown/` 中的 Markdown 以及根目录命中 `config/content-sources.json` 的 `riskTerms` / `highRiskTerms` 的文件，一律按 `quarantine.policy` 隔离，审核状态为 `quarantined`，**禁止进入 `approved` 集合**。此前依赖这些文件直接作为发布内容的下游流程必须改为引用规范 ID 目录与归档路径。
2. **高风险类别硬阻断**：命中 `config/risk-rules.json` 中 `approvalGate.blockedCategories`（`gambling-betting`、`invite-code`、`guaranteed-win`、`mentor-profit`、`recovery`）任一 `high` 级规则的文档被强制隔离，无豁免通道；`medium` 级为 `pending` 须人工复核；仅无命中方可 `approved`。依赖自动放行包含邀请码、域名或收益承诺文本的流程将不再工作。
3. **退出码语义分层**：`0` 表示无单文件错误，`2` 表示批次完成但存在单文件错误（详见 `reports/audit-errors.json`），`1` 表示配置错误或致命运行时错误。把非零退出码一律视为「流水线崩溃」的调用方需区分 `2` 与 `1`。
4. **边界校验收紧**：UTF-8（无 BOM、无 NUL/非法控制字符）、1 B–2 MiB 文件大小、1–160 码点标题、front matter 合法性与路径穿越检查成为强制门禁；违规文件记录为结构化单文件错误而非被静默跳过。

### 兼容策略（Migration）

- **入口与路径不变**：`node src/cli/audit.mjs`、`node src/cli.mjs`、`node scripts/inventory-content/inventory.mjs` 的调用方式与既有 CLI 参数语义保持不变；`reports/audit-report.json`、`reports/audit-report.md`、`reports/audit-errors.json`、`docs/canonical-documents.md`、`config/canonical-documents.json` 的输出路径不变。
- **历史引用继续有效**：`docs/content-inventory.md` 与 `config/content-baseline.json` 仍以原始文件名为键，`config/canonical-id-map.json` 中的历史 ID 永不改写；`docs/canonical-documents.md` 提供「历史引用追踪」用于从原始文件名反查规范 ID。
- **增量升级**：从旧版本迁移时，先运行 `node scripts/inventory-content/inventory.mjs --dry-run` 预览隔离清单，再运行 `node src/cli/audit.mjs --dry-run` 与 `node src/cli.mjs --dry-run` 验证无破坏性写入；确认后执行正式命令并按 `reports/audit-errors.json` 修复单文件错误。
- **不自动回迁**：本版本不对已隔离语料执行自动恢复；`--restore` 仅用于受控复核，复核后必须重新隔离并刷新盘点基线与清单。详见 `CONTRIBUTING.md`。

## [0.3.0] - 2026-11-12 — 边界校验、风险门禁与结构化错误

- 新增 `config/risk-rules.json`：边界校验规则（`VAL-*`）、六类风险模式（`RISK-*`）与审批门禁（`approvalGate`）。
- 完善 `src/pipeline/errors.mjs` 结构化错误模型及阶段化退出码（`0` / `2` / `1`），单文件失败不中断批次。
- 完善 `src/rules/policy.mjs` 的风险分级与审核状态推导，补充 `config/content-sources.json` 的高风险词项与隔离策略。
- 补充规则、风险与报告相关单元测试。

## [0.2.0] - 2026-11-04 — 规范文档模型与稳定 ID 映射

- 新增 `config/schema.json` 规范文档模型、ID 映射结构与审计错误结构。
- 新增 `src/cli.mjs` 与 `src/metadata/`、`src/reporting/` 分层：生成 `docs/canonical-documents.md` 与 `config/canonical-documents.json`，按 `zh-CN` 排序追加规范 ID，保证历史映射幂等。
- 保留历史报告中的原始文件名，提供规范 ID 与原始文件名双向查询。

## [0.1.0] - 2026-11-04 — 内容盘点与审计流水线基础

- 新增 `scripts/inventory-content/inventory.mjs`：根目录 Markdown 盘点、SHA-256 基线、重复哈希与近似标题检测、命中风险词文件隔离，以及 `--restore` 恢复与 `--dry-run` 预演。
- 新增 `src/cli/audit.mjs` 与 `src/pipeline/` 五阶段流水线（scan → parse → dedupe → risk → report），产出 `reports/` 下三份审计文件。
- 新增 `config/pipeline.json` 与 `config/content-sources.json`。
