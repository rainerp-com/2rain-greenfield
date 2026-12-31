// postgres-suite: postgres-920 (estimate 300 s)
/**
 * UPGRADE-REPAIR-1, slice 2: a company made something bookable itself, and a
 * new version of ours brings the same. While a booking is still to come, its
 * own way of booking cannot be left out: the page says how many there are and
 * where they are ended. Called off, it can.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { answersOf, leftOut, publish } from '../helpers/bakery.js';
import { bookingRuleChain } from '../helpers/booking-rule-fixture.js';
import { applied } from '../helpers/booking-set-fixture.js';
import { interval, visitWorld } from '../helpers/booking-slot-ui-world.js';

type Row = Record<string, unknown>;

test('what is booked is not left out before it is called off', async () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const chain = bookingRuleChain(base);
  const ours = (previous: unknown, changes: typeof chain) => {
    const authored: Row = {
      ...applied(changes, base),
      package: base.package,
    };
    return nextPlatformRelease(
      previous,
      authored,
      customPermissionBindings(authored),
    );
  };
  const now = ours(
    readCompiledRelease('apps/web/release/app.compiled'),
    chain.slice(0, -2),
  );
  const next = ours(now, chain);
  const { world, unit } = await visitWorld('upgrade-answers-booked', now);
  const at = (compiledApplication: unknown) =>
    ({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication,
    }) as Parameters<typeof openCustomizeService>[0];
  let newer: Awaited<ReturnType<typeof openCustomizeService>> | undefined;
  try {
    const own = await openCustomizeService(at(now));
    try {
      for (const change of chain.slice(-2)) await publish(own, change);
    } finally {
      await own.close();
    }
    const { recordId } = await world.create('custom_visit', { name: 'Order' });
    const resourceId = (await unit('U-7')).recordId;
    const act = async (verb: string, args: Row) =>
      (
        await world.invoke(`custom_visit_equipment_${verb}`, {
          recordId,
          expectedRevision: (await world.read('custom_visit', recordId))
            .revision,
          arguments: args as never,
        })
      ).capabilityResult as { bookingId: string; revision: number };
    const held = await act('hold', {
      resourceId,
      quantity: '1',
      interval: interval('09:00', '17:00'),
    });
    const confirmed = await act('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });

    const booted = await openComposedApplicationRuntime(at(next));
    assert.equal(booted.customizationUpgrade?.status, 'rejected');
    await booted.customizationQuestions;
    await booted.close();
    const { service } = (newer = await openCustomizeService(at(next)));
    const asked = async () => {
      const questions = await service.upgradeQuestions();
      assert.ok(questions);
      return questions;
    };
    const press = async () => {
      const questions = await asked();
      return service.answerUpgrade(
        answersOf(
          questions,
          questions.asks.map((ask) => leftOut(questions, ask)),
        ),
      );
    };
    const booked = (await asked()).asks;
    assert.equal(booked.length, 2);
    for (const { stuck } of booked)
      assert.match(
        stuck.join(' '),
        /^1 booking of “Equipment” is still to come/u,
      );
    const refused = await press();
    assert.equal(
      'code' in refused ? refused.code : refused.status,
      'CUSTOMIZE_UNDER_WAY',
      'a booking was left without its Cancel',
    );
    assert.deepEqual((await service.status()).upgrades, []);

    await act('cancel', {
      bookingId: held.bookingId,
      bookingRevision: confirmed.revision,
      reason: null,
    });
    for (const { stuck } of (await asked()).asks) assert.deepEqual(stuck, []);
    const drafted = await press();
    assert.ok(
      drafted.status === 'drafted',
      JSON.stringify(drafted).slice(0, 1_500),
    );
    await service.approve(drafted.upgradeId);
    assert.equal(
      (await service.activate(drafted.upgradeId)).status,
      'activated',
    );
  } finally {
    await newer?.close();
    await world.close();
  }
});
