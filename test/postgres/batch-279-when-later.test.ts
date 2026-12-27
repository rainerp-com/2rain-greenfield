// postgres-suite: postgres-774 (estimate 200 s)
/**
 * BATCH-279: FACTS-OF-DATES-1 with LINK-SET-LATER-S3. A link that is changed on
 * a saved record is held to "When ..., then ..." as a save is: a quote for
 * ourselves gets no customer later, one for a customer never loses its own, and
 * a repair goes to no job in the wrong stage. Test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field, relation } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
import {
  JOB,
  QUOTE,
  VISIT,
  WHEN_THEN_STEPS,
} from '../helpers/when-then-steps.js';

const NEEDS = 'When “For” is “Customer”, “Customer” must be filled in.';
const NONE = 'When “For” is “Ourselves”, “Customer” must be empty.';
const STAGE =
  'When “Kind” is “Repair” or “Test”, the record behind “Work” must be in “Open”.';
const STEPS = [
  ...WHEN_THEN_STEPS,
  ...(
    [
      [QUOTE, 'customer'],
      [VISIT, 'work'],
    ] as const
  ).map(([type, link]) => ({
    name: `The ${link} of ${type} may be changed later`,
    draft: () => mayChange(type, [link]),
  })),
];

test(
  'BATCH-279: a link changed later answers to when …, then …',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-279-when-later',
      async ({ connection: c }) => {
        const made = composeSteps(STEPS);
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'batch-279-when-later',
          compiledApplication: initialOf(made).compiled,
          port: 0,
        });
        const world = worldOver(app.runtime, String(c.database));
        const option = (type: string, choice: string, label: string) => {
          const found = (
            made.authored.fields as {
              fieldId: string;
              fieldType: { options?: { optionId: string; label: string }[] };
            }[]
          )
            .find(({ fieldId }) => fieldId === field(`${type}_${choice}`))!
            .fieldType.options!.find((one) => one.label === label)!;
          return found.optionId;
        };
        /** One save of a new record: its ID, or the sentence it is refused with. */
        const save = async (
          type: string,
          values: Record<string, string | boolean>,
          links: Record<string, string> = {},
        ) => {
          const recordId = randomUUID();
          const said = await outcome(
            world.invoke(`${type}_create`, {
              recordId,
              ...(type !== 'party' && { legalEntityId: COMPANY }),
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  field(`${type}_${k}`),
                  v,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  relation(`${type}_${k}`),
                  v,
                ]),
              ),
            }),
          );
          return said === 'succeeded' ? { recordId } : said;
        };
        const saved = async (...args: Parameters<typeof save>) => {
          const done = await save(...args);
          assert.ok(typeof done === 'object', String(done));
          return done.recordId;
        };
        const refused = async (sentence: string, promise: Promise<unknown>) => {
          const said = await promise;
          assert.ok(
            typeof said === 'string' && said.includes(sentence),
            `${JSON.stringify(said)}\nnot: ${sentence}`,
          );
        };
        const on = async (type: string, id: string, more: object) =>
          ({
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
            ...more,
          }) as never;
        const edit = async (type: string, id: string, patch: object) =>
          outcome(
            world.invoke(`${type}_update`, await on(type, id, { patch })),
          );

        const pages = linkLaterPages({
          run: (actor, body) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              body,
            ),
          gateway: app.runtime.linkChanges,
        });
        /** “Change ...” on the page: read, then yes; else what it says. */
        const set = async (
          type: string,
          id: string,
          link: string,
          target: string | null,
        ) => {
          const answer = await pages.change(pages.ask(type, link, id, target));
          return answer.kind === 'changed'
            ? 'succeeded'
            : JSON.stringify(answer).replaceAll('\\"', '"');
        };
        const move = async (type: string, id: string, action: string) =>
          outcome(
            world.invoke(`${type}_action_${action}`, await on(type, id, {})),
          );
        const linked = async (type: string, id: string, link: string) =>
          JSON.stringify(
            (await world.read(type, id)).values[relation(`${type}_${link}`)] ??
              null,
          );
        try {
          const alder = await saved('party', { number: 'C-1', name: 'Alder' });
          const birk = await saved('party', { number: 'C-2', name: 'Birk' });
          await t.test(
            'for ourselves: no customer later; for a customer: another one, never none',
            async () => {
              const ours = await saved(QUOTE, {
                name: 'Ours',
                for: option(QUOTE, 'for', 'Ourselves'),
                reason: 'Stock',
              });
              await refused(NONE, set(QUOTE, ours, 'customer', alder));
              assert.equal(await linked(QUOTE, ours, 'customer'), 'null');
              const theirs = await saved(
                QUOTE,
                { name: 'Theirs', for: option(QUOTE, 'for', 'Customer') },
                { customer: alder },
              );
              await refused(NEEDS, set(QUOTE, theirs, 'customer', null));
              assert.match(
                await linked(QUOTE, theirs, 'customer'),
                new RegExp(alder, 'u'),
              );
              assert.equal(
                await set(QUOTE, theirs, 'customer', birk),
                'succeeded',
              );
              assert.match(
                await linked(QUOTE, theirs, 'customer'),
                new RegExp(birk, 'u'),
              );
              // Nothing chosen yet: its customer may come first, the choice after.
              const open = await saved(QUOTE, { name: 'Open' });
              assert.equal(
                await set(QUOTE, open, 'customer', alder),
                'succeeded',
              );
              assert.equal(
                await edit(QUOTE, open, {
                  [field(`${QUOTE}_for`)]: option(QUOTE, 'for', 'Customer'),
                }),
                'succeeded',
              );
            },
          );
          await t.test(
            'a repair goes to a job in the right stage only',
            async () => {
              const [open, draft] = [
                await saved(JOB, { name: 'Pump house' }),
                await saved(JOB, { name: 'Not agreed' }),
              ];
              assert.equal(await move(JOB, open, 'agree'), 'succeeded');
              const visit = await saved(
                VISIT,
                { name: 'V1', kind: option(VISIT, 'kind', 'Repair') },
                { work: open },
              );
              await refused(STAGE, set(VISIT, visit, 'work', draft));
              await refused(STAGE, set(VISIT, visit, 'work', null));
              const advice = await saved(VISIT, {
                name: 'V2',
                kind: option(VISIT, 'kind', 'Advice'),
              });
              assert.equal(
                await set(VISIT, advice, 'work', draft),
                'succeeded',
              );
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
