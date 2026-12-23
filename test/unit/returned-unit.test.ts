/**
 * GREEN-TAG-1, without a database: a step that opens a record, a move that
 * waits for its own lines, parts and clocks, and more stages for editing.
 * The Customize form, the assistant and the company of the clicked journeys
 * draft the same members; what cannot work is refused before publish.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  editStageForms,
  editStagesSubmission,
  openedRecordForms,
  openedRecordSubmission,
  ownWorkForms,
  ownWorkSubmission,
} from '../../apps/web/src/customize-screen.js';
import { openedRecordsProblem } from '../../packages/canonical-model/src/opened-record.js';
import type { CustomizationTargets } from '../../packages/customization/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  draftEditStages,
  draftOpenedRecord,
  draftOpenedRecordRemoval,
  draftPatchFromRequest,
  DRAFT_CUSTOMIZATION_TOOL,
  editStageSentences,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { openedRecordLines } from '../../packages/customization/src/opened-record.js';
import { firstMoveRefusal } from '../../packages/runtime/src/opened-record-run.js';
import {
  CHECK_TYPES,
  composeReturnedUnit,
  RETURNED_UNIT_STEPS,
} from '../helpers/returned-unit-setup.js';
import {
  composeSteps,
  entity,
  field,
  normalized,
  relation,
  STEPS,
  TYPES,
} from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const full = composeReturnedUnit();
/** The same company before its first step opens a record or waits. */
const bare = composeSteps([
  ...STEPS,
  ...RETURNED_UNIT_STEPS.filter((s) => !/ opens custom_| waits/u.test(s.name)),
]);
const targetsOf = (authored: Row) =>
  customizationTargets(normalized(authored) as never) as CustomizationTargets;
const before = targetsOf(bare.authored);
const memberNamed = (name: RegExp) => {
  const found = full.changes.filter((c) => name.test(c.name));
  assert.equal(found.length, 1, `${String(name)}: ${String(found.length)}`);
  return found[0]!.patch;
};
const parsed = (member: unknown) => {
  const result = parseCustomizationPatch(member);
  assert.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 600));
  return result.patch;
};
async function assistant(kind: string, input: unknown) {
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
    { name: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await draftPatchFromRequest(
    {
      modelId: 'returned-unit-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Make the change the owner asked for',
    before,
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 600),
  );
  return result.patch;
}
/** What a browser submits for one rendered form, with `set` chosen. */
function submitted(html: string, set: Readonly<Record<string, string>>) {
  const form: Record<string, string> = {};
  for (const [, name, value] of html.matchAll(
    /<input type="hidden" name="([^"]*)" value="([^"]*)">/gu,
  ))
    form[name!] = value!;
  for (const [, name, options] of html.matchAll(
    /<select name="([^"]*)">(.*?)<\/select>/gu,
  )) {
    const all = [
      ...options!.matchAll(/<option value="([^"]*)"( selected)?>/gu),
    ];
    form[name!] = (all.find((o) => o[2]) ?? all[0])![1]!;
  }
  for (const [name, value] of Object.entries(set)) {
    assert.ok(html.includes(`name="${name}"`), `the form has no ${name}`);
    form[name] = value;
  }
  return form as never;
}
const { unit, rental, job } = TYPES;
const { check } = CHECK_TYPES;

test('the form, the assistant and the company draft the same opened record', async () => {
  const wanted = memberNamed(/^\/\^Return\/u opens /u) as unknown as {
    operation: string;
    opens: {
      header: { to: string; from: string }[];
      links: { relationId: string; to: string }[];
      lines: Row & { map: { to: string; from: string }[] };
      moves: string[];
    };
  };
  const target = before.openedRecords!.find(
    (t) => t.operation === wanted.operation && t.opens.id === entity(check),
  )!;
  const html = openedRecordForms([target]);
  assert.match(
    html,
    /If it cannot be opened, .* is refused and nothing changes/u,
  );
  const key = target.lines.find((l) => /^Questions/u.test(l.fromLabel))!.key;
  const form = submitted(html, {
    ...Object.fromEntries(
      wanted.opens.header.map((c) => [`copy:${c.to}`, c.from]),
    ),
    lines: key,
    ...Object.fromEntries(
      wanted.opens.lines.map.map((c) => [`line ${key}:${c.to}`, c.from]),
    ),
    ...Object.fromEntries(wanted.opens.moves.map((m) => [`first:${m}`, 'on'])),
  });
  const choice = openedRecordSubmission(form);
  const drafted = parsed(
    draftOpenedRecord(before.openedRecords!, wanted.operation, choice),
  );
  const sorted = (patch: unknown) => {
    const { opens, ...rest } = patch as typeof wanted;
    const by = (a: { to: string }, b: { to: string }) =>
      a.to.localeCompare(b.to);
    return {
      ...rest,
      opens: { ...opens, header: [...opens.header].sort(by) },
    };
  };
  assert.deepEqual(sorted(drafted), sorted(wanted));
  assert.deepEqual(
    await assistant('addLinkedStep', {
      kind: 'addLinkedStep',
      entity: entity(rental),
      action: target.action,
      operation: wanted.operation,
      opens: choice,
    }),
    drafted,
  );
});

