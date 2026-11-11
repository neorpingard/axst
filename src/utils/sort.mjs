#!/usr/bin/env node
/**
 * Deterministic, locale-stable sorting helpers shared by the pipeline and
 * canonical-document layers. `zh-CN` collation is normalized with a UTF-16 code
 * unit tiebreaker so results are identical across Node/ICU builds.
 */

/** Compare two strings using zh-CN collation with a deterministic tiebreaker. */
