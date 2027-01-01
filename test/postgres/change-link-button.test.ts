// postgres-suite: postgres-211 (estimate 49 s)
/**
 * BUTTON-ACTS-2, door 1: a link of a saved record goes to another one behind a
 * company's own button, on record types no line of the program names: the
 * moulds of a pottery and the firings they go into. The company makes a second
 * button of its own, with the link filled in by its name and words of its own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { linkLaterOffers } from '../../packages/customization/src/change-kinds/declare-link-later.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  engineGateway,
  partOf,
  placedButton,
} from '../helpers/engine-press.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { joinedOnce, thrownAway } from '../helpers/engine-joined.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';
const FIRINGS = 'custom_kiln_firings';
const MOULDS = 'custom_moulds';
const link = (name: string) => `${N}relation.${MOULDS}_${name}`;
const OWN = `${N}action.custom_`;

const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const linkTo = (label: string, required = false) => ({
  kind: 'addLink',
  entity: `${N}entity.${MOULDS}`,
  label,
  target: `${N}entity.${FIRINGS}`,
  ...(required && { required }),
});
const STEPS: readonly Step[] = [
  { name: 'firings', draft: () => type('Kiln firings') },
  { name: 'moulds', draft: () => type('Moulds') },
  { name: 'firing', draft: () => linkTo('Firing') },
  { name: 'spare', draft: () => linkTo('Spare firing') },
  {
    name: 'may change',
    draft: (authored) => {
      const offer = linkLaterOffers(authored as never).find(
        ({ entityId }) => entityId === `${N}entity.${MOULDS}`,
      )!;
      return {
        kind: 'changeSet',
        patches: [
          {
            kind: 'declareLinkLater',
            entity: offer.entityId,
            links: [link('firing')],
            change: 'yes',
          },
          {
            kind: 'declareLinkLater',
            entity: offer.entityId,
            links: [link('spare_firing')],
            change: 'yes',
          },
        ],
      };
    },
  },
  // The company's own: its words, and the link filled in by what it is called.
  {
    name: 'its own button',
    draft: (authored) => {
      const option = allPopupOptions(
        authored as unknown as LayoutDefinition,
      ).find(({ engine }) => engine?.kind === 'changeLink')!;
      return popupCommand([option], {
        option: popupOptionId(option),
        label: 'Move to a firing',
        yes: 'Yes, move the mould',
        inputs: option.fields.map(({ id }) =>
          id.endsWith(':ask.link')
            ? { binding: id, source: 'constant', value: 'Firing' }
            : { binding: id, source: 'entry' },
        ),
      });
    },
  },
  ...[FIRINGS, MOULDS].map((of) => ({
    name: `one of two goes away: ${of}`,
    draft: (authored: Record<string, unknown>) => {
      const option = allPopupOptions(
        authored as unknown as LayoutDefinition,
      ).find(
        ({ engine, surface }) =>
          engine?.kind === 'mergeDuplicate' &&
          surface === `${N}surface.${of}_detail`,
      )!;
      return popupCommand([option], {
        option: popupOptionId(option),
        label: 'Noted twice',
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
      });
    },
  })),
];

/** A role that may change the firing and not the spare one. */
const ONE_LINK = 'moulds-one-link';
const composed = composeSteps(STEPS);

