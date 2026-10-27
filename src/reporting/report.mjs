#!/usr/bin/env node
/**
 * Reporting layer: deterministic Markdown and JSON reports for canonical
 * documents, risk/status breakdowns, and legacy filename traceability.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { summarizeDocuments } from '../metadata/documents.mjs';

/** Write a text report only when its content changes. */
export function writeReport(root, relPath, content) {
  const filePath = resolve(root, relPath);
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  if (existsSync(filePath) && readFileSync(filePath, 'utf8') === content) return false;
  writeFileSync(filePath, content, 'utf8');
  return true;
}

/** Detect mapping entries whose archived source file is no longer present. */
export function findMissingMappings(idMap, documents) {
  const present = new Set(documents.map((doc) => doc.legacyFilename));
  return Object.keys(idMap.mapping)
    .filter((filename) => !present.has(filename))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/** Render the canonical document catalog as a Markdown report. */
export function renderDocumentReport(documents, idMap, policy, options = {}) {
  const summary = summarizeDocuments(documents);
  const missing = findMissingMappings(idMap, documents);
  const generatedAt = options.generatedAt ?? idMap.generatedAt;
  const riskEntries = Object.entries(summary.byRiskLevel).sort((a, b) => a[0].localeCompare(b[0]));
  const statusEntries = Object.entries(summary.byReviewStatus).sort((a, b) => a[0].localeCompare(b[0]));
  const lines = [
    '# 规范文档目录与历史引用映射',
    '',
    `> 生成日期：${generatedAt} · 由 \`src/cli.mjs\` 生成 · 规则来源：\`${policy.sources.archiveDir}\` / \`config/schema.json\``,
    '',
    '## 概览',
    '',
    '| 指标 | 数值 |',
    '| --- | ---: |',
    `| 规范文档总数 | ${summary.total} |`,
    `| ID 映射表条目数 | ${Object.keys(idMap.mapping).length} |`,
    `| 映射缺失文件数 | ${missing.length} |`,
    `| 归档内容总字节 | ${summary.bytes} |`,
    `| 来源发布方数量 | ${summary.publishers} |`,
    '',
    '## 风险等级分布',
    '',
    '| 风险等级 | 文档数 |',
    '| --- | ---: |',
    ...riskEntries.map(([level, count]) => `| ${level} | ${count} |`),
    '',
    '## 审核状态分布',
    '',
    '| 审核状态 | 文档数 |',
    '| --- | ---: |',
    ...statusEntries.map(([status, count]) => `| ${status} | ${count} |`),
    '',
    '## 规范 ID 与原始文件名映射',
    '',
    '| 规范 ID | 原始文件名 | 归档路径 | 审核状态 | 风险等级 | SHA-256 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...documents.map(
      (doc) =>
        `| \`${doc.canonicalId}\` | \`${doc.legacyFilename}\` | \`${doc.archivePath}\` | ${doc.reviewStatus} | ${doc.riskLevel} | \`${doc.sha256.slice(0, 16)}…\` |`,
    ),
    '',
    '## 历史引用追踪',
    '',
    '历史报告（如 `docs/content-inventory.md` 与 `config/content-baseline.json`）使用原始文件名；',
    '通过上表可检索对应规范 ID、归档路径与审核状态，格式示例：`axst-legacy-0001` → 原始文件名。',
    '',
  ];
  if (missing.length > 0) {
    lines.push('## 映射表中缺失的归档文件', '', ...missing.map((name) => `- \`${name}\``), '');
  }
  return lines.join('\n');
}

/** Render the machine-readable JSON report payload. */
export function renderJsonReport(documents, idMap, policy, options = {}) {
  const payload = {
    version: 1,
    generatedAt: options.generatedAt ?? idMap.generatedAt,
    schemaFile: 'config/schema.json',
    idMapFile: options.idMapFile ?? 'config/canonical-id-map.json',
    archiveDir: policy.archiveDir,
    summary: summarizeDocuments(documents),
    missingMappings: findMissingMappings(idMap, documents),
    mapping: idMap.mapping,
    documents,
  };
  return JSON.stringify(payload, null, 2) + '\n';
}
