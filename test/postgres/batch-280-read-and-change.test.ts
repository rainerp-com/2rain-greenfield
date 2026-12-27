// postgres-suite: postgres-782 (estimate 200 s)
/**
 * BATCH-280: READ-LINK-90-1 with LINK-SET-LATER-S3. A link that is readable for
 * 90 days shows its paper as it was sent, also when a line is gone. When the
 * record goes to another customer it is dead at the next press, with its page
 * open or answered, and stays dead when the first customer is put back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { mayChange } from '../helpers/link-later-change.js';
import {
  linkLaterPages,
  reasonOf,
  type Preview,
} from '../helpers/link-later-world.js';
import { id, readLinkWorld, TYPE } from '../helpers/read-link-world.js';

test('a link of 90 days and another customer', { timeout: 900_000 }, (t) =>
  withCustomerLink('batch-280-read-and-change', async (f) => {
    const w = await readLinkWorld(f);
    const targets = (await f.customize.service.targets()).customerLinkTargets!;
    const links = [
      w.linkChoice('Approve quote', true, {
        maximumLifetimeDays: 14,
        readableDays: 90,
      }),
      w.linkChoice('Look at quote', false, { readableDays: 90 }),
    ].map((choice) => draftCustomerLink(targets, choice));
    // An approved quote can be taken back here, and then changed again.
    await f.live({
      kind: 'extendLifecycle',
      entity: id('entity.' + TYPE),
      states: [],
      transitions: [{ label: 'Reopen', from: 'Approved', to: 'Waiting' }],
    });
    await f.live({ kind: 'changeSet', patches: links });
    await f.live(mayChange(TYPE, ['approver']));
    const [ASK, LOOK] = links.map((link) => link.definitionId) as [
      string,
      string,
    ];
    const pages = linkLaterPages({
      run: (_actor, body) => f.app.runtime.entry.run({}, body),
      gateway: f.app.runtime.linkChanges,
    });
    const giveTo = async (record: string, person: string) => {
      const at = pages.ask(TYPE, 'approver', record, person, company);
      const seen = await pages.look(at);
      assert.equal(seen.kind, 'preview', JSON.stringify(seen));
      assert.equal(reasonOf(await pages.yes(at, seen as Preview)), 'changed');
    };

    const stays = await w.quote('Stays with Morgan'),
      gone = await w.quote('A line is gone'),
      answered = await w.quote('Answered');
    await f.staffAction('enroll-start', stays.record, null, null, company, ASK);
    await f.enroll(stays.record, 'recover', company, ASK);
    const kept = await w.send(stays.record, stays.version, LOOK),
      look = await w.send(gone.record, gone.version, LOOK),
      ask = await w.send(answered.record, answered.version, ASK);
    const open = (await w.open(look))!;
    const paper = await w.seen(open);
    assert.ok(paper);

    await t.test('a line removed still reads, as it was sent', async () => {
      await w.removeLine(gone);
      assert.equal(await w.seen(open), paper);
      assert.equal(await w.seen((await w.open(look))!), paper);
    });

    const page = (await w.open(ask))!;
    const offered = await w.proofs(ask, page);
    await t.test(
      'the record goes to another customer: dead at the next press, with its page open',
      async () => {
        assert.ok(await w.seen(page));
        await giveTo(gone.record, f.taylor);
        await giveTo(answered.record, f.taylor);
        assert.equal(await w.seen(open), null, 'an open page still reads');
        assert.equal(await w.open(look), null, 'the link still opens');
        assert.equal(await w.seen(page), null, 'an open page still reads');
        assert.equal(
          await w.decide(ask, page, 'approve', offered),
          false,
          'the customer before gave an answer',
        );
        assert.ok(
          await w.seen((await w.open(kept))!),
          'a link of another record ended with it',
        );
      },
    );

    await t.test('set back to the first customer it stays dead', async () => {
      await giveTo(gone.record, f.morgan);
      await giveTo(answered.record, f.morgan);
      for (const [sent, handle] of [
        [look, open],
        [ask, page],
      ] as const) {
        assert.equal(await w.seen(handle), null, 'an open page reads again');
        const again = await w.open(sent);
        assert.equal(again && (await w.seen(again)), null, 'it reads again');
      }
      // A paper made now is his, by a link of its own.
      const now = await w.send(gone.record, await w.print(gone.record), LOOK);
      assert.ok(await w.seen((await w.open(now))!));
    });

    await t.test(
      'an answered link ends with its customer as well',
      async () => {
        const q = await w.quote('Answered before');
        const sent = await w.send(q.record, q.version, ASK);
        const handle = (await w.open(sent))!;
        assert.ok(await w.answer(sent, handle));
        assert.ok(await w.seen(handle));
        // What was answered stands: first the office takes the answer back.
        const early = await pages.look(
          pages.ask(TYPE, 'approver', q.record, f.taylor, company),
        );
        assert.equal(reasonOf(early), 'stage');
        const reopened = await f.world.invoke(TYPE + '_action_reopen', {
          recordId: q.record,
          expectedRevision: await w.revisionOf(TYPE, q.record),
        });
        assert.equal(reopened.outcome, 'succeeded', JSON.stringify(reopened));
        assert.ok(await w.seen(handle), 'his receipt is gone with the answer');
        await giveTo(q.record, f.taylor);
        assert.equal(await w.seen(handle), null, 'read after his time');
        await giveTo(q.record, f.morgan);
        assert.equal(await w.seen(handle), null, 'read after his time');
      },
    );

    await t.test(
      '“Links to send again” does not offer a paper of the customer before',
      async () => {
        await f.live({
          kind: 'addRecordType',
          label: 'Unrelated Note',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        });
        const { links: listed } = await f.app.runtime.entry.run({}, (view) =>
          f.app.runtime.documents!.contactLinksEnded!(view, {
            companyId: company,
            entityId: id('entity.' + TYPE),
          }),
        );
        const offers = (record: string) =>
          listed
            .filter((row) => row.recordId === record)
            .map((row) => row.versionId);
        assert.deepEqual(offers(stays.record), [stays.version]);
        assert.ok(!offers(gone.record).includes(gone.version));
        assert.ok(!offers(answered.record).includes(answered.version));
      },
    );
  }),
);
