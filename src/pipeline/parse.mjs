#!/usr/bin/env node
/**
 * Stage 2 (parse): read raw bytes of each scanned Markdown file, validate UTF-8
 * decoding and size limits, and convert single-file failures into structured
 * audit errors so the batch continues.
 */
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Validate a decoded UTF-8 string by round-tripping through a TextDecoder. */
export function decodeUtf8Strict(buffer) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return decoder.decode(buffer);
}
