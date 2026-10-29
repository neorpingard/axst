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
