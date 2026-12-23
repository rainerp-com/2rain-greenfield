/**
 * COST-MANY-1: any number of record types can collect cost. The first one
 * takes the manual journal exactly as before; the next join without it, and
 * no design can point a journal, or a cost, at another type afterwards.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  applyCustomizationPatches,
  costObjectMember,
  costObjectTargets,
  customizationTargets,
  parseCustomizationPatch,
  preparePatchForRecording,
  recordCostJournal,
  renderReleaseDiff,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const JOB = NS + 'entity.custom_jobs';
const LET = NS + 'entity.custom_lets';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const apply = (authored: Row, change: unknown) => {
  const parsed = parseCustomizationPatch(change);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return applyCustomizationPatches(
    authored,
    [preparePatchForRecording((parsed as { patch: CustomizationPatch }).patch)],
    undefined,
    true,
  );
};
const applied = (authored: Row, change: unknown) => {
  const result = apply(authored, change);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as unknown as { authored: Row }).authored;
};
const types = applied(base, {
  kind: 'changeSet',
  patches: ['Jobs', 'Lets'].map((label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    companyAccessIndex: COMPANY_ACCESS_INDEX,
    fields: [{ type: 'text', label: 'Name', required: true }],
  })),
});
const FIRST = {
  kind: 'declareJournalCostObject',
  operationId: NS + 'operation.bookkeeping_draft_post',
  scope: 'line',
  entityId: JOB,
  relationId: NS + 'relation.custom_bookkeeping_draft_post_cost_object',
};
const one = applied(types, FIRST);

test('the first type is drafted to the same bytes as before; the next has no journal', () => {
  assert.equal(
    JSON.stringify(costObjectMember(types, JOB)),
    JSON.stringify(FIRST),
  );
  assert.equal(recordCostJournal(one), undefined);
  assert.deepEqual(costObjectMember(one, LET), {
    kind: 'declareJournalCostObject',
    entityId: LET,
  });
});

test('a second type collects costs and changes nothing of the first', () => {
  const two = applied(one, costObjectMember(one, LET));
  assert.deepEqual(two.costObjects, [{ entityId: JOB }, { entityId: LET }]);
  for (const key of Object.keys(one))
    if (key !== 'costObjects')
      assert.deepEqual(two[key], one[key], key + ' changed');
  const again = apply(two, costObjectMember(two, LET));
  assert.notEqual(again.status, 'applied', 'a type was added twice');
});

test('a journal that names one type cannot be pointed at another', () => {
  for (const relationId of [
    FIRST.relationId,
    // A link of its own would leave the first one in place, unused.
    NS + 'relation.custom_journal_lets',
  ])
    assert.notEqual(
      apply(one, { ...FIRST, entityId: LET, relationId }).status,
      'applied',
      'a design moved the journal of one record type to another',
    );
});

test('the journal, its scope and its link are named together or not at all', () => {
  for (const key of ['operationId', 'scope', 'relationId']) {
    const part: Row = { ...FIRST };
    delete part[key];
    assert.notEqual(
      parseCustomizationPatch(part).status,
      'parsed',
      'half a journal was accepted without ' + key,
    );
  }
});

test('Customize offers the types that do not collect costs, and the review says what changes', () => {
  assert.deepEqual(
    costObjectTargets(one as never).map((type) => type.entityId),
    [LET],
  );
  assert.deepEqual(
    customizationTargets(one as never).costObjectTargets?.map((t) => t.label),
    ['Lets'],
  );
  assert.equal(
    customizationTargets(base as never).costObjectTargets,
    undefined,
  );
  const lines = JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] },
      from: one,
      storage: [],
      to: applied(one, costObjectMember(one, LET)),
    } as never),
  );
  assert.match(lines, /Each Lets record can collect costs/u);
  assert.match(lines, /No cost already posted to another record moves/u);
});

test('a line table cannot collect costs beside its record', () => {
  const lined = applied(one, {
    kind: 'addLineTable',
    entity: LET,
    label: 'Extras',
    fields: [{ label: 'Note', type: 'text', required: true }],
  });
  const refused = apply(lined, {
    kind: 'declareJournalCostObject',
    entityId: LET + '_lines',
  });
  assert.notEqual(refused.status, 'applied', 'a line collects its own cost');
  assert.match(JSON.stringify(refused), /A line belongs to its record/u);
});

test('the form says that this change alone cannot be sent for review, and with what it can', async () => {
  const targets = customizationTargets(one as never);
  const { html } = await renderCustomizeScreen(
    {
      targets: () => Promise.resolve(targets),
      status: () =>
        Promise.resolve({
          rollbackAvailable: false,
          activeChain: [],
          activeFence: 1,
          upgrades: [],
          upgradeRefusal: null,
          activeReleaseId: 'r',
          patches: [],
        }),
    } as unknown as CustomizeScreenService,
    'http://local/?customize',
    null,
  );
  const form = /data-customize-form="collectCosts">([\s\S]*?)<\/form>/u.exec(
    html,
  )?.[1];
  assert.ok(form, 'the form is not on the screen');
  assert.match(form, /This change alone cannot be sent for review today/u);
  assert.match(
    form,
    /in one change with an invoice for the lines of the same/u,
  );
});
