import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  analyzeRisk,
  buildRecord,
  findDuplicateGroups,
  findDuplicateTitles,
  isExcluded,
  loadConfig,
  parseArgs,
  renderReport,
  restoreArchive,
  run,
  scanRootMarkdown,
  sha256File,
} from './inventory.mjs';

const REPO_ROOT = join(import.meta.dirname, '../..');
const FIXED_CONFIG = {
  version: 1,
  generatedAt: '2026-10-23',
  exclude: ['README.md', 'CHANGELOG.md', 'docs/**', 'archive/**'],
  archiveDir: 'archive/legacy-markdown',
  inventoryReport: 'docs/content-inventory.md',
  baselineFile: 'config/content-baseline.json',
  riskTerms: ['快3', '倍投'],
  highRiskTerms: ['邀请码', '回血'],
  quarantine: { enabled: true },
};

/** Create an isolated temporary repository with a config and given root Markdown files. */
function makeFixture(files, config = FIXED_CONFIG) {
  const root = mkdtempSync(join(tmpdir(), 'axst-inventory-'));
  mkdirSync(join(root, 'config'), { recursive: true });
  writeFileSync(join(root, 'config', 'content-sources.json'), JSON.stringify(config, null, 2), 'utf8');
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(root, name), content, 'utf8');
  }
  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test('parseArgs handles defaults, flags, and invalid input', () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.root, REPO_ROOT);
  assert.equal(defaults.dryRun, false);
  assert.equal(defaults.restore, false);

  const parsed = parseArgs(['--dry-run', '--restore', '--root', '.']);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.restore, true);
  assert.equal(parsed.root, process.cwd());

  assert.throws(() => parseArgs(['--root']), /requires a directory path/);
  assert.throws(() => parseArgs(['--unknown']), /Unknown argument/);
});

test('loadConfig validates config file presence and shape', () => {
  const config = loadConfig(REPO_ROOT);
  assert.equal(config.archiveDir, 'archive/legacy-markdown');
  assert.ok(config.riskTerms.length > 0);
  assert.ok(config.highRiskTerms.length > 0);

  const broken = makeFixture({ 'a.md': 'x' }, { archiveDir: 'archive' });
  try {
    assert.throws(() => loadConfig(broken.root), /config\.riskTerms and config\.highRiskTerms must be arrays/);
  } finally {
    broken.cleanup();
  }
});

test('isExcluded matches basename globs, directory prefixes, and exact names', () => {
  const exclude = FIXED_CONFIG.exclude;
  assert.equal(isExcluded('README.md', exclude), true);
  assert.equal(isExcluded('CHANGELOG.md', exclude), true);
  assert.equal(isExcluded('docs/content-inventory.md', exclude), true);
  assert.equal(isExcluded('archive/legacy-markdown/a.md', exclude), true);
  assert.equal(isExcluded('2026安全指南：快3计划聊天室--临沂财经.md', exclude), false);
});

test('analyzeRisk distinguishes clean, risky, and high-risk content', () => {
  const clean = analyzeRisk('2026平台合规指南.md', '本文仅介绍安全常识与合规要点。', FIXED_CONFIG);
  assert.equal(clean.hasRisk, false);
  assert.equal(clean.isHighRisk, false);

  const risky = analyzeRisk('2026快3倍投说明.md', '讨论倍投的数学期望。', FIXED_CONFIG);
  assert.equal(risky.hasRisk, true);
  assert.equal(risky.isHighRisk, false);

  const high = analyzeRisk('2026全网最高邀请码.md', '欢迎注册，联系导师回血。', FIXED_CONFIG);
  assert.equal(high.hasRisk, true);
  assert.equal(high.isHighRisk, true);
  assert.deepEqual(high.titleHighRiskHits, ['邀请码']);
});

test('sha256File and buildRecord produce stable checksums and metadata', () => {
  const fixture = makeFixture({ '2026快3倍投.md': '倍投内容' });
  try {
    const file = join(fixture.root, '2026快3倍投.md');
    assert.equal(sha256File(file), sha256File(file));
    assert.match(sha256File(file), /^[0-9a-f]{64}$/);
    const record = buildRecord(fixture.root, '2026快3倍投.md', FIXED_CONFIG);
    assert.equal(record.bytes, Buffer.byteLength('倍投内容', 'utf8'));
    assert.equal(record.title, '2026快3倍投');
    assert.equal(record.hasRisk, true);
  } finally {
    fixture.cleanup();
  }
});

test('scanRootMarkdown lists only root Markdown, sorted and excluding docs', () => {
  const fixture = makeFixture({
    'b.md': 'b',
    'a.md': 'a',
    'README.md': 'readme',
    'notes.txt': 'text',
  });
  mkdirSync(join(fixture.root, 'docs'), { recursive: true });
  writeFileSync(join(fixture.root, 'docs', 'nested.md'), 'nested', 'utf8');
  try {
    assert.deepEqual(scanRootMarkdown(fixture.root, FIXED_CONFIG), ['a.md', 'b.md']);
  } finally {
    fixture.cleanup();
  }
});

