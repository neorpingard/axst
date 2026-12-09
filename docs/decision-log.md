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

