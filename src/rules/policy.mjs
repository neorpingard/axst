#!/usr/bin/env node
/**
 * Rules layer: schema, risk classification, review-state derivation, and path rules.
 * All classification decisions originate from config/content-sources.json and
 * config/schema.json so inventory and document-model layers stay consistent.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';

export const DEFAULT_SCHEMA_FILE = 'config/schema.json';
export const DEFAULT_SOURCES_FILE = 'config/content-sources.json';

/** Load and validate the canonical document schema definitions. */
export function loadSchema(root, schemaFile = DEFAULT_SCHEMA_FILE) {
  const filePath = resolve(root, schemaFile);
  if (!existsSync(filePath)) throw new Error(`Missing schema file: ${filePath}`);
  let schema;
  try {
    schema = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid JSON in ${filePath}: ${error.message}`);
  }
  const defs = schema.defs;
  if (!defs || typeof defs !== 'object') throw new Error('schema.defs must be an object');
  for (const key of ['reviewStatuses', 'riskLevels', 'sourceKinds']) {
    if (!Array.isArray(defs[key]) || defs[key].length === 0 || !defs[key].every((v) => typeof v === 'string')) {
      throw new Error(`schema.defs.${key} must be a non-empty string array`);
    }
  }
  if (typeof defs.canonicalIdPattern !== 'string' || typeof defs.sha256Pattern !== 'string') {
    throw new Error('schema.defs.canonicalIdPattern and sha256Pattern must be strings');
  }
  return schema;
}

/** Load the unified rule policy from content-sources.json and schema.json. */
export function loadPolicy(root, options = {}) {
  const sourcesFile = options.sourcesFile ?? DEFAULT_SOURCES_FILE;
  const schemaFile = options.schemaFile ?? DEFAULT_SCHEMA_FILE;
  const sourcesPath = resolve(root, sourcesFile);
  if (!existsSync(sourcesPath)) throw new Error(`Missing config file: ${sourcesPath}`);
  let sources;
  try {
    sources = JSON.parse(readFileSync(sourcesPath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid JSON in ${sourcesPath}: ${error.message}`);
  }
  if (!Array.isArray(sources.riskTerms) || !Array.isArray(sources.highRiskTerms)) {
    throw new Error('config.riskTerms and config.highRiskTerms must be arrays');
  }
  if (typeof sources.archiveDir !== 'string' || !sources.archiveDir) {
    throw new Error('config.archiveDir must be a non-empty string');
  }
  const schema = loadSchema(root, schemaFile);
  return {
    root: resolve(root),
    sources,
    schema,
    archiveDir: sources.archiveDir,
    riskTerms: sources.riskTerms,
    highRiskTerms: sources.highRiskTerms,
    exclude: Array.isArray(sources.exclude) ? sources.exclude : [],
  };
}

/** Validate a single canonical ID against the schema pattern. */
export function isValidCanonicalId(canonicalId, schema) {
  return typeof canonicalId === 'string' && new RegExp(schema.defs.canonicalIdPattern).test(canonicalId);
}

/** Validate a legacy filename is a plain `.md` basename without path traversal. */
export function isValidLegacyFilename(filename) {
  return (
    typeof filename === 'string' &&
    filename.length >= 4 &&
    filename.toLowerCase().endsWith('.md') &&
    filename.slice(0, -3).trim().length > 0 &&
    !filename.includes('/') &&
    !filename.includes('\\') &&
    !filename.includes('..')
  );
}

/**
 * Resolve and validate the canonical archive path for a legacy filename.
 * Rejects absolute paths and any path escaping the configured archive directory.
 */
export function resolveArchivePath(filename, policy) {
  if (!isValidLegacyFilename(filename)) {
    throw new Error(`Invalid legacy filename: ${String(filename)}`);
  }
  const archiveRoot = resolve(policy.root, policy.archiveDir);
  const archivePath = resolve(archiveRoot, filename);
  const rel = relative(archiveRoot, archivePath).split(sep).join('/');
  if (!rel || rel.startsWith('../') || rel === '..' || rel.includes('/')) {
    throw new Error(`Archive path escapes ${policy.archiveDir}: ${filename}`);
  }
  return posix.join(policy.archiveDir.split(sep).join('/'), filename);
}

