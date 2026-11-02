#!/usr/bin/env node
/**
 * Deterministic single audit entry point:
 *   scan -> parse -> dedupe -> risk -> report
 *
 * Per-file errors are recorded as structured records; the batch continues and
 * the final exit code summarizes the outcome.
 */
import { ERROR_CODES, fatalError } from './errors.mjs';
import { scanMarkdownFiles } from './scan.mjs';
import { parseBatch } from './parse.mjs';
import { dedupeRecords } from './dedupe.mjs';
import { classifyBatch } from './risk.mjs';
import { writeAuditReports } from './report.mjs';

/** Compute the batch exit code from the configured exit-code table. */
export function computeExitCode(config, errors) {
  if (errors.length > 0) return config.exitCodes.fileErrors;
  return config.exitCodes.success;
}

/** Run the full audit pipeline for one loaded context. */
