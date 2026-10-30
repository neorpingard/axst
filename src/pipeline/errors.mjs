#!/usr/bin/env node
/**
 * Structured error model shared by every audit stage.
 * Per-file failures are represented as serializable records so a single broken
 * Markdown asset never aborts the batch and every failure lands in reports.
 */
import { resolve, sep } from 'node:path';

export const PIPELINE_STAGES = Object.freeze(['scan', 'parse', 'dedupe', 'risk', 'report']);

export const ERROR_CODES = Object.freeze({
  INVALID_CONFIG: 'INVALID_CONFIG',
  SCAN_FAILED: 'SCAN_FAILED',
  READ_FAILED: 'READ_FAILED',
  INVALID_UTF8: 'INVALID_UTF8',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  PARSE_FAILED: 'PARSE_FAILED',
  DEDUPE_FAILED: 'DEDUPE_FAILED',
  RISK_FAILED: 'RISK_FAILED',
  REPORT_FAILED: 'REPORT_FAILED',
});

/** Error thrown for fatal (non per-file) pipeline failures. */
export class AuditError extends Error {
  constructor(stage, code, message, options = {}) {
    super(message);
    this.name = 'AuditError';
    this.stage = stage;
    this.code = code;
    this.filename = options.filename ?? null;
    if (options.cause !== undefined) this.cause = options.cause;
  }

  toJSON() {
    return {
      stage: this.stage,
      code: this.code,
      filename: this.filename,
      message: this.message,
      ...(this.cause === undefined ? {} : { cause: String(this.cause) }),
    };
  }
}

/** Convert any thrown value into a deterministic structured error record. */
export function toAuditErrorRecord(error, stage, code, filename = null) {
  if (error instanceof AuditError) {
    return {
      stage: error.stage,
      code: error.code,
      filename: error.filename ?? filename,
      message: error.message,
      ...(error.cause === undefined ? {} : { cause: String(error.cause) }),
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    stage,
    code,
    filename,
    message: message || `${code} in stage ${stage}`,
  };
}

/** Wrap a stage-level failure as a fatal AuditError with context. */
export function fatalError(stage, code, message, options = {}) {
  return new AuditError(stage, code, message, options);
}

/** Normalize a user-supplied report/config file path inside root. */
export function safeResolve(root, relativePath, label = 'path') {
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    throw fatalError('report', ERROR_CODES.INVALID_CONFIG, `${label} must be a non-empty string`);
  }
  const base = resolve(root);
  const target = resolve(base, relativePath);
  if (target !== base && !target.startsWith(base + sep)) {
    throw fatalError('report', ERROR_CODES.INVALID_CONFIG, `${label} escapes project root: ${relativePath}`);
  }
  return target;
}
