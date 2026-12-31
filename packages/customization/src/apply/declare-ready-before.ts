import { withoutUnplacedPages } from '../../../canonical-model/src/placed-things.js';
import { engineCatalogue } from '../../../canonical-model/src/engine-sources.js';
import {
  MAX_READY_CHECKS,
  pressedTypeOf,
  readyBeforeOf,
  readyCheckProblem,
  readyKey,
  hasAYes,
  noPlaceForAReason,
  readyPressRefusal,
  type ReadyBefore,
  type ReadyCheck,
} from '../../../canonical-model/src/ready-before.js';
import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** CLOSE-LIST-1: one check of one press, written, changed or taken off. It writes
 * nothing else: no list, no right, no value. */
export function applyReadyBefore(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareReadyBefore' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_READY_BEFORE_INVALID', sentence);
  const operation = list(authored, 'operations').find(
    (one) => one.operationId === patch.step,
  );
  const label = String(operation?.label ?? patch.step);
  const all = readyBeforeOf(authored);
  const now = all.find((one) => one.operationId === patch.step);
  const check: ReadyCheck = {
    surfaceId: patch.list,
    ...(patch.view && { viewId: patch.view }),
    ...(patch.until && { untilColumnId: patch.until }),
    ...(patch.link && { linkId: patch.link }),
    ...(patch.who && { whoColumnId: patch.who }),
    ...(patch.due && { dueColumnId: patch.due }),
    ...(patch.past && { mayPass: true as const }),
  };
  const key = readyKey(check);
  const had = now?.checks.find((one) => readyKey(one) === key);
  const write = (checks: readonly ReadyCheck[]) => {
    const next: ReadyBefore[] = [
      ...all.filter((one) => one.operationId !== patch.step),
      ...(checks.length ? [{ operationId: patch.step, checks }] : []),
    ];
    if (next.length) authored.readyBefore = next as unknown as Json[];
    else delete authored.readyBefore;
    return null;
  };
  const others = (now?.checks ?? []).filter((one) => readyKey(one) !== key);
  // A check that cannot be asked any more can always be taken off.
  if (patch.remove)
    return had
      ? write(others)
      : refuse(`“${label}” does not wait for this list.`);
  if (!operation)
    return refuse(`Choose a step that is in use (${patch.step}).`);
  const why = readyPressRefusal(
    authored,
    patch.step,
    guardableMachineIds(authored as never),
  );
  if (why) return refuse(`“${label}” cannot wait for a list, because ${why}.`);
  if (check.mayPass && !hasAYes(operation))
    return refuse(noPlaceForAReason(label));
  const problem = readyCheckProblem(
    withoutUnplacedPages(authored),
    check,
    engineCatalogue(authored).sources,
    pressedTypeOf(authored, operation as never),
  );
  if (problem) return refuse(problem);
  const same = (one: ReadyCheck) =>
    JSON.stringify(Object.entries(one).sort()) ===
    JSON.stringify(Object.entries(check).sort());
  if (had && same(had))
    return refuse(`“${label}” already waits for this list in this way.`);
  if (!had && others.length >= MAX_READY_CHECKS)
    return refuse(
      `“${label}” already waits for ${String(MAX_READY_CHECKS)} lists. Take one off first.`,
    );
  return write(
    had
      ? now!.checks.map((one) => (readyKey(one) === key ? check : one))
      : [...others, check],
  );
}
