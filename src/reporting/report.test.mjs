import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findMissingMappings, renderDocumentReport, renderJsonReport, writeReport } from './report.mjs';
import { createIdMap } from '../metadata/id-map.mjs';

const POLICY = {
  archiveDir: 'archive/legacy-markdown',
  sources: { generatedAt: '2026-10-29', archiveDir: 'archive/legacy-markdown' },
};

const DOCUMENTS = [
  {
    canonicalId: 'axst-legacy-0001',
    title: '2026全网最高邀请码',
    source: 'archive/legacy-markdown/2026全网最高邀请码--海丝财经.md',
    sourceKind: 'legacy-archive',
    publisher: '海丝财经',
    legacyFilename: '2026全网最高邀请码--海丝财经.md',
    archivePath: 'archive/legacy-markdown/2026全网最高邀请码--海丝财经.md',
    reviewStatus: 'quarantined',
    riskLevel: 'high',
    bytes: 100,
    sha256: 'a'.repeat(64),
    riskHits: ['回血'],
    highRiskHits: ['邀请码'],
    titleHighRiskHits: ['邀请码'],
  },
  {
    canonicalId: 'axst-legacy-0002',
    title: '2026安全常识',
    source: 'archive/legacy-markdown/2026安全常识--临沂财经.md',
    sourceKind: 'legacy-archive',
    publisher: '临沂财经',
    legacyFilename: '2026安全常识--临沂财经.md',
    archivePath: 'archive/legacy-markdown/2026安全常识--临沂财经.md',
    reviewStatus: 'approved',
    riskLevel: 'none',
    bytes: 40,
    sha256: 'b'.repeat(64),
    riskHits: [],
    highRiskHits: [],
    titleHighRiskHits: [],
  },
];

test('renderDocumentReport renders summary, mapping table, and traceability guidance', () => {
  const idMap = createIdMap(DOCUMENTS.map((d) => d.legacyFilename), { generatedAt: '2026-10-29' });
  const report = renderDocumentReport(DOCUMENTS, idMap, POLICY, { generatedAt: '2026-10-29' });
  assert.match(report, /规范文档总数 \| 2/);
  assert.match(report, /ID 映射表条目数 \| 2/);
  assert.match(report, /映射缺失文件数 \| 0/);
  assert.match(report, /归档内容总字节 \| 140/);
  assert.match(report, /\| `axst-legacy-0001` \| `2026全网最高邀请码--海丝财经\.md` \|/);
  assert.match(report, /\| high \| 1 \|/);
  assert.match(report, /\| quarantined \| 1 \|/);
  assert.match(report, /历史引用追踪/);
});

test('findMissingMappings detects mappings without archived documents', () => {
  const idMap = createIdMap([DOCUMENTS[0].legacyFilename, 'gone.md'], { generatedAt: '2026-10-29' });
  assert.deepEqual(findMissingMappings(idMap, DOCUMENTS), ['gone.md']);
  const report = renderDocumentReport(DOCUMENTS, idMap, POLICY);
  assert.match(report, /映射缺失文件数 \| 1/);
  assert.match(report, /映射表中缺失的归档文件/);
  assert.match(report, /- `gone\.md`/);
});

test('renderJsonReport produces complete machine-readable payload', () => {
  const idMap = createIdMap(DOCUMENTS.map((d) => d.legacyFilename), { generatedAt: '2026-10-29' });
  const payload = JSON.parse(renderJsonReport(DOCUMENTS, idMap, POLICY, { idMapFile: 'config/canonical-id-map.json' }));
  assert.equal(payload.version, 1);
  assert.equal(payload.generatedAt, '2026-10-29');
  assert.equal(payload.summary.total, 2);
  assert.equal(payload.documents.length, 2);
  assert.deepEqual(payload.mapping, idMap.mapping);
  assert.deepEqual(payload.missingMappings, []);
});

test('writeReport creates parent directories and only rewrites changed content', () => {
  const root = mkdtempSync(join(tmpdir(), 'axst-report-'));
  try {
    assert.equal(writeReport(root, 'docs/nested/report.md', 'v1'), true);
    assert.equal(existsSync(join(root, 'docs', 'nested', 'report.md')), true);
    assert.equal(writeReport(root, 'docs/nested/report.md', 'v1'), false);
    assert.equal(writeReport(root, 'docs/nested/report.md', 'v2'), true);
    assert.equal(readFileSync(join(root, 'docs', 'nested', 'report.md'), 'utf8'), 'v2');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
