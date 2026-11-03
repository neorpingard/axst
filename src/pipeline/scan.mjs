#!/usr/bin/env node
/**
 * Stage 1 (scan): deterministically enumerate Markdown files from the archive
 * and (optionally) the project root, applying exclusion rules. Enumeration
 * errors are recorded as structured errors without aborting the batch.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { posix, relative, resolve, sep } from 'node:path';
import { isExcludedPath } from './config.mjs';
import { ERROR_CODES, fatalError, toAuditErrorRecord } from './errors.mjs';

/** Convert an absolute path into a normalized POSIX project-relative path. */
export function toPosixRelative(root, absolutePath) {
  return relative(root, absolutePath).split(sep).join('/');
}

/** Scan one directory for Markdown files with deterministic ordering. */
export function scanDirectory(root, dir, config, errors = [], scope = 'archive') {
  const absoluteDir = resolve(root, dir);
  if (!existsSync(absoluteDir)) return [];
  let entries;
  try {
    if (!statSync(absoluteDir).isDirectory()) return [];
    entries = readdirSync(absoluteDir, { withFileTypes: true });
  } catch (error) {
    errors.push(toAuditErrorRecord(error, 'scan', ERROR_CODES.SCAN_FAILED, toPosixRelative(root, absoluteDir)));
    return [];
  }
  const extensions = config.sources.extensions.map((ext) => ext.toLowerCase());
  const exclude = [...(config.sources.exclude ?? []), ...(config.policy?.exclude ?? [])];
  const found = [];
  for (const entry of entries) {
    const abs = resolve(absoluteDir, entry.name);
    const rel = toPosixRelative(root, abs);
    if (isExcludedPath(rel, exclude)) continue;
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    const lower = entry.name.toLowerCase();
    if (!extensions.some((ext) => lower.endsWith(ext))) continue;
    let isFile = entry.isFile();
    if (entry.isSymbolicLink()) {
      try {
        isFile = statSync(abs).isFile();
      } catch (error) {
        errors.push(toAuditErrorRecord(error, 'scan', ERROR_CODES.SCAN_FAILED, rel));
        continue;
      }
    }
    if (!isFile) continue;
    found.push({ filename: entry.name, archivePath: rel, absolutePath: abs, scope });
  }
  return found.sort((a, b) => a.archivePath.localeCompare(b.archivePath, 'zh-CN'));
}

/**
 * Scan the configured archive and root Markdown files (if enabled), emitting
 * one deterministic, deduplicated list of file descriptors.
 */
export function scanMarkdownFiles(context) {
  const { root, config, policy } = context;
  const errors = [];
  const results = [];
  const seenPaths = new Set();
  const archiveDir = config.sources.archiveDir;

  const pushAll = (items) => {
    for (const item of items) {
      if (seenPaths.has(item.archivePath)) continue;
      seenPaths.add(item.archivePath);
      results.push(item);
    }
  };

  pushAll(scanDirectory(root, archiveDir, { ...config, policy }, errors, 'archive'));
  if (config.sources.scanRootMarkdown) {
    pushAll(scanDirectory(root, '.', { ...config, policy }, errors, 'root'));
  }
  // Match legacy-filename validation for archive assets while allowing safe
  // root-level Markdown files as well.
  const accepted = results.filter((item) => {
    if (item.scope === 'archive') return true;
    return !item.archivePath.includes('/') && item.filename.toLowerCase().endsWith('.md');
  });
  return {
    files: accepted.sort((a, b) => a.archivePath.localeCompare(b.archivePath, 'zh-CN')),
    errors,
    archiveDir: posix.normalize(archiveDir.split(sep).join('/')),
  };
}

/** Reject an explicit file list that escapes the project root. */
export function assertFilesWithinRoot(root, files) {
  const base = resolve(root);
  for (const file of files) {
    const abs = resolve(base, file);
    if (abs !== base && !abs.startsWith(base + sep)) {
      throw fatalError('scan', ERROR_CODES.SCAN_FAILED, `File escapes project root: ${file}`);
    }
  }
}
