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
