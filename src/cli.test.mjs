import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_ROOT, parseArgs, run, syncIdMap } from './cli.mjs';
import { loadPolicy } from './rules/policy.mjs';

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'axst-cli-'));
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
  writeFileSync(join(archive, '2026安全常识--临沂财经.md'), '安全常识', 'utf8');
  return { root, archive, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('parseArgs validates flags and defaults', () => {
  assert.deepEqual(parseArgs([]), { root: DEFAULT_ROOT, dryRun: false });
  const parsed = parseArgs(['--dry-run', '--root', '.']);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.root, process.cwd());
  assert.throws(() => parseArgs(['--root']), /requires a directory path/);
  assert.throws(() => parseArgs(['--bad']), /Unknown argument/);
});

test('run --dry-run computes canonical documents without writing artifacts', () => {
  const fixture = makeFixture();
  try {
    const result = run({ root: fixture.root, dryRun: true, generatedAt: '2026-10-29' });
    assert.equal(result.documents.length, 2);
    assert.deepEqual(result.added, [
      '2026安全常识--临沂财经.md',
      '2026全网最高邀请码--海丝财经.md',
    ]);
    assert.equal(result.resolveCanonicalId('2026安全常识--临沂财经.md'), 'axst-legacy-0001');
    assert.equal(result.resolveLegacyFilename('axst-legacy-0002'), '2026全网最高邀请码--海丝财经.md');
    assert.equal(result.findDocument('axst-legacy-0002').reviewStatus, 'quarantined');
    assert.equal(existsSync(join(fixture.root, 'config', 'canonical-id-map.json')), false);
    assert.equal(existsSync(join(fixture.root, 'docs', 'canonical-documents.md')), false);
  } finally {
    fixture.cleanup();
  }
});

test('run writes ID map, Markdown report and JSON report, and preserves historical IDs', () => {
  const fixture = makeFixture();
  try {
    const first = run({ root: fixture.root, dryRun: false, generatedAt: '2026-10-29' });
    assert.equal(first.written.idMap, true);
    assert.equal(first.written.markdown, true);
    assert.equal(first.written.json, true);
    assert.equal(readFileSync(join(fixture.root, 'config', 'canonical-id-map.json'), 'utf8').includes('axst-legacy-0002'), true);
    assert.match(readFileSync(join(fixture.root, 'docs', 'canonical-documents.md'), 'utf8'), /历史引用追踪/);
    const json = JSON.parse(readFileSync(join(fixture.root, 'config', 'canonical-documents.json'), 'utf8'));
    assert.equal(json.summary.total, 2);

    const second = run({ root: fixture.root, dryRun: false, generatedAt: '2026-10-29' });
    assert.equal(second.written.idMap, false);
    assert.equal(second.written.markdown, false);
    assert.deepEqual(second.added, []);
    assert.equal(second.resolveCanonicalId('2026安全常识--临沂财经.md'), 'axst-legacy-0001');

    writeFileSync(join(fixture.archive, '2026新增文档--测试财经.md'), '倍投说明', 'utf8');
    const third = run({ root: fixture.root, dryRun: false, generatedAt: '2026-10-29' });
    assert.deepEqual(third.added, ['2026新增文档--测试财经.md']);
    assert.equal(third.resolveCanonicalId('2026新增文档--测试财经.md'), 'axst-legacy-0003');
    assert.equal(third.resolveCanonicalId('2026安全常识--临沂财经.md'), 'axst-legacy-0001');
  } finally {
    fixture.cleanup();
  }
});

test('syncIdMap rejects tampered ID maps', () => {
  const fixture = makeFixture();
  try {
    const policy = loadPolicy(fixture.root);
    const { idMap } = syncIdMap(policy, ['a.md'], { generatedAt: '2026-10-29' });
    const tampered = { ...idMap, mapping: { ...idMap.mapping, 'a.md': 'invalid-id' } };
    writeFileSync(join(fixture.root, 'config', 'canonical-id-map.json'), JSON.stringify(tampered), 'utf8');
    assert.throws(() => syncIdMap(policy, ['a.md'], { generatedAt: '2026-10-29' }), /Invalid canonical ID/);
  } finally {
    fixture.cleanup();
  }
});
