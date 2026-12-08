import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildDocumentIndex,
  createDocumentLookup,
  findDocument,
  summarizeDocuments,
} from './documents.mjs';
import {
  canonicalIdSequence,
  createIdMap,
  loadIdMap,
  resolveCanonicalId,
  resolveLegacyFilename,
  validateIdMap,
  writeIdMap,
} from './id-map.mjs';
import { loadPolicy, loadSchema } from '../rules/policy.mjs';

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'axst-metadata-'));
  mkdirSync(join(root, 'config'), { recursive: true });
  const archive = join(root, 'archive', 'legacy-markdown');
  mkdirSync(archive, { recursive: true });
  writeFileSync(
    join(root, 'config', 'content-sources.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-10-29',
      archiveDir: 'archive/legacy-markdown',
      riskTerms: ['快3', '倍投'],
      highRiskTerms: ['邀请码', '回血'],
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
        document: {
          required: [
            'canonicalId', 'title', 'source', 'sourceKind', 'publisher', 'legacyFilename',
            'archivePath', 'reviewStatus', 'riskLevel', 'bytes', 'sha256',
            'riskHits', 'highRiskHits', 'titleHighRiskHits',
          ],
          properties: {
            canonicalId: {}, title: {}, source: {}, sourceKind: {}, publisher: {},
            legacyFilename: {}, archivePath: {}, reviewStatus: {}, riskLevel: {},
            bytes: {}, sha256: {}, riskHits: {}, highRiskHits: {}, titleHighRiskHits: {},
          },
        },
        idMap: { required: ['version', 'generatedAt', 'prefix', 'mapping'] },
      },
    }),
    'utf8',
  );
  writeFileSync(join(archive, '2026全网最高邀请码--海丝财经.md'), '邀请码与回血', 'utf8');
  writeFileSync(join(archive, '2026倍投数学说明--测试财经.md'), '倍投期望', 'utf8');
  writeFileSync(join(archive, '2026安全常识--临沂财经.md'), '安全常识', 'utf8');
  return { root, policy: loadPolicy(root), schema: loadSchema(root), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('createIdMap is deterministic and validates shape and uniqueness', () => {
  const fixture = makeFixture();
  const { schema } = fixture;
  try {
    const map = createIdMap(['b.md', 'a.md', 'a.md'], { generatedAt: '2026-10-29' });
    assert.deepEqual(map.mapping, { 'a.md': 'axst-legacy-0001', 'b.md': 'axst-legacy-0002' });
    assert.equal(canonicalIdSequence(map.mapping['b.md']), 2);
    validateIdMap(map, schema);
    assert.throws(() => validateIdMap({ ...map, mapping: { 'a.md': 'axst-legacy-0001', 'b.md': 'axst-legacy-0001' } }, schema), /Duplicate canonical ID/);
    assert.throws(() => validateIdMap({ ...map, mapping: { '../a.md': 'axst-legacy-0001' } }, schema), /Invalid legacy filename key/);
    assert.throws(() => createIdMap(['../a.md']), /Invalid legacy filename/);
    assert.throws(() => canonicalIdSequence('bad-id'), /Unsupported canonical ID sequence/);
  } finally {
    fixture.cleanup();
  }
});

test('writeIdMap and loadIdMap persist and reverse-resolve legacy references', () => {
  const fixture = makeFixture();
  try {
    const idMap = createIdMap(['a.md', 'b.md'], { generatedAt: '2026-10-29' });
    assert.equal(writeIdMap(fixture.root, idMap, fixture.schema), true);
    assert.equal(writeIdMap(fixture.root, idMap, fixture.schema), false);
    const loaded = loadIdMap(fixture.root, fixture.schema);
    assert.equal(resolveCanonicalId(loaded.mapping, 'b.md'), 'axst-legacy-0002');
    assert.equal(resolveLegacyFilename(loaded.mapping, 'axst-legacy-0002'), 'b.md');
    assert.throws(() => resolveCanonicalId(loaded.mapping, 'unknown.md'), /No canonical ID mapped/);
    assert.throws(() => resolveLegacyFilename(loaded.mapping, 'axst-legacy-9999'), /No legacy filename mapped/);
  } finally {
    fixture.cleanup();
  }
});

test('buildDocumentIndex binds canonical ID, source, status, risk level and archive path', () => {
  const fixture = makeFixture();
  try {
    const files = [
      '2026全网最高邀请码--海丝财经.md',
      '2026倍投数学说明--测试财经.md',
      '2026安全常识--临沂财经.md',
    ];
    const idMap = createIdMap(files, { generatedAt: '2026-10-29' });
    const documents = buildDocumentIndex(fixture.policy, idMap, files);
    assert.equal(documents.length, 3);
    const medium = documents.find((d) => d.legacyFilename.includes('倍投'));
    assert.equal(medium.canonicalId, 'axst-legacy-0003');
    assert.equal(medium.sourceKind, 'legacy-archive');
    assert.equal(medium.publisher, '测试财经');
    assert.equal(medium.reviewStatus, 'pending');
    assert.equal(medium.riskLevel, 'medium');
    assert.match(medium.sha256, /^[0-9a-f]{64}$/);

    const high = documents.find((d) => d.legacyFilename.includes('邀请码'));
    assert.equal(high.riskLevel, 'high');
    assert.equal(high.reviewStatus, 'quarantined');
    assert.equal(high.archivePath, 'archive/legacy-markdown/2026全网最高邀请码--海丝财经.md');
    assert.equal(high.source, high.archivePath);

    const clean = documents.find((d) => d.legacyFilename.includes('安全常识'));
    assert.equal(clean.riskLevel, 'none');
    assert.equal(clean.reviewStatus, 'approved');

    const lookup = createDocumentLookup(documents);
    assert.equal(findDocument(lookup, high.canonicalId), high);
    assert.equal(findDocument(lookup, high.legacyFilename), high);
    assert.throws(() => findDocument(lookup, 'unknown'), /Unknown document/);
    assert.throws(() => findDocument(lookup, ''), /non-empty string/);
    assert.throws(() => createDocumentLookup([...documents, documents[0]]), /Duplicate canonicalId/);

    const summary = summarizeDocuments(documents);
    assert.equal(summary.total, 3);
    assert.equal(summary.byRiskLevel.high, 1);
    assert.equal(summary.byRiskLevel.medium, 1);
    assert.equal(summary.byRiskLevel.none, 1);
    assert.equal(summary.byReviewStatus.quarantined, 1);
  } finally {
    fixture.cleanup();
  }
});
