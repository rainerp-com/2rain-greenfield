/** CODE-READ-1: a query in a design of made-up types: saved, read by its
 * approver, taken off, and beside roles that do not see everything. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  companyQueries,
  parseNormalizedApplicationPackageJson,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { companyQueryLabel } from '../../packages/canonical-model/src/company-query.js';
import { companyQuerySummary } from '../../packages/customization/src/logic-block-review.js';
import {
  coldKilns,
  dearSkiffs,
  hideWorth,
  ownSkiffs,
  QUERIES,
  trades,
  tradesRelease,
} from '../helpers/company-query-fixture.js';

test('two queries of two trades stand in a design, and both plans hold', () => {
  const { authored, said } = trades(...QUERIES());
  assert.equal(said, null);
  // As it is drafted, and as a release stores it.
  const stored = tradesRelease(...QUERIES()) as {
    applications: { normalizedDefinitionBytesBase64: string }[];
  };
  const release = parseNormalizedApplicationPackageJson(
    Buffer.from(
      stored.applications.at(-1)!.normalizedDefinitionBytesBase64,
      'base64',
    ),
  );
  for (const definition of [authored, release]) {
    const queries = companyQueries(definition);
    assert.deepEqual(
      queries.ids.map((id) => [id, typeof queries.of(id)]),
      [
        ['cold-kilns', 'object'],
        ['dear-skiffs', 'object'],
        ['my-dear-skiffs', 'object'],
      ],
      queries.ids.map((id) => String(queries.of(id))).join(' | '),
    );
  }
});

test('a query does not stop a role from being kept to less, nor the other way round', () => {
  for (const reads of [hideWorth, ownSkiffs]) {
    assert.equal(trades(...QUERIES(), reads).said, null);
    assert.equal(trades(reads, ...QUERIES()).said, null);
  }
});

test('the approver reads every list, field, question and limit by its name', () => {
  const { authored } = trades(...QUERIES());
  const names = (id: string) => companyQueryLabel(authored, id);
  const words = (block: LogicBlockDefinition) =>
    companyQuerySummary(block as never, names).join('\n');
  const kilns = words(coldKilns());
  for (const part of [
    'the records of Kilns (northstar.app:query.custom_kilns_list)',
    'Last fired (northstar.app:field.custom_kilns_last_fired)',
    'only where Answer (northstar.app:field.custom_firing_requests_answer) is Refused',
    'at most 500 rows, more is refused',
    'Today (today) is the company’s own day; nobody is asked.',
    'asks for Cold for more than (days) (longerThan); it starts as 20.',
    'Who may not see one of these lists, fields or links gets no answer',
    'It changes nothing',
    '  | return { cold: cold.sort((a, b) => b.days - a.days) };',
  ])
    assert.ok(kilns.includes(part), `${part}\n${kilns}`);
  assert.doesNotMatch(kilns, /cannot read other records/u);
  assert.match(
    words(dearSkiffs(true)),
    /for a person who sees only their own records, worked out from those alone/u,
  );
});

test('a query is taken off, and the last one leaves nothing behind', () => {
  const off = (logicBlockId: string) => ({
    kind: 'removeCompanyRule',
    logicBlockId,
  });
  const saved = { kind: 'saveLogicBlock', block: coldKilns() };
  const { authored, said } = trades(saved, off('cold-kilns'));
  assert.equal(said, null);
  assert.ok(!('logicBlocks' in authored));
  assert.match(
    String(trades(off('cold-kilns')).said),
    /no company rule or query/u,
  );
});

test('a query never turns into a calculation that somebody saves by', () => {
  const { looksUp, ...rest } = coldKilns();
  void looksUp;
  const plain = {
    ...rest,
    inputs: rest.inputs.slice(0, 2),
    body: 'return { cold: [] };',
    examples: [
      {
        label: 'Nothing',
        input: { today: '2026-06-30', longerThan: 20 },
        output: { cold: [] },
      },
    ],
  };
  assert.match(
    String(
      trades(
        { kind: 'saveLogicBlock', block: coldKilns() },
        { kind: 'saveLogicBlock', block: plain },
      ).said,
    ),
    /is a query already/u,
  );
});
