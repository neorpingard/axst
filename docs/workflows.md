# 工作流与命令手册

本文记录 AXST 仓库日常审计、内容准入、隔离恢复与规范 ID 维护的标准操作流程。命令均在仓库根目录执行；所有脚本零外部依赖，要求 Node.js 22.x+。

## 1. 流水线总览

```text
scan -> parse -> dedupe -> risk -> report
```

- 配置：`config/pipeline.json`（阶段、扫描目录、报告路径、退出码）
- 规则：`config/risk-rules.json`（边界校验、风险模式、审批门禁）
- Schema：`config/schema.json`（文档、ID 映射、审计错误结构）
- 内容词表：`config/content-sources.json`（风险词项、隔离策略）

单文件错误会被结构化为审计错误记录，批次继续执行；退出码汇总为 `2`。配置错误或报告写入失败属于致命错误，退出码 `1`。

## 2. 统一审计

```bash
node src/cli/audit.mjs --dry-run
node src/cli/audit.mjs
node src/cli/audit.mjs --stage risk
node src/cli/audit.mjs --config config/pipeline.json --generated-at 2026-12-12 --root .
```

支持参数：

| 参数 | 说明 |
| --- | --- |
| `--dry-run` | 执行全部只读阶段并打印汇总，不写 `reports/` |
| `--root <dir>` | 指定项目根目录 |
| `--config <file>` | 指定流水线配置（相对 root） |
| `--generated-at <date>` | 覆盖报告生成日期 |
| `--stage <name>` | 仅校验阶段名是否合法（`scan`/`parse`/`dedupe`/`risk`/`report`） |
| `-h`, `--help` | 显示帮助 |

输出文件：

- `reports/audit-report.json`：完整结构化结果（含 `summary`、`documents`、`duplicates`、`errors`、`exitCode`）
- `reports/audit-report.md`：汇总、风险与审核状态分布、文档清单、重复组、单文件错误
- `reports/audit-errors.json`：`{ version, generatedAt, count, errors }`

所有报告按内容比对写入，内容未变化则跳过写盘，保证重复运行幂等。

## 3. 规范文档目录与 ID 映射

```text
rules (config/schema.json, config/content-sources.json)
  -> content (archive/legacy-markdown/*.md)
  -> metadata (canonicalId ↔ legacyFilename)
  -> reporting (docs/canonical-documents.md, config/canonical-documents.json)
```

```bash
node src/cli.mjs --dry-run
node src/cli.mjs
```

- 历史 ID 映射加载自 `config/canonical-id-map.json`；新文件按 `zh-CN` 排序依次追加 `axst-legacy-XXXX`，不改动已有映射。
- 映射缺失文件（映射表中有 ID 但归档中不存在）会在报告末节单独列出，供历史引用追踪。
- 风险等级与审核状态由 `src/rules/policy.mjs` 的 `classifyRisk` / `deriveReviewStatus` 推导：`high → quarantined`、`medium/low → pending`、`none → approved`。

## 4. 内容盘点、隔离与恢复

```bash
node scripts/inventory-content/inventory.mjs --dry-run
node scripts/inventory-content/inventory.mjs
node scripts/inventory-content/inventory.mjs --restore --dry-run
node scripts/inventory-content/inventory.mjs --restore
```

- 盘点范围由 `config/content-sources.json` 的 `contentGlobs` 与 `exclude` 决定；默认扫描根目录 `*.md`，排除 `README.md`、`CHANGELOG.md`、`docs/**`、`archive/**`、`node_modules/**`、`.git/**`。
- 对每份文件计算 SHA-256、字节数，并按 `riskTerms` / `highRiskTerms` 打标、检测完全相同哈希与归一化标题重复。
- 当 `quarantine.enabled` 为 `true` 时命中任一风险词的文件被 `renameSync` 至 `archive/legacy-markdown/`；同名冲突会报错中止。
- 盘点成功后刷新 `docs/content-inventory.md` 与 `config/content-baseline.json`。
- `--restore` 将归档目录全部 `.md` 文件移回根目录；同名冲突同样报错中止。详细审批与恢复步骤见 [CONTRIBUTING.md](../CONTRIBUTING.md)。

## 5. 新增 Markdown 准入流程

1. 编写前对照高风险术语拒绝清单（见 `CONTRIBUTING.md` 与 `config/content-sources.json`）。
2. 执行 `node scripts/inventory-content/inventory.mjs --dry-run` 确认不会被隔离。
3. 执行 `node src/cli/audit.mjs --dry-run` 确认 `errors=0`、`exitCode=0`。
4. 由维护者复核风险等级与审核状态；`quarantined`/`rejected` 禁止发布，`pending` 需人工结论。
5. 提交变更时同步更新文档与单元测试，详见 `CONTRIBUTING.md`。

## 6. 退出码与故障排查

| 退出码 | 场景 | 处理 |
| ---: | --- | --- |
| `0` | 无单文件错误 | 正常 |
| `2` | 存在单文件错误 | 查 `reports/audit-errors.json` 或 stderr 中的 `[stage] CODE filename: message` |
| `1` | 配置错误、路径穿越或报告写入失败 | 检查 `config/*.json`、根目录权限与 `--root` |

常见错误码定义于 `src/pipeline/errors.mjs`：`INVALID_CONFIG`、`SCAN_FAILED`、`READ_FAILED`、`INVALID_UTF8`、`FILE_TOO_LARGE`、`PARSE_FAILED`、`DEDUPE_FAILED`、`RISK_FAILED`、`REPORT_FAILED`。对应的规则 ID（`VAL-*`、`RISK-*`）见 `config/risk-rules.json`。

## 7. 单元测试

```bash
node --test
node --test src/cli.test.mjs scripts/inventory-content/inventory.test.mjs
```

测试覆盖 CLI 参数解析、规范化与排序、风险分级与审批门禁、报告渲染、ID 映射幂等性、盘点隔离与恢复等核心路径。
