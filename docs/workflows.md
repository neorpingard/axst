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

