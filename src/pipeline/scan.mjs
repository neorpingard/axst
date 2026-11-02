#!/usr/bin/env node
/**
 * Stage 1 (scan): deterministically enumerate Markdown files from the archive
 * and (optionally) the project root, applying exclusion rules. Enumeration
 * errors are recorded as structured errors without aborting the batch.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { posix, relative, resolve, sep } from 'node:path';
import { isExcludedPath } from './config.mjs';
import { ERROR_CODES, fatalError, toAuditErrorRecord } from './errors.mjs';

/** Convert an absolute path into a normalized POSIX project-relative path. */
export function toPosixRelative(root, absolutePath) {
  return relative(root, absolutePath).split(sep).join('/');
}

/** Scan one directory for Markdown files with deterministic ordering. */
