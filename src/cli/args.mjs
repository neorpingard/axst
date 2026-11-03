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
