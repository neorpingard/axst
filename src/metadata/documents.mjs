#!/usr/bin/env node
/**
 * Metadata layer: canonical document records, indexes, and lookup helpers.
 * Each record binds a canonical ID, source, review status, risk level and
 * archive path to one legacy Markdown file.
 */
import { readContentBatch, listArchiveMarkdown } from '../content/reader.mjs';
import {
  assertDocument,
  classifyRisk,
  deriveReviewStatus,
  parseLegacyFilename,
  resolveArchivePath,
} from '../rules/policy.mjs';
import { resolveCanonicalId } from './id-map.mjs';

/**
 * Build one validated canonical document record from a content record.
 * @param {object} contentRecord - output of readContentFile
 * @param {object} policy - unified rules policy
 * @param {object} idMap - canonical ID mapping table
 */
export function buildDocument(contentRecord, policy, idMap) {
  const { legacyFilename, content, bytes, sha256 } = contentRecord;
  const risk = classifyRisk(legacyFilename, content, policy);
  const { publisher } = parseLegacyFilename(legacyFilename);
  const canonicalId = resolveCanonicalId(idMap.mapping, legacyFilename);
  const archivePath = resolveArchivePath(legacyFilename, policy);
  return assertDocument(
    {
      canonicalId,
      title: risk.title,
      source: archivePath,
      sourceKind: 'legacy-archive',
      publisher,
      legacyFilename,
      archivePath,
      reviewStatus: deriveReviewStatus(risk.riskLevel, policy),
      riskLevel: risk.riskLevel,
      bytes,
      sha256,
      riskHits: risk.riskHits,
      highRiskHits: risk.highRiskHits,
      titleHighRiskHits: risk.titleHighRiskHits,
    },
    policy.schema,
  );
}

/** Build canonical documents for all archived assets (or an explicit subset). */
export function buildDocumentIndex(policy, idMap, filenames = listArchiveMarkdown(policy)) {
  const records = readContentBatch(policy, filenames);
  return records.map((record) => buildDocument(record, policy, idMap));
}

/** Build fast lookup indexes for canonical IDs, legacy filenames, and dimensions. */
