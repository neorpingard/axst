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

## 2. 新增 Markdown 的审核流程

新增根目录 `.md` 文件必须遵循以下五步门禁：

1. **预检术语**：对照 `config/content-sources.json` 中的 `riskTerms` 与 `highRiskTerms`，以及 `config/risk-rules.json` 中的 `riskPatterns`，确认标题与正文均未命中高风险术语。命中即视为历史营销语料，不得作为新增文档提交。
2. **边界校验**：文件须为 UTF-8（无 BOM）、无 NUL 或非法控制字符，大小在 1 B–2 MiB 之间；标题长度 1–160 个 Unicode 码点；若使用 YAML front matter，必须以 `---` 成对包裹、键名合法不重复、值限于标量且不超过 65536 字节。详见 `config/risk-rules.json` 的 `boundaryRules`。
3. **隔离预演**：运行 `node scripts/inventory-content/inventory.mjs --dry-run`。若脚本报告该文件命中词表并会被隔离，应先修订内容或撤回归档，不要绕过隔离直接提交。
4. **审计与去重**：运行 `node src/cli/audit.mjs --dry-run`，确认 `errors=0`、`exitCode=0`，且无完全重复（SHA-256）或标题近似重复。`exitCode=2` 表示存在单文件错误，需逐条修复 `reports/audit-errors.json`（或 stdErr 输出）中的问题。
5. **人工复核与状态确认**：
   - 命中任一 `high` 级风险规则 → 状态 `quarantined`，禁止进入 `approved`。
   - 命中 `medium` 级风险规则（如 `promotional-channel`）→ 状态 `pending`，需人工复核并留下书面结论后方可变更状态。
   - 无命中且通过全部边界校验 → 状态 `approved`。
   - `rejected` 与 `quarantined` 为永久阻断状态，不得发布。

合规文档建议放在 `docs/` 下（在 `content-sources.json` 的 `exclude` 中）；`README.md`、`CHANGELOG.md`、`CONTRIBUTING.md` 同样被排除在内容语料之外。若确需在仓库根目录新增可发布 Markdown，必须在 PR 中说明排除理由并获得维护者批准。

