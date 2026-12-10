# AXST — 归档语料审计与规范文档流水线

本项目用于对一个历史 Markdown 语料库（`archive/legacy-markdown/`）执行可复现的扫描、解析、去重、风险分级与报告生成，并维护「规范 ID ↔ 原始文件名」映射与内容准入规则。所有分类结论均来自 `config/` 下的显式配置，不依赖外部服务或第三方依赖。

> **安全说明**：归档目录中的历史语料包含博彩推广、邀请码、导师带赚等高风险营销文本，仅作为审计样本隔离保存，**不得作为可发布内容**。详见「内容准入与封禁规则」。

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `src/cli/audit.mjs` | 统一审计流水线入口（scan → parse → dedupe → risk → report） |
| `src/cli.mjs` | 规范文档 ID 映射与目录生成入口 |
| `src/pipeline/` | 审计各阶段实现、配置加载、错误模型与报告渲染 |
| `src/metadata/`, `src/content/`, `src/rules/`, `src/reporting/` | 分层文档模型、读取、规则与报告层 |
| `scripts/inventory-content/inventory.mjs` | 根目录 Markdown 内容盘点、基线校验与隔离/恢复脚本 |
| `config/pipeline.json` | 审计流水线阶段、目录、报告路径与退出码 |
| `config/content-sources.json` | 内容来源、风险词项、高风险词项与隔离策略 |
| `config/risk-rules.json` | 边界校验规则、风险模式与审批门禁 |
| `config/schema.json` | 规范文档与审计错误的数据结构定义 |
| `config/content-baseline.json` | 内容清单基线（SHA-256） |
| `docs/content-inventory.md` | 内容盘点清单 |
| `docs/canonical-documents.md` | 由 `src/cli.mjs` 生成的规范文档目录（运行后产出） |
| `docs/workflows.md` | 操作流程与命令手册 |
| `docs/decision-log.md` | 架构与迁移决策记录 |
| `CONTRIBUTING.md` | 贡献、审核与归档恢复规范 |

## 安装

- **运行环境**：Node.js 22.x 或更高版本（使用原生 ESM `.mjs`，无需编译）。
- **依赖**：零外部依赖，无需 `npm install`；在仓库根目录即可直接运行。
- **获取源码**：克隆仓库后进入根目录，执行 `node --test` 确认测试通过。

```bash
node --test
```

## 快速开始

所有命令在仓库根目录执行。

### 1. 运行统一审计流水线

```bash
node src/cli/audit.mjs --dry-run                 # 只计算并打印汇总，不写文件
node src/cli/audit.mjs                           # 生成 reports/ 下的三份报告
node src/cli/audit.mjs --stage risk              # 仅校验单个阶段名称
node src/cli/audit.mjs --generated-at 2026-12-12 # 覆盖报告生成日期
```

可选参数：`--root <dir>`（项目根目录）、`--config <file>`（流水线配置，默认 `config/pipeline.json`）、`-h/--help`。未知参数会直接报错退出，不会静默忽略。

### 2. 生成规范文档目录与 ID 映射

```bash
node src/cli.mjs --dry-run
node src/cli.mjs
```

产出 `docs/canonical-documents.md` 与 `config/canonical-documents.json`，并为新发现的归档文件在 `config/canonical-id-map.json` 中追加稳定 ID（格式 `axst-legacy-0001`）。历史映射只读不改；ID 缺失文件会在报告的「映射表中缺失的归档文件」列出。

### 3. 内容盘点与隔离

```bash
node scripts/inventory-content/inventory.mjs --dry-run
node scripts/inventory-content/inventory.mjs
node scripts/inventory-content/inventory.mjs --restore
```

根目录新增 `.md` 文件若命中 `riskTerms` 或 `highRiskTerms`，会被隔离到 `archive/legacy-markdown/`；`--dry-run` 仅预览，不改动文件。恢复流程见 `docs/workflows.md` 与 `CONTRIBUTING.md`。

## 审计输出解读

审计成功后会在 `reports/` 目录生成三份文件（路径由 `config/pipeline.json` 的 `reports` 字段定义）：

| 文件 | 内容 |
| --- | --- |
| `reports/audit-report.json` | 机器可读完整结果：汇总、文档清单、重复组、错误数组、退出码 |
| `reports/audit-report.md` | 人可读报告：汇总表、风险等级分布、审核状态分布、文档清单、重复组、单文件错误 |
| `reports/audit-errors.json` | 单文件错误日志（含 `stage`、`code`、`filename`、`message`、可选 `cause`） |

