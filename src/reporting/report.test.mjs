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

