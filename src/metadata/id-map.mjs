#!/usr/bin/env node
/**
 * Metadata layer: canonical IDs and the immutable legacy-filename mapping table.
 * Mapping is sorted by legacy filename (zh-CN) and assigned sequential IDs so
 * historical references remain stable and traceable.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isValidCanonicalId, isValidLegacyFilename } from '../rules/policy.mjs';
import { sortNames } from '../utils/sort.mjs';

export const ID_MAP_FILE = 'config/canonical-id-map.json';
export const DEFAULT_PREFIX = 'axst-legacy-';
export const ID_SEQUENCE = /^axst-legacy-(\d{4})$/;

/** Validate the mapping table shape, uniqueness, and identifier syntax. */
export function validateIdMap(idMap, schema) {
  if (!idMap || typeof idMap !== 'object' || Array.isArray(idMap)) {
    throw new Error('ID map must be an object');
  }
  const def = schema.defs.idMap;
  for (const field of def.required) {
    if (!(field in idMap)) throw new Error(`ID map missing required field: ${field}`);
  }
  if (!Number.isInteger(idMap.version) || idMap.version < 1) {
    throw new Error('ID map version must be a positive integer');
  }
  if (typeof idMap.generatedAt !== 'string' || !idMap.generatedAt.trim()) {
    throw new Error('ID map generatedAt must be a non-empty string');
  }
  if (typeof idMap.prefix !== 'string' || !idMap.prefix.trim()) {
    throw new Error('ID map prefix must be a non-empty string');
  }
  if (!idMap.mapping || typeof idMap.mapping !== 'object' || Array.isArray(idMap.mapping)) {
    throw new Error('ID map mapping must be an object');
  }
  const usedIds = new Set();
  for (const [filename, id] of Object.entries(idMap.mapping)) {
    if (!isValidLegacyFilename(filename)) {
      throw new Error(`Invalid legacy filename key in ID map: ${filename}`);
    }
    if (!isValidCanonicalId(id, schema)) {
      throw new Error(`Invalid canonical ID for ${filename}: ${String(id)}`);
    }
    if (usedIds.has(id)) {
      throw new Error(`Duplicate canonical ID ${id} (also assigned to another file)`);
    }
    usedIds.add(id);
  }
  return idMap;
}

/** Load an existing ID map from disk and validate it. */
export function loadIdMap(root, schema, mapFile = ID_MAP_FILE) {
  const filePath = resolve(root, mapFile);
  if (!existsSync(filePath)) throw new Error(`Missing ID map file: ${filePath}`);
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid JSON in ${filePath}: ${error.message}`);
  }
  return { ...validateIdMap(parsed, schema), filePath };
}

/** Build a deterministic ID map from a list of legacy filenames. */
export function createIdMap(filenames, options = {}) {
  const generatedAt = options.generatedAt ?? new Date().toISOString().slice(0, 10);
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  if (typeof generatedAt !== 'string' || !generatedAt.trim()) {
    throw new Error('generatedAt must be a non-empty string');
  }
  const sorted = [...new Set(filenames)].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  for (const filename of sorted) {
    if (!isValidLegacyFilename(filename)) {
      throw new Error(`Invalid legacy filename: ${String(filename)}`);
    }
  }
  const mapping = {};
  sorted.forEach((filename, index) => {
    mapping[filename] = `${prefix}${String(index + 1).padStart(4, '0')}`;
  });
  return { version: 1, generatedAt, prefix, mapping };
}

/** Write an ID map only when its serialized content changes. */
export function writeIdMap(root, idMap, schema, mapFile = ID_MAP_FILE) {
  validateIdMap(idMap, schema);
  const filePath = resolve(root, mapFile);
  const content = JSON.stringify(idMap, null, 2) + '\n';
  if (existsSync(filePath) && readFileSync(filePath, 'utf8') === content) return false;
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(filePath, content, 'utf8');
  return true;
}

/** Reverse-lookup helpers with explicit failure messages. */
export function resolveCanonicalId(mapping, filename) {
  const id = mapping[filename];
  if (typeof id !== 'string') {
    throw new Error(`No canonical ID mapped for legacy filename: ${filename}`);
  }
  return id;
}

export function resolveLegacyFilename(mapping, canonicalId) {
  const matches = Object.entries(mapping)
    .filter(([, id]) => id === canonicalId)
    .map(([filename]) => filename);
  if (matches.length === 0) throw new Error(`No legacy filename mapped for canonical ID: ${canonicalId}`);
  if (matches.length > 1) throw new Error(`Ambiguous canonical ID ${canonicalId}: ${matches.length} filenames`);
  return matches[0];
}

/** Determine the numeric sequence of a canonical ID, or throw when malformed. */
export function canonicalIdSequence(canonicalId) {
  const match = ID_SEQUENCE.exec(canonicalId);
  if (!match) throw new Error(`Unsupported canonical ID sequence: ${canonicalId}`);
  return Number(match[1]);
}
