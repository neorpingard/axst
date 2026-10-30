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
