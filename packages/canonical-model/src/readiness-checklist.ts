import { z } from 'zod';

/**
 * CLOSE-2: the readiness checklist block, as a reader sees it. A gate (a
 * command, named by its capability ID) declares checks; each check is owned
 * by an engine and answers pass, fail or unknown with its exceptions; person
 * items are free text, a tick and a note per period. The block's SQL
 * (migration `close_readiness`) evaluates and decides; this module only
 * parses its answer and words it. Nothing here is specific to the books.
 */
export const ReadinessCheckSchema = z.object({
  key: z.string().regex(/^[a-z][A-Za-z0-9]*$/u),
  label: z.string(),
  owner: z.string(),
  order: z.int(),
  mode: z.enum(['required', 'acknowledgeable', 'shown']),
  timing: z.enum(['locked', 'snapshot']),
  refusal: z.string(),
  status: z.enum(['pass', 'fail', 'unknown']),
  count: z.int().nonnegative().nullable(),
  exceptions: z.array(z.unknown()).max(1000),
  detail: z.record(z.string(), z.unknown()),
});
export type ReadinessCheck = z.infer<typeof ReadinessCheckSchema>;

export const ReadinessItemSchema = z.object({
  item: z.uuid(),
  version: z.int().positive(),
  label: z.string(),
  done: z.boolean(),
  withdrawn: z.boolean(),
  note: z.string().nullable(),
  principal: z.uuid(),
  recordedAt: z.string(),
});
export type ReadinessItem = z.infer<typeof ReadinessItemSchema>;

/** Plain words for a check's state, as the person reads it. */
export function readinessStatusWords(check: ReadinessCheck): string {
  if (check.status === 'pass') return 'Passed';
  if (check.status === 'unknown')
    return check.mode === 'shown'
      ? 'Could not be read (shown only)'
      : 'Could not be read: blocks until it can';
  if (check.mode === 'shown') return `${check.count} found (shown only)`;
  return check.mode === 'required'
    ? `${check.count} found: blocks`
    : `${check.count} found: blocks unless acknowledged`;
}

/** The checks that keep a gate shut whatever a person acknowledges. */
export function readinessBlocking(
  checks: readonly ReadinessCheck[],
): ReadinessCheck[] {
  return checks.filter(
    (check) =>
      check.mode !== 'shown' &&
      (check.status === 'unknown' ||
        (check.mode === 'required' && check.status === 'fail')),
  );
}

/** The failing checks a person may acknowledge by the gate's digest. */
export function readinessAcknowledgeable(
  checks: readonly ReadinessCheck[],
): ReadinessCheck[] {
  return checks.filter(
    (check) => check.mode === 'acknowledgeable' && check.status === 'fail',
  );
}

/** The current person items a reader should still act on. */
export function readinessOpenItems(
  items: readonly ReadinessItem[],
): ReadinessItem[] {
  return items.filter((item) => !item.done && !item.withdrawn);
}
