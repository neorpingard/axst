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

