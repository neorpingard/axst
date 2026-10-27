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
