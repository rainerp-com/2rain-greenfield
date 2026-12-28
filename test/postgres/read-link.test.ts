// postgres-suite: postgres-778 (estimate 420 s)
/**
 * READ-LINK-90-1. A quote sent on 1 June with 14 days to answer and 90 to read:
 * answered until 15 June, read until 30 August, and then like an address that
 * never existed. What it shows is the paper as it was sent. The clicks are in
 * read-link-clicks.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type RequestListener,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { contactHandler } from '../../apps/api/src/contact-http.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { secret } from '../../apps/api/src/staff-protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { linksCounted } from '../helpers/ended-links.js';
import { linksAgain } from '../helpers/links-again.js';
import { at, id, readLinkWorld, TYPE } from '../helpers/read-link-world.js';

const HOUR = 3_600_000;
const SENT = at('06-01');

test('READ-LINK-90-1', { timeout: 1_200_000 }, async (t) => {
  await withCustomerLink('read-link', async (f) => {
    const w = await readLinkWorld(f);
    const targets = (await f.customize.service.targets()).customerLinkTargets!;
    const links = [
      w.linkChoice('Approve quote', true, {
        maximumLifetimeDays: 14,
        readableDays: 90,
      }),
      w.linkChoice('Look at quote', false, { readableDays: 90 }),
      w.linkChoice('Answer today', true, { readableDays: 90 }),
    ].map((choice) => draftCustomerLink(targets, choice));
    await f.live({ kind: 'changeSet', patches: links });
    const [ASK, LOOK, TODAY] = links.map((link) => link.definitionId) as [
      string,
      string,
      string,
    ];

    const server = createServer(
      contactHandler(f.realm, f.reader, async (path, input) =>
        path === '/contact/begin'
          ? ((await f.identity.begin(
              String(input.flow),
              input.token,
              false,
            )) as unknown as Record<string, unknown>)
          : Promise.reject(new Error('no passkey here')),
      ) as RequestListener,
    );
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', () => {
        resolve();
      }),
    );
    const { port } = server.address() as AddressInfo;
    const call = (
      method: string,
      path: string,
      cookie = '',
      body?: unknown,
      csrf = '',
    ) =>
      new Promise<{
        status: number;
        headers: IncomingHttpHeaders;
        body: string;
      }>((resolve, reject) => {
        const req = request(
          {
            host: '127.0.0.1',
            port,
            method,
            path,
            headers: {
              host: new URL(f.realm.origin).host,
              cookie,
              ...(body !== undefined && {
                origin: f.realm.origin,
                'content-type': 'application/json',
                'x-contact-csrf': csrf,
              }),
            },
          },
          (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (part: string) => (text += part));
            res.on('end', () => {
              const headers = { ...res.headers };
              delete headers.date;
              resolve({ status: res.statusCode!, headers, body: text });
            });
          },
        );
        req.on('error', reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    const page = (grant: string, handle = secret()) =>
      call('GET', '/task/' + grant, '__Host-contact-session=' + handle);
    const prompt = async (token: string) => {
      const front = await call('GET', '/');
      return call(
        'POST',
        '/begin',
        String(front.headers['set-cookie']).split(';')[0]!,
        { token, enroll: false },
        /name="csrf" content="([^"]+)"/u.exec(front.body)![1]!,
      );
    };
    const putBack = async (rows: readonly unknown[]) => {
      for (const grant of rows)
        await f.pool.query(
          'INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants,$1)',
          [JSON.stringify(grant)],
        );
    };
    type Sent = Awaited<ReturnType<typeof w.send>>;
    /** Withdrawn or over: nothing tells it from a link nobody ever made. */
    const likeNever = async (name: string, sent: Sent, handle?: string) => {
      const invented = randomUUID();
      const never = f.identity.invitations.issue({
        ...sent.claims,
        grant: invented,
      });
      assert.deepEqual(
        await prompt(sent.token),
        await prompt(never),
        name + ' still asks for a passkey',
      );
      const nobody = await page(invented);
      assert.equal(nobody.status, 403);
      assert.deepEqual(
        await page(sent.claims.grant, handle),
        nobody,
        name + ' answers in its own way',
      );
      assert.equal(await w.open(sent), null, name + ' opened');
    };

    try {
      await w.clock(SENT);
      const first = await w.quote('Lift repair');
      await f.staffAction(
        'enroll-start',
        first.record,
        null,
        null,
        company,
        ASK,
      );
      // The database stands in for the passkey's own ceremony, as elsewhere.
      await f.enroll(first.record, 'recover', company, ASK);
      await f.enroll(f.other.recordId);

      await t.test(
        'answered until 15 June, readable on 20 June without an answer, like an address that never existed on 30 August',
        async () => {
          await w.clock(SENT);
          const inTime = await w.quote('In time');
          const sent = await w.send(first.record, first.version, ASK);
          const taken = await w.send(inTime.record, inTime.version, ASK);
          assert.ok(
            Math.abs(sent.claims.exp * 1000 - at('08-30')) < 120_000,
            'it does not end on 30 August',
          );
          const paper = await w.seen((await w.open(sent))!);
          assert.ok(paper);

          // The last hour of the time to answer.
          await w.clock(at('06-15', '09:00'));
          assert.ok(await w.answer(taken, (await w.open(taken))!));
          await w.clock(at('06-15', '09:55'));
          const early = (await w.open(sent))!;
          const open = await page(sent.claims.grant, early);
          assert.match(
            open.body,
            /You can answer until Tuesday, June 15, 2027, 10:0\d \(America\/Toronto\)\./u,
          );
          assert.match(open.body, /value="approve"/u);
          // The answer is offered before the end and pressed after it.
          const offered = await w.proofs(sent, early);
          await w.clock(at('06-15', '10:05'));
          assert.equal(
            await w.decide(sent, early, 'approve', offered),
            false,
            'an answer was taken after its time',
          );

          // The record moves on; the paper does not.
          await w.reprice(first, '900');
          await w.removeLine(first);
          await w.clock(at('06-20'));
          const late = (await w.open(sent))!;
          assert.ok(late, 'it does not open on 20 June');
          const shown = await page(sent.claims.grant, late);
          assert.equal(shown.status, 200);
          assert.match(
            shown.body,
            /You could answer until Tuesday, June 15, 2027, 10:0\d \(America\/Toronto\)\. Ask for a new one\./u,
          );
          assert.match(shown.body, /Sent on Tuesday, June 1, 2027\./u);
          assert.doesNotMatch(
            shown.body,
            /value="(?:approve|decline)"|has changed/u,
            'the record of today is told after the time to answer',
          );
          assert.equal(await w.seen(late), paper, 'another paper is shown');
          for (const choice of ['approve', 'decline'] as const)
            assert.equal(
              await w.answer(sent, late, choice),
              false,
              'an answer was taken on 20 June',
            );

          await w.clock(sent.claims.exp * 1000 - 60_000);
          const last = (await w.open(sent))!;
          assert.equal(
            await w.seen(last),
            paper,
            'the last minute is not read',
          );
          await w.clock(sent.claims.exp * 1000 + 1000);
          assert.equal(await w.seen(last), null, 'read after its last day');
          await likeNever('a link past its days', sent, last);
        },
      );

      await t.test(
        'a newer paper ends the answer of the earlier link, which stays readable and says so; the same paper sent again ends the earlier link',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Sent twice');
          const old = await w.send(q.record, q.version, ASK);
          const paper = await w.seen((await w.open(old))!);
          await w.clock(at('06-05'));
          await w.reprice(q, '500');
          const second = await w.print(q.record);
          const handle = (await w.open(old))!;
          const offered = await w.proofs(old, handle);
          const newer = await w.send(q.record, second, ASK);
          assert.deepEqual(await w.stateOf(old), {
            revoked: false,
            overtaken: true,
          });
          const shown = await page(old.claims.grant, handle);
          assert.match(
            shown.body,
            /A newer one was sent to you on Saturday, June 5, 2027\./u,
          );
          assert.doesNotMatch(shown.body, /value="approve"/u);
          assert.equal(await w.seen(handle), paper);
          assert.equal(await w.decide(old, handle, 'approve', offered), false);
          // The same paper again: a lost message, one link stays.
          const again = await w.send(q.record, second, ASK);
          assert.equal((await w.stateOf(newer)).revoked, true);
          await likeNever('the same paper sent again', newer);
          assert.ok(await w.answer(again, (await w.open(again))!));
          // Printed again with nothing changed: only the overtaking refuses it.
          const twice = await w.quote('Printed twice');
          const before = await w.send(twice.record, twice.version, ASK);
          const by = (await w.open(before))!;
          const ready = await w.proofs(before, by);
          await w.send(twice.record, await w.print(twice.record), ASK);
          assert.equal(
            await w.decide(before, by, 'approve', ready),
            false,
            'the overtaken paper was answered',
          );
          // One that only looks says it too, by whichever link it came.
          const look = await w.send(q.record, q.version, LOOK);
          await w.clock(at('06-06'));
          await w.send(q.record, second, LOOK);
          assert.equal(
            (await w.beside(look, (await w.open(look))!))?.newer,
            'Sunday, June 6, 2027',
          );
          // No longer named once the company took the newer one back.
          const other = await w.quote('Taken back');
          const kept = await w.send(other.record, other.version, ASK);
          await w.reprice(other, '501');
          const wrong = await w.send(
            other.record,
            await w.print(other.record),
            ASK,
          );
          await w.withdraw(wrong);
          const said = await w.beside(kept, (await w.open(kept))!);
          assert.equal(said?.newer, undefined);
          assert.equal(said?.asks, 'overtaken', 'the old one can be answered');
        },
      );

      await t.test(
        'what the page says: an answer given through another link, and nothing to press when the office moved the record on',
        async () => {
          await w.clock(at('06-02'));
          const q = await w.quote('Answered once');
          const one = await w.send(q.record, q.version, ASK);
          assert.ok(await w.answer(one, (await w.open(one))!));
          await w.clock(at('06-04'));
          // The same person, by a second link to the same paper.
          const two = await w.send(q.record, q.version, ASK);
          const same = await page(two.claims.grant, (await w.open(two))!);
          assert.match(
            same.body,
            /You approved this on Wednesday, June 2, 2027\./u,
          );
          assert.doesNotMatch(same.body, /value="approve"/u);
          // Another person hears that it was answered, not by whom or how.
          await w.giveTo(q.record, f.taylor);
          const third = await w.send(q.record, q.version, ASK);
          const taylor = (await w.open(third, f.taylor))!;
          const other = await page(third.claims.grant, taylor);
          assert.match(other.body, /This has already been answered\./u);
          assert.doesNotMatch(
            other.body,
            /You approved|Morgan|June 2|value="approve"/u,
          );
          assert.equal(await w.answer(third, taylor), false);

          // Agreed by telephone: the paper alone, and no answer to press.
          const phone = await w.quote('By telephone');
          const sent = await w.send(phone.record, phone.version, ASK);
          const handle = (await w.open(sent))!;
          assert.equal((await w.beside(sent, handle))?.open, true);
          await w.approve(phone);
          assert.equal((await w.beside(sent, handle))?.open, undefined);
          assert.equal(await w.answer(sent, handle), false);
        },
      );

      await t.test(
        'eight hours to answer and 90 days to read is a link of days',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Answer today');
          const sent = await w.send(q.record, q.version, TODAY);
          assert.match(
            (await page(sent.claims.grant, (await w.open(sent))!)).body,
            /You can answer until Tuesday, June 1, 2027, 18:0\d/u,
          );
          await w.clock(SENT + 9 * HOUR);
          const later = (await w.open(sent))!;
          assert.ok(later, 'it opened only once');
          assert.equal(
            (await w.beside(sent, later))?.asks,
            'past',
            'the eight hours did not end',
          );
          assert.equal(await w.answer(sent, later), false);
          await w.clock(at('08-01'));
          assert.ok(await w.seen((await w.open(sent))!));
        },
      );

      await t.test(
        'a paper with a line that is gone is still read, and never sent anew; a field that may no longer be shown closes it',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Line gone');
          const sent = await w.send(q.record, q.version, LOOK);
          await w.removeLine(q);
          const handle = (await w.open(sent))!;
          assert.ok(await w.seen(handle));
          const anew = await w
            .send(q.record, q.version, LOOK)
            .then(() => true)
            .catch(() => false);
          assert.equal(anew, false, 'it was sent anew');
          const shown = await f.pool.query(
            `DELETE FROM platform.current_policy_permission_grants WHERE tenant_id=$1 AND environment_id=$2
              AND permission_id LIKE '%:permission.customer_disclose_custom_repair_quote_lines_amount' RETURNING *`,
            w.scope,
          );
          assert.ok(shown.rows.length);
          assert.equal(
            await w.seen(handle),
            null,
            'an amount that may not be shown is read',
          );
          await putBack(shown.rows);
          assert.ok(await w.seen(handle));
        },
      );

      await t.test(
        'the old amount is refused while there is still time, whatever the frozen paper shows',
        async () => {
          for (const change of [
            (q: Awaited<ReturnType<typeof w.quote>>) => w.reprice(q, '900'),
            w.removeLine,
          ]) {
            await w.clock(at('06-02'));
            const q = await w.quote('Changed ' + randomUUID().slice(0, 4));
            const sent = await w.send(q.record, q.version, ASK);
            const handle = (await w.open(sent))!;
            await change(q);
            assert.ok(await w.seen(handle), 'the paper is closed');
            assert.equal((await w.beside(sent, handle))?.asks, 'changed');
            assert.equal(
              await w.answer(sent, handle),
              false,
              'the old amount was accepted',
            );
          }
        },
      );

      await t.test(
        'an answered link opens again until its days are over, and shows the answer and its day',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Answered');
          const sent = await w.send(q.record, q.version, ASK);
          await w.clock(at('06-03'));
          const given = (await w.open(sent))!;
          assert.ok(await w.answer(sent, given, 'decline'));
          for (const day of ['06-20', '08-01']) {
            await w.clock(at(day));
            const handle = (await w.open(sent))!;
            assert.ok(handle, 'an answered link does not open on ' + day);
            const shown = await page(sent.claims.grant, handle);
            assert.match(
              shown.body,
              /You declined this on Thursday, June 3, 2027\./u,
            );
            assert.doesNotMatch(
              shown.body,
              /You could answer|value="approve"/u,
            );
            assert.ok(await w.seen(handle));
            assert.equal(
              await w.answer(sent, handle),
              false,
              'it was answered twice',
            );
          }
          await w.clock(at('08-31'));
          await likeNever('an answered link past its days', sent);
        },
      );

      await t.test(
        'on day 60 it is one person, one page, one day at a time, and ends when it is withdrawn',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Only to look');
          const sent = await w.send(q.record, q.version, LOOK);
          const paper = await w.seen((await w.open(sent))!);
          await w.reprice(q, '900');
          await w.removeLine(q);
          await w.clock(at('07-31'));
          const one = (await w.open(sent))!;
          assert.equal(await w.seen(one), paper, 'another paper is shown');
          assert.equal((await w.beside(sent, one))?.answerUntil, undefined);
          const two = (await w.open(sent))!;
          assert.equal(await w.seen(one), null, 'two pages stayed open');
          assert.equal(
            await w.open(sent, f.taylor),
            null,
            'another person opened it',
          );
          await w.clock(at('07-31') + 24.1 * HOUR);
          assert.equal(await w.seen(two), null, 'a page outlived 24 hours');
          const third = (await w.open(sent))!;
          assert.ok(await w.seen(third));
          await w.withdraw(sent);
          assert.equal(await w.seen(third), null, 'withdrawn and still read');
          await likeNever('a withdrawn link', sent, third);
        },
      );

      await t.test(
        'the sender reads how long it can be read and answered, and the database writes both by itself',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Reviewed');
          const review = await scoped(f.identityPool, f.staff, (c) =>
            f.identity.review(c, f.staffSession, {
              action: 'issue',
              company,
              definition: ASK,
              record: q.record,
              version: q.version,
              predecessor: null,
            }),
          );
          assert.deepEqual(
            [review.terms.hours, review.terms.answerHours],
            [2160, 336],
          );
          assert.equal(review.terms.earlier, undefined);
          const sent = await w.send(q.record, q.version, ASK);
          // The next paper: the sender reads that the first stays open.
          await w.clock(at('06-05'));
          const right = await w.print(q.record);
          const next = await scoped(f.identityPool, f.staff, (c) =>
            f.identity.review(c, f.staffSession, {
              action: 'issue',
              company,
              definition: ASK,
              record: q.record,
              version: right,
              predecessor: null,
            }),
          );
          assert.deepEqual(next.terms.earlier, [
            { sent: 'Tuesday, June 1, 2027', until: 'Monday, August 30, 2027' },
          ]);
          await w.send(q.record, right, ASK);
          const standing = (
            await f.app.runtime.entry.run({}, (view) =>
              f.app.runtime.documents!.contactAccess!(view, {
                surfaceId: id(`surface.${TYPE}_detail`),
                recordId: q.record,
                companyId: company,
              }),
            )
          ).commands
            .find((command) => command.definitionId === ASK)!
            .grants.map((grant) => grant.standing);
          assert.match(
            String(standing[0]),
            /^sent on Tuesday, June 1, 2027, only to read, can be read until Monday, August 30, 2027/u,
            'the overtaken one stands as open to an answer',
          );
          assert.match(
            String(standing[1]),
            /^sent on Saturday, June 5, 2027, can be answered until Saturday, June 19, 2027/u,
          );
          await w.clock(SENT);
          const files = await f.issue();
          const copy = (from: Sent | typeof files, changes: object) =>
            f.pool.query<{ days: number | null; ends: boolean }>(
              `INSERT INTO platform.contact_grants SELECT (jsonb_populate_record(g,jsonb_build_object('grant_id',gen_random_uuid())||$2::jsonb)).*
              FROM platform.contact_grants g WHERE grant_id=$1
              RETURNING readable_days AS days,abs(extract(epoch FROM answers_until-issued_at)-336*3600)<120 AS ends`,
              [from.claims.grant, JSON.stringify(changes)],
            );
          await assert.rejects(
            copy(files, {
              readable_days: 90,
              expires_at: new Date(SENT + 48 * HOUR),
            }),
            /lasts at most 24 hours|contact_grants_check/u,
            'a link without days in its design was readable for days',
          );
          await assert.rejects(
            copy(sent, { expires_at: new Date(at('08-31')) }),
            /lasts at most 24 hours|contact_grants_/u,
            'it was readable longer than its design says',
          );
          await assert.rejects(
            f.pool.query(
              `UPDATE platform.contact_grants SET answers_until=issued_at+interval '337 hours' WHERE grant_id=$1`,
              [sent.claims.grant],
            ),
            /contact_grants_answers/u,
          );
          const { rows } = await copy(sent, {
            answers_until: null,
            readable_days: 5,
          });
          assert.equal(rows[0]!.days, 90, 'the caller chose the days');
          assert.equal(
            rows[0]!.ends,
            true,
            'the caller chose the time to answer',
          );
        },
      );

      await t.test('the real sign-in keeps the days closed', async () => {
        for (const [patch, waits] of [
          [{ maximumLifetimeHours: 24 }, false],
          [{ maximumLifetimeHours: 8 }, false],
          [{ maximumLifetimeHours: 8, readableDays: 90 }, true],
          [{ maximumLifetimeHours: 336, readableDays: 90 }, true],
        ] as const) {
          const change = {
            kind: 'changeSet',
            patches: [{ kind: 'declareCustomerLink', ...patch }],
          };
          const { rows } = await f.pool.query<{ waits: boolean }>(
            'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits',
            [...w.scope, JSON.stringify(change)],
          );
          assert.equal(rows[0]!.waits, waits, 'in SQL');
          assert.equal(
            partWaits(change, openedKinds(['declareCustomerLink'])),
            waits,
            'in the worker',
          );
        }
      });

      await t.test(
        'a new passkey and a sender who may no longer send end the reading',
        async () => {
          await w.clock(SENT);
          const q = await w.quote('Ends early');
          const sent = await w.send(q.record, q.version, LOOK);
          const handle = (await w.open(sent))!;
          const right = await f.pool.query(
            `DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`,
            w.scope,
          );
          assert.equal(await w.seen(handle), null, 'read without the right');
          await putBack(right.rows);
          assert.ok(await w.seen(handle));
          // Closed or archived it stops, and goes on when that is undone.
          const staff = (status: string) =>
            f.pool.query(
              'UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
              [...w.scope, f.principalId, status],
            );
          for (const [what, stop, undo] of [
            [
              'the sender is closed',
              () => staff('inactive'),
              () => staff('active'),
            ],
            [
              'the record is archived',
              () => w.archived(TYPE, q.record, true),
              () => w.archived(TYPE, q.record, false),
            ],
            [
              'the contact is archived',
              () => w.archived('party', f.morgan, true),
              () => w.archived('party', f.morgan, false),
            ],
          ] as const) {
            await stop();
            assert.equal(await w.seen(handle), null, 'read while ' + what);
            await undo();
            assert.ok(await w.seen(handle), 'not read again after ' + what);
          }
          await f.enroll(q.record, 'recover', company, LOOK);
          assert.equal(
            await w.seen(handle),
            null,
            'the old passkey still reads',
          );
          assert.equal(await w.open(sent), null);
        },
      );

      // Last: the published change ends every link that stands.
      await t.test(
        'how many links to send again is told only to who may send them',
        async () => {
          // A change goes live only over the tables the product knows.
          await w.clockBack();
          const q = await w.quote('Ended by a change');
          await w.send(q.record, q.version, LOOK);
          await f.live({
            kind: 'addRecordType',
            label: 'Unrelated Note',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          });
          // SMART-LIST-1: the list that tells them, as a company makes it.
          const again = linksAgain(f, company);
          await again.make();
          const count = async () => (await again.read()).length;
          const all = await count();
          assert.ok(all > 0, 'the change ended no link');
          const inDatabase = () =>
            linksCounted(
              f.pool,
              [w.scope[0]!, w.scope[1]!],
              f.principalId,
              company,
              id('entity.' + TYPE),
            );
          assert.ok((await inDatabase()) > 0);
          const right = await f.pool.query(
            `DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`,
            w.scope,
          );
          // The right is given back before the answer is judged: a red here
          // must not leave the rest of the file without it.
          let without: number | null = null;
          let counted: number | null = null;
          try {
            without = await count().catch(() => null);
            counted = await inDatabase();
          } finally {
            await putBack(right.rows);
          }
          assert.equal(
            without,
            null,
            'the list opened for a person who may not send its links',
          );
          // The list asks the right before the database; the database too.
          assert.equal(
            counted,
            0,
            'a person who may not send these links read how many there are',
          );
          assert.equal(await count(), all);
        },
      );
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