test('an opened record takes only listed fields, and every required one', () => {
  const target = before.openedRecords!.find(
    (t) => t.entityId === entity(check) && t.opens.id === entity(job),
  )!;
  const draft = (more: Row) =>
    draftOpenedRecord(before.openedRecords!, target.operation, {
      record: target.opens.id,
      link: target.links[0]!.id,
      ...more,
    });
  assert.throws(() => draft({}), /is required on Jobs/u);
  assert.throws(
    () => draft({ copies: [{ to: field('no_such'), from: field('none') }] }),
    /Copy only from a listed field/u,
  );
  assert.throws(
    () => draft({ link: relation('no_such') }),
    /Choose the link of Jobs to Unit checks/u,
  );
  assert.throws(
    () =>
      draftOpenedRecord(before.openedRecords!, target.operation, {
        record: entity(unit),
        link: target.links[0]!.id,
      }),
    /Choose a listed step/u,
  );
});

test('every step that opens a record passes the compiler’s rule; a broken one is named', () => {
  const definition = normalized(full.authored) as unknown as Row;
  assert.equal(openedRecordsProblem(definition as never), null);
  const broken = structuredClone(definition);
  const step = (broken.operations as Row[]).find((o) => o.opens)!;
  (step.opens as { links: Row[] }).links[0]!.relationId = relation('gone');
  assert.ok(openedRecordsProblem(broken as never));
});

test('the approver reads what a step opens, and that taking it off leaves records alone', () => {
  const [from, to] = [normalized(bare.authored), normalized(full.authored)];
  const said = openedRecordLines(from, to).join('\n');
  assert.match(
    said,
    /When a person confirms Not usable on a Unit checks, the same confirmation also opens one Jobs record linked to it\./u,
  );
  assert.match(said, /whose Stage is Fail\./u);
  assert.match(said, /reads them there, also without a right to read where/u);
  assert.match(said, /is refused and nothing changes\./u);
  const removals = targetsOf(full.authored).openedRecordRemovals!;
  assert.equal(removals.length, 3);
  assert.equal(
    draftOpenedRecordRemoval(removals, removals[0]!.operation).remove,
    true,
  );
  assert.match(
    openedRecordLines(to, from).join('\n'),
    /no longer opens a Jobs record\. Records already opened stay\./u,
  );
});

test('the owner reads until when the opened record has the unit, and when nobody has it', () => {
  const [from, to] = [normalized(bare.authored), normalized(full.authored)];
  const said = openedRecordLines(from, to).join('\n');
  assert.match(
    said,
    /until it is cancelled, archived or in a stage from which no action leads on\. A last stage with an action such as “Reopen” keeps it until the record is archived\./u,
  );
  const nobody =
    /The Unit checks record does not have the Fleet units that came back until an action of the Unit checks record takes it: until then, unless another record has it,/u;
  assert.doesNotMatch(said, nobody);
  const without = structuredClone(to) as unknown as { operations: Row[] };
  for (const { opens } of without.operations)
    if (opens) delete (opens as Row).moves;
  assert.match(openedRecordLines(from, without).join('\n'), nobody);
});

