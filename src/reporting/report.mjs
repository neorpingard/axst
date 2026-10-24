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
