// postgres-suite: postgres-357 (estimate 250 s)
/**
 * NUMBER-OWN-1 on PostgreSQL, the edges of a series. Old numbers come in from
 * a file with white space around them and in small letters, and count; values
 * in another form do not, and the approver reads how many they are. A file
 * that comes in after that gets the next numbers. A field that is unique over
 * all companies has one series, and "Give numbers" still lists and numbers one
 * company's records; a type all companies share is numbered by the same press.
 * A first number another company has is refused without telling that number.
 *
 * Agreements, repairs and zones are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  AGREEMENTS,
  importsAgreements,
  NUMBERED,
  numbersForm,
  NUMBER_SETUP,
  ZONES,
} from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field, N, words } from '../helpers/proof-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const REPAIRS = 'custom_repairs';
const NUMBER = field(`${AGREEMENTS}_agreement_number`);
const PLACE = field(`${AGREEMENTS}_place`);
const REPAIR_NUMBER = field(`${REPAIRS}_repair_number`);
const HEADERS = { cookie: 'northstar-demo-actor=manager' };

test('the edges of a series', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'own-numbering-edges',
    async ({ connection: c, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'own-numbering-edges',
        compiledApplication: installableRelease(
          composeSteps([
            ...NUMBER_SETUP,
            {
              name: 'Repairs, numbered alike over all companies',
              draft: () => ({
                kind: 'addRecordType',
                label: 'Repairs',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Title', type: 'text', required: true },
                  {
                    label: 'Repair number',
                    type: 'text',
                    unique: 'everywhere',
                  },
                ],
              }),
            },
          ]).changes.map(({ patch }) => patch),
          importsAgreements,
        ),
      };
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        ...options,
        port: 0,
        documentDemoScanner: true,
      });
      const { service, close } = await openCustomizeService(options);
      try {
        const world = worldOver(app.runtime, String(c.database));
        const draft = (member: Record<string, unknown>) =>
          service.draft(
            member as unknown as CustomizationPatch,
            'visualBuilder',
          );
        const publish = async (member: Record<string, unknown>) => {
          const change = await draft(member);
          assert.ok(change.status === 'drafted', JSON.stringify(change));
          await service.approve(change.patchId);
          assert.equal(
            (await service.activate(change.patchId)).status,
            'activated',
          );
          return change.renderedDiff;
        };
        const make = async (
          type: string,
          values: Record<string, string>,
          company: string | null = COMPANY,
        ) => {
          const recordId = randomUUID();
          const done = await world.invoke(`${type}_create`, {
            recordId,
            ...(company && { legalEntityId: company }),
            values,
            relations: {},
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return { recordId, values: done.readBack!.values };
        };
        /** Every agreement's place and number, as stored. */
        const agreements = async () =>
          Object.fromEntries(
            (await world.list(`${N}query.${AGREEMENTS}_list`)).map((r) => [
              r.values[PLACE],
              r.values[NUMBER],
            ]),
          );
        const bring = async (file: string, columns: readonly string[]) => {
          const target = `${N}surface.${AGREEMENTS}_import`;
          const at = <T>(
            run: (
              view: Parameters<Parameters<typeof app.runtime.entry.run>[1]>[0],
            ) => Promise<T>,
          ) => app.runtime.entry.run({ headers: HEADERS }, run);
          const submit = (form: Record<string, string>) =>
            at((view) =>
              app.runtime.recordImports!.submit(
                view,
                target,
                COMPANY,
                form,
                app.runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
          const job = await submit({
            importAction: 'upload',
            artifact: Buffer.from(file).toString('base64'),
          });
          const read = () =>
            at((view) =>
              app.runtime.recordImports!.read(view, target, COMPANY, job.jobId),
            );
          await submit({
            importAction: 'rehearse',
            ...job,
            revision: '1',
            ...Object.fromEntries(
              columns.map((id, index) => [`column-${String(index + 1)}`, id]),
            ),
          });
          const review = await read();
          assert.ok(
            review.stage === 'review' && review.terms,
            JSON.stringify(review),
          );
          await submit({
            importAction: 'confirm',
            ...Object.fromEntries(
              Object.entries(review.terms).map(([k, v]) => [k, String(v)]),
            ),
          });
          assert.equal((await read()).stage, 'committed');
        };

        await t.test(
          'old numbers from a file count with white space and in small letters; other forms are said',
          async () => {
            await bring(
              'Agreement number,Place\r\n"A-0101 ",One\r\n" a-0150",Two\r\nA0160,Three\r\nA 0170,Four\r\n',
              [NUMBER, PLACE],
            );
            const stored = await agreements();
            assert.deepEqual(stored, {
              One: 'A-0101 ',
              Two: ' a-0150',
              Three: 'A0160',
              Four: 'A 0170',
            });
            const low = await draft({
              ...NUMBERED.agreements.draft(),
              start: '0101',
            });
            assert.equal(low.status, 'refused');
            assert.match(
              (low as { message: string }).message,
              /A-0150 is already in “Agreement number”.*Start at 0151 or higher/u,
            );
            const text = await publish({
              ...NUMBERED.agreements.draft(),
              notCounted: 77,
            });
            assert.match(
              text,
              /2 records have something else in “Agreement number” than A-, then digits/u,
            );
            assert.equal(
              (await make(AGREEMENTS, { [PLACE]: 'Five' })).values[NUMBER],
              'A-0151',
            );
            assert.deepEqual(await agreements(), {
              ...stored,
              Five: 'A-0151',
            });
          },
        );

        await t.test(
          'a file that comes in afterwards gets the next numbers, not its own',
          async () => {
            await bring(
              'Agreement number,Place\r\nA-9000,Six\r\nA-0151,Seven\r\n',
              ['ignore', PLACE],
            );
            const { Six, Seven } = await agreements();
            assert.deepEqual([Six, Seven], ['A-0152', 'A-0153']);
          },
        );

        const other = randomUUID();
        const beforeZones: Record<string, string> = {};
        const give = async (
          type: string,
          company: string | null,
          key = '',
          form?: Record<string, string>,
        ) => {
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('numbers', `${N}entity.${type}`);
          if (company) url.searchParams.set('company', company);
          const get = async (init: RequestInit = {}) =>
            (
              await fetch(url, {
                headers: { ...HEADERS, origin: app.baseUrl },
                ...init,
              })
            ).text();
          const shown = await get();
          if (form && !key) Object.assign(form, numbersForm(shown));
          return words(
            key
              ? await get({
                  method: 'POST',
                  body: new URLSearchParams({
                    ...(form ?? numbersForm(shown)),
                    numbersKey: key,
                  }),
                })
              : shown,
          );
        };

        await t.test(
          'a number unique over all companies: the press numbers one company’s records, in the one series',
          async () => {
            await world.invoke('legal_entity_create', {
              recordId: other,
              values: {
                [field('legal_entity_code')]: 'EDGE-B',
                [field('legal_entity_name')]: 'Company B',
                [field('legal_entity_is_default')]: false,
                [field('legal_entity_status')]:
                  `${N}option.legal_entity_status_active`,
              },
            });
            const title = field(`${REPAIRS}_title`);
            const blanks = new Map<string, string[]>();
            for (const company of [COMPANY, other]) {
              const ids = [];
              for (const name of ['Old 1', 'Old 2'])
                ids.push(
                  (await make(REPAIRS, { [title]: name }, company)).recordId,
                );
              blanks.set(company, ids);
            }
            await make(
              REPAIRS,
              { [title]: 'Theirs', [REPAIR_NUMBER]: 'R-0009' },
              other,
            );
            const text = await publish({
              kind: 'declareNumbering',
              entity: `${N}entity.${REPAIRS}`,
              numberField: REPAIR_NUMBER,
              prefix: 'R',
              start: '0010',
              earlier: 'inOrder',
            });
            assert.match(text, /All companies share one series/u);
            const list = await fetch(
              `${app.baseUrl}/?surface=${N}surface.${REPAIRS}_list&${N}parameter.${REPAIRS}_list_legal_entity_scope=${COMPANY}`,
              { headers: HEADERS },
            );
            assert.match(
              await list.text(),
              /Give numbers to the 2 records without one/u,
            );
            assert.match(
              await give(REPAIRS, COMPANY),
              /2 records of “Repairs” have no number\. They get R-0010 to R-0011/u,
            );
            assert.match(
              await give(REPAIRS, COMPANY, randomUUID()),
              /2 records got their number: R-0010 to R-0011\. Every record has its number/u,
            );
            const { rows } = await pool.query<{ id: string; after: string }>(
              `SELECT d.record_id::text AS id, d.changes::text AS after
                 FROM platform.trust_business_change_documents d
                WHERE d.record_type = $1 AND d.changes::text LIKE '%R-00%'`,
              [`${N}entity.${REPAIRS}`],
            );
            assert.equal(
              rows.filter(({ id }) => blanks.get(other)!.includes(id)).length,
              0,
              'the press numbered another company’s record',
            );
            assert.match(
              await give(REPAIRS, other, '', beforeZones),
              /2 records of “Repairs” have no number\. They get R-0012 to R-0013/u,
            );
          },
        );

        await t.test(
          'a type every company shares is numbered by the press too',
          async () => {
            const name = field(`${ZONES}_name`);
            for (const zone of ['North', 'East'])
              await make(ZONES, { [name]: zone }, null);
            await publish(NUMBERED.zones.draft());
            // A yes given to the release before is no yes to this one.
            const late = await give(REPAIRS, other, randomUUID(), {
              ...beforeZones,
              numbersGiven: '4',
              numbersFirst: 'R-0010',
              numbersLast: 'R-0011',
            });
            assert.match(
              late,
              /4 records got their number: R-0010 to R-0011\. The application was changed since you pressed, so nothing more was given\./u,
            );
            assert.match(late, /They get R-0012 to R-0013/u);
            assert.match(
              await give(REPAIRS, other, randomUUID()),
              /2 records got their number: R-0012 to R-0013\. Every record has its number/u,
            );
            const list = await fetch(
              `${app.baseUrl}/?surface=${N}surface.${ZONES}_list`,
              { headers: HEADERS },
            );
            assert.match(
              await list.text(),
              /Give numbers to the 2 records without one/u,
            );
            assert.match(
              await give(ZONES, null, randomUUID()),
              /2 records got their number: Z-1 to Z-2/u,
            );
          },
        );

        await t.test(
          'a first number another company has is refused without telling it',
          async () => {
            const low = await draft({
              ...NUMBERED.agreements.draft(),
              start: '0002',
            });
            assert.equal(low.status, 'refused');
            const { message } = low as { message: string };
            assert.match(
              message,
              /A number from A-0002 on is already in “Agreement number” in one of your companies/u,
            );
            assert.doesNotMatch(message, /015\d/u);
          },
        );
      } finally {
        await close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
