// postgres-suite: postgres-755 (estimate 147 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: "Approve" and "Send back" as buttons that a
 * company puts beside the rows of its own list, and over the ticked ones. What a
 * person reads before the yes is everything the record itself shows of the
 * request; who asked, who gave another step and whose right was taken away are
 * refused as the approval engine refuses them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import {
  declaredListArguments,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import {
  APPROVALS,
  APPROVAL_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import type { CompiledTickAction } from '../../packages/canonical-model/src/tick-actions.js';
import type { StepPress } from '../../packages/postgres-provider/src/step-engines.js';
import {
  approvalFactRows,
  approvalFieldLabels,
} from '../../packages/runtime/src/approval-card.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  typeOf,
  withAmounts,
  type AmountWorld,
  type Asked,
  type Run,
} from '../helpers/approve-by-amount-world.js';
import { engineGateway, partOf } from '../helpers/engine-press.js';
import { readSourceView } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_approvals_list`;

test(
  'a request is answered from a list the company made',
  { timeout: 1_800_000 },
  async (t) => {
    await withAmounts('approval-answers', false, async (c: AmountWorld) => {
      const { lists } = await c.service.targets();
      const ready = lists.find(
        ({ surfaceId }) => surfaceId === APPROVAL_SOURCES.waiting,
      )?.ofSource?.ready?.[0]?.patches as { kind: string }[];
      assert.equal(
        ready.filter(({ kind }) => kind === 'addPopupActionRevision').length,
        4,
        'the list comes without its buttons',
      );
      await c.publish(ready);
      const { lea, leo, ada } = c.people;
      const buyer: Run = (work) =>
        c.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          work,
        );
      const press = engineGateway(c.app.runtime);
      const waitingId = async (asked: Asked) => (await c.waiting(asked))[0]!.id;
      const at = (does: 'approve' | 'send_back', rowId: string): StepPress => ({
        surfaceId: LIST,
        actionId: buttonOf[does],
        company: COMPANY,
        recordId: null,
        rowId,
      });
      const buttonOf = await buyer((view) => {
        const { surfaces } = view.projections.surface.payload as {
          surfaces: {
            surfaceId: string;
            popupActions?: {
              revision: {
                actionId: string;
                place?: string;
                target: { action?: string };
              };
            }[];
          }[];
        };
        const beside = surfaces
          .find(({ surfaceId }) => surfaceId === LIST)!
          .popupActions!.map(({ revision }) => revision)
          .filter(({ place }) => place === 'row');
        const of = (action: string) =>
          beside.find(({ target }) => target.action === action)!.actionId;
        return Promise.resolve({
          approve: of('approveRequest'),
          send_back: of('sendBackRequest'),
        });
      });
      /** The review of a button for this person, or its refusal. */
      const look = (
        who: Run,
        does: 'approve' | 'send_back',
        rowId: string,
        reason: string | null = 'I checked it',
      ) =>
        who(async (view) =>
          press.read(
            view,
            at(does, rowId),
            reason === null ? null : { reason },
          ),
        );
      const seen = async (...of: Parameters<typeof look>) => {
        const answer = await look(...of);
        assert.equal(answer?.kind, 'review', JSON.stringify(answer));
        return answer as Extract<typeof answer, { kind: 'review' }>;
      };
      const said = (answer: Awaited<ReturnType<typeof look>>) =>
        answer?.kind === 'refused'
          ? [answer.reason, answer.sentence]
          : [answer?.kind];

      const saysOf = (answer: Awaited<ReturnType<typeof look>>) =>
        answer?.kind === 'done'
          ? answer.says.join(' ')
          : JSON.stringify(answer);

      /** Ada had the first step of this one: she may still say no. */
      const answersOnlyNo = async (next: string) => {
        const [reason, sentence] = said(await look(ada, 'approve', next));
        assert.equal(reason, 'notReadable', sentence);
        assert.match(sentence!, /One person gives one step/u);
        const row = (
          await ada((view) =>
            readSourceView(
              c.app.runtime.queryGateway,
              view,
              LIST,
              'All that wait',
              COMPANY,
            ),
          )
        ).rows.find(({ rowId }) => rowId === next)!;
        assert.deepEqual(
          [row.values[APPROVALS.mine], row.values[APPROVALS.can]],
          ['false', 'true'],
        );
        const no = await seen(ada, 'send_back', next, 'Too much');
        const back = await ada((view) =>
          press.agree(view, at('send_back', next), { reason: 'Too much' }, no),
        );
        assert.equal(back?.kind, 'done', JSON.stringify(back));
        assert.equal(
          (
            await c.pool.query<{ status: string }>(
              'SELECT status FROM platform.record_move_approvals WHERE approval_id = $1',
              [next],
            )
          ).rows[0]!.status,
          'DECLINED',
        );
      };

      const small = await c.claim('1200');
      const large = await c.claim('12000');
      await c.ask(small);
      await c.ask(large);

      await t.test('before the yes: all that the record says', async () => {
        const id = await waitingId(small);
        const asked = await look(lea, 'approve', id, null);
        assert.equal(asked?.kind, 'ask', JSON.stringify(asked));
        const shown = partOf(asked as never, 'facts').rows.map(
          ({ label, value }) => [
            label,
            typeof value === 'string' ? value : value.label,
          ],
        );
        const rows = await lea(async (view) => {
          const request = (
            await c.app.runtime.recordApprovals.history(view, {
              entityId: `${NS}:entity.${typeOf(small)}`,
              recordId: small.recordId,
              companyId: COMPANY,
            })
          ).find(({ approvalId }) => approvalId === id)!;
          return approvalFactRows(request, approvalFieldLabels(view));
        });
        assert.ok(rows.length >= 2);
        for (const { label, value } of rows)
          assert.ok(
            shown.some(([a, b]) => a === label && b === value),
            `${label}: ${value} is not shown before the yes`,
          );
        assert.deepEqual(shown.slice(0, 2), [
          ['What was asked', 'Agree'],
          ['Record', 'Claim C'],
        ]);
        assert.ok(
          shown.some(([a, b]) => a === 'Amount' && b === '1,200.00 CAD'),
        );
        const empty = await look(lea, 'approve', id, ' ');
        assert.equal(empty?.kind, 'ask');
        assert.match(
          (empty as { problem: string }).problem,
          /Fill in “Reason”/u,
        );
      });

      await t.test(
        'who asked never answers, a stranger is told nothing',
        async () => {
          const id = await waitingId(small);
          for (const does of ['approve', 'send_back'] as const)
            assert.deepEqual(
              said(await look(buyer, does, id))[0],
              'selfRefused',
            );
          // An Admin may not decide a claim: the request is not there for them.
          assert.deepEqual(said(await look(ada, 'approve', id)), [
            'notFound',
            'This request is no longer available to you.',
          ]);
          assert.equal(
            said(await look(lea, 'approve', randomUUID()))[0],
            'notFound',
          );
        },
      );

      await t.test(
        'one yes, and the same form again does nothing',
        async () => {
          const id = await waitingId(small);
          const review = await seen(lea, 'approve', id);
          const key = randomUUID();
          const yes = () =>
            lea((view) =>
              press.agree(
                view,
                at('approve', id),
                { reason: 'I checked it' },
                review,
                key,
              ),
            );
          const done = await yes();
          assert.equal(done?.kind, 'done', JSON.stringify(done));
          const again = await yes();
          assert.equal(again?.kind, 'done');
          assert.match(saysOf(again), /Nothing was done a second time/u);
          const [first] = await c.history(small, lea);
          assert.deepEqual(
            [first!.status, first!.decisionReason],
            ['APPROVED', 'I checked it'],
          );
          assert.equal((await c.said(small)).length, 1);
          assert.equal(
            said(await look(lea, 'approve', id))[0],
            'alreadyDecided',
          );
        },
      );

      await t.test(
        'the next step is another person’s, who gave the first may still say no',
        async () => {
          const id = await waitingId(large);
          const review = await seen(lea, 'approve', id);
          const done = await lea((view) =>
            press.agree(view, at('approve', id), { reason: 'Fine' }, review),
          );
          assert.equal(done?.kind, 'refused', 'another reason is another yes');
          const saved = await lea((view) =>
            press.agree(
              view,
              at('approve', id),
              { reason: 'I checked it' },
              review,
            ),
          );
          assert.match(saysOf(saved), /also needs the next approver/u);
          const next = await waitingId(large);
          assert.notEqual(next, id);
          assert.equal(said(await look(lea, 'approve', next))[0], 'notFound');
          // Whoever holds both roles gives one of the two steps.
          const note = await c.note('2500');
          await c.ask(note);
          await c.alsoHolds('ada', 'lead', async () => {
            const first = await waitingId(note);
            const mine = await seen(ada, 'approve', first);
            const one = await ada((view) =>
              press.agree(
                view,
                at('approve', first),
                { reason: 'I checked it' },
                mine,
              ),
            );
            assert.match(saysOf(one), /also needs the next approver/u);
            await answersOnlyNo(await waitingId(note));
          });
        },
      );
      await t.test(
        'what changed since it was read, and a right that went, count at the yes',
        async () => {
          const claim = await c.claim('1500');
          await c.ask(claim);
          const id = await waitingId(claim);
          const review = await seen(lea, 'approve', id);
          const yes = () =>
            lea((view) =>
              press.agree(
                view,
                at('approve', id),
                { reason: 'I checked it' },
                review,
              ),
            );
          await c.line(claim.recordId, '700', '2');
          const changed = await yes();
          assert.ok(
            ['stale', 'changed'].includes(said(changed)[0]!),
            JSON.stringify(changed),
          );
          await c.nowIs('lea', 'Admin');
          const gone = await yes();
          assert.ok(
            ['notAllowed', 'notFound'].includes(said(gone)[0]!),
            JSON.stringify(gone),
          );
          assert.equal((await c.said(claim)).length, 0, 'it was approved');
          await c.nowIs('lea', 'Lead');
        },
      );

      await t.test('over the ticked rows: each by itself', async () => {
        const [one, two] = [await c.claim('1100'), await c.claim('1150')];
        await c.ask(one);
        await c.ask(two);
        const { tickRun } = c.app.runtime;
        await lea(async (view) => {
          const action = view.engines!.tickActions.find(
            (found) =>
              found.surfaceId === LIST && found.kind === 'approveRequest',
          ) as CompiledTickAction;
          assert.ok(action, 'no button over the ticked rows');
          assert.equal(await tickRun.may(view, COMPANY, action), true);
          const row = async (asked: Asked) => ({
            entityId: `${NS}:entity.${typeOf(asked)}`,
            recordId: asked.recordId,
            rowId: await waitingId(asked),
            revision: (
              await c.app.runtime.queryGateway.invoke(
                view as never,
                {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.${typeOf(asked)}_get`,
                  arguments: {
                    recordId: asked.recordId,
                    [`${NS}:parameter.${typeOf(asked)}_get_legal_entity_scope`]:
                      COMPANY,
                  },
                } as never,
              )
            ).records[0]!.revision,
            answers: {},
          });
          const rows = [await row(one), await row(two)];
          const request = {
            view,
            company: COMPANY,
            action,
            rows,
            answers: { once: { 'ask.reason': 'Both are right' } },
            beforeMove: () => Promise.resolve([]),
          };
          const review = await tickRun.review(request);
          assert.ok(review.status === 'ready', JSON.stringify(review));
          assert.equal(review.results.length, 2, JSON.stringify(review));
          assert.match(JSON.stringify(review.results[0]!.tables), /1,100\.00/u);
          // Meanwhile the second gets its answer elsewhere.
          await c.decide(leo, rows[1]!.rowId, 'DECLINED').catch(() => null);
          const answer = await tickRun.press(
            {
              ...request,
              rows: rows.map((of, i) => ({
                ...of,
                digest: review.results[i]!.digest,
              })),
            },
            randomUUID(),
            review.digest,
          );
          assert.ok(answer.status === 'done', JSON.stringify(answer));
          assert.ok(answer.results.length >= 1);
          assert.equal(
            answer.results.length + answer.refused.length,
            2,
            JSON.stringify(answer),
          );
          assert.equal((await c.said(one)).length, 1);
        });
        await buyer(async (view) => {
          const action = view.engines!.tickActions.find(
            (found) => found.surfaceId === LIST,
          )!;
          assert.equal(await tickRun.may(view, COMPANY, action), false);
        });
      });

      await t.test(
        'who may decide but not open the record reads how many wait, and no word more',
        async () => {
          const read = (label: string, more: Record<string, string> = {}) =>
            lea(async (view) => {
              const surface = readCompiledSurfaceManifest(view).surfaces.find(
                ({ surfaceId }) => surfaceId === LIST,
              )!;
              const { queryId, legalEntityScope } =
                readCompiledSurfaceDataBinding(view, surface).query;
              const url = new URL('http://list.local/');
              url.searchParams.set(
                'view',
                surface.list!.views.find((one) => one.label === label)!.viewId,
              );
              for (const [name, value] of Object.entries(more))
                url.searchParams.set(name, value);
              const { records, listCoverage } =
                await c.app.runtime.queryGateway.invoke(view as never, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId,
                  arguments: declaredListArguments(
                    surface.list!,
                    readDeclaredListState(surface.list!, url),
                    {
                      mode: 'page',
                      now: new Date(),
                      queryId,
                      scopeArguments: {
                        [legalEntityScope!.operand.parameterId]: COMPANY,
                      },
                    },
                  ),
                });
              return {
                types: new Set(
                  records.map(({ values }) => String(values[APPROVALS.type])),
                ),
                count: listCoverage!.totalCount,
                untold: listCoverage!.untold,
              };
            });
          const [first, second] = [
            await c.claim('1300'),
            await c.claim('1400'),
          ];
          await c.ask(first);
          await c.ask(second);
          const hers = (await c.list(lea)).filter(
            ({ recordType, status }) =>
              recordType.endsWith('custom_claim') && status === 'PENDING',
          ).length;
          assert.ok(hers >= 2);
          assert.equal((await read('Mine to decide')).untold, undefined);
          // Test only: a released role never changes in place.
          const grants = async (sql: string, values: readonly unknown[]) => {
            await c.pool.query(
              'ALTER TABLE platform.current_policy_permission_grants DISABLE TRIGGER USER',
            );
            try {
              return await c.pool.query<{ id: string }>(sql, [...values]);
            } finally {
              await c.pool.query(
                'ALTER TABLE platform.current_policy_permission_grants ENABLE TRIGGER USER',
              );
            }
          };
          const { rows } = await grants(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = statement_timestamp()
              WHERE permission_id = $1 AND revoked_at IS NULL AND role_id IN (
                SELECT m.role_id FROM platform.current_policy_memberships m WHERE m.principal_id = $2 AND m.revoked_at IS NULL)
              RETURNING role_id AS id`,
            [
              `${NS}:permission.custom_claim_read`,
              await lea((view) => Promise.resolve(view.principalId)),
            ],
          );
          assert.ok(rows.length, 'the lead’s right was not taken away');
          try {
            const says = `${String(hers)} more requests wait on records you may not open.`;
            for (const [label, more] of [
              ['Mine to decide', {}],
              ['All that wait', {}],
              ['All that wait', { q: 'C' }],
              ['Mine to decide', { q: first.recordId }],
            ] as const) {
              const told = await read(label, more);
              assert.equal(
                told.untold,
                says,
                `${label} ${JSON.stringify(more)}`,
              );
              assert.ok(
                ![...told.types].some((type) => type.endsWith('custom_claim')),
                'a claim is told to somebody who may not open it',
              );
            }
            // The page of the list and its file say the same, and no more.
            const address = await lea((view) => {
              const surface = readCompiledSurfaceManifest(view).surfaces.find(
                ({ surfaceId }) => surfaceId === LIST,
              )!;
              return Promise.resolve(
                new URLSearchParams({
                  surface: LIST,
                  [readCompiledSurfaceDataBinding(view, surface).query
                    .legalEntityScope!.operand.parameterId]: COMPANY,
                }).toString(),
              );
            });
            for (const as of ['', '&export=csv']) {
              const { html, download } = await lea((view) =>
                renderSurfaceRuntimeWithData(
                  view,
                  `/?${address}${as}`,
                  c.app.runtime as never,
                ),
              );
              const written = String(download?.body ?? html);
              assert.ok(written.includes(says), `${as} ${written.slice(-400)}`);
              for (const { recordId } of [first, second])
                assert.ok(!written.includes(recordId), as);
            }
            // Neither answer is theirs, and the request is not told apart from
            // one that is not there.
            for (const does of ['approve', 'send_back'] as const)
              assert.deepEqual(
                said(await look(lea, does, await waitingId(first))),
                said(await look(lea, does, randomUUID())),
              );
          } finally {
            await grants(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL WHERE permission_id = $1 AND role_id = ANY($2)`,
              [`${NS}:permission.custom_claim_read`, rows.map(({ id }) => id)],
            );
          }
        },
      );

      await t.test(
        'the buttons are there for who approves, for nobody else',
        async () => {
          const labels = (who: Run) =>
            who(async (view) =>
              (
                await c.app.runtime.stepButtons.offered(view, {
                  surfaceId: LIST,
                  company: COMPANY,
                  recordId: null,
                })
              ).map(({ label }) => label),
            );
          assert.deepEqual(await labels(lea), ['Approve', 'Send back']);
          assert.deepEqual(await labels(buyer), []);
        },
      );
    });
  },
);
