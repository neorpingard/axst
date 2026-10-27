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