test('the form and the assistant draft the same waits for lines, parts and clocks', async () => {
  const guards = before.guardMoves!;
  const waits = async (
    type: string,
    action: string,
    name: RegExp,
    choice: Row,
  ) => {
    const target = guards.find((g) => g.entityId === entity(type))!;
    const wanted = memberNamed(name) as unknown as Row;
    const requires = ownWorkSubmission(target, choice as never);
    assert.deepEqual(
      parsed({ kind: 'guardMove', entity: entity(type), action, requires }),
      wanted,
    );
    const { kind, ...rest } = requires as unknown as Row;
    assert.deepEqual(
      await assistant('guardMove', {
        kind: 'guardMove',
        entity: entity(type),
        action: target.moves.find((m) => m.label === action)!.operationId,
        [String(kind)]: kind === 'linesIn' ? rest : true,
      }),
      wanted,
    );
    return ownWorkForms(target).join('');
  };
  await waits(job, 'Return unit to service', /waits: partsTaken/u, {
    requires: 'partsTaken',
  });
  await waits(job, 'Return unit to service', /waits: clocksStopped/u, {
    requires: 'clocksStopped',
  });
  const table = guards
    .find((g) => g.entityId === entity(check))!
    .lineAnswers!.find((t) => t.label === 'Answers')!;
  const stage = table.choices.find((c) => c.label === 'Stage')!;
  const html = await waits(check, 'Ready', /^Ready waits for Stage/u, {
    requires: 'linesIn',
    lines: table.relationId,
    field: stage.fieldId,
    when: table.flags.find((f) => f.label === 'Must pass')!.fieldId,
    ...Object.fromEntries(
      stage.options
        .filter((o) => ['Pass', 'Not applicable'].includes(o.label))
        .map((o) => [`answer:${o.id}`, 'on']),
    ),
  });
  assert.match(html, /Only lines marked Must pass/u);
  // A type nobody clocks in on, or without parts, is not offered the rule.
  const none = guards.find((g) => g.entityId === entity(check))!;
  assert.equal(
    ownWorkSubmission(none, { requires: 'partsTaken' } as never),
    null,
  );
  assert.equal(
    ownWorkSubmission(none, { requires: 'clocksStopped' } as never),
    null,
  );
});

test('the form and the assistant open the same further stage for editing', async () => {
  const targets = before.editStages!;
  const target = targets.find((t) => t.entity === entity(check))!;
  assert.deepEqual(target.open, ['New']);
  // Ready, Usable with a note and Not usable are ends: they stay closed.
  assert.deepEqual(target.stages, ['Being checked']);
  const form = submitted(editStageForms([target]), {
    'edit:Being checked': '1',
  });
  const member = parsed(
    draftEditStages(targets, target.entity, editStagesSubmission(form)),
  );
  assert.deepEqual(await assistant('extendLifecycle', member), member);
  assert.throws(
    () => draftEditStages(targets, target.entity, ['Ready']),
    /Tick at least one of these stages of Unit checks: Being checked\./u,
  );
  // An order that needs an approval is not offered.
  assert.ok(!targets.some((t) => t.entity === entity(rental)));
  assert.match(
    editStageSentences(
      normalized(composeSteps(STEPS).authored),
      normalized(full.authored),
    ).join('\n'),
    /^Jobs and its lines can also be edited while it is Unit in repair\./u,
  );
});

test('why no first move can be made: one true sentence for each reason, and never a stage or a right that is not it', () => {
  const say = (...outcomes: readonly string[]) =>
    firstMoveRefusal(
      'Unit checks',
      outcomes.map((outcome) => ({
        operationId: 'one',
        outcome,
        linked: 'Send to repair',
      })),
    );
  assert.match(
    say('wrongState', 'wrongState'),
    /in a stage none of the first/u,
  );
  assert.match(
    say('wrongState', 'needsApproval'),
    /needs an approval for “Send/u,
  );
  assert.match(
    say('needsApproval', 'permission'),
    /^You need permission for “S/u,
  );
  assert.match(
    say('wrongState', 'unavailable'),
    /cannot be found, or you may/u,
  );
  assert.match(say('linkEmpty'), /the new Unit checks record has none/u);
  assert.match(say('notNamed'), /a person confirms on the record's page/u);
  // An outcome this sentence does not know names no reason of its own.
  for (const outcome of ['refused', 'rule', 'stale', 'notStarted', 'later'])
    assert.equal(
      say('wrongState', outcome),
      'Its first move also does “Send to repair” on the record it links to, which is not possible there now. Open that record to see why.',
    );
  assert.equal(
    say(),
    'None of the first moves of Unit checks can be made now.',
  );
});
