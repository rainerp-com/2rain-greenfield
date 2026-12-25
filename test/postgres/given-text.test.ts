// postgres-suite: postgres-171 (estimate 397 s)
/**
 * FORM-GAPS-1 on PostgreSQL: Cancel needs a reason, Expire does not, and both
 * end in the same stage. By every way a person or the assistant makes an
 * action, Cancel without its reason is refused and writes nothing, and Expire
 * is never asked for one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  defaultBoardChoices,
  draftBoardRevision,
  TEXT_GIVEN_WORDS,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  CALL,
  CANCEL,
  callSteps,
  EXPIRE,
  REASON,
  reasonRule,
  TICKET,
  TICKETS,
  ticketTypes,
} from '../helpers/given-text-setup.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { databaseSize, words } from '../helpers/rate-hires.js';

const NS = 'northstar.app';
const STATE = `${NS}:derived_state_field.machine.${TICKET}`;
const state = (name: string) => `${NS}:state.${TICKET}_${name}`;
const EMPTY = (name: string) =>
  `Cancel is not possible now. “Reason” on ${name} is empty. Write it there first. Nothing was changed.`;
const cookie = 'northstar-demo-actor=manager';

test(
  'FORM-GAPS-1: Cancel needs its reason by every way to make it, and Expire never does',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'given-text',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'given-text',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const activate = async (change: unknown) => {
            const draft = await opened.service.draft(change, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            assert.equal(
              (await opened.service.activate(draft.patchId)).status,
              'activated',
            );
          };
          /** The rule as a person makes it: the form on Customize, filled in
           * by its visible words. */
          const activateReasonForm = async () => {
            const url = new URL('/?customize', app.baseUrl);
            const html = await (
              await fetch(url, { headers: { cookie } })
            ).text();
            const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
              .map((m) => m[0])
              .find((f) => f.includes('an action on Tickets needs “Reason”'));
            assert.ok(form, 'Customize offers no form for a reason');
            const action =
              /<option value="([^"]+)">Cancel \(to Closed\)<\/option>/u.exec(
                form,
              )?.[1];
            assert.equal(action, CANCEL);
            const answer = await fetch(url, {
              method: 'POST',
              headers: { cookie, origin: url.origin },
              body: new URLSearchParams({
                ...Object.fromEntries(
                  [
                    ...form.matchAll(
                      /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                    ),
                  ].map((m) => [m[1]!, m[2]!]),
                ),
                operationId: action,
              }),
            });
            const said = words(await answer.text());
            assert.ok(
              said.includes(
                `Cancel on Tickets is refused while “Reason” on the record is empty. ${TEXT_GIVEN_WORDS}`,
              ),
              said.slice(-1500),
            );
            const { rows } = await pool.query<{ id: string; patch: unknown }>(
              `SELECT patch_id::text AS id, convert_from(payload, 'UTF8')::jsonb AS patch
                 FROM platform.customization_patches ORDER BY created_at DESC LIMIT 1`,
            );
            assert.deepEqual(rows[0]!.patch, reasonRule);
            await opened.service.approve(rows[0]!.id);
            assert.equal(
              (await opened.service.activate(rows[0]!.id)).status,
              'activated',
            );
          };
          await activate(ticketTypes);
          await activateReasonForm();
          for (const step of callSteps) await activate(step);
          const frame = (await opened.service.targets()).boards?.find(
            (b) => b.frame.entityId === TICKETS,
          );
          assert.ok(frame);
          const board = draftBoardRevision(
            frame,
            'Tickets board',
            defaultBoardChoices(frame),
          );
          await activate(board);

          const world = worldOver(app.runtime, String(connection.database));
          let made = 0;
          const ticket = async (reason?: string) => {
            const name = `T-${String(++made)}`;
            const { recordId } = await world.create(TICKET, {
              name,
              ...(reason !== undefined && { reason }),
            });
            return { name, recordId };
          };
          const read = (recordId: string) => world.read(TICKET, recordId);
          const stage = async (recordId: string) =>
            (await read(recordId)).values[STATE];
          const page = (surface: string, more: Record<string, string>) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', surface);
            for (const [key, value] of Object.entries(more))
              url.searchParams.set(key, value);
            return url;
          };
          const get = async (url: URL) =>
            (await fetch(url, { headers: { cookie } })).text();
          const post = async (url: URL, form: Record<string, string>) => {
            const answer = await fetch(url, {
              method: 'POST',
              redirect: 'manual',
              headers: { cookie, origin: new URL(app.baseUrl).origin },
              body: new URLSearchParams(form),
            });
            return answer.text();
          };
          /** The hidden values and the button of the form that says `label`. */
          const formOf = (html: string, label: string) => {
            const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
              .map((m) => m[0])
              .find((f) =>
                new RegExp(`>\\s*${label}\\s*</button>`, 'u').test(f),
              );
            if (!form) return null;
            const button = new RegExp(
              `<button[^>]*\\bname="([^"]+)"[^>]*\\bvalue="([^"]*)"[^>]*>\\s*${label}\\s*</button>`,
              'u',
            ).exec(form);
            return Object.fromEntries([
              ...[
                ...form.matchAll(
                  /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                ),
              ].map((m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')]),
              ...(button ? [[button[1]!, button[2]!]] : []),
            ]) as Record<string, string>;
          };
          const onPage = async (
            local: string,
            recordId: string,
            label: string,
          ) => {
            const url = page(`${NS}:surface.${local}_detail`, {
              record: recordId,
              [`${NS}:parameter.${local}_get_legal_entity_scope`]: COMPANY,
            });
            const start = formOf(await get(url), label);
            assert.ok(start, `the page offers no ${label}`);
            const asked = await post(url, start);
            const confirm = [...asked.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
              .map((m) => m[0])
              .find((f) => f.includes('name="confirmationGrant"'));
            if (!confirm) return words(asked);
            return words(
              await post(
                url,
                Object.fromEntries(
                  [
                    ...confirm.matchAll(
                      /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                    ),
                  ].map((m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')]),
                ),
              ),
            );
          };
          const onBoard = async (recordId: string, operationId: string) => {
            const url = page(board.surfaceId, {
              [`${NS}:parameter.${TICKET}_list_legal_entity_scope`]: COMPANY,
            });
            const value = (html: string, name: string) =>
              new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];
            const card = {
              recordId,
              expectedRevision: String((await read(recordId)).revision),
              sourceState: state('open'),
            };
            const task = await post(url, { boardAction: 'open', ...card });
            const next = (html: string, boardAction: string) => {
              const boardTicket = value(html, 'boardTicket');
              assert.ok(boardTicket, words(html).slice(-900));
              return {
                boardAction,
                ...card,
                boardTicket,
                idempotencyKey: value(html, 'idempotencyKey')!,
                operationId,
              };
            };
            const review = await post(url, next(task, 'choose'));
            return words(
              await post(url, {
                ...next(review, 'confirm'),
                confirmationGrant: value(review, 'confirmationGrant')!,
              }),
            );
          };
          const byCall =
            (channel: 'UI' | 'AGENT') =>
            async (recordId: string, operationId: string) => {
              const { revision } = await read(recordId);
              return world
                .invoke(
                  operationId.split(':operation.')[1]!,
                  { recordId, expectedRevision: revision },
                  { channel },
                )
                .then(
                  ({ outcome }) => outcome,
                  (error: unknown) => (error as Error).message,
                );
            };
          const ways = {
            'the record page': (recordId: string, operationId: string) =>
              onPage(
                TICKET,
                recordId,
                operationId === CANCEL ? 'Cancel' : 'Expire',
              ),
            'the board': onBoard,
            'a request': byCall('UI'),
            'the assistant': byCall('AGENT'),
          };
          for (const [way, press] of Object.entries(ways))
            await t.test(`${way}: Cancel asks, Expire does not`, async () => {
              for (const reason of [undefined, '   ', '\u200b\u3164\u00a0']) {
                const one = await ticket(reason);
                const was = await read(one.recordId);
                const said = await press(one.recordId, CANCEL);
                assert.ok(
                  said.includes(EMPTY(one.name)),
                  `cancelled without a reason from ${way}: ${said.slice(-900)}`,
                );
                assert.deepEqual(await read(one.recordId), was);
                // The other action into the same stage goes ahead.
                const other = await press(one.recordId, EXPIRE);
                assert.equal(
                  await stage(one.recordId),
                  state('closed'),
                  `Expire was asked for a reason from ${way}: ${other.slice(-900)}`,
                );
              }
              const given = await ticket('Customer asked');
              const said = await press(given.recordId, CANCEL);
              assert.equal(
                await stage(given.recordId),
                state('closed'),
                said.slice(-900),
              );
              assert.equal(
                (await read(given.recordId)).values[REASON],
                'Customer asked',
              );
            });

          await t.test(
            'a list leads to the record, where the action asks',
            async () => {
              const one = await ticket();
              const list = await get(
                page(`${NS}:surface.${TICKET}_list`, {
                  [`${NS}:parameter.${TICKET}_list_legal_entity_scope`]:
                    COMPANY,
                }),
              );
              assert.ok(list.includes(one.recordId));
              // It holds no action of its own that could leave the reason out.
              assert.ok(!list.includes(CANCEL), 'the list makes the action');
              assert.ok(!list.includes(EXPIRE));
            },
          );

          await t.test(
            'a linked step: the other record’s action is refused whole, and the one beside it goes',
            async () => {
              const pair = async (reason?: string) => {
                const one = await ticket(reason);
                const { recordId } = await world.create(
                  CALL,
                  { name: `Call ${one.name}` },
                  { ticket: one.recordId },
                );
                return { ...one, call: recordId };
              };
              const callState = async (recordId: string) =>
                (await world.read(CALL, recordId)).values[
                  `${NS}:derived_state_field.machine.${CALL}`
                ];
              const none = await pair();
              const said = await onPage(CALL, none.call, 'Call off');
              assert.ok(
                said.includes(`“Reason” on ${none.name} is empty.`),
                `a linked step cancelled without a reason: ${said.slice(-900)}`,
              );
              assert.equal(
                await stage(none.recordId),
                state('open'),
                'cancelled without a reason by a linked step',
              );
              assert.equal(
                await callState(none.call),
                `${NS}:state.${CALL}_planned`,
              );
              await onPage(CALL, none.call, 'Let lapse');
              assert.equal(await stage(none.recordId), state('closed'));
              const given = await pair('Not needed any more');
              await onPage(CALL, given.call, 'Call off');
              assert.equal(await stage(given.recordId), state('closed'));
              assert.equal(
                await callState(given.call),
                `${NS}:state.${CALL}_over`,
              );
            },
          );
          t.diagnostic(await databaseSize(pool));
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
