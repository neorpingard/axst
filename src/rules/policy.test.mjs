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

function makePolicyFixture(sources = FIXED_SOURCES) {
  const root = mkdtempSync(join(tmpdir(), 'axst-rules-'));
  mkdirSync(join(root, 'config'), { recursive: true });
  writeFileSync(join(root, 'config', 'content-sources.json'), JSON.stringify(sources, null, 2), 'utf8');
  writeFileSync(
    join(root, 'config', 'schema.json'),
    JSON.stringify(
      {
        defs: {
          canonicalIdPattern: '^axst-(legacy|doc)-[0-9]{4}$',
          sha256Pattern: '^[0-9a-f]{64}$',
          reviewStatuses: ['quarantined', 'pending', 'approved', 'rejected'],
          riskLevels: ['none', 'low', 'medium', 'high'],
          sourceKinds: ['legacy-archive', 'root-corpus'],
          document: { required: ['canonicalId'], properties: { canonicalId: {} } },
          idMap: { required: ['version', 'generatedAt', 'prefix', 'mapping'] },
        },
      },
      null,
      2,
    ),
    'utf8',
  );
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
