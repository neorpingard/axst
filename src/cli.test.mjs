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
