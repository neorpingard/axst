#!/usr/bin/env node
/**
 * Content layer: safe enumeration and byte-exact reading of Markdown assets.
 * Reads from the quarantined archive by default so published docs are never
 * silently mixed with legacy marketing corpora.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isValidLegacyFilename, resolveArchivePath } from '../rules/policy.mjs';

/** SHA-256 checksum of raw file bytes. */
export function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

/**
 * List legacy Markdown filenames in the configured archive directory, sorted
 * deterministically by zh-CN collation.
 */
export function listArchiveMarkdown(policy) {
  const archiveRoot = resolve(policy.root, policy.archiveDir);
  if (!existsSync(archiveRoot)) return [];
  return readdirSync(archiveRoot, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => entry.name)
    .filter(isValidLegacyFilename)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/**
 * Read a single archived document and return its raw content plus file facts.
 * Throws a descriptive error for missing files or unsafe filenames.
 */
export function readContentFile(policy, filename) {
  const archivePath = resolveArchivePath(filename, policy);
  const absolutePath = resolve(policy.root, archivePath);
  if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) {
    throw new Error(`Archived content not found: ${archivePath}`);
  }
  const raw = readFileSync(absolutePath);
  return {
    legacyFilename: filename,
    archivePath,
    absolutePath,
    content: raw.toString('utf8'),
    bytes: raw.byteLength,
    sha256: createHash('sha256').update(raw).digest('hex'),
  };
}

/** Read all listed (or all archived) Markdown files in deterministic order. */
export function readContentBatch(policy, filenames = listArchiveMarkdown(policy)) {
  const seen = new Set();
  return filenames.map((filename) => {
    if (seen.has(filename)) throw new Error(`Duplicate filename in content batch: ${filename}`);
    seen.add(filename);
    return readContentFile(policy, filename);
  });
}

export { join };
