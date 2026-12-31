// postgres-suite: postgres-705 (estimate 100 s)
/**
 * LINK-START-1 on PostgreSQL: a button that fills in lines still works once
 * the date with a time of a line starts from the record it stands on.
 *
 * KIND-1-CURE: and where a must of a line starts from another record and nothing
 * is found there, the page says so before the yes, by its line and with what to
 * do. Every type is made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { placeButtons } from '../helpers/as-saved.js';
import { memberFillId, memberFixture } from '../helpers/bom-fill-fixture.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { ALONE, filled, priced } from '../helpers/config-alone.js';
import {
  designOf,
  entity,
  field as own,
  link,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { placedButton } from '../helpers/engine-press.js';
import { field, fill, id } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const moment = (of: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: id('entity', of) },
  fieldId: field(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
/** The price of a line is that of the maker of its oil, or else of the oil. */
const FAR = filled('reed', 'one link further on', (n) => [
  {
    ...{ kind: 'addRecordType', label: `${n.replaceAll('_', ' ')} maker` },
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Price', type: 'decimal', precision: 12, scale: 2 },
    ],
  },
  link(`${n}_oil`, 'Maker', `${n}_maker`),
  priced(n, 'lamp_lines', {
    from: `${relation(`${n}_lamp_lines_oil`)} ${relation(`${n}_oil_maker`)} ${own(`${n}_maker_price`)}`,
    otherwise: `${relation(`${n}_lamp_lines_oil`)} ${own(`${n}_oil_price`)}`,
  }),
]).wrong;
/** A set amount where the oil has none. */
const SET = filled('rush', 'a set amount', (n) => [
  priced(n, 'lamp_lines', { otherwiseAmount: '5.00' }),
]).wrong;
/** From a table, which the page does not read. */
const TABLE = filled('tarn', 'a must from a table', (n) => [
  {
    ...{ kind: 'addRecordType', label: `${n.replaceAll('_', ' ')} mark` },
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Up to', type: 'decimal', precision: 12, scale: 2 },
      { label: 'Percent', type: 'decimal', precision: 12, scale: 2 },
    ],
  },
  priced(n, 'lamp_lines', {
    markUp: `${entity(`${n}_mark`)} ${own(`${n}_mark_up_to`)} ${own(`${n}_mark_percent`)}`,
  }),
]).wrong;
const PAGES = [ALONE.fillNumber.wrong, ALONE.fillLink.wrong, FAR, SET, TABLE];
const FILL = memberFillId.split('.').at(-1)!;

