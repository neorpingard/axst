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
