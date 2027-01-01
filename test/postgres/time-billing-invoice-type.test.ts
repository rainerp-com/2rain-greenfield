// postgres-suite: postgres-319 (estimate 355 s)
/**
 * HOURS-TO-BILL-1, review round 1 (B1), on PostgreSQL: the owner publishes a
 * button that bills time onto one invoice type, rolls that back in Customize
 * and publishes it onto another. Time drafted before the change is never lost
 * and never on two invoices:
 *
 * - while its old draft is live it stays there, and the press names the draft;
 * - once the draft or its line was removed it is billed on the new type;
 * - on an issued invoice it is billed until that invoice is voided;
 * - CLOCK-FIX-1: what a correction added to invoiced time keeps to the same.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BILL,
  SERVICE_INVOICE,
  twoInvoiceTypes,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { nameFor } from '../helpers/time-correctors.js';
import { wallMinute } from '../../packages/runtime/src/time-words.js';

const LINE = '2 h at CAD 90.00 an hour, 3 Feb 2025';

test('time drafted onto an invoice type the button no longer uses is not lost, and never billed twice', async (t) => {
  const began = performance.now();
  const mark = (phase: string) =>
    t.diagnostic(
      `${phase}: ${String(Math.round((performance.now() - began) / 1000))} s`,
    );
  const { release, button } = twoInvoiceTypes([
    () => ({ kind: 'declareTimeCorrections', entity: `${NS}:entity.${VISIT}` }),
  ]);
  await withEphemeralPostgres(
    'time-billing-invoice-type',
    async ({ connection }) => {
      const database = String(connection.database);
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
      const tenantSlug = 'time-billing-invoice-type';
      const runtime = await openComposedApplicationRuntime({
        compiledApplication: release,
        databaseUrl,
        tenantSlug,
      });
      const s = await timeBillingWorld(
        tenantSlug,
        release,
        Object.assign(worldOver(runtime, database, databaseUrl, tenantSlug), {
          close: () => runtime.close(),
        }),
      );
      const { w } = s;
      const { service, close } = await openCustomizeService({
        compiledApplication: release,
        databaseUrl,
        tenantSlug,
      });
      try {
        const publish = async (document: string) => {
          const drafted = await service.draft(
            button(document),
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId);
          const live = await service.activate(drafted.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
        };
        const rollBack = async () =>
          assert.equal((await service.rollback()).status, 'rolledBack');
        const onto = (document: string) =>
          `${VISIT}_${document.replace('custom_', '')}_time_generate`;
        const press = (visit: string, document: string) =>
          s.press(VISIT, visit, w.ana, onto(document));
        const refused = (visit: string, document: string) =>
          s.refusedPress(VISIT, visit, w.ana, onto(document));
        const archive = async (local: string, recordId: string) =>
          s.invoke(`${local}_archive`, {
            recordId,
            expectedRevision: await s.revisionOf(local, recordId),
          });
        /** What one record has on invoices, by the job's own "Invoiced" figure. */
        const totals = async (visit: string) => {
          const read = await s.invoicedFrom(VISIT, visit);
          return read?.status === 'ready' && read.totals;
        };
        const drafted = (amount: string) => [
          {
            currency: 'CAD',
            invoiced: '0.00',
            draft: amount,
            credited: '0.00',
            booked: '0.00',
          },
        ];

        mark('installed');
        await publish(BILL);
        const visits: Record<
          string,
          { visit: string; draft: string; entryId: string; start: Date }
        > = {};
        let minute = 0;
        for (const name of [
          'Live',
          'Line removed',
          'Draft removed',
          'Issued',
          'Corrected',
        ]) {
          const visit = await s.visit(name, '90');
          // One sign-in clocks one visit at a time: two hours, then the next.
          const start = new Date(Date.UTC(2025, 1, 3, 8, minute));
          const entryId = await s.clocked(
            w.ben,
            VISIT,
            visit,
            start.toISOString(),
            120,
          );
          minute += 121;
          const { documentId } = await press(visit, BILL);
          assert.deepEqual(await s.lines(documentId!), [[LINE, '180.00']]);
          visits[name] = { visit, draft: documentId!, entryId, start };
        }
        const [live, line, draft, issued, corrected] = Object.values(visits);
        const sent = await s.issue(issued!.draft, '180');
        assert.equal(sent.outcome, 'succeeded', JSON.stringify(sent));

        // Invoiced, then corrected to 2:30: 45.00 waits on a draft.
        const { visit: put, entryId, start } = corrected!;
        const out = await s.issue(corrected!.draft, '180');
        assert.equal(out.outcome, 'succeeded', JSON.stringify(out));
        const drop = await nameFor(w, w.ana, [VISIT]);
        await w.clock('2025-02-04T18:00:00Z');
        const [row] = await w.entries('manager', VISIT, put);
        const wall = (minutes: number) =>
          wallMinute(
            new Date(start.getTime() + minutes * 60_000).toISOString(),
            row!.zone as string | null,
          );
        const fixed = await w.invoke(w.ana.actor, `${VISIT}_correct_time`, {
          recordId: put,
          arguments: {
            act: 'correct',
            entryId,
            entryRevision: 2,
            // The last visit of the day, so nothing is clocked after it.
            startedAt: wall(0),
            endedAt: wall(150),
            reason: 'Stayed longer',
          },
        });
        assert.equal(fixed.outcome, 'succeeded', JSON.stringify(fixed));
        await drop();
        const difference = (await press(put, BILL)).documentId!;
        assert.deepEqual(
          (await s.lines(difference)).map(([, amount]) => amount),
          ['45.00'],
        );

        mark('drafted on the first type');
        await rollBack();
        await publish(SERVICE_INVOICE);
        mark('moved to the second type');

        // The old draft is live: it is named, and nothing is drafted twice.
        assert.match(
          await refused(live!.visit, SERVICE_INVOICE),
          /No new time to bill on Live\. 2 h of Live is already on the draft customer bill of CAD 180\.00 \(it has no number yet\) and is not billed here\. Issue that draft, or remove the line there and press again\./u,
          'the draft that holds the hours is not named',
        );
        // Its total is only for somebody who may read that invoice whole.
        const grant = [
          w.tenant,
          w.environment,
          `${NS}:permission.${BILL}_lines_read`,
        ];
        const taken = await w.admin.query<{ role_id: string }>(
          'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text',
          grant,
        );
        assert.ok(taken.rowCount, 'nobody could read those lines');
        try {
          const words = await refused(live!.visit, SERVICE_INVOICE);
          assert.match(
            words,
            /Time of this record is already on another draft invoice\. Ask someone who may see the time on this record and that invoice\./u,
          );
          assert.doesNotMatch(
            words,
            /180\.00/u,
            'the total of an invoice was told to somebody who may not read its lines',
          );
        } finally {
          await w.admin.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
            [...grant, taken.rows.map((row) => row.role_id)],
          );
        }
        assert.deepEqual(await totals(live!.visit), drafted('180.00'));

        // A difference that waits on the old draft is named there too, and is
        // billed here once that draft's line was removed.
        assert.match(
          await refused(put, SERVICE_INVOICE),
          /No new time to bill on Corrected\. What a correction added to the time of 3 Feb 2025 on Corrected is already on the draft customer bill of CAD 45\.00 \(it has no number yet\) and is not billed here\. Issue that draft, or remove the line there and press again\./u,
          'the draft that holds the difference is not named',
        );
        const [waits] = await s.lineRecords(difference);
        await archive(`${BILL}_lines`, waits!.recordId);
        const moved = await press(put, SERVICE_INVOICE);
        assert.deepEqual(
          (await s.lines(moved.documentId!, SERVICE_INVOICE)).map(
            ([, amount]) => amount,
          ),
          ['45.00'],
        );
        assert.deepEqual(moved.notes, [
          'What a correction added to the time of 3 Feb 2025 on Corrected was on another draft invoice that was removed, so it is free to bill again.',
        ]);

        // Another draft in the new type has a line with exactly the old ID.
        // Its own words, charge and running clock belong to that draft alone.
        const [first] = await s.lineRecords(line!.draft);
        assert.ok(first);
        const otherType = `${SERVICE_INVOICE}_lines`;
        const otherDraft = moved.documentId!;
        await s.invoke(`${otherType}_create`, {
          recordId: first.recordId,
          legalEntityId: COMPANY,
          values: {
            [`${NS}:field.${otherType}_line_number`]: '2',
            [`${NS}:field.${otherType}_item`]: 'Separate service',
            [`${NS}:field.${otherType}_amount`]: '17',
          },
          relations: { [`${NS}:relation.${otherType}_parent`]: otherDraft },
        });
        const before = await s.lines(otherDraft, SERVICE_INVOICE);
        assert.ok(before.some(([text]) => text === 'Separate service'));
        const work = await s.visit('Still working', '80');
        const clock = await w.clockIn(w.ana, VISIT, work);
        const point = (type: string, id: string) =>
          w.admin.query(
            `UPDATE platform.time_entry_heads SET entity_id=$1,record_id=$2
             WHERE (tenant_id,environment_id,entry_id)=($3,$4,$5)`,
            [
              `${NS}:entity.${type}`,
              id,
              w.tenant,
              w.environment,
              clock.entryId,
            ],
          );
        try {
          await point(otherType, first.recordId);
          assert.match(
            await refused(line!.visit, SERVICE_INVOICE),
            /already on the draft customer bill of CAD 180\.00/u,
            'the other draft took the place of the original',
          );
          // Its line, or then the whole draft, was removed: the hours are free.
          for (const { draft: removed } of [line!, draft!]) {
            const [old] = await w.world.list(`${NS}:query.${BILL}_lines_list`, {
              parentScope: {
                recordId: removed,
                relationId: `${NS}:relation.${BILL}_lines_parent`,
              },
            });
            await archive(`${BILL}_lines`, old!.recordId);
          }
          await archive(BILL, draft!.draft);
          for (const [name, { visit }] of [
            ['Line removed', line!],
            ['Draft removed', draft!],
          ] as const) {
            const again = await press(visit, SERVICE_INVOICE).catch(
              (error: unknown) =>
                assert.fail(`hours were lost: ${String(error)}`),
            );
            assert.equal(again.drafted, 1);
            assert.deepEqual(again.notes, [
              `2 h of ${name} was on another draft invoice that was removed, so it is free to bill again.`,
            ]);
            assert.deepEqual(
              await s.lines(again.documentId!, SERVICE_INVOICE),
              [[LINE, '180.00']],
            );
            assert.match(
              await refused(visit, SERVICE_INVOICE),
              /No new time to bill/u,
            );
            assert.deepEqual(await totals(visit), drafted('180.00'));
          }

          assert.deepEqual(
            await s.lines(otherDraft, SERVICE_INVOICE),
            before,
            'a withdrawal changed another draft with the same line ID',
          );
          const head = await w.admin.query(
            `SELECT 1 FROM platform.time_entry_heads WHERE entry_id=$1 AND state='open'
               AND entity_id=$2 AND record_id=$3`,
            [clock.entryId, `${NS}:entity.${otherType}`, first.recordId],
          );
          assert.equal(head.rowCount, 1);
        } finally {
          await point(VISIT, work);
          await w.clock('2025-02-04T18:15:00Z');
          await w.clockOut(w.ana, VISIT, work, String(clock.entryId), 1);
        }
        // Issued there: billed until it is voided, then billed here.
        assert.match(
          await refused(issued!.visit, SERVICE_INVOICE),
          /No new time to bill on Issued\./u,
        );
        await s.invoke(`${BILL}_action_void`, {
          recordId: issued!.draft,
          expectedRevision: await s.revisionOf(BILL, issued!.draft),
          arguments: {},
        });
        const freed = await press(issued!.visit, SERVICE_INVOICE);
        assert.deepEqual(await s.lines(freed.documentId!, SERVICE_INVOICE), [
          [LINE, '180.00'],
        ]);

        // The button goes back to the first type: still once.
        mark('billed on the second type');
        await rollBack();
        await publish(BILL);
        mark('moved back');
        assert.match(
          await refused(line!.visit, BILL),
          /already on the draft service invoice of CAD 180\.00/u,
        );
        assert.deepEqual(await totals(line!.visit), drafted('180.00'));
      } finally {
        await close();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
