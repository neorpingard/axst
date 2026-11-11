#!/usr/bin/env node
/**
 * Deterministic, locale-stable sorting helpers shared by the pipeline and
 * canonical-document layers. `zh-CN` collation is normalized with a UTF-16 code
 * unit tiebreaker so results are identical across Node/ICU builds.
 */

/** Compare two strings using zh-CN collation with a deterministic tiebreaker. */
export function compareNames(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  const byLocale = left.localeCompare(right, 'zh-CN');
  if (byLocale !== 0) return byLocale;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Return a new array of strings sorted by canonical filename order. */
export function sortNames(values) {
  return [...values].sort(compareNames);
}