test('findDuplicateGroups groups identical hashes and findDuplicateTitles groups similar titles', () => {
  const hashes = findDuplicateGroups([
    { file: 'a.md', sha256: 'x' },
    { file: 'b.md', sha256: 'x' },
    { file: 'c.md', sha256: 'y' },
  ]);
  assert.deepEqual(hashes, [{ sha256: 'x', files: ['a.md', 'b.md'] }]);

  const titles = findDuplicateTitles([
    { title: '2026本月速览：大发导师计划--珠宝财经', file: 'a.md' },
    { title: '2026本月速览：聊天室怎么加入--腾达财经', file: 'b.md' },
    { title: '2026财经分析：线上可以买彩票吗--研判财经', file: 'c.md' },
  ]);
  assert.deepEqual(titles, [{ signature: '本月速览', files: ['a.md', 'b.md'] }]);
});

test('renderReport includes totals, duplicate tables, and high-risk rows', () => {
  const records = [
    { file: 'a.md', bytes: 10, sha256: 'a'.repeat(64), title: 'a', riskHits: ['快3'], highRiskHits: ['邀请码'], titleHighRiskHits: ['邀请码'], hasRisk: true, isHighRisk: true },
    { file: 'b.md', bytes: 20, sha256: 'b'.repeat(64), title: 'b', riskHits: [], highRiskHits: [], titleHighRiskHits: [], hasRisk: false, isHighRisk: false },
  ];
  const report = renderReport(records, [], [], FIXED_CONFIG, ['a.md']);
  assert.match(report, /根目录 Markdown 总数 \| 2/);
  assert.match(report, /高风险（命中 highRiskTerms） \| 1/);
  assert.match(report, /\| `a\.md` \| 邀请码 \| 邀请码 \|/);
  assert.match(report, /\| `b\.md` \| 20 \|/);
  assert.match(report, /archive\/legacy-markdown/);
});

test('run --dry-run quarantines nothing and writes no artifacts', () => {
  const fixture = makeFixture({
    '2026邀请码推广.md': '最高邀请码与回血',
    '2026合规说明.md': '安全常识',
  });
  try {
    const result = run({ root: fixture.root, dryRun: true, restore: false });
    assert.equal(result.records.length, 2);
    assert.deepEqual(result.moved, ['2026邀请码推广.md']);
    assert.equal(result.baseline.totalFiles, 2);
    assert.equal(readFileSync(join(fixture.root, '2026邀请码推广.md'), 'utf8'), '最高邀请码与回血');
    assert.equal(existsSync(join(fixture.root, 'docs/content-inventory.md')), false);
  } finally {
    fixture.cleanup();
  }
});

test('run quarantines risky files, writes baseline/report, and restore reverses migration', () => {
  const fixture = makeFixture({
    '2026邀请码推广.md': '最高邀请码与回血',
    '2026合规说明.md': '安全常识',
  });
  try {
    const result = run({ root: fixture.root, dryRun: false, restore: false });
    assert.deepEqual(result.moved, ['2026邀请码推广.md']);
    assert.equal(existsSync(join(fixture.root, 'docs/content-inventory.md')), true);

    const baseline = JSON.parse(readFileSync(join(fixture.root, 'config/content-baseline.json'), 'utf8'));
    assert.equal(baseline.totalFiles, 2);
    assert.equal(baseline.highRiskCount, 1);
    assert.deepEqual(baseline.quarantined, ['2026邀请码推广.md']);
    assert.equal(baseline.files.length, 2);
    assert.ok(baseline.files.every((entry) => /^[0-9a-f]{64}$/.test(entry.sha256)));

    const report = readFileSync(join(fixture.root, 'docs/content-inventory.md'), 'utf8');
    assert.match(report, /2026邀请码推广\.md/);

    const restored = restoreArchive(fixture.root, FIXED_CONFIG, false);
    assert.deepEqual(restored, ['2026邀请码推广.md']);
    assert.equal(readFileSync(join(fixture.root, '2026邀请码推广.md'), 'utf8'), '最高邀请码与回血');
  } finally {
    fixture.cleanup();
  }
});

test('run --restore restores archived files and refuses to overwrite existing root files', () => {
  const fixture = makeFixture({ '2026合规说明.md': '安全常识' });
  try {
    const archiveDir = join(fixture.root, FIXED_CONFIG.archiveDir);
    mkdirSync(archiveDir, { recursive: true });
    writeFileSync(join(archiveDir, '2026邀请码推广.md'), '最高邀请码与回血', 'utf8');

    const result = run({ root: fixture.root, dryRun: false, restore: true });
    assert.deepEqual(result.restored, ['2026邀请码推广.md']);
    assert.equal(readFileSync(join(fixture.root, '2026邀请码推广.md'), 'utf8'), '最高邀请码与回血');

    // Restore archived copy again via a direct write, then assert overwrite protection.
    writeFileSync(join(archiveDir, '2026邀请码推广.md'), '最高邀请码与回血', 'utf8');
    assert.throws(
      () => restoreArchive(fixture.root, FIXED_CONFIG, false),
      { message: /target already exists at root/ },
    );
  } finally {
    fixture.cleanup();
  }
});