/** Parse title and publisher out of a legacy filename (`<title>--<publisher>.md`). */
export function parseLegacyFilename(filename) {
  if (!isValidLegacyFilename(filename)) {
    throw new Error(`Invalid legacy filename: ${String(filename)}`);
  }
  const stem = filename.replace(/\.md$/i, '');
  const splitAt = stem.lastIndexOf('--');
  if (splitAt <= 0 || splitAt === stem.length - 2) {
    return { title: stem, publisher: 'unknown' };
  }
  return {
    title: stem.slice(0, splitAt).trim() || stem,
    publisher: stem.slice(splitAt + 2).trim() || 'unknown',
  };
}

/** Deterministic term matching against title and body (case-insensitive). */
export function matchTerms(text, terms) {
  const lower = String(text ?? '').toLowerCase();
  return terms.filter((term) => typeof term === 'string' && term.length > 0 && lower.includes(term.toLowerCase()));
}

/**
 * Classify a document's risk level from its legacy filename and body content.
 * `high` wins over `medium`, which wins over `none`; schema enums are the source
 * of truth for allowed levels.
 */
export function classifyRisk(filename, content, policy) {
  const { title } = parseLegacyFilename(filename);
  const riskHits = matchTerms(content, policy.riskTerms);
  const highRiskHits = matchTerms(content, policy.highRiskTerms);
  const titleHighRiskHits = matchTerms(title, policy.highRiskTerms);
  const levels = policy.schema.defs.riskLevels;
  let level = 'none';
  if (highRiskHits.length > 0 || titleHighRiskHits.length > 0) {
    level = levels.includes('high') ? 'high' : levels[levels.length - 1];
  } else if (riskHits.length > 0) {
    level = levels.includes('medium') ? 'medium' : level;
  }
  return { title, riskLevel: level, riskHits, highRiskHits, titleHighRiskHits };
}

/** Derive the review status implied by a risk level. */
export function deriveReviewStatus(riskLevel, policy) {
  const statuses = policy.schema.defs.reviewStatuses;
  if (riskLevel === 'high') return statuses.includes('quarantined') ? 'quarantined' : statuses[0];
  if (riskLevel === 'medium' || riskLevel === 'low') return statuses.includes('pending') ? 'pending' : statuses[0];
  return statuses.includes('approved') ? 'approved' : statuses[0];
}

/** Validate a canonical document object against structural schema rules. */
export function assertDocument(doc, schema) {
  const def = schema.defs.document;
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('Document must be an object');
  }
  for (const field of def.required) {
    if (!(field in doc)) throw new Error(`Document missing required field: ${field}`);
  }
  for (const field of Object.keys(doc)) {
    if (!(field in def.properties)) throw new Error(`Unexpected document field: ${field}`);
  }
  if (!isValidCanonicalId(doc.canonicalId, schema)) {
    throw new Error(`Invalid canonicalId: ${String(doc.canonicalId)}`);
  }
  for (const [field, key] of [
    ['reviewStatus', 'reviewStatuses'],
    ['riskLevel', 'riskLevels'],
    ['sourceKind', 'sourceKinds'],
  ]) {
    if (!schema.defs[key].includes(doc[field])) {
      throw new Error(`Invalid ${field}: ${String(doc[field])}`);
    }
  }
  if (!isValidLegacyFilename(doc.legacyFilename)) {
    throw new Error(`Invalid legacyFilename: ${String(doc.legacyFilename)}`);
  }
  if (!new RegExp(def.properties.sha256.pattern).test(doc.sha256)) {
    throw new Error(`Invalid sha256 for ${doc.legacyFilename}`);
  }
  if (!Number.isInteger(doc.bytes) || doc.bytes < 0) {
    throw new Error(`Invalid bytes for ${doc.legacyFilename}`);
  }
  for (const field of ['title', 'source', 'publisher', 'archivePath']) {
    if (typeof doc[field] !== 'string' || doc[field].trim().length === 0) {
      throw new Error(`Invalid ${field} for ${doc.legacyFilename}`);
    }
  }
  for (const field of ['riskHits', 'highRiskHits', 'titleHighRiskHits']) {
    if (!Array.isArray(doc[field]) || !doc[field].every((item) => typeof item === 'string')) {
      throw new Error(`Invalid ${field} for ${doc.legacyFilename}`);
    }
  }
  return doc;
}
