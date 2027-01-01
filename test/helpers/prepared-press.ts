/**
 * STANDING-YES-1: a person's yes to what a workflow prepared, by the engine behind
 * the button. `workflow-prepared-acts` presses the button on its page; in a large
 * design every publication takes a minute, so there the engine is asked by itself.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { canonicalizeAndHash } from '../../packages/canonical-model/src/index.js';
import type {
  StepAnswers,
  StepThing,
} from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY } from '../agent/agent-world.js';
import type { FlowDesk } from './workflow-flow-desk.js';
import { J } from './workflow-prepared-world.js';

export function preparedPress(desk: FlowDesk) {
  // The other test (workflow-prepared-acts) presses the button on its
  // page; here the engine behind that button is asked by itself, as every
  // publication of this large design takes a minute.
  const engine = desk.engines.of('sayYes')!;
  const prepared = async (
    what: string,
    entityId: string,
    recordId: string,
  ): Promise<StepThing> => {
    await desk.world.create('custom_nudge', {
      name: `${what} ${recordId}`,
    });
    await desk.work();
    const row = (
      await desk.as('manager', (answers, view) =>
        answers.open(view, { record: recordId }),
      )
    ).rows.at(-1);
    assert.ok(
      row,
      J(
        (
          await desk.pool.query(
            "SELECT status,reason FROM platform.workflow_runs WHERE status<>'COMPLETED'",
          )
        ).rows,
      ),
    );
    return {
      entityId,
      recordId,
      company: COMPANY,
      rowId: row.proposalId,
    };
  };
  const read = (thing: StepThing, typed: StepAnswers | null) =>
    desk.as('manager', async (_, view) => {
      assert.ok(await engine.may(view, thing, typed ?? {}));
      return engine.read(view, thing, typed ?? {}, {
        filled: typed !== null,
        search: {},
      });
    });
  const review = (answer: Awaited<ReturnType<typeof read>>) => {
    assert.ok(answer.kind === 'review', J(answer));
    return answer;
  };
  /** The yes to what was read, twice at once and then once more. */
  const agree = async (
    thing: StepThing,
    typed: StepAnswers,
    seen: { readonly agreed: unknown },
  ) => {
    const shown = canonicalizeAndHash(seen.agreed);
    const once = async () => {
      const now = await read(thing, typed);
      return now.kind !== 'review'
        ? now
        : desk.as('manager', () =>
            now.run({
              requestKey: randomUUID(),
              proof: now.proof?.() ?? null,
              stillAgreed: (again) =>
                J(canonicalizeAndHash(again)) === J(shown),
              carry: null,
            }),
          );
    };
    const both = await Promise.all([once(), once()]);
    assert.ok(
      both.some(({ kind }) => kind === 'done'),
      J(both),
    );
    await once();
  };
  return { prepared, read, review, agree };
}
