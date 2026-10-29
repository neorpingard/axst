#!/usr/bin/env node
/**
 * Load and validate config/pipeline.json and merge it with the unified rules
 * policy so every stage shares one deterministic configuration source.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_SCHEMA_FILE, DEFAULT_SOURCES_FILE, loadPolicy } from '../rules/policy.mjs';
import { ERROR_CODES, PIPELINE_STAGES, fatalError, safeResolve } from './errors.mjs';

export const DEFAULT_PIPELINE_FILE = 'config/pipeline.json';

/** Load and validate the pipeline configuration file. */
export function loadPipelineConfig(root, options = {}) {
  const base = resolve(root);
  const configFile = options.configFile ?? DEFAULT_PIPELINE_FILE;
  const filePath = resolve(base, configFile);
  if (!existsSync(filePath)) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, `Missing pipeline config file: ${filePath}`);
  }
  let config;
  try {
    config = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, `Invalid JSON in ${filePath}: ${error.message}`);
  }
  return validatePipelineConfig(config, options);
}
