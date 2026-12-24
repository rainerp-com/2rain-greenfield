// postgres-suite: postgres-317 (estimate 290 s)
/**
 * PAIRS-FIX-1: an owner clicks an approval onto an order that already takes
 * stock. The form asks in which stages Take works; approval and answer are one
 * saved change, the reviewer reads both, and both go live or neither does.
 * Around it, what the review of such a pair must not let through.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  COMPILE_WAIT,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import { openBuilder } from '../helpers/owner-clicks-designs.js';
import { ORDER, shipped } from '../helpers/part-pairs-company.js';
import { orderOf, partOf, tryParts } from '../helpers/part-pairs-run.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';

type Row = Record<string, unknown>;
const ORDERS = `northstar.app:entity.${ORDER}`;

/** Orders whose lines take stock in every stage. */
function takingStock() {
  const order = orderOf(partOf('stock.lines'), partOf('stage.plain'));
  assert.ok(typeof order !== 'string');
  const tried = tryParts(order);
  assert.equal(tried.stage, 'worked', tried.said);
  const authored = { ...tried.authored, package: shipped().package } as Row;
  return {
    authored,
    compiled: nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  };
}

test('an approval on an order that takes stock is asked for, saved, reviewed and live as one change', async () => {
  let clicks: OwnerClicks | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        const review = f.review!;
        const browser = await launchStaffBrowser(f);
        review.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        await openBuilder(o);
        await o.reveal('Approval of a move');
        const form = () => o.form('Preview approval');
        await o.fill('Move', 'Orders: Agree', form());
        await o.press('Preview approval');
        // BATCH-267: a stock part; said in words until it is opened by name.
        assert.match(
          await page.locator('[data-approval-refusal=move]').innerText(),
          /has to say in which stages goods may be taken\. It decides about stock, so it is not open here yet\./u,
        );
        assert.equal(await page.locator('[data-approval-stock]').count(), 0);
        await setStaffPart(f, 'open-kinds', 'approvalStock');
        await o.press('Preview approval');

        // Refused, with the one question that is open and nothing chosen.
        assert.match(
          await page.locator('[data-approval-refusal=move]').innerText(),
          /Orders takes stock on its lines, and Take works at every step/u,
        );
        const asked = page.locator('[data-approval-stock]');
        assert.match(
          await asked.innerText(),
          /In which stages may Orders take goods from stock\?/u,
        );
        const answers = asked.locator('select');
        assert.equal(await answers.count(), 4);
        for (let at = 0; at < 4; at += 1)
          assert.equal(await answers.nth(at).inputValue(), '');
        await answers.nth(0).selectOption({ label: 'Nothing is taken here' });
        await answers.nth(1).selectOption({ label: 'Take works here' });
        await answers.nth(2).selectOption({ label: 'Nothing is taken here' });
        await answers.nth(3).selectOption({ label: 'Nothing is taken here' });
        await o.press('Preview approval');
        const both = [
          /Orders "Agree": now needs an approval/u,
          /Take works at: every step → Agreed\./u,
        ];
        const preview = await o.text();
        for (const words of both) assert.match(preview, words);
        await o.press('Save draft', COMPILE_WAIT);
        const saved = await o.text();
        assert.match(saved, /Draft saved for review/u);

        const { rows } = await pool.query<{ patch: string; change: Row }>(
          `SELECT patch_id::text AS patch, convert_from(payload,'UTF8')::jsonb AS change
             FROM platform.customization_patches
            WHERE tenant_id=$1 AND environment_id=$2`,
          [realm.tenantId, realm.environmentId],
        );
        assert.equal(rows.length, 1, 'one change holds both');
        const change = rows[0]!.change as { patches: Row[] };
        assert.deepEqual(
          change.patches.map((one) => one.kind),
          ['requireApproval', 'extendLifecycle'],
        );

        // This fixture prepares the review as part of the same press.
        await o.press('Send for review', 4 * COMPILE_WAIT);
        assert.match(await o.text(), /Sent for review/u);
        const preparation = (
          await pool.query<{ id: string }>(
            `SELECT preparation_id::text AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`,
            [rows[0]!.patch],
          )
        ).rows[0]?.id;
        assert.ok(preparation, 'the review of the pair was not prepared');
        type Terms = { diff: string } | null;
        const terms = async (
          client: Pick<typeof pool, 'query'>,
        ): Promise<Terms> =>
          (
            await client.query<{ terms: Terms }>(
              `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
              [realm.tenantId, realm.environmentId, preparation],
            )
          ).rows[0]!.terms;
        // Opened again, the form holds the saved pair.
        await openBuilder(o);
        assert.match(await o.text(), /Your saved approval draft is filled in/u);
        assert.deepEqual(
          await page
            .locator('[data-approval-stock] select')
            .evaluateAll((all) =>
              all.map((one) => (one as unknown as { value: string }).value),
            ),
          ['no|Draft', 'yes|Agreed', 'no|Done', 'no|Cancelled'],
        );
        const read = await terms(pool);
        for (const words of both)
          assert.match(
            JSON.stringify(read?.diff).replaceAll('\\"', '"'),
            words,
            'the reviewer does not read both',
          );

        // Were the stored pair any other, nobody would be asked to approve it.
        const [approval, takes] = change.patches as [Row, Row];
        const altered = async (patches: readonly Row[]) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SET LOCAL session_replication_role = 'replica'",
            );
            const { rowCount } = await client.query(
              `UPDATE platform.customization_patches k SET payload=c.bytes, payload_digest=encode(sha256(c.bytes),'hex')
                 FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`,
              [rows[0]!.patch, JSON.stringify({ kind: 'changeSet', patches })],
            );
            assert.equal(rowCount, 1);
            await client.query("SET LOCAL session_replication_role = 'origin'");
            return await terms(client);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        assert.ok(await altered([approval, takes]), 'the pair itself is shown');
        await setStaffPart(f, 'close-kinds', 'approvalStock');
        assert.equal(
          await altered([approval, takes]),
          null,
          'the pair is shown although nobody opened that part',
        );
        await setStaffPart(f, 'open-kinds', 'approvalStock');
        for (const [what, patches] of [
          ['taken off', [{ ...approval, required: false }, takes]],
          [
            'with a named approver',
            [
              { ...approval, approver: { kind: 'role', roleKey: 'desk' } },
              takes,
            ],
          ],
          [
            'on another record type',
            [
              approval,
              { ...takes, entity: 'northstar.app:entity.custom_jobs' },
            ],
          ],
          [
            'with a new stage',
            [approval, { ...takes, states: [{ label: 'Extra' }] }],
          ],
          [
            'with a move that holds stock',
            [
              approval,
              {
                ...takes,
                stock: {
                  ...(takes.stock as Row),
                  moves: [{ action: 'Agree', does: 'holds' }],
                },
              },
            ],
          ],
          ['with a third change', [approval, takes, approval]],
          ['without the approval', [takes, takes]],
        ] as const)
          assert.equal(await altered(patches), null, what);

        const owner = (
          await pool.query<{ id: string }>(
            `SELECT authored_by::text AS id FROM platform.customization_patches WHERE patch_id=$1`,
            [rows[0]!.patch],
          )
        ).rows[0]!.id;
        await review.approve(preparation as never, owner as never);
        await review.activations();
        const live = (
          await pool.query<{ approval: Row | null; takes: Row | null }>(
            `SELECT (SELECT move->'approval' FROM jsonb_array_elements(app->'stateMachines') machine
                       CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') move
                      WHERE machine->'entity'->>'targetId'=$3 AND move->>'label'='Agree') AS approval,
                    (SELECT op#>'{lineStock,host,takeIn}' FROM jsonb_array_elements(app->'operations') op
                      WHERE op#>>'{lineStock,host,entity}'=$3) AS takes
               FROM (SELECT platform.document_app($1,$2,p.release_id) AS app FROM platform.active_release_pointers p
                      WHERE (p.tenant_id,p.environment_id)=($1,$2)) live`,
            [realm.tenantId, realm.environmentId, ORDERS],
          )
        ).rows[0]!;
        assert.ok(live.approval, 'the approval is not live');
        assert.deepEqual(live.takes?.states, [
          `northstar.app:state.${ORDER}_agreed`,
        ]);
      },
      { drafts: true, initial: takingStock() },
    );
  } catch (error) {
    if (error instanceof Error)
      error.message +=
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).slice(-12).join('\n');
    throw error;
  }
});
