import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertDocument,
  classifyRisk,
  deriveReviewStatus,
  isValidCanonicalId,
  isValidLegacyFilename,
  loadPolicy,
  loadSchema,
  matchTerms,
  parseLegacyFilename,
  resolveArchivePath,
} from './policy.mjs';

const REPO_ROOT = join(import.meta.dirname, '../..');
const FIXED_SOURCES = {
  version: 1,
  generatedAt: '2026-10-29',
  archiveDir: 'archive/legacy-markdown',
  riskTerms: ['快3', '倍投'],
  highRiskTerms: ['邀请码', '回血'],
  exclude: ['README.md'],
};

