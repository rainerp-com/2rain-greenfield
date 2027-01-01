// postgres-suite: postgres-909 (estimate 90 s)
/**
 * ADOPT-JOIN-1 on PostgreSQL: who may not read one kind of paper, or none at all, is
 * offered "Start the books" in a company that has no papers, and begins them. Where
 * there is one they may not see, they are told that there is, as everybody is. First
 * written by the reader of ADOPT-2.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { START_THE_BOOKS } from '../../packages/domain/src/starters/start-the-books.js';
import {
  ISSUED_BEFORE_SOURCE,
  olderPaperTypes,
} from '../../packages/canonical-model/src/books-start-source.js';
import type { EngineSourceDeclaration } from '../../packages/canonical-model/src/engine-sources.js';
import {
  firstOf,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { addTo, withoutBooks } from '../helpers/no-books-design.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

const INVOICE = 'custom_yard_invoice';
/** Two kinds of paper this company made: one a customer owes, one it owes. */
const paperType = (owedToUs: boolean) => ({
  kind: 'changeSet',
  patches: (supplierTypes() as { patches: unknown[] }).patches.flatMap(
    (patch) => {
      const text = JSON.stringify(patch);
      if (/allocation|office_payment|Office payment/u.test(text)) return [];
      return owedToUs
        ? [
            JSON.parse(
              text
                .replaceAll('custom_office_bill', INVOICE)
                .replaceAll('Office bill', 'Yard invoice')
                .replaceAll('"payable"', '"receivable"')
                .replaceAll('role.expense', 'role.revenue'),
            ) as unknown,
          ]
        : [patch];
    },
  ),
});

const NS = 'northstar.app';
/** READ-ADOPT-2: a new yard without one paper. Who sets up its books may read everything but ONE kind of paper.
 * Nothing stands in the way of its books, so "Start the books" has to be offered, as it is before ADOPT-2. */
test(
  'who may not read one kind of paper starts the books of a company that has no papers',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks(
      'read-adopt-start',
      [],
      async (w) => {
        const s = await readySetWorld(w);
        const scope = [w.tenantId, w.environmentId];
        const customize = await openCustomizeService({
          compiledApplication: w.compiledApplication,
          databaseUrl: w.databaseUrl,
          tenantSlug: 'read-adopt-start',
        });
        try {
          const { outcome } = await customize.service.draftStarter(
            'small-shop',
            ['books', 'bank'].map((step) => ({ step })),
          );
          assert.ok(
            outcome.status === 'drafted',
            JSON.stringify(outcome).slice(0, 900),
          );
          await customize.service.approve(outcome.patchId);
          await customize.service.activate(outcome.patchId);
        } finally {
          await customize.close();
        }
        const second = '10000000-0000-4000-8000-0000000000ac';
        const made = await w.world.invoke('legal_entity_create', {
          recordId: second,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_name`]: 'Second Yard',
            [`${NS}:field.legal_entity_code`]: 'SECOND',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        } as never);
        assert.equal(made.outcome, 'succeeded');
        await w.bill(
          await w.supplier('Heron Boats'),
          'Before the books',
          '12',
          firstOf(0),
          second,
          undefined,
          INVOICE,
        );
        const manager = await (w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          ((view: { principalId: string }) =>
            Promise.resolve(view.principalId)) as never,
        ) as Promise<string>);
        /** Every kind of paper that the list of older papers can hold. */
        const kinds = await (w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          ((view: {
            engines: { sources: readonly EngineSourceDeclaration[] };
          }) =>
            Promise.resolve(
              olderPaperTypes(
                view.engines.sources.find(
                  ({ sourceId }) => sourceId === ISSUED_BEFORE_SOURCE,
                )!,
              ).map(({ entityId }) => entityId),
            )) as never,
        ) as Promise<string[]>);
        assert.ok(
          kinds.includes(`${NS}:entity.${INVOICE}`) && kinds.length > 1,
        );
        /** Whether this person may read papers of these types. */
        const mayRead = async (types: readonly string[], on: boolean) => {
          const { rows } = await w.pool.query<{ one: string }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'clock_timestamp()'} WHERE (tenant_id,environment_id)=($1,$2) AND permission_id = ANY($4) AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$3 AND revoked_at IS NULL) RETURNING permission_id AS one`,
            [
              ...scope,
              manager,
              types.map(
                (id) => `${id.replace(':entity.', ':permission.')}_read`,
              ),
            ],
          );
          assert.equal(
            new Set(rows.map(({ one }) => one)).size,
            types.length,
            'a right to read is not there',
          );
        };
        const look = async () => {
          const today = await s.today(NEW_YARD);
          const set = s.at(START_THE_BOOKS.setId, NEW_YARD);
          const page = await set.open();
          return {
            set,
            page,
            offered: /have not begun yet\. Start them\?/u.test(today.text),
            why:
              /[^.]*(?:cannot be told just now|issued papers already)[^.]*\.[^.]*\./u.exec(
                today.text + page.text,
              )?.[0] ?? null,
          };
        };
        const papers = async () =>
          (
            await w.pool.query(
              'SELECT 1 FROM platform.open_item_post_dispositions WHERE company_id=$1',
              [NEW_YARD],
            )
          ).rowCount;
        assert.equal(await papers(), 0, 'the company has a paper');
        /** The company with one paper, and how it is told to this person. */
        const other = async () => {
          const { text } = await s.today(second);
          const set = await s.at(START_THE_BOOKS.setId, second).open();
          t.diagnostic(`TOLD with one paper: ${set.text.slice(0, 400)}`);
          assert.doesNotMatch(text + set.text, /cannot be told just now/u);
          assert.match(
            text + set.text,
            /This company has issued papers already, and they are in no books\./u,
          );
          // That there is one is said, and not how many.
          assert.doesNotMatch(text + set.text, /\b1 (?:more|paper)\b/u);
        };
        let last: Awaited<ReturnType<typeof look>> | undefined;
        for (const [who, types] of [
          ['who reads every kind', []],
          ['who may not read one kind', [`${NS}:entity.${INVOICE}`]],
          ['who may read no kind of paper', kinds],
        ] as const) {
          if (types.length) await mayRead(types, false);
          last = await look();
          assert.ok(
            last.offered && last.page.status === 200 && !last.why,
            `${who}: a company without papers can begin: ${last.why ?? last.page.text.slice(0, 400)}`,
          );
          await other();
          if (types.length && types !== kinds) await mayRead(types, true);
        }
        const one = last!;
        const answers = {
          day: firstOf(-1),
          place: 'other',
          'accounts.0.code': '1010',
          'accounts.0.name': 'Bank',
          'accounts.0.kind': 'cash',
        };
        const review = await one.set.save(one.page, answers, 'review');
        t.diagnostic(
          `TOLD the review: ${String(review.status)} ${review.text.slice(0, 600)}`,
        );
        assert.equal(
          review.status,
          200,
          'the books of a company without papers cannot be started',
        );
        const done = await one.set.yes(review);
        t.diagnostic(`TOLD done: ${done.text.slice(0, 300)}`);
        assert.equal(
          await s.firstDay(),
          firstOf(-1),
          'the books did not begin',
        );
      },
      {
        authored: addTo(
          withoutBooks(),
          paperType(true),
          paperType(false),
        ) as never,
      },
    );
  },
);
