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

test('listArchiveMarkdown returns valid Markdown filenames sorted deterministically', () => {
  const fixture = makeFixture();
  try {
    const archive = join(fixture.root, 'archive', 'legacy-markdown');
    writeFileSync(join(archive, 'b.md'), 'b', 'utf8');
    writeFileSync(join(archive, 'a.md'), 'a', 'utf8');
    writeFileSync(join(archive, 'notes.txt'), 'text', 'utf8');
    assert.deepEqual(listArchiveMarkdown(fixture.policy), ['a.md', 'b.md']);
  } finally {
    fixture.cleanup();
  }
});

test('readContentFile returns raw UTF-8 content, byte length, and SHA-256 checksum', () => {
  const fixture = makeFixture();
  try {
    const archive = join(fixture.root, 'archive', 'legacy-markdown');
    writeFileSync(join(archive, '样本--测试财经.md'), '快3内容', 'utf8');
    const record = readContentFile(fixture.policy, '样本--测试财经.md');
    assert.equal(record.content, '快3内容');
    assert.equal(record.archivePath, 'archive/legacy-markdown/样本--测试财经.md');
    assert.equal(record.bytes, Buffer.byteLength('快3内容', 'utf8'));
    assert.equal(record.sha256, createHash('sha256').update('快3内容', 'utf8').digest('hex'));
    assert.equal(sha256File(record.absolutePath), record.sha256);
  } finally {
    fixture.cleanup();
  }
});

test('readContentFile rejects missing files and unsafe names; readContentBatch rejects duplicates', () => {
  const fixture = makeFixture();
  try {
    assert.throws(() => readContentFile(fixture.policy, 'missing.md'), /Archived content not found/);
    assert.throws(() => readContentFile(fixture.policy, '../outside.md'), /Invalid legacy filename/);
    writeFileSync(join(fixture.root, 'archive', 'legacy-markdown', 'a.md'), 'x', 'utf8');
    assert.throws(() => readContentBatch(fixture.policy, ['a.md', 'a.md']), /Duplicate filename/);
  } finally {
    fixture.cleanup();
  }
});
