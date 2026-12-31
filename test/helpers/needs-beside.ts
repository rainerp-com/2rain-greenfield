/**
 * OUTSIDE-1-A2: the page's reader beside the action itself. A test that imports
 * this and names the kinds it presses is held to more than it says: before each
 * press of an action that asks something, "What this step still needs" is read
 * for the same person, and then the press says whether it was right. Nothing of
 * the test itself changes.
 *
 * Right is: the page says that something is missing, and the action refuses for
 * one of the very sentences; or it says that nothing is, and no rule of the
 * company's own refuses. Where the person may not be told, the page says so and
 * nothing is compared.
 */
import assert from 'node:assert/strict';
import { after } from 'node:test';

import type {
  NeedKind,
  StepNeeds,
} from '../../packages/canonical-model/src/step-needs.js';
import {
  parsePinnedOperationCatalog,
  SemanticOperationGateway,
} from '../../packages/runtime/src/semantic-operation-gateway.js';

import { COMPANY } from '../agent/agent-world.js';

const REFUSED = 'MODULE_TRANSITION_GUARD_REFUSED';
type Stood = 'met' | 'missing';

/** Somebody else writes there while it is pressed: no page can say so before. */
const BUSY = /Try again\.$/u;
/** Whether the reader and the press said the same; why not, in words. */
export function differs(
  { needs }: Pick<StepNeeds, 'needs'>,
  refused: string | null,
): string | null {
  if (refused !== null && BUSY.test(refused)) return null;
  if (needs.some(({ state }) => state === 'looked' || state === 'unread'))
    return null;
  // What depends on the press itself is said as that, and is not known.
  const sure = needs.filter(({ asked }) => asked === 'yes');
  const missing = sure.filter(({ state }) => state === 'missing');
  if (missing.length) {
    if (refused === null)
      return `${missing[0]!.kind} is missing, and it went on`;
    return missing.some(
      ({ sentence }) => sentence !== undefined && refused.includes(sentence),
    ) || needs.length > sure.length
      ? null
      : `it was refused for something else: ${refused}`;
  }
  return refused !== null &&
    needs.length === sure.length &&
    needs.every(({ state }) => state === 'met')
    ? `nothing is missing, and it was refused: ${refused}`
    : null;
}

let installed = false;
export function needsBeside(
  kinds: readonly NeedKind[],
  /** The company the records of the test belong to. */
  company: string = COMPANY,
): void {
  assert.ok(!installed, 'once in a file');
  installed = true;
  // A control changes the program on purpose and states what is red then; and
  // some of the tests alone may not press every kind both ways.
  if (process.env.EXPECTED_RED_RUN) return;
  const some = process.execArgv.some((one) =>
    one.startsWith('--test-name-pattern'),
  );
  const stood = new Map<NeedKind, Set<Stood>>();
  const { invoke } = SemanticOperationGateway.prototype;
  SemanticOperationGateway.prototype.invoke = async function (
    view,
    request,
    by,
  ) {
    const { operationId, input } = (request ?? {}) as {
      readonly operationId?: string;
      readonly input?: {
        readonly recordId?: string;
      };
    };
    const move = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((one) => one.operationId === operationId);
    const effect = move?.effect as
      | {
          readonly kind: string;
          readonly entity: { readonly targetId: string };
        }
      | undefined;
    if (effect?.kind !== 'transitionStateEffect' || !input?.recordId)
      return invoke.call(this, view, request, by);
    const entityId = effect.entity.targetId;
    const { recordId } = input;
    const page = async () =>
      (
        await this.whatIsNeeded(
          view,
          { entityId, recordId },
          [operationId!],
          company,
        )
      )?.[0];
    const told = await page();
    const press = await invoke.call(this, view, request, by).then(
      (result) => ({ result, refused: null }),
      (error: unknown) => ({ error, refused: refusalOf(error) }),
    );
    if (told) {
      let wrong =
        'error' in press && press.refused === null
          ? null
          : differs(told, press.refused);
      // Somebody changed it between the look and the refusal: the refusal wrote
      // nothing, so the page has to say the same as it now.
      const now = wrong !== null && press.refused !== null && (await page());
      if (now) wrong = differs(now, press.refused);
      assert.equal(wrong, null, `OUTSIDE-1-A2 beside ${operationId!}`);
      for (const { kind, state, asked } of told.needs)
        if (asked === 'yes' && (state === 'met' || state === 'missing'))
          stood.set(kind, (stood.get(kind) ?? new Set()).add(state));
    }
    if ('error' in press) throw press.error;
    return press.result;
  };
  after(() => {
    SemanticOperationGateway.prototype.invoke = invoke;
    for (const kind of some ? [] : kinds)
      assert.deepEqual(
        [...(stood.get(kind) ?? [])].sort(),
        ['met', 'missing'],
        `${kind} was not compared both ways`,
      );
  });
}
const refusalOf = (error: unknown): string | null => {
  for (
    let one = error as { code?: string; message?: string; cause?: unknown };
    one;
    one = one.cause as typeof one
  )
    if (one.code === REFUSED) return String(one.message);
  return null;
};
