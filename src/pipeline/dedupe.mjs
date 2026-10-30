#!/usr/bin/env node
/**
 * Stage 3 (dedupe): detect byte-identical duplicates (SHA-256) and near
 * duplicates (normalized title signature) in deterministic order, keeping the
 * first occurrence as canonical for each group.
 */
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Normalize a Markdown title into a signature for near-duplicate detection. */
export function normalizeTitle(title) {
  return String(title ?? '')
    .replace(/\.md$/i, '')
    .replace(/^20\d{2}\s*/, '')
    .replace(/[：:].*$/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/**
 * Partition parsed records into canonical (first deterministic) records and
 * duplicate groups with explicit reasons.
 */
