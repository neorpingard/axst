import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { listArchiveMarkdown, readContentBatch, readContentFile, sha256File } from './reader.mjs';
import { loadPolicy } from '../rules/policy.mjs';

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'axst-content-'));
  mkdirSync(join(root, 'config'), { recursive: true });
  mkdirSync(join(root, 'archive', 'legacy-markdown'), { recursive: true });
  writeFileSync(
    join(root, 'config', 'content-sources.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-10-29',
      archiveDir: 'archive/legacy-markdown',
      riskTerms: ['快3'],
      highRiskTerms: ['邀请码'],
    }),
    'utf8',
  );
  writeFileSync(
    join(root, 'config', 'schema.json'),
    JSON.stringify({
      defs: {
        canonicalIdPattern: '^axst-(legacy|doc)-[0-9]{4}$',
        sha256Pattern: '^[0-9a-f]{64}$',
        reviewStatuses: ['quarantined', 'pending', 'approved', 'rejected'],
        riskLevels: ['none', 'low', 'medium', 'high'],
        sourceKinds: ['legacy-archive', 'root-corpus'],
      },
    }),
    'utf8',
  );
  return { root, policy: loadPolicy(root), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
