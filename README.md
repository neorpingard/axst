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

