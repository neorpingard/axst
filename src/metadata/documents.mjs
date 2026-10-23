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
export function createDocumentLookup(documents) {
  const byId = new Map();
  const byFilename = new Map();
  const byTitle = new Map();
  const byPublisher = new Map();
  const byRiskLevel = new Map();
  const byReviewStatus = new Map();

  const push = (map, key, doc) => {
    const list = map.get(key) ?? [];
    list.push(doc);
    map.set(key, list);
  };

  for (const doc of documents) {
    if (byId.has(doc.canonicalId)) {
      throw new Error(`Duplicate canonicalId in document index: ${doc.canonicalId}`);
    }
    if (byFilename.has(doc.legacyFilename)) {
      throw new Error(`Duplicate legacyFilename in document index: ${doc.legacyFilename}`);
    }
    byId.set(doc.canonicalId, doc);
    byFilename.set(doc.legacyFilename, doc);
    push(byTitle, doc.title, doc);
    push(byPublisher, doc.publisher, doc);
    push(byRiskLevel, doc.riskLevel, doc);
    push(byReviewStatus, doc.reviewStatus, doc);
  }
  return { byId, byFilename, byTitle, byPublisher, byRiskLevel, byReviewStatus };
}

/** Resolve a document by canonical ID or legacy filename. */
export function findDocument(lookup, key) {
  if (typeof key !== 'string' || !key.trim()) {
    throw new Error('Document lookup key must be a non-empty string');
  }
  const doc = lookup.byId.get(key) ?? lookup.byFilename.get(key);
  if (!doc) throw new Error(`Unknown document: ${key}`);
  return doc;
}

/** Aggregate counts and checksum facts for a document collection. */
export function summarizeDocuments(documents) {
  const countBy = (field) => {
    const result = {};
    for (const doc of documents) result[doc[field]] = (result[doc[field]] ?? 0) + 1;
    return result;
  };
  return {
    total: documents.length,
    bytes: documents.reduce((sum, doc) => sum + doc.bytes, 0),
    byRiskLevel: countBy('riskLevel'),
    byReviewStatus: countBy('reviewStatus'),
    bySourceKind: countBy('sourceKind'),
    publishers: Object.keys(countBy('publisher')).length,
  };
}
