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
export function runAudit(context) {
  const errors = [];
  const scan = scanMarkdownFiles(context);
  errors.push(...scan.errors);

  const parsed = parseBatch(context, scan.files);
  errors.push(...parsed.errors);

  const dedupe = dedupeRecords(context, parsed.records);
  errors.push(...dedupe.errors);

  const classified = classifyBatch(context, dedupe.records);
  errors.push(...classified.errors);

  const exitCode = computeExitCode(context.config, errors);
  const result = {
    scanned: scan.files,
    parsedRecords: parsed.records,
    documents: classified.documents,
    dedupe,
    errors,
    exitCode,
    written: { json: false, markdown: false, errors: false },
  };
  try {
    const reports = writeAuditReports(context, result);
    result.payload = reports.payload;
    result.reports = { json: reports.json, markdown: reports.markdown, errors: reports.errorJson };
    result.written = reports.written;
  } catch (error) {
    throw fatalError('report', ERROR_CODES.REPORT_FAILED, `Failed to write audit reports: ${error.message}`, {
      cause: error,
    });
  }
  return result;
}

/** Run the pipeline and return a fatal structured error record if it throws. */
export function runAuditSafely(context) {
  try {
    return { result: runAudit(context), fatal: null };
  } catch (error) {
    return {
      result: null,
      fatal: error instanceof Error && error.stage
        ? { stage: error.stage, code: error.code, filename: error.filename ?? null, message: error.message }
        : { stage: 'scan', code: ERROR_CODES.INVALID_CONFIG, filename: null, message: error.message },
    };
  }
}
