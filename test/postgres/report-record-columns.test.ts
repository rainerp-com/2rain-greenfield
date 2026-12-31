// postgres-suite: postgres-242 (estimate 60 s)
/**
 * YEAR-SLIPS-1, part A, on PostgreSQL: rows of a report by the record a link
 * names. "Boat" and "Trip" are types made up for the test. Two boats of one
 * name are two rows, each leading to its own page; the same report by the name
 * alone has one row for both. Who may not read the boats sees no such report,
 * and another company sees its own rows only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  linkedColumnId,
  recordColumnId,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import {
  authoredWith,
  historyRelease,
  NS,
} from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import {
  reportRows,
  sourceReportPatch,
  sourceReportUrl,
} from '../helpers/source-report-designs.js';

type Json = Record<string, unknown>;
const LIST = `${NS}:surface.custom_trip_list`;
const LINK = `${NS}:relation.custom_trip_boat`;
const TRIP = `${NS}:entity.custom_trip`;
const types: Json[] = [
  {
    kind: 'addRecordType',
    label: 'Boat',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Trip',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Miles', type: 'quantity', unit: 'm', scale: 2 },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_trip`,
    target: `${NS}:entity.custom_boat`,
    label: 'Boat',
    required: false,
  },
];
const by = (label: string, column: string) =>
  sourceReportPatch(
    authoredWith(types),
    LIST,
    { reads: recordSourceId(LIST) },
    {
      label,
      'by0.column': column,
      'figure0.column': `${NS}:field.custom_trip_miles`,
      'figure0.label': 'Miles',
    },
  );
const RECORDS = by('Miles by boat', recordColumnId(TRIP, [LINK]));
const NAMES = by(
  'Miles by name',
  linkedColumnId([LINK], `${NS}:field.custom_boat_name`),
);
const TRIPS = by('Miles by trip', recordColumnId(TRIP));

test(
  'rows by the record a link names, not by what it is called',
  { timeout: 600_000 },
  async () => {
    await withHistoryWorld(
      async (w) => {
        const boat = async (name: string) =>
          (await w.add('custom_boat', { name })).recordId;
        const [one, two] = [await boat('Tern'), await boat('Tern')];
        const trip = (name: string, miles: string, of?: string) =>
          w.add('custom_trip', { name, miles }, of ? { boat: of } : {});
        await trip('T-1', '10', one);
        await trip('T-2', '5.5', one);
        await trip('T-3', '7', two);
        await trip('T-4', '1');
        const read = async (
          report: Json,
          company: string = w.f.scope,
          actor = 'manager',
        ) => {
          const answer = await fetch(
            sourceReportUrl(w.f.app.baseUrl, report, LIST, company),
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
          );
          const html = await answer.text();
          // What a unit is called does not matter here.
          const rows = reportRows(html).map(([name, miles]) =>
            [name, miles?.split(' ')[0]].join(' '),
          );
          return { html, rows };
        };
        const records = await read(RECORDS);
        assert.deepEqual(records.rows.toSorted(), [
          'Not given 1',
          'Tern 15.5',
          'Tern 7',
          'Total 23.5',
        ]);
        for (const id of [one, two])
          assert.match(records.html, new RegExp(`href="[^"]*${id}`, 'u'));
        assert.deepEqual((await read(NAMES)).rows.toSorted(), [
          'Not given 1',
          'Tern 22.5',
          'Total 23.5',
        ]);
        assert.equal((await read(TRIPS)).rows.length, 5);

        // Another company has its own boats and trips, and none of these.
        const other = randomUUID();
        const made = await w.f.invoke(
          'legal_entity_create',
          {
            recordId: other,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_code`]: 'SECB',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          },
          randomUUID(),
          'manager',
        );
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const theirs = await read(RECORDS, other);
        assert.doesNotMatch(theirs.html, /Tern/u);
        assert.deepEqual(
          theirs.rows.filter((row) => !row.startsWith('Total')),
          [],
        );

        // Without the right to the boats the rows cannot be told apart, so
        // they are not told; the trips themselves still are.
        const give = await w.rolesFor('buyer');
        await give({ company: w.f.scope });
        assert.equal((await read(RECORDS, w.f.scope, 'buyer')).rows.length, 4);
        await give({ company: w.f.scope, without: ['custom_boat_read'] });
        const kept = await read(RECORDS, w.f.scope, 'buyer');
        assert.doesNotMatch(kept.html, new RegExp(`Tern|${one}|${two}`, 'u'));
        assert.equal((await read(TRIPS, w.f.scope, 'buyer')).rows.length, 5);
      },
      historyRelease([...types, RECORDS, NAMES, TRIPS]),
    );
  },
);
