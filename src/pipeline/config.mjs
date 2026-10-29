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

/** Validate stage order, source rules, dedupe settings, report paths and exit codes. */
export function validatePipelineConfig(config, options = {}) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'Pipeline config must be an object');
  }
  if (!Number.isInteger(config.version) || config.version < 1) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'pipeline.version must be a positive integer');
  }
  if (typeof config.generatedAt !== 'string' || !config.generatedAt.trim()) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'pipeline.generatedAt must be a non-empty string');
  }
  if (
    !Array.isArray(config.stages) ||
    config.stages.length !== PIPELINE_STAGES.length ||
    config.stages.some((stage, index) => stage !== PIPELINE_STAGES[index])
  ) {
    throw fatalError(
      'scan',
      ERROR_CODES.INVALID_CONFIG,
      `pipeline.stages must be exactly ${PIPELINE_STAGES.join(' -> ')}`,
    );
  }
  const sources = config.sources;
  if (!sources || typeof sources !== 'object') {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'pipeline.sources must be an object');
  }
  if (typeof sources.archiveDir !== 'string' || !sources.archiveDir.trim()) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'pipeline.sources.archiveDir must be a non-empty string');
  }
  if (!Array.isArray(sources.extensions) || sources.extensions.length === 0 || !sources.extensions.every((ext) => typeof ext === 'string' && ext.startsWith('.'))) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'pipeline.sources.extensions must be a non-empty array of extensions');
  }
  if (!Array.isArray(sources.exclude) || !sources.exclude.every((pattern) => typeof pattern === 'string')) {
    throw fatalError('scan', ERROR_CODES.INVALID_CONFIG, 'pipeline.sources.exclude must be a string array');
  }
  const parse = config.parse ?? {};
  if (!Number.isInteger(parse.maxBytes) || parse.maxBytes <= 0) {
    throw fatalError('parse', ERROR_CODES.INVALID_CONFIG, 'pipeline.parse.maxBytes must be a positive integer');
  }
  if (typeof parse.rejectInvalidUtf8 !== 'boolean') {
    throw fatalError('parse', ERROR_CODES.INVALID_CONFIG, 'pipeline.parse.rejectInvalidUtf8 must be a boolean');
  }
  const dedupe = config.dedupe ?? {};
  if (dedupe.exactBy !== 'sha256' || dedupe.nearBy !== 'normalizedTitle') {
    throw fatalError('dedupe', ERROR_CODES.INVALID_CONFIG, 'pipeline.dedupe must use sha256 and normalizedTitle');
  }
  const reports = config.reports;
  if (!reports || typeof reports !== 'object') {
    throw fatalError('report', ERROR_CODES.INVALID_CONFIG, 'pipeline.reports must be an object');
  }
  for (const key of ['dir', 'json', 'markdown', 'errors']) {
    if (typeof reports[key] !== 'string' || !reports[key].trim()) {
      throw fatalError('report', ERROR_CODES.INVALID_CONFIG, `pipeline.reports.${key} must be a non-empty string`);
    }
    safeResolve(options.root ?? '.', reports[key], `pipeline.reports.${key}`);
  }
  const exitCodes = config.exitCodes ?? {};
  for (const key of ['success', 'fileErrors', 'fatal']) {
    if (!Number.isInteger(exitCodes[key]) || exitCodes[key] < 0) {
      throw fatalError('report', ERROR_CODES.INVALID_CONFIG, `pipeline.exitCodes.${key} must be a non-negative integer`);
    }
  }
  return config;
}

/** Load both the pipeline config and the rules policy for a project root. */
export function loadPipeline(root, options = {}) {
  const pipelineConfig = loadPipelineConfig(root, options);
  const policy = loadPolicy(root, {
    sourcesFile: options.sourcesFile ?? DEFAULT_SOURCES_FILE,
    schemaFile: options.schemaFile ?? DEFAULT_SCHEMA_FILE,
  });
  return {
    root: resolve(root),
    config: pipelineConfig,
    policy,
    generatedAt: options.generatedAt ?? pipelineConfig.generatedAt,
    dryRun: Boolean(options.dryRun),
  };
}

/** Match a POSIX relative path against exclude globs (`name`, `*.ext`, `dir/**`). */
export function isExcludedPath(posixPath, exclude) {
  const segments = posixPath.split('/');
  const base = segments[segments.length - 1];
  return exclude.some((pattern) => {
    if (pattern.endsWith('/**')) return posixPath.startsWith(pattern.slice(0, -3) + '/');
    if (pattern.startsWith('*.')) return base.endsWith(pattern.slice(1));
    return posixPath === pattern || segments.includes(pattern);
  });
}
