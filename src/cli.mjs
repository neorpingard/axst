#!/usr/bin/env node
/**
 * CLI entry point for the layered canonical document pipeline:
 *   rules -> content -> metadata -> reporting
 *
 * Usage:
 *   node src/cli.mjs [--dry-run] [--root <dir>]
 *
 * Exit codes:
 *   0  success
 *   1  invalid config / runtime error
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listArchiveMarkdown } from './content/reader.mjs';
import { buildDocumentIndex, createDocumentLookup, findDocument } from './metadata/documents.mjs';
import {
  ID_MAP_FILE,
  createIdMap,
  loadIdMap,
  resolveCanonicalId,
  resolveLegacyFilename,
  validateIdMap,
  writeIdMap,
} from './metadata/id-map.mjs';
import { loadPolicy } from './rules/policy.mjs';
import { renderDocumentReport, renderJsonReport, writeReport } from './reporting/report.mjs';

export const DEFAULT_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
export const DOCUMENT_REPORT_FILE = 'docs/canonical-documents.md';
export const JSON_REPORT_FILE = 'config/canonical-documents.json';

/** Parse CLI flags; unknown flags fail loudly. */
export function parseArgs(argv) {
  const options = { root: DEFAULT_ROOT, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--root') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--root requires a directory path');
      options.root = resolve(value);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

/**
 * Load an existing ID map, extend it with newly discovered files, and
 * validate that no historical mapping changed.
 */
export function syncIdMap(policy, filenames, options = {}) {
  const generatedAt = options.generatedAt;
  const mapFile = options.idMapFile ?? ID_MAP_FILE;
  const filePath = resolve(policy.root, mapFile);
  if (!existsSync(filePath)) {
    const created = createIdMap(filenames, {
      generatedAt: generatedAt ?? policy.sources.generatedAt,
      prefix: 'axst-legacy-',
    });
    return { idMap: validateIdMap(created, policy.schema), created: true, added: Object.keys(created.mapping) };
  }
  const existing = loadIdMap(policy.root, policy.schema, mapFile);
  const mapping = { ...existing.mapping };
  const added = [];
  for (const filename of [...filenames].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
    if (!(filename in mapping)) {
      mapping[filename] = `${existing.prefix}${String(Object.keys(mapping).length + 1).padStart(4, '0')}`;
      added.push(filename);
    }
  }
  const idMap = validateIdMap(
    {
      version: existing.version,
      generatedAt: generatedAt ?? existing.generatedAt,
      prefix: existing.prefix,
      mapping,
    },
    policy.schema,
  );
  return { idMap, created: false, added };
}

/** Execute the full four-layer pipeline. */
export function run(options = parseArgs(process.argv.slice(2))) {
  const policy = loadPolicy(options.root);
  const filenames = listArchiveMarkdown(policy);
  const { idMap, added } = syncIdMap(policy, filenames, { generatedAt: options.generatedAt });
  const documents = buildDocumentIndex(policy, idMap, filenames);
  const lookup = createDocumentLookup(documents);
  const mdReport = renderDocumentReport(documents, idMap, policy, { generatedAt: options.generatedAt });
  const jsonReport = renderJsonReport(documents, idMap, policy, { generatedAt: options.generatedAt });

  const written = { idMap: false, markdown: false, json: false };
  if (!options.dryRun) {
    written.idMap = writeIdMap(policy.root, idMap, policy.schema);
    written.markdown = writeReport(policy.root, DOCUMENT_REPORT_FILE, mdReport);
    written.json = writeReport(policy.root, JSON_REPORT_FILE, jsonReport);
  }
  return {
    policy,
    idMap,
    documents,
    lookup,
    added,
    reports: { markdown: mdReport, json: jsonReport },
    written,
    resolveCanonicalId: (filename) => resolveCanonicalId(idMap.mapping, filename),
    resolveLegacyFilename: (id) => resolveLegacyFilename(idMap.mapping, id),
    findDocument: (key) => findDocument(lookup, key),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = run();
    console.log(
      `[canonical-documents${result.written.idMap || result.written.markdown || result.written.json ? '' : ' dry-run'}] ` +
        `documents=${result.documents.length} ids=${Object.keys(result.idMap.mapping).length} added=${result.added.length}`,
    );
  } catch (error) {
    console.error(`canonical-documents failed: ${error.message}`);
    process.exitCode = 1;
  }
}
