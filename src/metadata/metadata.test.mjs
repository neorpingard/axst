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

