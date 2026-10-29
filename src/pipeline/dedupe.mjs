#!/usr/bin/env node
/**
 * Stage 3 (dedupe): detect byte-identical duplicates (SHA-256) and near
 * duplicates (normalized title signature) in deterministic order, keeping the
 * first occurrence as canonical for each group.
 */
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Normalize a Markdown title into a signature for near-duplicate detection. */
