#!/usr/bin/env node
/**
 * Content asset inventory, checksum baseline, duplicate / high-risk title report,
 * and quarantine of legacy policy-risk Markdown files.
 *
 * Usage:
 *   node scripts/inventory-content/inventory.mjs [--dry-run] [--restore] [--root <dir>]
 *
 * Exit codes:
 *   0  success
 *   1  invalid configuration / runtime error
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(__dirname, '../..');

/**
 * Parse CLI flags. Unknown flags are rejected so scripts fail loudly instead of
 * silently ignoring typos.
 * @param {string[]} argv
 * @returns {{ root: string, dryRun: boolean, restore: boolean }}
 */
export function parseArgs(argv) {
  const options = { root: DEFAULT_ROOT, dryRun: false, restore: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--restore') options.restore = true;
    else if (arg === '--root') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('--root requires a directory path');
      }
      options.root = resolve(value);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

/**
 * Load and validate config/content-sources.json.
 * @param {string} root
 */
export function loadConfig(root) {
  const configPath = join(root, 'config', 'content-sources.json');
  if (!existsSync(configPath)) {
    throw new Error(`Missing config file: ${configPath}`);
  }
  let config;
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid JSON in ${configPath}: ${error.message}`);
  }
  if (!Array.isArray(config.riskTerms) || !Array.isArray(config.highRiskTerms)) {
    throw new Error('config.riskTerms and config.highRiskTerms must be arrays');
  }
  if (typeof config.archiveDir !== 'string' || !config.archiveDir) {
    throw new Error('config.archiveDir must be a non-empty string');
  }
  if (typeof config.inventoryReport !== 'string' || !config.inventoryReport) {
    throw new Error('config.inventoryReport must be a non-empty string');
  }
  if (typeof config.baselineFile !== 'string' || !config.baselineFile) {
    throw new Error('config.baselineFile must be a non-empty string');
  }
  return config;
}

/** Normalize a path to posix-style relative segments for glob-like matching. */
function toPosix(relPath) {
  return relPath.split(sep).join('/');
}

/**
 * Determine whether a relative POSIX path is excluded by config patterns.
 * Supports exact names, `dir/**` prefixes, and `*.ext` basename globs.
 * @param {string} posixPath
 * @param {string[]} exclude
 */
export function isExcluded(posixPath, exclude) {
  const segments = posixPath.split('/');
  const base = segments[segments.length - 1];
  return exclude.some((pattern) => {
    if (pattern.endsWith('/**')) return posixPath.startsWith(pattern.slice(0, -3) + '/');
    if (pattern.startsWith('*.')) return base.endsWith(pattern.slice(1));
    return posixPath === pattern || segments.includes(pattern);
  });
}

/** SHA-256 checksum of a file's raw bytes. */
export function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

/**
 * List root-level Markdown assets (non-recursive by design: root corpus only).
 * @param {string} root
 * @param {object} config
 */
export function scanRootMarkdown(root, config) {
  const entries = readdirSync(root, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .filter((entry) => !isExcluded(entry.name, config.exclude ?? []))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/**
 * Analyze title and body of a Markdown asset for policy-risk marketing terms.
 * @param {string} filename
 * @param {string} content
 * @param {object} config
 */
export function analyzeRisk(filename, content, config) {
  const title = filename.replace(/\.md$/i, '');
  const lowerAll = content.toLowerCase();
  const lowerTitle = title.toLowerCase();
  const riskHits = (config.riskTerms ?? []).filter((term) => lowerAll.includes(term.toLowerCase()));
  const highRiskHits = (config.highRiskTerms ?? []).filter((term) => lowerAll.includes(term.toLowerCase()));
  const titleHighRiskHits = (config.highRiskTerms ?? []).filter((term) => lowerTitle.includes(term.toLowerCase()));
  return {
    title,
    riskHits,
    highRiskHits,
    titleHighRiskHits,
    hasRisk: riskHits.length > 0 || highRiskHits.length > 0,
    isHighRisk: highRiskHits.length > 0 || titleHighRiskHits.length > 0,
  };
}

/** Build a structured inventory record for one file. */
export function buildRecord(root, name, config) {
  const filePath = join(root, name);
  const content = readFileSync(filePath, 'utf8');
  const risk = analyzeRisk(name, content, config);
  return {
    file: name,
    bytes: Buffer.byteLength(content, 'utf8'),
    sha256: sha256File(filePath),
    title: risk.title,
    ...risk,
  };
}

/**
 * Group records by sha256 to expose byte-identical duplicates.
 * @param {Array<{file: string, sha256: string}>} records
 */
export function findDuplicateGroups(records) {
  const byHash = new Map();
  for (const record of records) {
    const list = byHash.get(record.sha256) ?? [];
    list.push(record.file);
    byHash.set(record.sha256, list);
  }
  return [...byHash.entries()]
    .filter(([, files]) => files.length > 1)
    .map(([sha256, files]) => ({ sha256, files }))
    .sort((a, b) => b.files.length - a.files.length || a.sha256.localeCompare(b.sha256));
}

/**
 * Group records by normalized title signature to detect near-duplicate titles
 * (same topic suffix before `--` or same headline structure).
 * @param {Array<{title: string, file: string}>} records
 */
export function findDuplicateTitles(records) {
  const byTitle = new Map();
  for (const record of records) {
    const normalized = record.title
      .replace(/^20\d{2}\s*/, '')
      .replace(/[：:].*$/, '')
      .replace(/\s+/g, '')
      .toLowerCase();
    const list = byTitle.get(normalized) ?? [];
    list.push(record.file);
    byTitle.set(normalized, list);
  }
  return [...byTitle.entries()]
    .filter(([, files]) => files.length > 1)
    .map(([signature, files]) => ({ signature, files }))
    .sort((a, b) => a.signature.localeCompare(b.signature));
}

/** Write a file only when its content actually changes. */
function writeIfChanged(filePath, content) {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  if (existsSync(filePath) && readFileSync(filePath, 'utf8') === content) return false;
  writeFileSync(filePath, content, 'utf8');
  return true;
}

/** Render docs/content-inventory.md as a readable audit report. */
export function renderReport(records, duplicateHashes, duplicateTitles, config, moved) {
  const highRisk = records.filter((r) => r.isHighRisk);
  const clean = records.filter((r) => !r.hasRisk);
  const lines = [
    '# 内容资产盘点报告',
    '',
    `> 生成日期：${config.generatedAt} · 由 \`scripts/inventory-content/inventory.mjs\` 自动生成`,
    '',
    '## 概览',
    '',
    '| 指标 | 数值 |',
    '| --- | ---: |',
    `| 根目录 Markdown 总数 | ${records.length} |`,
    `| 高风险（命中 highRiskTerms） | ${highRisk.length} |`,
    `| 命中任意风险词 | ${records.filter((r) => r.hasRisk).length} |`,
    `| 未命中风险词 | ${clean.length} |`,
    `| 内容完全重复组（SHA-256） | ${duplicateHashes.length} |`,
    `| 标题结构重复组 | ${duplicateTitles.length} |`,
    `| 本次隔离文件数 | ${moved.length} |`,
    '',
    '## 重复内容报告',
    '',
    '### 完全重复（SHA-256 一致）',
    '',
  ];
  if (duplicateHashes.length === 0) {
    lines.push('无完全重复文件。', '');
  } else {
    lines.push('| SHA-256 | 文件数 | 文件列表 |', '| --- | ---: | --- |');
    for (const group of duplicateHashes) {
      lines.push(`| \`${group.sha256.slice(0, 16)}…\` | ${group.files.length} | ${group.files.map((f) => `\`${f}\``).join(', ')} |`);
    }
    lines.push('');
  }
  lines.push('### 标题结构重复', '');
  if (duplicateTitles.length === 0) {
    lines.push('无标题结构重复文件。', '');
  } else {
    lines.push('| 归一化标题 | 文件列表 |', '| --- | --- |');
    for (const group of duplicateTitles) {
      lines.push(`| \`${group.signature}\` | ${group.files.map((f) => `\`${f}\``).join(', ')} |`);
    }
    lines.push('');
  }
  lines.push('## 高风险标题清单', '');
  if (highRisk.length === 0) {
    lines.push('无高风险标题。', '');
  } else {
    lines.push('| 文件 | 风险词命中 | 标题命中 |', '| --- | --- | --- |');
    for (const record of highRisk) {
      lines.push(
        `| \`${record.file}\` | ${record.highRiskHits.join('、')} | ${record.titleHighRiskHits.join('、') || '—'} |`,
      );
    }
    lines.push('');
  }
  lines.push('## 全量文件清单与哈希基线', '');
  lines.push('| 文件 | 字节数 | SHA-256 | 风险等级 |', '| --- | ---: | --- | --- |');
  for (const record of records) {
    const level = record.isHighRisk ? '高风险' : record.hasRisk ? '风险' : '正常';
    lines.push(`| \`${record.file}\` | ${record.bytes} | \`${record.sha256}\` | ${level} |`);
  }
  if (moved.length > 0) {
    lines.push('', `## 本次隔离至 \`${config.archiveDir}\` 的文件`, '');
    for (const name of moved) lines.push(`- \`${name}\``);
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Restore archived Markdown files back to the repository root.
 * @param {string} root
 * @param {object} config
 * @param {boolean} dryRun
 */
export function restoreArchive(root, config, dryRun) {
  const archiveDir = resolve(root, config.archiveDir);
  if (!existsSync(archiveDir)) return [];
  const names = readdirSync(archiveDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
  for (const name of names) {
    const target = join(root, name);
    if (existsSync(target)) {
      throw new Error(`Cannot restore ${name}: target already exists at root`);
    }
    if (!dryRun) renameSync(join(archiveDir, name), target);
  }
  return names;
}

/** Main entry point. */
export function run(options = parseArgs(process.argv.slice(2))) {
  const { root, dryRun, restore } = options;
  const config = loadConfig(root);
  if (restore) {
    const restored = restoreArchive(root, config, dryRun);
    console.log(`[${dryRun ? 'dry-run' : 'restore'}] ${restored.length} file(s) from ${config.archiveDir}`);
    return { restored };
  }

  const rootFiles = scanRootMarkdown(root, config);
  const records = rootFiles.map((name) => buildRecord(root, name, config));
  const duplicateHashes = findDuplicateGroups(records);
  const duplicateTitles = findDuplicateTitles(records);
  const toQuarantine = config.quarantine?.enabled
    ? records.filter((r) => r.hasRisk).map((r) => r.file)
    : [];

  const moved = [];
  if (toQuarantine.length > 0) {
    const archiveDir = resolve(root, config.archiveDir);
    if (!dryRun) mkdirSync(archiveDir, { recursive: true });
    for (const name of toQuarantine) {
      const source = join(root, name);
      const target = join(archiveDir, name);
      if (existsSync(target)) {
        throw new Error(`Cannot quarantine ${name}: ${relative(root, target)} already exists`);
      }
      if (!dryRun) renameSync(source, target);
      moved.push(name);
    }
  }

  const report = renderReport(records, duplicateHashes, duplicateTitles, config, moved);
  const baseline = {
    version: config.version,
    generatedAt: config.generatedAt,
    algorithm: 'sha256',
    totalFiles: records.length,
    highRiskCount: records.filter((r) => r.isHighRisk).length,
    duplicateHashGroups: duplicateHashes.length,
    duplicateTitleGroups: duplicateTitles.length,
    quarantined: moved,
    files: records.map(({ file, bytes, sha256, isHighRisk, hasRisk }) => ({ file, bytes, sha256, isHighRisk, hasRisk })),
  };

  if (!dryRun) {
    writeIfChanged(resolve(root, config.inventoryReport), report);
    writeIfChanged(resolve(root, config.baselineFile), JSON.stringify(baseline, null, 2) + '\n');
  }
  console.log(
    `[${dryRun ? 'dry-run' : 'inventory'}] scanned=${records.length} highRisk=${baseline.highRiskCount} ` +
      `duplicateHashes=${duplicateHashes.length} duplicateTitles=${duplicateTitles.length} quarantined=${moved.length}`,
  );
  return { records, duplicateHashes, duplicateTitles, moved, baseline };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    run();
  } catch (error) {
    console.error(`inventory-content failed: ${error.message}`);
    process.exitCode = 1;
  }
}
