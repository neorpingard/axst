#!/usr/bin/env node
/**
 * Unified CLI argument parsing for the audit pipeline.
 * Usage: node src/cli/audit.mjs [--dry-run] [--root <dir>] [--config <file>] [--generated-at <date>] [--stage <name>]
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIPELINE_STAGES } from '../pipeline/errors.mjs';

export const DEFAULT_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
export const DEFAULT_CONFIG_FILE = 'config/pipeline.json';

/** Parse CLI flags; unknown flags and invalid values fail loudly. */
export function parseArgs(argv) {
  const options = {
    root: DEFAULT_ROOT,
    configFile: DEFAULT_CONFIG_FILE,
    dryRun: false,
    generatedAt: undefined,
    stages: [...PIPELINE_STAGES],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--root' || arg === '--config' || arg === '--generated-at' || arg === '--stage') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value`);
      if (arg === '--root') options.root = resolve(value);
      else if (arg === '--config') options.configFile = value;
      else if (arg === '--generated-at') options.generatedAt = value;
      else {
        if (!PIPELINE_STAGES.includes(value)) {
          throw new Error(`Unknown stage: ${value} (expected one of ${PIPELINE_STAGES.join(', ')})`);
        }
        options.stages = [value];
      }
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

/** Human-readable CLI help text. */
export function helpText() {
  return [
    'Usage: node src/cli/audit.mjs [options]',
    '',
    'Options:',
    '  --root <dir>          Project root (defaults to repository root)',
    '  --config <file>       Pipeline config (default: config/pipeline.json)',
    '  --dry-run             Run scan/parse/dedupe/risk/report without writing files',
    '  --generated-at <date> Override report generation date',
    '  --stage <name>        Validate a single stage name',
    '  -h, --help            Show this help',
    '',
    'Stages: scan -> parse -> dedupe -> risk -> report',
    'Exit codes: 0 success, 2 per-file errors, 1 fatal error',
    '',
  ].join('\n');
}
