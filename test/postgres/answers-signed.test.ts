// postgres-suite: postgres-871 (estimate 240 s)
/**
 * ANSWERS-SIGNED-1: in a store with the real sign-in an owner answers a new
 * version of ours, reads what was answered on the Decisions page, says yes with
 * their passkey, and it goes live. Later what was left out is added again, under another name. Answering
 * is closed there (0490); the test takes off what the opening migration will.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  anAnswer,
  answerBoth,
  answeringStore,
  readAndConfirm,
  takenBack,
} from '../helpers/answers-signed-world.js';
import { bakeryVersions, text } from '../helpers/bakery.js';
import { shippedVersion, withOurs } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';

test('an owner answers a new version, reads the answers and signs them, and what was left out comes back later', async () => {
  const { first, next } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const store = answeringStore(f);
      const origin = f.realm.identityOrigin;
      const browser = await launchStaffBrowser(f);
      f.review!.onClose(() => browser.close());
      const { page } = await ownerPageFor(browser, f);
      const owner = await store.person(page);
      const signed = async (preparation: string, version?: typeof next) => {
        const { read, proof } = await readAndConfirm(page, origin, preparation);
        assert.equal(
          read,
          await store.stored(preparation),
          'the page shows other words than the ones that are signed',
        );
        const { live } = await store.pass(version);
        assert.deepEqual(
          await store.receipt(proof),
          { refusal: null, why: null, approvals: 1 },
          'the yes was not recorded',
        );
        assert.deepEqual(live, ['SWAPPED_VERIFIED']);
        return read;
      };
      await signed((await store.sent(text('Tray count'), owner)).preparation);
      // Taken back before the company had staff accounts, and added again: what
      // was typed comes back, and that is part of what they sign.
      const back = await signed(
        (await store.sent(text('Crate count'), owner)).preparation,
      );
      assert.ok(
        back.endsWith(
          'What was typed before comes back, because this was here and was taken away: “Crate count” on Item.',
        ),
        back,
      );

      // Our next version has a field of each name: one of theirs gets another
      // name, the other is left out.
      await store.boot(next);
      const service = await store.answering(next);
      await service.prepareUpgrade();
      assert.equal(await service.upgradeQuestions(), null);
      const closed = await service.answerUpgrade(anAnswer(), owner);
      assert.equal(
        'code' in closed && closed.code,
        'CUSTOMIZE_ANSWERS_CLOSED',
        'answering is open in the real sign-in',
      );
      await store.open();
      const answered = await answerBoth(service, owner, text('Trays of ours'));
      assert.ok(answered.status === 'drafted', JSON.stringify(answered));
      const { staged } = await store.pass(next);
      assert.ok(staged[0]?.preparationId, JSON.stringify(staged));
      const said = await signed(staged[0].preparationId, next);
      for (const words of [
        'What was answered so that the new version fits:',
        '- Changed to fit: Adds the field “Tray count”. In its place: Adds the field “Trays of ours”.',
        '- Left out: Adds the field “Crate count”.',
      ])
        assert.ok(said.includes(words), said);
      assert.match(said, /\nAnswers [0-9a-f]{64}$/u);

      // A later version takes ours of that name away. It carries the answers on
      // without asking again, and they are signed again.
      const later = shippedVersion(
        withOurs(
          [
            { label: 'Shelf life', type: 'decimal', gone: true },
            { label: 'Crate count', gone: true },
            { label: 'Tray count' },
          ],
          '1.2.0',
        ),
        next,
      );
      await store.boot(later);
      const carried = (await store.pass(later)).staged[0]?.preparationId;
      assert.ok(carried, 'the later version was not put up');
      assert.ok(
        (await signed(carried, later)).includes('Left out: '),
        'the later version does not say what was answered',
      );

      // What was left out is put away with what was typed: its name stays taken,
      // and it is added again under another one.
      await assert.rejects(
        store.sent(text('Crate count'), owner, later),
        /that was put away with what is saved in it\. Choose another name\./u,
      );
      await signed(
        (await store.sent(text('Crates we had'), owner, later)).preparation,
        later,
      );
    },
    {
      drafts: true,
      afterInstall: ({ databaseUrl }) =>
        takenBack(databaseUrl('postgres'), first, text('Crate count')),
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});
