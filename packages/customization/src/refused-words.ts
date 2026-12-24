import { COMPILER_DIAGNOSTIC_COPY } from '../../compiler/src/diagnostics.js';

/**
 * PAIRS-FIX-1: what a person reads when the compiler or the model refuses a
 * change: the refusal's own sentence, or what to do when it is only a code.
 * Undefined when the diagnostics say nothing of their own (the general rule
 * of a code is written for whoever reads the log), so the caller keeps its
 * own words. The diagnostics themselves stay as they are.
 */
export function refusedWords(
  diagnostics: readonly unknown[],
): string | undefined {
  const general = new Set<string>(
    Object.values(COMPILER_DIAGNOSTIC_COPY).map(({ rule }) => rule),
  );
  const said = diagnostics.flatMap((one) => {
    const { rule, acceptedAlternative } = (one ?? {}) as {
      readonly rule?: unknown;
      readonly acceptedAlternative?: unknown;
    };
    if (typeof rule !== 'string' || general.has(rule)) return [];
    // A bare code, such as `lineStock.approval`: its words are beside it.
    const words = /^[\w.:]+$/u.test(rule) ? acceptedAlternative : rule;
    return typeof words === 'string' && /\s/u.test(words) ? [words] : [];
  });
  return said.length ? [...new Set(said)].slice(0, 2).join(' ') : undefined;
}
