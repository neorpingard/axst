#!/usr/bin/env node
/**
 * Stage 5 (report): render structured JSON and human-readable Markdown audit
 * reports plus a dedicated error log, and write them only when changed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { summarizeDocuments } from '../metadata/documents.mjs';
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Write a text artifact only when its content differs from disk. */
export function writeIfChanged(root, relPath, content) {
  const filePath = resolve(root, relPath);
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  if (existsSync(filePath) && readFileSync(filePath, 'utf8') === content) return false;
  writeFileSync(filePath, content, 'utf8');
  return true;
}

/** Aggregate counts by a document field in deterministic key order. */
function countBy(documents, field) {
  const counts = {};
  for (const doc of documents) counts[doc[field]] = (counts[doc[field]] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

/** Build the complete machine-readable audit payload. */
export function buildAuditPayload(context, result) {
  const { config, generatedAt } = context;
  const { documents, uniqueRecords, dedupe, errors, scanned, exitCode } = result;
  const summary = {
    scanned: scanned.length,
    parsed: uniqueRecords.length,
    unique: documents.length,
    exactDuplicates: dedupe.exactDuplicates.length,
    nearDuplicates: dedupe.nearDuplicates.length,
    errors: errors.length,
    exitCode,
    bytes: documents.reduce((sum, doc) => sum + doc.bytes, 0),
    byRiskLevel: countBy(documents, 'riskLevel'),
    byReviewStatus: countBy(documents, 'reviewStatus'),
    bySourceKind: countBy(documents, 'sourceKind'),
  };
  return {
    version: config.version,
    generatedAt,
    stages: config.stages,
    archiveDir: config.sources.archiveDir,
    summary,
    documents,
    duplicates: dedupe.groups,
    exactDuplicates: dedupe.exactDuplicates,
    nearDuplicates: dedupe.nearDuplicates,
    errors,
    exitCode,
  };
}

/** Render the JSON audit report. */
export function renderAuditJson(payload) {
  return JSON.stringify(payload, null, 2) + '\n';
}

/** Render the structured error log as JSON. */
export function renderAuditErrorsJson(errors, generatedAt) {
  return JSON.stringify({ version: 1, generatedAt, count: errors.length, errors }, null, 2) + '\n';
}

/** Render the Markdown audit report. */
export function renderAuditMarkdown(payload) {
  const { summary, generatedAt, stages, archiveDir, documents, duplicates, errors } = payload;
  const lines = [
    '# 统一审计流水线报告',
    '',
    `> 生成日期：${generatedAt} · 阶段：${stages.join(' → ')} · 归档目录：\`${archiveDir}\``,
    '',
    '## 汇总',
    '',
    '| 指标 | 数值 |',
    '| --- | ---: |',
    `| 扫描文件数 | ${summary.scanned} |`,
    `| 解析成功数 | ${summary.parsed} |`,
    `| 去重后唯一文档数 | ${summary.unique} |`,
    `| 完全重复数（SHA-256） | ${summary.exactDuplicates} |`,
    `| 标题近似重复数 | ${summary.nearDuplicates} |`,
    `| 单文件错误数 | ${summary.errors} |`,
    `| 内容总字节 | ${summary.bytes} |`,
    `| 汇总退出码 | ${summary.exitCode} |`,
    '',
    '## 风险等级分布',
    '',
    '| 风险等级 | 文档数 |',
    '| --- | ---: |',
    ...Object.entries(summary.byRiskLevel).map(([level, count]) => `| ${level} | ${count} |`),
    '',
    '## 审核状态分布',
    '',
    '| 审核状态 | 文档数 |',
    '| --- | ---: |',
    ...Object.entries(summary.byReviewStatus).map(([status, count]) => `| ${status} | ${count} |`),
    '',
    '## 文档清单',
    '',
    '| 相对路径 | 来源类型 | 风险等级 | 审核状态 | SHA-256（前 16 位） |',
    '| --- | --- | --- | --- | --- |',
    ...documents.map(
      (doc) =>
        `| \`${doc.archivePath}\` | ${doc.sourceKind} | ${doc.riskLevel} | ${doc.reviewStatus} | \`${doc.sha256.slice(0, 16)}…\` |`,
    ),
    '',
    '## 重复组',
    '',
  ];
  if (duplicates.length === 0) {
    lines.push('无重复文档。', '');
  } else {
    lines.push('| 类型 | 重复文件 | 保留文件 |', '| --- | --- | --- |');
    for (const group of duplicates) {
      lines.push(`| ${group.kind} | \`${group.archivePath}\` | \`${group.canonicalPath}\` |`);
    }
    lines.push('');
  }
  lines.push('## 单文件错误', '');
  if (errors.length === 0) {
    lines.push('无单文件错误。', '');
  } else {
    lines.push('| 阶段 | 错误码 | 文件 | 原因 |', '| --- | --- | --- | --- |');
    for (const error of errors) {
      lines.push(`| ${error.stage} | ${error.code} | \`${error.filename ?? '-'}\` | ${error.message.replace(/\|/g, '\\|')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Write all three audit artifacts and return which files changed. */
export function writeAuditReports(context, result) {
  const { root, config, generatedAt, dryRun } = context;
  const reports = config.reports;
  const payload = buildAuditPayload(context, result);
  const json = renderAuditJson(payload);
  const markdown = renderAuditMarkdown(payload);
  const errorJson = renderAuditErrorsJson(result.errors, generatedAt);
  const written = { json: false, markdown: false, errors: false };
  if (!dryRun) {
    try {
      written.json = writeIfChanged(root, reports.json, json);
      written.markdown = writeIfChanged(root, reports.markdown, markdown);
      written.errors = writeIfChanged(root, reports.errors, errorJson);
    } catch (error) {
      result.errors.push(toAuditErrorRecord(error, 'report', ERROR_CODES.REPORT_FAILED));
      throw error;
    }
  }
  return { payload, json, markdown, errorJson, written };
}
