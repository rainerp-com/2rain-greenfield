// postgres-suite: postgres-964 (estimate 200 s)
/**
 * CHANGE-ACT: an action that needs a yes and asks for values, on its page. The
 * boxes come first and go with the request; whoever decides reads them; pressed
 * after the yes, the boxes start with what was agreed to, and the action is done
 * with exactly that. Without what has to be filled in nobody is asked. On a
 * record type that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { tickFields } from '../helpers/tick-pages.js';
import { visibleText } from '../helpers/visible-text.js';

type Actor = 'buyer' | 'manager';
const KILN = 'custom_kiln';
const kiln = `${NS}:entity.${KILN}`;
const f = (name: string) => `${NS}:field.${KILN}_${name}`;
const FIRE = `${NS}:operation.${KILN}_action_fire`;

test(
  'the page asks for the values before it asks for the yes',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'action-asks-approved',
      async ({ connection: c }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'action-asks-approved',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const { service, close } = await openCustomizeService(options);
        try {
          const world = worldOver(app.runtime, String(c.database));
          const draft = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Kiln',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Slip', type: 'text' },
                    { label: 'Heat', type: 'number' },
                  ],
                },
                {
                  kind: 'declareLifecycle',
                  entity: kiln,
                  initial: 'Cold',
                  states: [{ label: 'Cold' }, { label: 'Hot' }],
                  transitions: [{ from: 'Cold', to: 'Hot', label: 'Fire' }],
                },
                { kind: 'requireApproval', entity: kiln, action: 'Fire' },
                {
                  kind: 'extendLifecycle',
                  entity: kiln,
                  states: [],
                  transitions: [],
                  asking: [
                    {
                      action: 'Fire',
                      asks: [f('slip'), f('heat')],
                      mustFill: [f('slip')],
                    },
                  ],
                },
              ],
            },
            'visualBuilder',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await service.approve(draft.patchId);
          await service.activate(draft.patchId);
          const { recordId } = await world.create(KILN, { name: 'Big kiln' });
          const url = `${app.baseUrl}/?${new URLSearchParams({
            surface: `${NS}:surface.${KILN}_detail`,
            record: recordId,
            [`${NS}:parameter.${KILN}_get_legal_entity_scope`]: COMPANY,
          }).toString()}`;
          const visit = async (actor: Actor, form?: Record<string, string>) => {
            const answer = await fetch(url, {
              headers: {
                cookie: `northstar-demo-actor=${actor}`,
                origin: new URL(app.baseUrl).origin,
              },
              ...(form && { method: 'POST', body: new URLSearchParams(form) }),
            });
            const html = await answer.text();
            return {
              html,
              text: visibleText(html.replaceAll('<', ' <')).replace(
                /\s+/gu,
                ' ',
              ),
            };
          };
          /** From the button on the record's own page to what it shows. */
          const pressed = async (actor: Actor) =>
            visit(
              actor,
              tickFields(
                (await visit(actor)).html,
                new RegExp(`value="${FIRE}"`, 'u'),
              ),
            );
          const asks = /data-move-asks/u;

          const first = await pressed('buyer');
          assert.match(first.html, asks, first.text.slice(0, 600));
          assert.match(first.html, /name="moveAsked"/u);
          const empty = await visit('buyer', tickFields(first.html, asks));
          assert.match(empty.text, /“Slip” has to be filled in/u);
          assert.doesNotMatch(empty.html, /data-move-approval/u);
          const filled = await visit('buyer', {
            ...tickFields(empty.html, asks),
            [`value:${f('slip')}`]: 'S-1',
            [`value:${f('heat')}`]: '900',
          });
          assert.match(filled.html, /data-move-approval="ask"/u, filled.text);
          const asked = await visit('buyer', {
            ...tickFields(filled.html, /name="askApproval"/u),
          });
          assert.match(asked.html, /data-move-approval="asked"/u, asked.text);
          assert.match((await visit('manager')).text, /S-1/u);
          await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const [waiting] =
                await app.runtime.recordApprovals.worklist(view);
              assert.equal(
                await app.runtime.recordApprovals.decide(
                  view,
                  waiting!.approvalId,
                  'APPROVED',
                  'Go ahead',
                ),
                'decided',
              );
            },
          );
          // Pressed again, what was agreed to stands in the boxes.
          const again = await pressed('buyer');
          const boxes = tickFields(again.html, asks);
          assert.equal(boxes[`value:${f('slip')}`], 'S-1');
          assert.equal(boxes[`value:${f('heat')}`], '900');
          const confirm = await visit('buyer', boxes);
          const done = await visit(
            'buyer',
            tickFields(confirm.html, /name="confirmationGrant"/u),
          );
          const { values } = await world.read(KILN, recordId);
          assert.ok(JSON.stringify(values).includes('_hot'), done.text);
          assert.equal(values[f('slip')], 'S-1');
          assert.equal(values[f('heat')], '900');
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
