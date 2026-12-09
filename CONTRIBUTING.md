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

## 3. 高风险术语拒绝清单

命中以下任一术语即拒绝准入并触发隔离；清单以配置文件为准，此处为核心摘要：

| 类别（`riskPatterns.id`） | 拒绝词项示例 |
| --- | --- |
| `RISK-GAMBLING-BET` | 博彩、投注、赌博、买彩票、购彩、赔率、倍投、大小单双、大小双单、快3、快三、分分彩、极速赛车、极速快3、幸运快3、彩票大厅 |
| `RISK-INVITE-CODE` | 邀请码、推荐码、注册码、开户链接、点击注册、点击开户、网址复制浏览器打开、hf336、95hf、96hf |
| `RISK-GUARANTEED-WIN` | 必中、包赚、包赔、稳赚、稳赢、精准100%、胜率98%、两期必中、2期必中、不会输、100% |
| `RISK-MENTOR-PROFIT` | 导师带赚、带赚、导师计划、金牌导师、一对一导师、老师带、带人回血、助赢计划 |
| `RISK-RECOVERY` | 回血、回本计划、上岸、翻盘、翻身、新人包赔、轻松上岸、返利、返佣、首存 |
| `RISK-PROMOTIONAL-CHANNEL`（medium） | 计划群、聊天室、微信群、qq群、代理、首存即送、存款3送、信誉平台 |

**不可豁免**：`high` 级类别（`gambling-betting`、`invite-code`、`guaranteed-win`、`mentor-profit`、`recovery`）没有发布豁免通道。即使是合规科普、风控研究或反诈引用，也必须只保留在 `archive/legacy-markdown/` 隔离区，并以脱敏方式在文档中描述，不得原文携带推广词项、域名或邀请码。

`medium` 级命中须由维护者逐条确认：移除社群导流、代理招募与存款优惠信息后方可复核通过；保留纯资讯内容时也不得包含任何高风险词项。

## 4. 归档隔离与恢复流程

隔离由 `scripts/inventory-content/inventory.mjs` 执行：扫描根目录 `*.md`（排除 `README.md`、`CHANGELOG.md`、`docs/**`、`archive/**` 等），命中 `riskTerms` 或 `highRiskTerms` 的文件通过 `renameSync` 移入 `archive/legacy-markdown/`，并更新 `docs/content-inventory.md` 与 `config/content-baseline.json`（按 SHA-256 记录基线）。若目标路径已存在同名文件，脚本会报错并中止，避免覆盖历史证据。

### 隔离步骤

```bash
node scripts/inventory-content/inventory.mjs --dry-run   # 预览将被隔离的文件
node scripts/inventory-content/inventory.mjs             # 执行隔离并刷新基线与清单
node src/cli.mjs --dry-run                               # 校验规范 ID 映射稳定
```

### 恢复步骤（仅用于误隔离或审计复核）

`--restore` 会将 `archive/legacy-markdown/` 中**所有** `.md` 文件按 `zh-CN` 排序移回仓库根目录；若根目录已存在同名文件，则报错中止（不会覆盖）。因此必须先确认目标无冲突：

1. 预演恢复，核对文件数量与命名：

```bash
node scripts/inventory-content/inventory.mjs --restore --dry-run
```

2. 在隔离副本或临时 `--root <dir>` 中验证，避免对整库执行全量恢复：

```bash
node scripts/inventory-content/inventory.mjs --restore --root <staging-dir>
```

3. 确认无误后对目标根目录执行恢复，并立即重新隔离经审批的合规文件：

```bash
node scripts/inventory-content/inventory.mjs --restore
node scripts/inventory-content/inventory.mjs --dry-run
```

4. 若仅需恢复单个文件，优先使用手工复制并仅针对该文件复核，随后刷新 `docs/content-inventory.md` 与 `config/content-baseline.json`，再执行 `node src/cli/audit.mjs` 与 `node src/cli.mjs` 确认规则与映射一致。

> **注意**：恢复高危营销语料到根目录会立即违反准入规则；恢复只应服务于审计复核或迁移验证，复核完成后必须重新隔离，且不得将恢复后的文件提交到可发布路径。

## 5. 代码与规则变更要求

- 分层保持清晰：`src/pipeline/` 仅负责审计阶段，`src/rules/` 负责规则与 schema 校验，`src/metadata/` 负责规范 ID 与文档索引，`src/reporting/` 负责报告渲染。
- 新增边界校验或风险规则时，须同步更新 `config/risk-rules.json`（或 `config/content-sources.json`）、对应单元测试与 `README.md` / `docs/workflows.md` 的 usage 说明。
- 破坏性变更（规则收紧、退出码变化、报告字段改名）必须在 `CHANGELOG.md` 中记录，并在 `docs/decision-log.md` 补充决策背景与迁移路径。

## 6. 文档更新清单

提交涉及流程或规则变更时，请按影响范围更新：

| 变更类型 | 需同步更新 |
| --- | --- |
| 新增 CLI 参数或报告字段 | `README.md`、`docs/workflows.md`、相关测试 |
| 风险词项 / 审批门禁调整 | `CONTRIBUTING.md`、`README.md`、`config/risk-rules.json`、相关测试 |
| 隔离或恢复流程变更 | `docs/workflows.md`、`CONTRIBUTING.md` |
| 架构或迁移策略调整 | `docs/decision-log.md`、`CHANGELOG.md` |