控制台汇总示例：

```text
[audit] scanned=200 unique=200 exactDuplicates=0 nearDuplicates=0 errors=0 exitCode=0
```

字段含义：

- `scanned`：扫描到的 Markdown 文件数。
- `parsed` / `unique`：成功解析的记录数 / 去重后进入风险分级的文档数。
- `exactDuplicates`：按 SHA-256 判定的完全重复数；`nearDuplicates`：按规范化标题判定的近似重复数。保留策略为 `first-deterministic`。
- `errors`：单文件错误总数；逐条错误同时打印到 stderr 并写入 `reports/audit-errors.json`。
- `byRiskLevel`：`none` / `low` / `medium` / `high` 分布；`byReviewStatus`：`quarantined` / `pending` / `approved` / `rejected` 分布；`bySourceKind`：`legacy-archive` / `root-corpus` 分布。
- `bytes`：唯一文档内容总字节数。
- `exitCode`：见下表。

### 退出码

| 退出码 | 含义 |
| ---: | --- |
| `0` | 成功，无单文件错误 |
| `2` | 批次完成，但存在一个或多个单文件错误（详见 `reports/audit-errors.json`） |
| `1` | 配置错误或运行时致命错误（如报告目录不可写） |

错误对象遵循 `config/schema.json` 中的 `auditError` 定义；`stage` 取值 `scan`、`parse`、`dedupe`、`risk`、`report`，`code` 使用 `src/pipeline/errors.mjs` 中定义的枚举值。

## 内容准入与封禁规则

内容准入由三份配置协同控制：

1. `config/content-sources.json`
   - `riskTerms`：命中即视为历史营销语料，禁止留在根目录并移入 `archive/legacy-markdown/` 隔离。
   - `highRiskTerms`：高风险词项子集，同时用于隔离判定。
   - `quarantine.policy`：任何根目录 Markdown 命中上述词表即隔离，不作为可发布内容。
2. `config/risk-rules.json`
   - `boundaryRules`：编码（UTF-8、无 NUL/非法控制字符）、文件大小（1 B–2 MiB）、标题长度（1–160 码点）、front matter、schema、路径穿越、重复 ID 校验。
   - `riskPatterns`：六类风险模式，其中 `gambling-betting`、`invite-code`、`guaranteed-win`、`mentor-profit`、`recovery` 为 `high`，`promotional-channel` 为 `medium`。
   - `approvalGate`：命中任一 `high` 级规则的文档必须隔离（`quarantined`），禁止进入 `approved`；`medium` 级需人工复核（`pending`）；无命中方可 `approved`；`quarantined` / `rejected` 状态永久阻断发布。
3. `config/schema.json`：定义 `reviewStatuses`、`riskLevels` 与文档字段约束。

### 高风险术语拒绝清单（摘要）

以下词项命中任意一项即拒绝准入并隔离（完整列表见 `config/content-sources.json` 的 `highRiskTerms`、`config/risk-rules.json` 的 `riskPatterns`）：

| 类别 | 典型拒绝词项 |
| --- | --- |
| 邀请码与引流域名 | `邀请码`、`点击注册`、`点击开户`、`hf336`、`95hf`、`96hf` |
| 收益承诺与回本 | `必中`、`包赚`、`包赔`、`回血`、`首存`、`返佣` |
| 导师带赚组织化 | `带赚`、`导师计划`、`金牌导师`、`导师回血` |
| 博彩与投注玩法 | `博彩`、`投注`、`赌博`、`购彩`、`赔率`、`倍投`、`大小单双`、`快3`、`快三`、`分分彩`、`极速赛车` |
| 社群与渠道推广 | `计划群`、`聊天室`、`微信群`、`qq群`、`代理` |

新增 Markdown 的审核流程、豁免条件与归档恢复步骤见 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [docs/workflows.md](docs/workflows.md)。

## 测试与校验

```bash
node --test                                     # 运行全部单元测试
node --test src/cli.test.mjs                    # 运行指定测试文件
node src/cli/audit.mjs --dry-run                # 不落盘校验审计流水线
node src/cli.mjs --dry-run                      # 不落盘校验规范 ID 映射
```

## 变更记录

版本变更、破坏性变更与兼容策略见 [CHANGELOG.md](CHANGELOG.md)；设计取舍见 [docs/decision-log.md](docs/decision-log.md)。
