#!/usr/bin/env node
/**
 * Metadata layer: canonical IDs and the immutable legacy-filename mapping table.
 * Mapping is sorted by legacy filename (zh-CN) and assigned sequential IDs so
 * historical references remain stable and traceable.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isValidCanonicalId, isValidLegacyFilename } from '../rules/policy.mjs';

export const ID_MAP_FILE = 'config/canonical-id-map.json';
export const DEFAULT_PREFIX = 'axst-legacy-';
export const ID_SEQUENCE = /^axst-legacy-(\d{4})$/;

/** Validate the mapping table shape, uniqueness, and identifier syntax. */
