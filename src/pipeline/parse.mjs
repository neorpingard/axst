#!/usr/bin/env node
/**
 * Stage 2 (parse): read raw bytes of each scanned Markdown file, validate UTF-8
 * decoding and size limits, and convert single-file failures into structured
 * audit errors so the batch continues.
 */
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ERROR_CODES, toAuditErrorRecord } from './errors.mjs';

/** Validate a decoded UTF-8 string by round-tripping through a TextDecoder. */
export function decodeUtf8Strict(buffer) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return decoder.decode(buffer);
}

/** Parse a single scanned descriptor into a content record. */
export function parseFile(context, descriptor) {
  const { root, config } = context;
  const { filename, archivePath, absolutePath, scope } = descriptor;
  const maxBytes = config.parse.maxBytes;
  try {
    let size;
    try {
      size = statSync(absolutePath).size;
    } catch (error) {
      throw toAuditErrorRecord(error, 'parse', ERROR_CODES.READ_FAILED, archivePath);
    }
    if (size > maxBytes) {
      throw {
        stage: 'parse',
        code: ERROR_CODES.FILE_TOO_LARGE,
        filename: archivePath,
        message: `File exceeds maxBytes (${size} > ${maxBytes}): ${archivePath}`,
      };
    }
    const raw = readFileSync(absolutePath);
    let content;
    try {
      content = decodeUtf8Strict(raw);
    } catch (error) {
      if (config.parse.rejectInvalidUtf8) {
        throw {
          stage: 'parse',
          code: ERROR_CODES.INVALID_UTF8,
          filename: archivePath,
          message: `Invalid UTF-8 content: ${archivePath}`,
          cause: error.message,
        };
      }
      content = raw.toString('utf8');
    }
    return {
      filename,
      archivePath,
      absolutePath,
      scope,
      bytes: raw.byteLength,
      sha256: createHash('sha256').update(raw).digest('hex'),
      content,
      title: filename.replace(/\.md$/i, ''),
    };
  } catch (error) {
    return {
      record: null,
      error: toAuditErrorRecord(error, 'parse', ERROR_CODES.PARSE_FAILED, archivePath),
    };
  }
}

/** Parse a batch of descriptors, collecting structured errors per file. */
export function parseBatch(context, descriptors) {
  const records = [];
  const errors = [];
  for (const descriptor of descriptors) {
    const outcome = parseFile(context, descriptor);
    if (outcome.error) errors.push(outcome.error);
    else records.push(outcome);
  }
  return { records, errors };
}
