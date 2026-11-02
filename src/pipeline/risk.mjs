#!/usr/bin/env node
/**
 * Stage 4 (risk): classify each unique parsed record with the unified rules
 * policy and derive the review status. Per-file classification failures are
 * captured as structured errors and skipped.
 */
import { classifyRisk, deriveReviewStatus, isValidLegacyFilename, parseLegacyFilename, resolveArchivePath } from '../rules/policy.mjs';
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Classify one parsed record and return a schema-valid document record. */
export function classifyRecord(context, record) {
  const { policy } = context;
  const { filename, archivePath, content, bytes, sha256 } = record;
  const isArchive = record.scope === 'archive';
  const safeFilename = isArchive && isValidLegacyFilename(filename) ? filename : null;
  const risk = safeFilename
    ? classifyRisk(filename, content, policy)
    : classifyRisk(filename, content, {
        ...policy,
        riskTerms: policy.riskTerms,
        highRiskTerms: policy.highRiskTerms,
      });
  const { publisher } = safeFilename
    ? parseLegacyFilename(filename)
    : { publisher: 'unknown' };
  const sourcePath = safeFilename ? resolveArchivePath(filename, policy) : archivePath;
  return {
    canonicalId: null,
    title: risk.title,
    source: sourcePath,
    sourceKind: isArchive ? 'legacy-archive' : 'root-corpus',
    publisher,
    legacyFilename: filename,
    archivePath: sourcePath,
    reviewStatus: deriveReviewStatus(risk.riskLevel, policy),
    riskLevel: risk.riskLevel,
    bytes,
    sha256,
    riskHits: risk.riskHits,
    highRiskHits: risk.highRiskHits,
    titleHighRiskHits: risk.titleHighRiskHits,
    titleSignature: record.titleSignature,
  };
}

/** Classify a batch of unique parsed records; continue on single-file failures. */
export function classifyBatch(context, records) {
  const documents = [];
  const errors = [];
  for (const record of records) {
    try {
      documents.push(classifyRecord(context, record));
    } catch (error) {
      errors.push(toAuditErrorRecord(error, 'risk', ERROR_CODES.RISK_FAILED, record.archivePath));
    }
  }
  return { documents, errors };
}
