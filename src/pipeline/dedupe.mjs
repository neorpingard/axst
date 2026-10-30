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
export function dedupeRecords(context, records) {
  const errors = [];
  const byHash = new Map();
  const bySignature = new Map();
  const unique = [];
  const exactDuplicates = [];
  const nearDuplicates = [];
  const groups = [];
  const sorted = [...records].sort((a, b) => a.archivePath.localeCompare(b.archivePath, 'zh-CN'));

  for (const record of sorted) {
    try {
      const signature = normalizeTitle(record.title);
      const hashGroup = byHash.get(record.sha256);
      const titleGroup = bySignature.get(signature);
      if (hashGroup || titleGroup) {
        const canonical = hashGroup ?? titleGroup;
        const kind = hashGroup ? 'exact' : 'near';
        const entry = {
          archivePath: record.archivePath,
          canonicalPath: canonical.archivePath,
          sha256: record.sha256,
          titleSignature: signature,
          kind,
        };
        if (kind === 'exact') exactDuplicates.push(entry);
        else nearDuplicates.push(entry);
        groups.push(entry);
        continue;
      }
      byHash.set(record.sha256, record);
      bySignature.set(signature, record);
      unique.push({ ...record, titleSignature: signature });
    } catch (error) {
      errors.push(toAuditErrorRecord(error, 'dedupe', ERROR_CODES.DEDUPE_FAILED, record.archivePath));
    }
  }
  return { records: unique, exactDuplicates, nearDuplicates, groups, errors };
}
