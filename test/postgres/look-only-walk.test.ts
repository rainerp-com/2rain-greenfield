// postgres-suite: postgres-859 (estimate 110 s)
/**
 * LOOK-ONLY-1 on PostgreSQL: Bea holds the ready role "Looks at the books" in one
 * of two companies, in a design with record types made for this test. The walk is
 * drawn from the release and from the server's own source: every page, act,
 * query and address there is, so one that is added tomorrow is in it by itself.
 * She reads every entry and paper, presses nothing, and the other company is
 * nowhere: a refusal about its records says what it says of one that never was.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { CAPABILITY_ENGINE_GRANTS } from '../../packages/canonical-model/src/capability-engine-grants.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  lookOnlyWalk,
  MANAGER,
  READER,
  sends,
  withoutIds,
} from '../helpers/look-only-walk.js';
import {
  lookOnlyDesign,
  lookOnlyRole,
  lookOnlyWorld,
  OURS,
  THEIRS,
} from '../helpers/look-only-world.js';
import {
  booksAuthored,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { visibleText } from '../helpers/visible-text.js';
import { WHO_OWES } from '../helpers/who-owes-fixture.js';

const DENIED = 'SEMANTIC_OPERATION_POLICY_DENIED';
const THEIR_FIGURE = '777.77';

/** Every name the server reads in an address, out of its own source. */
function doorsOfServer(): readonly string[] {
  const at = 'apps/web/src';
  const sources = readdirSync(at)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => readFileSync(join(at, name), 'utf8'));
  const named = new Map(
    sources.flatMap((text) =>
      [
        ...text.matchAll(/export const ([A-Z][A-Z0-9_]*)\s*=\s*'([^']+)'/gu),
      ].map(([, name, value]) => [name!, value!] as const),
    ),
  );
  const server = readFileSync(join(at, 'app-server.ts'), 'utf8');
  const found = [
    ...server.matchAll(
      /searchParams\s*\.(?:has|get)\(\s*(?:'([^']+)'|([A-Z][A-Z0-9_]*))/gu,
    ),
  ].map(([, literal, constant]) => {
    const name = literal ?? named.get(constant!);
    assert.ok(name, `the walk cannot tell what ${String(constant)} is`);
    return name;
  });
  assert.ok(found.length > 15, 'the walk found no addresses of the server');
  return [...new Set(found)].filter(
    // Which record, page or words: no door of its own.
    (name) => !['record', 'surface', 'search', 'return'].includes(name),
  );
}

