#!/usr/bin/env node
/**
 * Stage 4 (risk): classify each unique parsed record with the unified rules
 * policy and derive the review status. Per-file classification failures are
 * captured as structured errors and skipped.
 */
import { classifyRisk, deriveReviewStatus, isValidLegacyFilename, parseLegacyFilename, resolveArchivePath } from '../rules/policy.mjs';
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Classify one parsed record and return a schema-valid document record. */
