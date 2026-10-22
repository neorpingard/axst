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