test('a role that looks at the books', { timeout: 900_000 }, async (t) => {
  const chain = lookOnlyDesign();
  const role = lookOnlyRole(booksAuthored(chain));
  await withMonthlyBooks('look-only-walk', chain, async (books) => {
    const w = await lookOnlyWorld(books, role);
    const roleId = await w.giveRole(COMPANY);
    const walk = await lookOnlyWalk(w);
    const { operations, queries, surfaces } = walk.release;
    const before = await walk.everything();
    const nobodys = randomUUID();
    const noCompany = randomUUID();
    const oursOf = (type: string) =>
      w.ours.get(type) ?? w.beside.ours.get(type) ?? nobodys;
    const theirsOf = (type: string) =>
      w.theirs.get(type) ?? w.beside.theirs.get(type) ?? nobodys;
    const clean = (html: string, what: string) => {
      for (const word of [THEIRS, THEIR_FIGURE, w.other])
        assert.ok(!html.includes(word), `${what} tells of ${word}`);
    };

    await t.test('every page: she reads, and no form sends', async () => {
      t.diagnostic(`${String(surfaces.length)} pages`);
      const opened = new Set<string>();
      for (const surface of surfaces) {
        const type =
          walk.queryOf(surface.dataSourceQueryId)?.sourceEntityId ?? '';
        const record = surface.archetype === 'list' ? undefined : oursOf(type);
        const { status, html } = await walk.page(
          READER,
          surface,
          COMPANY,
          record,
        );
        assert.ok(
          [200, 403, 404, 422].includes(status),
          `${surface.surfaceId}: ${String(status)}`,
        );
        clean(html, surface.surfaceId);
        assert.deepEqual(sends(html), [], `${surface.surfaceId} sends`);
        if (
          status === 200 &&
          record &&
          record !== nobodys &&
          html.includes(OURS)
        )
          opened.add(type);
      }
      // Each entry and paper there is, with its lines and what settled it.
      assert.deepEqual(
        [...w.ours.keys()].filter(
          (type) =>
            !opened.has(type) &&
            // It has no words of ours on it.
            !/_line$|_lines$|allocation$|legal_entity$/u.test(type),
        ),
        [],
        'a paper does not open',
      );
      for (const type of w.ours.keys()) {
        const get = queries.find(
          (one) =>
            one.queryType === 'get' &&
            !one.readModel &&
            one.sourceEntityId === type,
        )!;
        const read = await walk.read(READER, get, COMPANY, oursOf(type), OURS);
        assert.equal(read.code, 'read', `${type}: ${read.words}`);
        assert.equal(read.records.length, 1, type);
      }
    });

    await t.test(
      'the statements stand on the page of her company',
      async () => {
        const page = surfaces.find(({ surfaceId }) =>
          surfaceId.endsWith(':surface.legal_entity_detail'),
        )!;
        const statements = queries.filter(
          (one) =>
            one.readModel &&
            one.legalEntityScope &&
            one.sourceEntityId.endsWith(':entity.legal_entity'),
        );
        assert.ok(statements.length >= 4);
        const { html } = await walk.page(READER, page, COMPANY, COMPANY);
        for (const { queryId } of statements)
          assert.ok(
            html.includes(encodeURIComponent(queryId)) ||
              html.includes(queryId),
            queryId,
          );
        for (const { queryId } of statements) {
          const run = async (company: string, actor: string) => {
            const response = await fetch(
              `${w.app.baseUrl}/?${new URLSearchParams({ surface: page.surfaceId, record: company, inquiry: queryId }).toString()}`,
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
            );
            return response.text();
          };
          const own = await run(COMPANY, READER);
          clean(own, queryId);
          assert.deepEqual(sends(own), [], queryId);
          assert.doesNotMatch(visibleText(own), /Access denied/u, queryId);
          const other = visibleText(await run(w.other, READER));
          clean(other, queryId);
          assert.equal(
            withoutIds(other),
            withoutIds(visibleText(await run(noCompany, READER))),
            'a page tells the other company from none',
          );
        }
      },
    );

    await t.test('her role holds the right of no act', async () => {
      const acts = new Set([
        ...operations.map(({ permissionId }) => permissionId),
        ...CAPABILITY_ENGINE_GRANTS.filter(({ binding }) => binding === '').map(
          ({ permissionId }) => permissionId,
        ),
      ]);
      // Closing the books reads the journals too, and reading them closes nothing.
      acts.delete('northstar.ledger:permission.journal_read');
      const { rows } = await w.pool.query<{ id: string }>(
        'SELECT permission_id AS id FROM platform.current_policy_permission_grants WHERE role_id=$1 AND revoked_at IS NULL',
        [roleId],
      );
      assert.ok(rows.length > 20);
      assert.deepEqual(
        rows.map(({ id }) => id).filter((id) => acts.has(id)),
        [],
        'her role holds the right of an act',
      );
    });

    await t.test('every act is refused, by the right', async () => {
      let closedForAll = 0;
      for (const one of operations) {
        const type = walk.typeOf(one);
        const own = await walk.press(READER, one, oursOf(type), COMPANY);
        assert.equal(own.code, DENIED, `${one.operationId}: ${own.words}`);
        assert.equal(
          await walk.may(READER, one, COMPANY),
          false,
          `${one.operationId} is offered`,
        );
        if (!(await walk.may(MANAGER, one, COMPANY))) closedForAll += 1;
      }
      // What nobody may press proves nothing about this role.
      t.diagnostic(
        `${String(operations.length)} acts, ${String(closedForAll)} of them closed for everybody`,
      );
      assert.ok(operations.length - closedForAll > 100);
      // Sending is in it, by the right of the record and by that of a role.
      for (const ending of ['.send_email', '.send_paper'])
        assert.ok(
          operations.some(({ operationId }) => operationId.endsWith(ending)),
          ending,
        );
    });

    await t.test(
      'an act on a record of the other says what it says of none',
      async () => {
        for (const one of operations) {
          const record = theirsOf(walk.typeOf(one));
          const their = await walk.press(READER, one, record, w.other);
          const none = await walk.press(READER, one, nobodys, w.other);
          assert.deepEqual(
            [their.code, withoutIds(their.words)],
            [none.code, withoutIds(none.words)],
            `${one.operationId} tells a record of the other company from none`,
          );
          clean(their.words.replaceAll(w.other, ''), one.operationId);
        }
      },
    );

    await t.test('every query: her company, and no other', async () => {
      for (const one of queries) {
        const type = one.sourceEntityId;
        const own = await walk.read(READER, one, COMPANY, oursOf(type), OURS);
        if (own.code === 'read' && !one.queryId.endsWith('_list')) {
          const all = await walk.read(
            MANAGER,
            one,
            COMPANY,
            oursOf(type),
            OURS,
          );
          assert.equal(own.records.length, all.records.length, one.queryId);
        }
        const asked = [
          [w.other, theirsOf(type), noCompany],
          [COMPANY, theirsOf(type), COMPANY],
        ] as const;
        for (const [company, record, empty] of asked) {
          const their = await walk.read(READER, one, company, record, THEIRS);
          clean(JSON.stringify(their.records), one.queryId);
          const none = await walk.read(READER, one, empty, nobodys, 'Nowhere');
          assert.deepEqual(
            [their.code, their.records.length, their.count],
            [none.code, none.records.length, none.count],
            `${one.queryId} tells the other company from none`,
          );
        }
      }
    });

    await t.test('a link typed by hand to a record of the other', async () => {
      for (const surface of surfaces.filter((s) => s.archetype === 'record')) {
        const type =
          walk.queryOf(surface.dataSourceQueryId)?.sourceEntityId ?? '';
        if (!w.theirs.has(type)) continue;
        for (const company of [COMPANY, w.other]) {
          const their = await walk.page(
            READER,
            surface,
            company,
            theirsOf(type),
          );
          const none = await walk.page(READER, surface, company, nobodys);
          assert.equal(their.status, none.status, surface.surfaceId);
          assert.equal(
            withoutIds(visibleText(their.html)),
            withoutIds(visibleText(none.html)),
            surface.surfaceId,
          );
          assert.ok(!their.html.includes(THEIRS), surface.surfaceId);
        }
      }
    });

    await t.test('every address of the server, read and sent to', async () => {
      const cookie = `northstar-demo-actor=${READER}`;
      const bill = surfaces.find(({ surfaceId }) =>
        surfaceId.endsWith(':surface.custom_office_bill_detail'),
      )!;
      const target = {
        surface: bill.surfaceId,
        record: oursOf(`${NS}:entity.custom_office_bill`),
        company: COMPANY,
      };
      for (const door of doorsOfServer())
        for (const company of [COMPANY, w.other]) {
          const at = `${w.app.baseUrl}/?${new URLSearchParams({ ...target, company, [door]: company }).toString()}`;
          const read = await fetch(at, { headers: { cookie } });
          clean((await read.text()).replaceAll(company, ''), door);
          const sent = await fetch(at, {
            method: 'POST',
            redirect: 'manual',
            headers: { cookie, origin: w.app.baseUrl },
            body: new URLSearchParams({ company, action: 'save', reason: 'x' }),
          });
          clean((await sent.text()).replaceAll(company, ''), door);
        }
      const modes = [
        ...readFileSync('apps/web/src/document-http.ts', 'utf8').matchAll(
          /mode === '([a-z-]+)'/gu,
        ),
      ].map(([, mode]) => mode!);
      assert.ok(modes.includes('upload'));
      for (const mode of new Set(modes))
        for (const method of ['GET', 'POST']) {
          const answer = await fetch(
            `${w.app.baseUrl}/documents?${new URLSearchParams({ ...target, mode }).toString()}`,
            {
              method,
              headers: { cookie, origin: w.app.baseUrl },
              ...(method === 'POST' && { body: 'x' }),
            },
          );
          clean(await answer.text(), mode);
          if (method === 'POST')
            assert.ok(
              answer.status >= 400,
              `${mode}: ${String(answer.status)}`,
            );
        }
    });

    await t.test('the assistant and a company’s own code, as her', async () => {
      const assistant = walk.assistant(READER);
      for (const one of queries.filter(
        ({ queryType }) => queryType === 'get',
      )) {
        const record = oursOf(one.sourceEntityId);
        const told = await assistant.call('erp_query', {
          queryId: one.queryId,
          arguments: { recordId: record },
        });
        clean(JSON.stringify(told.content), one.queryId);
        const page = await walk.read(READER, one, COMPANY, record, OURS);
        // What she may not read on a page, it is not told either.
        if (page.code !== 'read') assert.equal(told.isError, true, one.queryId);
      }
      const refusedAt = { plan: 0, right: 0 };
      for (const one of operations) {
        const plan = await assistant.call('erp_plan', {
          intents: [
            {
              operationId: one.operationId,
              ...(one.effect.entity &&
              one.inputContract.closedArgumentKeys.includes('values')
                ? {}
                : { target: oursOf(walk.typeOf(one)) }),
              ...(one.inputContract.closedArgumentKeys.includes(
                'arguments',
              ) && {
                arguments: {},
              }),
            },
          ],
        });
        const said = plan.content as { outcome?: string; planId?: string };
        if (plan.isError || said.outcome === 'refused' || !said.planId) {
          refusedAt.plan += 1;
          continue;
        }
        // She said yes to it, and still it is refused, by the right.
        const run = await assistant.call('erp_execute', {
          planId: said.planId,
          executionIdempotencyKey: randomUUID(),
        });
        assert.match(
          JSON.stringify(run.content),
          /polic|permission|denied|not allowed/iu,
          one.operationId,
        );
        refusedAt.right += 1;
      }
      t.diagnostic(
        `the assistant: ${String(refusedAt.right)} plans refused by the right, ${String(refusedAt.plan)} never made`,
      );
      assert.ok(refusedAt.right > 0);
      const asked = (company: string) =>
        w.app.runtime.entry.run(w.reader, async (view) => {
          const code = await w.app.runtime.companyQueries(view as never, {});
          return code
            .ask({ plan: code.of(WHO_OWES), company, answers: {} } as never)
            .catch((error: Error) => ({ outcome: error.message }));
        });
      assert.equal((await asked(COMPANY)).outcome, 'done');
      assert.deepEqual(
        withoutIds(JSON.stringify(await asked(w.other))),
        withoutIds(JSON.stringify(await asked(noCompany))),
      );
    });

    await t.test('and after all of it nothing has changed', async () => {
      assert.deepEqual(await walk.everything(), before);
    });

    await t.test(
      'the bank’s list is read by its box, and by no other',
      async () => {
        const bank = surfaces.find(
          ({ list }) =>
            list?.source?.sourceId === 'northstar.bank:source.not_matched',
        )!;
        const text = async () =>
          visibleText((await walk.page(READER, bank, COMPANY)).html);
        const shown = await text();
        assert.match(shown, /1010 Bank/u);
        assert.match(shown, /31\.25/u);
        const untick = (permission: string) =>
          w.pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE role_id=$1 AND permission_id=$2 AND revoked_at IS NULL',
            [roleId, permission],
          );
        /** The database itself, as her, whatever the program asked before. */
        const asked = () =>
          w.asOwner(
            `SELECT b.* FROM platform.active_release_pointers p, set_config('north_star.principal_id',$2,true),
                    north_star_internal.bank_source_not_matched($1,p.release_id,p.fence,false) b
              WHERE p.tenant_id = north_star_internal.trusted_tenant_id()`,
            [COMPANY, w.readerId],
          );
        assert.ok((await asked()).length > 0);
        await untick('northstar.ledger:permission.bank_read');
        assert.doesNotMatch(await text(), /1010 Bank|31\.25/u);
        await assert.rejects(
          asked(),
          /ledger\.unavailable/u,
          'the database gives the lines of the bank to anybody',
        );
        // The page of the company goes with its own box as well.
        const company = surfaces.find(({ surfaceId }) =>
          surfaceId.endsWith(':surface.legal_entity_detail'),
        )!;
        await untick('northstar.roles:permission.opens_own_company');
        assert.match(
          visibleText(
            (await walk.page(READER, company, COMPANY, COMPANY)).html,
          ),
          /Access denied/u,
        );
      },
    );

    await t.test('taken off again, nothing is left of it', async () => {
      await w.pool.query(
        'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
        [w.readerId],
      );
      for (const one of queries) {
        const read = await walk.read(
          READER,
          one,
          COMPANY,
          oursOf(one.sourceEntityId),
          OURS,
        );
        assert.notEqual(read.code, 'read', one.queryId);
      }
      // The role was taken off by this test itself.
      assert.deepEqual(
        Object.entries((await walk.everything()).all)
          .filter(([name, word]) => before.all[name] !== word)
          .map(([name]) => name)
          .filter((name) => !name.startsWith('platform.current_policy_')),
        [],
      );
    });
  });
});
