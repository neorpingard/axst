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
