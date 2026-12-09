# 贡献规范（CONTRIBUTING）

本规范适用于向 AXST 仓库提交新增 Markdown 文档、修改审计配置、调整规则或补充测试的所有贡献者。仓库的核心约束是：**归档语料只用于审计隔离，不进入可发布集合**；任何新增内容都必须经过确定性的术语门禁与人工复核。

## 1. 环境与提交前检查

- Node.js 22.x 或更高版本；零外部依赖，不需要安装 npm 包。
- 提交前在仓库根目录执行：

```bash
node --test
node src/cli/audit.mjs --dry-run
node src/cli.mjs --dry-run
node scripts/inventory-content/inventory.mjs --dry-run
```

- 所有配置文件（`config/*.json`）必须为合法 JSON，变更需同步更新对应测试断言与文档。
- 禁止修改 `.git/` 目录，禁止提交生成的 `reports/` 临时产物（如需保留请说明用途）。
- 未知 CLI 参数会被拒绝；请按 [docs/workflows.md](docs/workflows.md) 中的标准命令执行。

