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

test('loadSchema and loadPolicy validate config files and enum definitions', () => {
  const policy = loadPolicy(REPO_ROOT);
  assert.equal(policy.archiveDir, 'archive/legacy-markdown');
  assert.ok(policy.riskTerms.length > 0);
  assert.ok(policy.schema.defs.reviewStatuses.includes('quarantined'));

  const missing = makePolicyFixture();
  try {
    rmSync(join(missing.root, 'config', 'schema.json'));
    assert.throws(() => loadSchema(missing.root), /Missing schema file/);
    writeFileSync(join(missing.root, 'config', 'schema.json'), '{invalid', 'utf8');
    assert.throws(() => loadSchema(missing.root), /Invalid JSON/);
    writeFileSync(join(missing.root, 'config', 'schema.json'), '{"defs":{}}', 'utf8');
    assert.throws(() => loadSchema(missing.root), /schema\.defs\.reviewStatuses/);
  } finally {
    missing.cleanup();
  }
});

test('isValidLegacyFilename and isValidCanonicalId reject unsafe inputs', () => {
  assert.equal(isValidLegacyFilename('2026安全指南：快3计划聊天室--临沂财经.md'), true);
  assert.equal(isValidLegacyFilename('../escape.md'), false);
  assert.equal(isValidLegacyFilename('nested/a.md'), false);
  assert.equal(isValidLegacyFilename('a.txt'), false);
  assert.equal(isValidLegacyFilename('.md'), false);
  const schema = loadSchema(REPO_ROOT);
  assert.equal(isValidCanonicalId('axst-legacy-0001', schema), true);
  assert.equal(isValidCanonicalId('axst-legacy-99999', schema), false);
  assert.equal(isValidCanonicalId('evil-0001', schema), false);
});

test('parseLegacyFilename splits title and publisher and handles missing suffix', () => {
  assert.deepEqual(parseLegacyFilename('2026安全指南--临沂财经.md'), {
    title: '2026安全指南',
    publisher: '临沂财经',
  });
  assert.deepEqual(parseLegacyFilename('2024全面说明.md'), {
    title: '2024全面说明',
    publisher: 'unknown',
  });
  assert.throws(() => parseLegacyFilename('../x.md'), /Invalid legacy filename/);
});

test('resolveArchivePath enforces containment inside archiveDir', () => {
  const fixture = makePolicyFixture();
  try {
    const policy = loadPolicy(fixture.root);
    assert.equal(resolveArchivePath('a.md', policy), 'archive/legacy-markdown/a.md');
    assert.throws(() => resolveArchivePath('../a.md', policy), /Invalid legacy filename/);
    assert.throws(() => resolveArchivePath('C:\\a.md', policy), /Invalid legacy filename/);
  } finally {
    fixture.cleanup();
  }
});

test('matchTerms, classifyRisk and deriveReviewStatus classify clean, risky, and high-risk docs', () => {
  const policy = loadPolicy(REPO_ROOT);
  assert.deepEqual(matchTerms('倍投与快3', ['倍投', '回血', '']), ['倍投']);

  const clean = classifyRisk('2026合规说明--测试财经.md', '仅介绍安全常识。', policy);
  assert.equal(clean.riskLevel, 'none');
  assert.equal(deriveReviewStatus(clean.riskLevel, policy), 'approved');

  const medium = classifyRisk('2026倍投数学说明--测试财经.md', '倍投的数学期望。', policy);
  assert.equal(medium.riskLevel, 'medium');
  assert.equal(deriveReviewStatus(medium.riskLevel, policy), 'pending');

  const high = classifyRisk('2026全网最高邀请码--海丝财经.md', '联系导师回血。', policy);
  assert.equal(high.riskLevel, 'high');
  assert.deepEqual(high.titleHighRiskHits, ['邀请码']);
  assert.equal(deriveReviewStatus(high.riskLevel, policy), 'quarantined');
});

test('assertDocument enforces schema fields, enums, and checksum format', () => {
  const schema = loadSchema(REPO_ROOT);
  const valid = {
    canonicalId: 'axst-legacy-0001',
    title: '测试',
    source: 'archive/legacy-markdown/a.md',
    sourceKind: 'legacy-archive',
    publisher: '测试财经',
    legacyFilename: 'a.md',
    archivePath: 'archive/legacy-markdown/a.md',
    reviewStatus: 'quarantined',
    riskLevel: 'high',
    bytes: 12,
    sha256: 'a'.repeat(64),
    riskHits: ['倍投'],
    highRiskHits: ['回血'],
    titleHighRiskHits: [],
  };
  assert.equal(assertDocument(valid, schema), valid);
  assert.throws(() => assertDocument({ ...valid, canonicalId: 'bad' }, schema), /Invalid canonicalId/);
  assert.throws(() => assertDocument({ ...valid, riskLevel: 'extreme' }, schema), /Invalid riskLevel/);
  assert.throws(() => assertDocument({ ...valid, sha256: 'xyz' }, schema), /Invalid sha256/);
  assert.throws(() => assertDocument({ ...valid, extra: 1 }, schema), /Unexpected document field/);
  const { canonicalId, ...missing } = valid;
  assert.throws(() => assertDocument(missing, schema), /missing required field: canonicalId/);
});
