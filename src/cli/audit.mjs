#!/usr/bin/env node
/**
 * Unified audit CLI entrypoint.
 * Runs the deterministic pipeline once for all Markdown assets and prints a
 * structured summary with the batch exit code.
 *
 * Usage:
 *   node src/cli/audit.mjs [--dry-run] [--root <dir>] [--config <file>] [--generated-at <date>]
 *
 * Exit codes:
 *   0  success (no per-file errors)
 *   2  one or more per-file errors (batch completed)
 *   1  fatal configuration or runtime error
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPipeline } from '../pipeline/config.mjs';
import { runAuditSafely } from '../pipeline/run.mjs';
import { helpText, parseArgs } from './args.mjs';
