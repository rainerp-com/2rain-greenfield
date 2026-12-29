/**
 * BILL-FIRST-1, "no other record says the same", without a database: what is
 * told to whom, what cannot be asked, and what the form offers.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { MOVE_CONDITION_SENTENCES } from '../../packages/canonical-model/src/move-condition.js';
import {
  draftedRecordFact,
  recordFactOffers,
} from '../../packages/customization/src/record-fact-draft.js';
import { noOtherFact } from '../../packages/postgres-provider/src/same-record.js';
import {
  application,
  billFirstDesign,
  id,
  onePaper,
  R,
} from '../helpers/bill-first-design.js';
import { changed } from '../helpers/part-for-record-designs.js';

const paper = id('entity', R.paper);
const number = id('field', `${R.paper}_number`);
const supplier = id('relation', `${R.paper}_supplier`);
const base = billFirstDesign();

/** Asked of a database that answers these rows, one statement after another. */
const asked = (
  answers: readonly (readonly object[])[],
  { reads = true, theirs = true, title = 'P-7' as string | null } = {},
) => {
  let at = 0;
  return noOtherFact({
    client: {
      query: () => Promise.resolve({ rows: answers[at++] ?? [] }),
    },
    storage: {
      entities: [
        {
          entityId: paper,
          physicalTableName: 'papers',
          recordIdentity: { column: 'record_id' },
          legalEntity: { column: 'legal_entity_id' },
          archive: { archivedAtColumn: 'archived_at' },
          columns: [
            { canonicalFieldId: number, physicalName: 'number' },
            { canonicalFieldId: 'state', physicalName: 'state' },
          ],
        },
      ],
      relations: [
        {
          relationId: supplier,
          sourceEntityId: paper,
          targetEntityId: 'party',
          relationColumn: { physicalName: 'supplier_id' },
        },
      ],
    },
    given: { recordId: 'this', subject: 'Paper P-8' },
    condition: {
      kind: 'noOther',
      entityId: paper,
      parts: [
        { id: supplier, label: 'Supplier', on: 'link' },
        { id: number, label: 'Number', on: 'text' },
      ],
      stateFieldId: 'state',
      stateIds: ['booked'],
      readQueryId: 'get',
      otherwise: 'refuse',
    },
    names: {
      type: () => 'Reed paper',
      state: () => 'Booked',
      mayRead: () => reads,
      isTheirs: () => Promise.resolve(theirs),
      title: () => Promise.resolve(title),
    },
  } as unknown as Parameters<typeof noOtherFact>[0]);
};
const SAYS = [{ company: 'c', said: ['s', 'inv-7'] }];
const OTHER = [{ id: 'other', state: 'booked' }];

test('which one it is, is told only to a person who may read it', async () => {
  assert.equal(
    (await asked([SAYS, [{ mine: true }], OTHER]))?.sentence,
    'Another Reed paper record with this Supplier and Number is Booked already (P-7).',
  );
  for (const less of [
    { reads: false },
    // Of these records the person sees only their own, and this is none.
    { theirs: false },
    { title: null },
  ]) {
    const told = await asked([SAYS, [{ mine: true }], OTHER], less);
    assert.deepEqual(told, {
      sentence: 'Another one is Booked already.',
      value: null,
    });
  }
  assert.equal(await asked([SAYS, [{ mine: true }], []]), null);
});

test('an empty part is asked for, and a key somebody holds is not waited for', async () => {
  assert.equal(
    (await asked([[{ company: 'c', said: ['s', null] }]]))?.sentence,
    '“Number” on Paper P-8 is empty, so nobody can tell whether it was entered before. Fill it in first.',
  );
  await assert.rejects(
    async () => asked([SAYS, [{ mine: false }]]),
    new RegExp(MOVE_CONDITION_SENTENCES.busy('Paper P-8').slice(0, 40), 'u'),
  );
});

test('it is chosen from texts, dates, links and stages of the type', () => {
  assert.ok(application(onePaper(base)).compiled);
  const offers = recordFactOffers(base, paper);
  const stage = (label: string) =>
    offers.sameable!.states.find((one) => one.label === label)!.id;
  assert.deepEqual(
    draftedRecordFact(
      { noOther: { same: [number, supplier], states: [stage('Booked')] } },
      offers,
    ),
    { kind: 'noOther', same: [number, supplier], states: ['Booked'] },
  );
  assert.throws(
    () =>
      draftedRecordFact(
        { noOther: { same: ['x'], states: [stage('Booked')] } },
        offers,
      ),
    /Choose listed texts, dates or links/u,
  );
  const ask =
    (requires: object, more = {}) =>
    () =>
      changed(base, {
        kind: 'guardMove',
        entity: paper,
        action: 'Book it',
        requires: { kind: 'noOther', ...requires },
        ...more,
      });
  assert.throws(
    ask({ same: [number], states: ['Gone'] }),
    /has no such stage/u,
  );
  assert.throws(
    ask({
      same: [id('field', `${R.paper}_lines_quantity`)],
      states: ['Booked'],
    }),
    /no such text, date or link/u,
  );
  assert.throws(
    ask({ same: [number], states: ['Booked'] }, { otherwise: 'warn' }),
    /never only warned about/u,
  );
});
