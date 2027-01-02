// postgres-suite: postgres-269 (estimate 314 s)
/**
 * CHANGE-JOIN-1 (READ-CHANGE-MUST): an older record that is asked for its link in
 * an edit can be given it by whoever edits it; and what a go-live only tried does
 * not come back from the archive without what every record has. On a record type
 * that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/storage.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  refuseUnasked,
  UnaskedMustError,
} from '../../packages/postgres-provider/src/musts-asked.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { loadServingRelease } from '../../packages/postgres-provider/src/serving-gateways.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { beforeTrialPlaces } from '../helpers/before-trial-places.js';
import { linkLaterPages, reasonOf } from '../helpers/link-later-world.js';
import { entity, id, type Json } from '../helpers/record-follows-fixture.js';
import { field, oneCompany, ZORBLE } from '../helpers/taken-back-world.js';

const SHELF = id('relation', 'zorble_shelf');
const LINK: Json = {
  kind: 'addLink',
  entity: ZORBLE,
  label: 'Shelf',
  target: entity('shelf'),
  required: true,
  olderRecords: 'whenEdited',
};
const LATER: Json = {
  kind: 'declareLinkLater',
  entity: ZORBLE,
  links: [SHELF],
  change: 'yes',
};

test('an older record is asked for its link, and is given it', () =>
  oneCompany('older-asked-link', async (a) => {
    await a.makeZorbles();
    await a.ship(
      {
        kind: 'addRecordType',
        label: 'Shelf',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      'shelves',
    );
    // The other company has put a record of this type away before
    // Shelf is asked for. Reusing its number here must remain possible.
    const other = randomUUID();
    const company = await a.world.invoke('legal_entity_create', {
      recordId: other,
      values: {
        [`${NS}:field.legal_entity_code`]: 'LATER',
        [`${NS}:field.legal_entity_name`]: 'Other company',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(company.outcome, 'succeeded');
    const same = randomUUID();
    const elsewhere = await a.world.invoke('custom_zorble_create', {
      recordId: same,
      legalEntityId: other,
      values: { [id('field', 'zorble_name')]: 'Elsewhere' },
      relations: {},
    });
    assert.equal(elsewhere.outcome, 'succeeded');
    assert.equal(
      await a.invoke('custom_zorble_archive', {
        recordId: same,
        expectedRevision: 1,
      }),
      'saved',
    );
    const old = await a.add({ name: 'Old' });
    const shelf = await a.add({ name: 'Left' }, 'shelf');
    // Alone nobody could choose it, so nobody could edit the record any more.
    assert.match(
      await a.draft(LINK),
      /“Shelf” of Zorble cannot be asked of an older record when it is edited/u,
    );
    await a.ship(
      { kind: 'changeSet', patches: [LINK, LATER] },
      'a link that may be chosen later and is asked',
    );
    assert.equal(
      await a.invoke('custom_zorble_create', {
        recordId: same,
        legalEntityId: COMPANY,
        values: { [id('field', 'zorble_name')]: 'Here' },
        relations: { [SHELF]: shelf },
      }),
      'saved',
      'a missing link in another company stopped a new record',
    );
    // The ordinary create already checked before inserting. Exercise
    // the separate post-insert check that writers of their own rows use,
    // on the actual storage of this release. Only one twin has the link.
    const reader = rolePool(a.at[0], 'north_star_runtime', 2);
    try {
      await a.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const context = trustedContextForRequestRuntimeView(view);
          const serving = await loadServingRelease(
            reader,
            context,
            view.release.releaseId as MintedUuid,
          );
          const storage = serving.projection(
            PROJECTION_FAMILY_IDS.storageTarget,
          ).payload as StorageTargetPayloadV1;
          const entity = storage.entities.find(
            (one) => one.entityId === ZORBLE,
          );
          assert.ok(entity);
          assert.ok(entity.asksNew?.some(({ id }) => id === SHELF));
          const check = (company: string) =>
            withTrustedRequestTransaction(reader, context, (client) =>
              withModuleRuntimeRole(client, () =>
                refuseUnasked(client, entity, [same], company),
              ),
            );
          await assert.doesNotReject(
            check(COMPANY),
            'a missing link in another company stopped a new record',
          );
          await assert.rejects(
            check(other),
            UnaskedMustError,
            'a new record borrowed the link of another company',
          );
        },
      );
    } finally {
      await reader.end();
    }
    assert.equal(
      await a.edit(same, { name: 'Still here' }),
      'saved',
      'a missing link in another company stopped an edit',
    );
    assert.match(
      await a.edit(old, { name: 'x' }),
      /“Shelf” must be chosen now\. Choose it first/u,
    );
    // As on the page of the record: looked at, and said yes to.
    const { runtime } = a;
    const pages = linkLaterPages({
      run: (actor, body) =>
        runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          body,
        ),
      gateway: runtime.linkChanges,
    });
    assert.equal(
      reasonOf(
        await pages.change(pages.ask('custom_zorble', 'shelf', old, shelf)),
      ),
      'changed',
    );
    assert.equal(await a.edit(old, { name: 'y' }), 'saved');
    const cleared = await pages.change(
      pages.ask('custom_zorble', 'shelf', same, null),
    );
    assert.equal(
      reasonOf(cleared),
      'said',
      'a missing link in another company allowed clearing a required one',
    );
    assert.match((cleared as { sentence: string }).sentence, /required/u);
    assert.match(
      await a.draft({ ...LATER, change: 'no' }),
      /cannot be asked of an older record when it is edited/u,
      'the way to choose it is taken off while it is asked',
    );
  }));

// A program from before the trial places left such records in the company's own
// place, and they are there still.
test('what every record has is asked of one that comes back', () =>
  beforeTrialPlaces(() =>
    oneCompany('older-asked-back', async (a, admin) => {
      await a.makeZorbles();
      await a.ship(field('Note'), 'a free box');
      const mine = await a.add({ name: 'Mine', note: 'has it' });
      assert.equal(await a.archive(mine), 'saved');
      const { activeChain } = await a.service.status();
      const { patchId } = activeChain.findLast(({ displayLabel }) =>
        String(displayLabel).includes('Note'),
      )!;
      await a.ship(
        {
          kind: 'declareLiveChange',
          of: patchId,
          instead: field('Note', { required: true }),
          old: 'every',
        },
        'every record has it',
      );
      const table = `north_star_module.${await a.table(admin)}`;
      const restore = async (recordId: string, revision: number) =>
        a.invoke('custom_zorble_restore', {
          recordId,
          expectedRevision: revision,
        });
      const { rows } = await admin.query<{
        record_id: string;
        revision: string;
      }>(
        `SELECT record_id, revision FROM ${table}
        WHERE archived_at IS NOT NULL AND ${a.column('note')} IS NULL`,
      );
      assert.ok(rows.length, 'no go-live left a record it tried');
      assert.match(
        await restore(rows[0]!.record_id, Number(rows[0]!.revision)),
        /Every record has “Note” now, and this one has nothing in it/u,
        'a live record lacks what every record has',
      );
      const has = await admin.query<{ revision: string }>(
        `SELECT revision FROM ${table} WHERE record_id = $1`,
        [mine],
      );
      assert.equal(await restore(mine, Number(has.rows[0]!.revision)), 'saved');
    }),
  ));
