// postgres-suite: postgres-852 (estimate 180 s)
/**
 * CHAT-BLOCK-1: the talk of a second engine, by the same general door. What
 * colleagues wrote into the work log of a record a company made is read as a
 * talk: in order, each entry with who said it, and written only by the log's
 * own button.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import { liveDoorOver } from '../../apps/web/src/app-server.js';
import { layoutCommand } from '../../packages/customization/src/layout-revision.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import {
  WORK_LOG,
  WORK_LOG_SOURCE,
} from '../../packages/canonical-model/src/work-log-source.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { workLogReleaseWith } from '../helpers/work-log-fixture.js';
import {
  ENTRIES,
  REPAIR,
  SCOPE,
  workLogWorld,
} from '../helpers/work-log-world.js';

const PAGE = `${NS}:surface.${REPAIR}_detail`;

/** The page of a repair order with its log as a talk, as the assistant's kind
 * and the form both say it. */
const withTalk = (authored: Record<string, unknown>) => {
  const target = {
    ...layoutOf(authored, PAGE, 'detail'),
    known: knownForPages(authored)(
      (authored.surfaces as Record<string, unknown>[]).find(
        ({ surfaceId }) => surfaceId === PAGE,
      ) as never,
    ),
  };
  return layoutCommand(target, {
    action: 'addPart',
    part: {
      label: 'What was said',
      entries: [
        {
          source: WORK_LOG_SOURCE,
          show: 'talk',
          columns: [{ columnId: WORK_LOG.words }],
        },
      ],
    },
  } as never) as CustomizationPatch;
};

test('the work log of a record is a talk that is read; without the right to the log there is no talk', async () => {
  const w = await workLogWorld('work-log-talk', workLogReleaseWith(withTalk));
  const door = liveDoorOver(w.world.runtime);
  const server = createServer((request, response) => {
    void door.handle(
      request,
      response,
      new URL(request.url!, 'http://live.local'),
    );
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    const { port } = server.address() as { port: number };
    const at = `http://127.0.0.1:${String(port)}`;
    const ask = async (
      actor: 'manager' | 'buyer',
      what: string,
      recordId: string,
      more: object = {},
    ) => {
      const answer = await fetch(`${at}/?live=${what}`, {
        method: 'POST',
        headers: {
          cookie: `northstar-demo-actor=${actor}`,
          'content-type': 'application/json',
          'x-northstar-live': '1',
          origin: at,
        },
        body: JSON.stringify({
          source: WORK_LOG_SOURCE,
          screen: { surfaceId: PAGE, recordId },
          page: `?${new URLSearchParams({ surface: PAGE, record: recordId, [SCOPE(REPAIR)]: COMPANY }).toString()}`,
          ...more,
        }),
      });
      const text = await answer.text();
      return {
        status: answer.status,
        state: text
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line) as { type: string; older?: boolean })
          .find(({ type }) => type === 'state'),
        entries: text
          .split('\n')
          .filter(Boolean)
          .flatMap((line) => {
            const one = JSON.parse(line) as {
              id?: string;
              entry?: { type: string; who: string; text: string };
            };
            return one.entry ? [{ ...one.entry, id: one.id }] : [];
          }),
      };
    };
    const order = await w.record(REPAIR, 'Pump');
    const other = await w.record(REPAIR, 'Gate');
    const categoryId = `${NS}:category.${REPAIR}_found`;
    await w.add(w.ana, REPAIR, order, { categoryId, body: 'The seal is worn' });
    await w.add(w.ben, REPAIR, order, { categoryId, body: 'New seal is in' });

    const read = await ask('manager', 'watch', order);
    assert.equal(read.status, 200);
    assert.deepEqual(
      read.entries.map(({ type, text }) => [type, text]),
      [
        ['other', 'The seal is worn'],
        ['other', 'New seal is in'],
      ],
    );
    assert.match(read.entries[0]!.who, new RegExp(w.ana.name, 'u'));
    assert.match(read.entries[1]!.who, new RegExp(w.ben.name, 'u'));
    // Only what is new, and only of this record.
    assert.deepEqual(
      (
        await ask('manager', 'watch', order, { after: read.entries[0]!.id })
      ).entries.map(({ text }) => text),
      ['New seal is in'],
    );
    assert.deepEqual((await ask('manager', 'watch', other)).entries, []);
    // A long log: its last words are read, and it says that there are more.
    for (let no = 1; no <= 230; no += 1)
      await w.add(w.ana, REPAIR, other, {
        categoryId,
        body:
          no === 228
            ? 'Do not start it, the brake is open'
            : `No ${String(no)}`,
      });
    const long = await ask('manager', 'watch', other);
    assert.equal(long.entries.length, 200);
    assert.equal(long.entries[0]!.text, 'No 31');
    assert.equal(long.entries.at(-1)!.text, 'No 230');
    assert.ok(
      long.entries.some(({ text }) => text.includes('the brake is open')),
    );
    assert.equal(long.state!.older, true);
    // It takes no word here: an entry has its own button and review.
    assert.equal(
      (await ask('manager', 'say', order, { text: 'By the way' })).status,
      404,
    );

    const { rowCount } = await w.admin.query(
      `UPDATE platform.current_policy_permission_grants g SET revoked_at=statement_timestamp()
         FROM platform.current_policy_memberships m
        WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
          AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
          AND g.permission_id LIKE '%' || $4 AND g.revoked_at IS NULL`,
      [
        w.tenant,
        w.environment,
        w.ben.principal,
        ENTRIES(REPAIR).split(':query.')[1],
      ],
    );
    assert.ok(rowCount, 'Ben held no right to the log before');
    const without = await ask('buyer', 'watch', order);
    assert.equal(without.status, 404);
    assert.deepEqual(without.entries, []);
  } finally {
    server.close();
    await w.close();
  }
});
