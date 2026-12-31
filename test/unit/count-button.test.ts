/**
 * COUNT-BUTTON-1: "Change how many" is written only on the page of a line,
 * whatever a company adds later, and what becomes of the button in a design
 * that was stored with it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { isLineType } from '../../packages/canonical-model/src/booking-kind.js';
import { RECORD_ACTION_DISPLAY_LIMIT } from '../../packages/customization/src/apply/shared.js';
import {
  draftSlotKind,
  slotKindTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  JIG_KIND,
  JIG_SLOT,
  JIG_STEPS,
  JOB,
  JOB_LINE,
  LINED_JOB_STEPS,
} from '../helpers/kind-count-steps.js';
import { entity, field, N, type Json } from '../helpers/proof-names.js';
import { appliedToStored } from '../helpers/stored-start.js';
import { tryStepsOn, type Step } from '../helpers/three-in-one-setup.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const accepted = (steps: readonly Step[]) => {
  const made = tryStepsOn(base, steps);
  assert.deepEqual(made.failed, []);
  return {
    authored: made.authored,
    chain: made.changes.map(({ patch }): CustomizationPatch => patch),
  };
};
const COUNT = '_jig_kind_changecount';
const actionsOn = (authored: Json, type: string) =>
  (
    (authored.surfaces as Json[]).find(
      (s) => s.surfaceId === `${N}surface.${type}_detail`,
    )!.composition as { actions: Json[] }
  ).actions;
const byKind = (authored: unknown, type: string) =>
  actionsOn(authored as Json, type)
    .map((a) => String(a.actionId))
    .filter((id) => id.includes('_jig_kind_'))
    .map((id) => id.split('_jig_kind_')[1])
    .sort();
const RECORD = ['cancel', 'choose', 'confirm', 'hold'];
const LINE = ['cancel', 'changecount', 'choose', 'confirm', 'hold'];

test('a record that is no line gets the four that work; its lines get all five', () => {
  const alone = accepted(JIG_STEPS).authored;
  assert.deepEqual(byKind(alone, JOB), RECORD);
  // Lines added later do not make the job a line: still none there.
  const lined = accepted(LINED_JOB_STEPS).authored;
  assert.deepEqual(byKind(lined, JOB), RECORD);
  assert.deepEqual(byKind(lined, JOB_LINE), LINE);
  // The operation stays, for a workflow, the assistant and the API.
  for (const authored of [alone, lined])
    assert.ok(
      (authored.operations as Json[]).some(
        (o) => o.operationId === `${N}operation.${JOB}${COUNT}`,
      ),
    );
});

test('the refusal and the page ask one question, of stored and of designed links', () => {
  const ownership = 'parentScopedChild';
  const stored = [{ sourceEntityId: 'a', targetEntityId: 'b', ownership }];
  const designed = [
    {
      sourceEntity: { targetId: 'a' },
      targetEntity: { targetId: 'b' },
      ownership,
    },
  ];
  for (const links of [stored, designed]) {
    assert.equal(isLineType(links, 'a'), true);
    assert.equal(isLineType(links, 'b'), false);
    assert.equal(
      isLineType([{ ...links[0], ownership: 'reference' }], 'a'),
      false,
    );
  }
});

test('a design stored with the button: another change leaves it, a platform upgrade or asking again takes it off', () => {
  const { authored, chain } = accepted(JIG_STEPS);
  // As it was stored before: the button of a line, on the page of the job.
  const button = JSON.parse(
    JSON.stringify(
      actionsOn(accepted(LINED_JOB_STEPS).authored, JOB_LINE).find((a) =>
        String(a.actionId).endsWith(COUNT),
      ),
    ).replaceAll(JOB_LINE, JOB),
  ) as Json;
  const old = structuredClone(authored);
  actionsOn(old, JOB).push({ ...button, orderKey: 9_000 });
  const stored = normalizeApplicationPackage(old);
  assert.deepEqual(byKind(stored, JOB), LINE);

  const changed = (
    from: typeof stored,
    before: readonly CustomizationPatch[],
    patch: unknown,
  ) => {
    const all = [...before, patch as CustomizationPatch];
    const made = appliedToStored(from, all);
    assert.ok(made.status === 'applied', JSON.stringify(made));
    return { all, design: normalizeApplicationPackage(made.authored) };
  };
  const other = changed(stored, chain, {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Remark', type: 'text' },
  });
  assert.ok(JSON.stringify(other.design).includes(field(`${JOB}_remark`)));
  assert.deepEqual(byKind(other.design, JOB), LINE);

  const upgraded = replayCustomizationPatches(base, other.all);
  assert.ok(upgraded.status === 'applied');
  assert.deepEqual(byKind(upgraded.authored, JOB), RECORD);

  const stopped = changed(
    stored,
    chain,
    draftSlotKind(slotKindTargets(stored), {
      action: 'stopByKind',
      slotId: JIG_SLOT,
    }),
  );
  const again = changed(
    stopped.design,
    stopped.all,
    draftSlotKind(slotKindTargets(stopped.design), {
      action: 'askByKind',
      slotId: JIG_SLOT,
      kind: entity(JIG_KIND),
      short: 'warn',
    }),
  );
  assert.deepEqual(byKind(again.design, JOB), RECORD);
});

test('a page with room for four more takes the asking on a record, and not on a line', () => {
  const full = (authored: Json, type: string, asking: string) => {
    const copy = structuredClone(authored);
    const actions = actionsOn(copy, type);
    while (actions.length < RECORD_ACTION_DISPLAY_LIMIT - 4)
      actions.push({
        ...actions[0],
        actionId: `${N}action.${type}_filler_${String(actions.length)}`,
      });
    return slotKindTargets(copy).find((t) => t.slotId === asking)!.problem;
  };
  const last = LINED_JOB_STEPS.length - 1;
  assert.equal(
    full(accepted(JIG_STEPS.slice(0, 2)).authored, JOB, JIG_SLOT),
    undefined,
  );
  assert.match(
    String(
      full(
        accepted(LINED_JOB_STEPS.slice(0, last)).authored,
        JOB_LINE,
        `${N}slot.${JOB_LINE}_jig`,
      ),
    ),
    /no room/u,
  );
});