test(
  'the firing of a mould, behind a button',
  { timeout: 600_000 },
  async (t) =>
    withEphemeralPostgres(
      'change-link-button',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const runtime = await openComposedApplicationRuntime({
          compiledApplication: installableRelease(
            composed.changes.map(({ patch }) => patch),
            (authored) => {
              // As “Not for these roles” writes it for a role of the company.
              authored.operationRoleNarrowings = [
                {
                  operationId: `${N}operation.${MOULDS}_set_spare_firing`,
                  roleKey: ONE_LINK,
                },
              ];
            },
          ),
          databaseUrl,
          tenantSlug: 'change-link',
        });
        try {
          const world = worldOver(runtime, String(c.database), databaseUrl);
          const gateway = engineGateway(runtime);
          const run = <T>(
            actor: DemoActor,
            body: (view: never) => Promise<T>,
          ) =>
            runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              (view) => body(view as never),
            );
          const make = async (
            kind: string,
            name: string,
            relations: Record<string, string> = {},
          ) => (await world.create(kind, { name }, relations)).recordId;
          const north = await make(FIRINGS, 'North kiln');
          const south = await make(FIRINGS, 'South kiln');
          const mould = await make(MOULDS, 'Bowl mould', {
            firing: north,
          });
          const press = (actionId: string, company: string = COMPANY) => ({
            surfaceId: `${N}surface.${MOULDS}_detail`,
            actionId,
            company,
            recordId: mould,
            rowId: null,
          });
          const offered = (actor: DemoActor) =>
            run(actor, (view) =>
              runtime.stepButtons.offered(view, {
                surfaceId: press('').surfaceId,
                company: COMPANY,
                recordId: mould,
              }),
            );
          const firing = async () =>
            (
              await run('manager', (view) =>
                runtime.linkChanges.offered(view, {
                  entityId: `${N}entity.${MOULDS}`,
                  recordId: mould,
                  company: COMPANY,
                }),
              )
            )?.find(({ relationId }) => relationId === link('firing'))?.now ??
            null;
          const own = (await offered('manager')).find(
            ({ label }) => label === 'Move to a firing',
          )!;
          await t.test('both buttons stand on the page', () => {
            assert.ok(own.actionId.startsWith(OWN));
            assert.equal(own.yes, 'Yes, move the mould');
          });

          await t.test(
            'the link the company filled in is not asked, and the firings are offered by name',
            async () => {
              const seen = await run('manager', (view) =>
                gateway.read(view, press(own.actionId), null),
              );
              assert.ok(seen?.kind === 'ask', JSON.stringify(seen));
              assert.deepEqual(
                seen.asks.map(({ id }) => id),
                ['to', 'empty', 'others'],
              );
              const [to] = seen.asks;
              assert.ok(to?.type === 'record');
              // The one it names now is not offered.
              assert.deepEqual(
                to.choices?.map(({ label }) => label),
                ['South kiln'],
              );
            },
          );

          await t.test(
            'read, one yes, and a second one says it was done',
            async () => {
              const answers = { to: south };
              const seen = await run('manager', (view) =>
                gateway.read(view, press(own.actionId), answers),
              );
              assert.ok(seen?.kind === 'review', JSON.stringify(seen));
              assert.match(
                JSON.stringify(seen.parts),
                /North kiln.*South kiln/u,
              );
              assert.equal(await firing(), north, 'reading it wrote it');
              // STANDING-YES-1: whole in one transaction, and gone with it.
              await thrownAway(
                {
                  runtime,
                  kind: 'changeLink',
                  thing: {
                    entityId: `${N}entity.${MOULDS}`,
                    recordId: mould,
                    company: COMPANY,
                  },
                  answers: { link: link('firing'), to: south },
                },
                firing,
              );
              const key = randomUUID();
              const yes = () =>
                run('manager', (view) =>
                  gateway.agree(view, press(own.actionId), answers, seen, key),
                );
              const done = await yes();
              assert.ok(done?.kind === 'done', JSON.stringify(done));
              assert.match(
                done.says[0]!,
                /Firing of Bowl mould is South kiln now/u,
              );
              assert.equal(await firing(), south);
              const again = await yes();
              assert.ok(again?.kind === 'done', JSON.stringify(again));
              assert.match(again.says[0]!, /done already by this very form/u);
            },
          );

          await t.test(
            'what changed since it was read is read again',
            async () => {
              const answers = { to: north };
              const seen = await run('manager', (view) =>
                gateway.read(view, press(own.actionId), answers),
              );
              assert.ok(seen?.kind === 'review');
              const now = await world.read(MOULDS, mould);
              const edited = await world.invoke(`${MOULDS}_update`, {
                recordId: mould,
                expectedRevision: now.revision,
                patch: { [`${N}field.${MOULDS}_name`]: 'Plate mould' },
              });
              assert.equal(edited.outcome, 'succeeded');
              const late = await run('manager', (view) =>
                gateway.agree(view, press(own.actionId), answers, seen),
              );
              assert.ok(late?.kind === 'refused', JSON.stringify(late));
              assert.equal(late.reason, 'changed');
              assert.equal(await firing(), south);
            },
          );

          await t.test('left empty, and never both', async () => {
            const read = (answers: Record<string, string>) =>
              run('manager', (view) =>
                gateway.read(view, press(own.actionId), answers),
              );
            const both = await read({ to: north, empty: 'yes' });
            assert.ok(
              both?.kind === 'ask' && both.problem?.includes('not both'),
            );
            const none = await read({});
            assert.ok(
              none?.kind === 'ask' && none.problem?.includes('left empty'),
            );
            const seen = await read({ empty: 'yes' });
            assert.ok(seen?.kind === 'review', JSON.stringify(seen));
            const done = await run('manager', (view) =>
              gateway.agree(view, press(own.actionId), { empty: 'yes' }, seen),
            );
            assert.equal(done?.kind, 'done', JSON.stringify(done));
            assert.equal(await firing(), null);
          });

          await t.test(
            'a record answer that could not have been offered is refused',
            async () => {
              const at = await run('buyer', (view) =>
                Promise.resolve(view as RequestRuntimeView),
              );
              const give = await rolesOf(
                pool,
                { tenantId: at.tenantId, environmentId: at.environmentId },
                at.principalId,
              );
              const move = press(own.actionId);
              const twice = {
                ...press(''),
                surfaceId: `${N}surface.${FIRINGS}_detail`,
                recordId: north,
              };
              twice.actionId = (
                await run('manager', (view) =>
                  runtime.stepButtons.offered(view, {
                    surfaceId: twice.surfaceId,
                    company: COMPANY,
                    recordId: north,
                  }),
                )
              ).find(({ label }) => label === 'Noted twice')!.actionId;
              const gone = await make(FIRINGS, 'Cold kiln');
              const { revision } = await world.read(FIRINGS, gone);
              const archived = await world.invoke(`${FIRINGS}_archive`, {
                recordId: gone,
                expectedRevision: revision,
              });
              assert.equal(archived.outcome, 'succeeded');
              for (const [where, answers] of [
                [move, (to: string) => ({ to })],
                [twice, (other: string) => ({ other, stays: 'other' })],
              ] as const) {
                const forged = async (actor: DemoActor, id: string) => {
                  // The review of somebody who may, taken by who may not.
                  const seen = await run('manager', (view) =>
                    gateway.read(view, where, answers(south)),
                  );
                  assert.ok(seen?.kind === 'review', JSON.stringify(seen));
                  for (const answer of [
                    await run(actor, (view) =>
                      gateway.read(view, where, answers(id)),
                    ),
                    await run(actor, (view) =>
                      gateway.agree(view, where, answers(id), seen),
                    ),
                  ]) {
                    assert.equal(
                      answer?.kind,
                      'refused',
                      `an ID that was never offered went through: ${JSON.stringify(answer)}`,
                    );
                    assert.doesNotMatch(
                      JSON.stringify(answer),
                      /South kiln|Cold kiln/u,
                    );
                  }
                };
                // One that is not there, one of another type, an archived one.
                await forged('manager', randomUUID());
                await forged('manager', mould);
                await forged('manager', gone);
                // One that is there, for who may not read it.
                await give({ company: null, without: [`${FIRINGS}_read`] });
                await forged('buyer', south);
                await give({ company: null });
              }
              assert.equal(await firing(), null);
            },
          );

          await t.test(
            'two records side by side: a link by the name of what it leads to, or not shown',
            async () => {
              const [kept, other] = [
                await make(MOULDS, 'Plate mold', { firing: south }),
                await make(MOULDS, 'Bowl mold', { firing: north }),
              ];
              const surfaceId = `${N}surface.${MOULDS}_detail`;
              const at = { surfaceId, company: COMPANY, recordId: other };
              const { actionId } = (
                await run('manager', (view) =>
                  runtime.stepButtons.offered(view, at),
                )
              ).find(({ label }) => label === 'Noted twice')!;
              const firingOf = async (actor: DemoActor) => {
                const seen = await run(actor, (view) =>
                  gateway.read(
                    view,
                    { ...at, actionId, rowId: null },
                    { other: kept, stays: 'other' },
                  ),
                );
                assert.ok(seen?.kind === 'review', JSON.stringify(seen));
                const row = partOf(seen, 'sides').fields.find(
                  ({ what }) =>
                    what.kind === 'value' && what.fieldId === link('firing'),
                );
                assert.ok(row?.what.kind === 'value', JSON.stringify(seen));
                return {
                  told: [row.what.from, row.what.to],
                  all: JSON.stringify(seen.parts),
                };
              };
              assert.deepEqual((await firingOf('manager')).told, [
                { text: 'North kiln' },
                { text: 'South kiln' },
              ]);
              const who = await run('buyer', (view) =>
                Promise.resolve(view as RequestRuntimeView),
              );
              const give = await rolesOf(
                pool,
                { tenantId: who.tenantId, environmentId: who.environmentId },
                who.principalId,
              );
              await give({ company: null, without: [`${FIRINGS}_read`] });
              const told = await firingOf('buyer');
              assert.deepEqual(told.told, [
                { text: 'not shown to you' },
                { text: 'not shown to you' },
              ]);
              assert.doesNotMatch(told.all, /kiln/u);
              await give({ company: null });
            },
          );

          await t.test('a button gives nobody a right', async () => {
            const at = await run('buyer', (view) =>
              Promise.resolve(view as RequestRuntimeView),
            );
            const give = await rolesOf(
              pool,
              { tenantId: at.tenantId, environmentId: at.environmentId },
              at.principalId,
            );
            const seen = await run('buyer', (view) =>
              gateway.read(view, press(own.actionId), { to: south }),
            );
            assert.ok(seen?.kind === 'review', JSON.stringify(seen));
            // Who may change one link reaches no other by a forged answer: not at
            // the review, and not at the yes.
            await give({ company: null });
            await pool.query(
              `UPDATE platform.current_policy_roles SET role_key=$1
            WHERE role_id IN (SELECT role_id FROM platform.current_policy_memberships
              WHERE principal_id=$2 AND revoked_at IS NULL)`,
              [ONE_LINK, at.principalId],
            );
            const brought = press(placedButton('changeLink', MOULDS, 'detail'));
            const asked = await run('buyer', (view) =>
              gateway.read(view, brought, null),
            );
            assert.ok(asked?.kind === 'ask', JSON.stringify(asked));
            const [which] = asked.asks;
            assert.deepEqual(
              which?.type === 'choice' &&
                which.choices?.map(({ label }) => label),
              ['Firing'],
            );
            const forged = { link: link('spare_firing'), to: south };
            const allowed = await run('manager', (view) =>
              gateway.read(view, brought, forged),
            );
            assert.ok(allowed?.kind === 'review', JSON.stringify(allowed));
            for (const answer of [
              await run('buyer', (view) => gateway.read(view, brought, forged)),
              await run('buyer', (view) =>
                gateway.agree(view, brought, forged, allowed),
              ),
            ])
              assert.ok(
                answer?.kind === 'refused' && answer.reason === 'notAllowed',
                JSON.stringify(answer),
              );
            // Who may not read firings is offered none by name.
            await give({ company: null, without: [`${FIRINGS}_read`] });
            const unnamed = await run('buyer', (view) =>
              gateway.read(view, press(own.actionId), null),
            );
            assert.doesNotMatch(
              JSON.stringify(unnamed),
              /(?:North|South) kiln/u,
            );
            await give({ company: null, without: [`${MOULDS}_update`] });
            assert.deepEqual(await offered('buyer'), []);
            for (const answer of [
              await run('buyer', (view) =>
                gateway.read(view, press(own.actionId), { to: south }),
              ),
              await run('buyer', (view) =>
                gateway.agree(view, press(own.actionId), { to: south }, seen),
              ),
              // The engine asks by itself, whatever the button rests on.
              await run('buyer', (view) =>
                runtime.linkChanges.preview(view, {
                  entityId: `${N}entity.${MOULDS}`,
                  recordId: mould,
                  relationId: link('firing'),
                  company: COMPANY,
                  to: south,
                }),
              ),
            ])
              assert.ok(
                answer?.kind === 'refused' && answer.reason === 'notAllowed',
                JSON.stringify(answer),
              );
            assert.equal(await firing(), null);
          });

          await t.test(
            'from another company there is nothing to change',
            async () => {
              const elsewhere = await run('manager', (view) =>
                gateway.read(view, press(own.actionId, randomUUID()), {
                  to: south,
                }),
              );
              assert.ok(
                elsewhere?.kind === 'refused',
                JSON.stringify(elsewhere),
              );
            },
          );

          await t.test(
            'STANDING-YES-1: it is done once inside one transaction',
            async () => {
              await joinedOnce(
                runtime,
                'changeLink',
                {
                  entityId: `${N}entity.${MOULDS}`,
                  recordId: mould,
                  company: COMPANY,
                },
                { link: link('firing'), to: north },
                async () =>
                  (
                    await pool.query<{ n: number }>(
                      'SELECT count(*)::int AS n FROM platform.trust_business_change_documents WHERE record_id=$1',
                      [mould],
                    )
                  ).rows[0]!.n,
              );
              assert.equal(await firing(), north);
            },
          );
        } finally {
          await runtime.close();
        }
      },
    ),
);
