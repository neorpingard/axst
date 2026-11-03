#!/usr/bin/env node
/**
 * Unified audit CLI entrypoint.
 * Runs the deterministic pipeline once for all Markdown assets and prints a
 * structured summary with the batch exit code.
 *
 * Usage:
 *   node src/cli/audit.mjs [--dry-run] [--root <dir>] [--config <file>] [--generated-at <date>]
 *
 * Exit codes:
 *   0  success (no per-file errors)
 *   2  one or more per-file errors (batch completed)
 *   1  fatal configuration or runtime error
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPipeline } from '../pipeline/config.mjs';
import { runAuditSafely } from '../pipeline/run.mjs';
import { helpText, parseArgs } from './args.mjs';

/** Format the console summary for an audit run. */
export function formatSummary(result, context) {
  const { summary } = result.payload;
  const tag = context.dryRun ? 'dry-run' : 'audit';
  return (
    `[${tag}] scanned=${summary.scanned} unique=${summary.unique} ` +
    `exactDuplicates=${summary.exactDuplicates} nearDuplicates=${summary.nearDuplicates} ` +
    `errors=${summary.errors} exitCode=${result.exitCode}`
  );
}

/** Execute the CLI with an explicit argv (testable without spawning a process). */
export function main(argv = process.argv.slice(2), io = { log: console.log, error: console.error }) {
  try {
    const options = parseArgs(argv);
    if (options.help) {
      io.log(helpText());
      return 0;
    }
    let context = null;
    const { result, fatal } = (() => {
      try {
        context = loadPipeline(options.root, {
          configFile: options.configFile,
          generatedAt: options.generatedAt,
          dryRun: options.dryRun,
        });
        if (options.stages.length !== context.config.stages.length) {
          return { result: null, fatal: null };
        }
        return runAuditSafely(context);
      } catch (error) {
        return { result: null, fatal: error.stage ? error : null };
      }
    })();
    if (fatal) {
      io.error(`[${fatal.stage}] ${fatal.code}: ${fatal.message}`);
      return context?.config?.exitCodes?.fatal ?? 1;
    }
    if (result === null && context) {
      io.log(`[stage] ${options.stages[0]} validated`);
      return context.config.exitCodes.success;
    }
    io.log(formatSummary(result, context));
    for (const error of result.errors) {
      io.error(`[${error.stage}] ${error.code} ${error.filename ?? '-'}: ${error.message}`);
    }
    return result.exitCode;
  } catch (error) {
    io.error(`audit failed: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