test(
  'lines filled in by a button start at the hour of their record, as typed ones do',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'link-start-fill',
      async ({ connection: c }) => {
        const { authored: sheets } = memberFixture(undefined, [
          moment('sheet', 'Opens'),
          moment('sheet_lines', 'Starts at'),
          {
            kind: 'declareStartingValue',
            entity: id('entity', 'sheet_lines'),
            fieldId: field('sheet_lines_starts_at'),
            from: `${fill.targetLines} ${field('sheet_opens')}`,
          },
        ]);
        const authored = designOf(
          PAGES.flatMap(({ patches }) => patches()),
          sheets as unknown as Row,
        );
        placeButtons(
          ...PAGES.flatMap(({ types }) =>
            types
              .filter((name) => /_(?:lamp|visit)$/u.test(name))
              .map((name) => [`custom_${name}`, 'fillLines'] as const),
          ),
        )(authored);
        const runtime = await startRuntime(
          `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          'link-start-fill',
          {
            compiledApplication: rentalApplication(
              authored as never,
              customPermissionBindings(authored),
            ),
          },
        );
        try {
          const world = worldOver(runtime, String(c.database));
          const made = async (
            type: string,
            values: Record<string, unknown>,
            relations: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`custom_${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([key, value]) => [
                  field(`${type}_${key}`),
                  value,
                ]),
              ),
              relations,
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const pattern = await made('pattern', { name: 'Kit', batch: '1' });
          for (const [at, note] of ['Boom', 'Bucket'].entries())
            await made(
              'pattern_lines',
              { line_number: String(at + 1), note, amount: '2' },
              { [fill.sourceLines]: pattern },
            );
          const sheet = await made(
            'sheet',
            {
              name: 'Hire',
              ordered: '1',
              opens: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: '2027-03-01T07:30',
              },
            },
            { [fill.sourceLink]: pattern },
          );
          const byHand = await made(
            'sheet_lines',
            { line_number: '9', note: 'By hand' },
            { [fill.targetLines]: await made('sheet', { name: 'Other' }) },
          );
          assert.ok(byHand);
          const { input } = await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              runtime.operationGateway.previewLineFill(
                view,
                memberFillId,
                sheet,
              ),
          );
          const done = await world.invoke(FILL, input, {
            idempotencyKey: randomUUID(),
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          const { lines } = done.capabilityResult as { lines: string[] };
          const filled = (
            await world.list('northstar.app:query.custom_sheet_lines_list')
          ).filter(({ recordId }) => lines.includes(recordId));
          assert.deepEqual(
            filled
              .map(({ values }) => [
                values[field('sheet_lines_note')],
                (
                  values[field('sheet_lines_starts_at')] as {
                    civil?: string;
                  } | null
                )?.civil?.slice(0, 16),
                values[field('sheet_lines_starts_at_comes_from')],
              ])
              .sort(),
            ['Boom', 'Bucket'].map((note) => [
              note,
              '2027-03-01T07:30',
              'Opens of Parent',
            ]),
          );

          // KIND-1-CURE: the page of the button, by the same gateway it uses.
          const make = async (
            local: string,
            values: Record<string, string> = {},
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const { outcome } = await world.invoke(`custom_${local}_create`, {
              ...{ recordId, legalEntityId: COMPANY },
              values: Object.fromEntries(
                Object.entries({
                  ...(local.endsWith('_lines') ? {} : { name: local }),
                  ...values,
                }).map(([key, value]) => [own(`${local}_${key}`), value]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([key, id]) => [
                  relation(`${local}_${key}`),
                  id,
                ]),
              ),
            } as never);
            assert.equal(outcome, 'succeeded', local);
            return recordId;
          };
          const as = <T>(run: (view: never) => Promise<T>) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              run as never,
            ) as Promise<T>;
          /** The review of the button, and its yes. */
          const page = async (
            local: string,
            over: string,
            recordId: string,
          ) => {
            const at = {
              surfaceId: `northstar.app:surface.custom_${local}_detail`,
              actionId: placedButton('fillLines', `custom_${local}`, 'detail'),
              ...{ company: COMPANY, recordId, rowId: null },
            };
            const answers = { from: operation(`${local}_fill_${over}`) };
            const requestKey = randomUUID();
            const seen = (await as((view) =>
              runtime.stepButtons.read(
                view,
                at,
                { answers, search: {} },
                false,
                undefined,
                requestKey,
              ),
            ))!;
            return {
              seen,
              yes: () =>
                as((view) =>
                  runtime.stepButtons.confirm(view, at, answers, {
                    digest: (seen as { digest: string }).digest,
                    proof: (seen as { proof?: string | null }).proof ?? null,
                    ...{ requestKey, carry: null },
                  }),
                ),
            };
          };
          const refused = (seen: StepAnswer) => {
            assert.ok(seen.kind === 'refused', JSON.stringify(seen));
            return seen.sentence;
          };
          const added = async (
            on: Awaited<ReturnType<typeof page>>,
            many: RegExp,
          ) => {
            assert.equal(on.seen.kind, 'review', JSON.stringify(on.seen));
            const done = await on.yes();
            assert.ok(done?.kind === 'done', JSON.stringify(done));
            assert.match(done.says.join(' '), many);
          };
          /** A lamp whose recipe has a line of each of these oils. */
          const lamp = async (n: string, oils: readonly string[]) => {
            const recipe = await make(`${n}_recipe`);
            for (const [line, oil] of oils.entries())
              await make(
                `${n}_recipe_lines`,
                { line_number: String(line + 1), drops: '2' },
                { parent: recipe, oil },
              );
            return make(`${n}_lamp`, { how_many: '1' }, { recipe });
          };
          const WHAT_TO_DO =
            'Nothing was added. Fill it in there and press again, or add the lines by hand and type it yourself.';

          // One line of three finds none: it is named, and nothing is added.
          const rye = await make('drip_b_oil', { name: 'Rye' });
          const mixed = await lamp('drip_b', [
            await make('drip_b_oil', { name: 'Flax', price: '2' }),
            rye,
            await make('drip_b_oil', { name: 'Palm', price: '3' }),
          ]);
          assert.equal(
            refused((await page('drip_b_lamp', 'recipe', mixed)).seen),
            `“Price” has to be filled in on every line, and 1 of 3 would have none. Nothing in “Price of Oil”: “Rye”. ${WHAT_TO_DO}`,
          );
          assert.deepEqual(
            await world.list(
              'northstar.app:query.custom_drip_b_lamp_lines_list',
            ),
            [],
          );
          // It does what the sentence says, and then it goes.
          await world.invoke('custom_drip_b_oil_update', {
            ...{ recordId: rye, expectedRevision: 1 },
            patch: { [own('drip_b_oil_price')]: '4' },
          });
          await added(
            await page('drip_b_lamp', 'recipe', mixed),
            /3 lines were added/u,
          );

          // The same of a link.
          const visit = async (links: Record<string, string>) => {
            const tower = await make(
              'bell_b_tower',
              { name: 'North tower' },
              links,
            );
            const round = await make('bell_b_round');
            await make(
              'bell_b_round_lines',
              { line_number: '1', strokes: '3' },
              { parent: round, tower },
            );
            return make('bell_b_visit', { how_many: '1' }, { round });
          };
          assert.equal(
            refused(
              (await page('bell_b_visit', 'round', await visit({}))).seen,
            ),
            `“Ringer” has to be filled in on every line, and 1 of 1 would have none. Nothing in “Usual ringer of Tower”: “North tower”. ${WHAT_TO_DO}`,
          );
          const ringer = await make('bell_b_ringer');
          await added(
            await page(
              'bell_b_visit',
              'round',
              await visit({ usual_ringer: ringer }),
            ),
            /1 line was added/u,
          );

          // One link further on, and then the other place.
          const [dear, silent] = [
            await make('reed_b_maker', { price: '7' }),
            await make('reed_b_maker'),
          ];
          for (const [name, oil, goes] of [
            ['its maker has it', [{}, { maker: dear }], true],
            ['the oil has it', [{ price: '3' }, { maker: silent }], true],
            ['no maker, and the oil has it', [{ price: '3' }, {}], true],
            ['nobody has it', [{}, { maker: silent }], false],
            ['no maker, and nothing', [{}, {}], false],
          ] as const) {
            const on = await page(
              'reed_b_lamp',
              'recipe',
              await lamp('reed_b', [await make('reed_b_oil', ...oil)]),
            );
            if (goes) await added(on, /1 line was added/u);
            else
              assert.match(
                refused(on.seen),
                /^“Price” has to be filled in on every line, and 1 of 1 would have none\. Nothing in “[^”]+” or “[^”]+”: “reed_b_oil”\. Nothing was added\./u,
                name,
              );
          }

          // A set amount is always there.
          await added(
            await page(
              'rush_b_lamp',
              'recipe',
              await lamp('rush_b', [await make('rush_b_oil')]),
            ),
            /1 line was added/u,
          );

          // What the page cannot tell it says, and the refusal stays behind it.
          const table = await page(
            'tarn_b_lamp',
            'recipe',
            await lamp('tarn_b', [await make('tarn_b_oil', { price: '3' })]),
          );
          assert.match(
            JSON.stringify(table.seen),
            /“Price” is looked up when the lines are added\. If none is found for one of them, no line is added\./u,
          );
          await assert.rejects(table.yes(), {
            code: 'MODULE_STARTING_VALUE_REFUSED',
          });
          assert.deepEqual(
            await world.list(
              'northstar.app:query.custom_tarn_b_lamp_lines_list',
            ),
            [],
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
