// postgres-suite: postgres-121 (estimate 515 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import {
  applyCustomizationPatches,
  draftCustomerReceipt,
  draftLinkedDocument,
  parseCustomizationPatch,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, seededId, worldOver } from '../agent/agent-world.js';
import { tickPresses } from '../helpers/tick-pages.js';
import { tickedButton } from '../helpers/ticked-buttons.js';
import { pageText } from '../helpers/visible-text.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// OWNER-DEPOSIT-1 (review B1): a board draws its own review page. Closing or
// cancelling a record from its card names the money the record still holds,
// as the record's own page does.
type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const RECEIPT = 'custom_customer_receipt';
const HOLD = 'custom_held_money';
const ORDER = 'custom_dispatch_orders';
const manager = 'northstar-demo-actor=manager';

/** The order, receipt and hold designs, each drafted over the one before. */
function designs() {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const over = (base: Json, change: unknown) => {
    const parsed = parseCustomizationPatch(change);
    assert.ok(parsed.status === 'parsed');
    const result = applyCustomizationPatches(
      base,
      [preparePatchForRecording(parsed.patch)],
      undefined,
      true,
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored as Json;
  };
  const invoicing = draftLinkedDocument(
    shipped,
    NS + 'entity.location',
    'Dispatch orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTake',
      reference: { label: 'Goods', target: NS + 'entity.item' },
      headerReference: { label: 'Buyer', target: NS + 'entity.party' },
      columns: [{ label: 'Gross', format: 'money' }],
      invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
    },
  );
  const invoiced = over(shipped, invoicing);
  const receiving = draftCustomerReceipt(invoiced, 'Customer receipt', {
    target: NS + 'entity.custom_customer_bill',
    prefix: 'RC',
    applicationLabel: 'Payment allocation',
  });
  const holding = draftCustomerCreditRefund(
    over(invoiced, receiving),
    'Held money',
    {
      credit: `${NS}entity.${RECEIPT}`,
      applicationLabel: 'Hold allocation',
      prefix: 'HM',
      heldFor: `${NS}entity.${ORDER}`,
    },
  );
  assert.ok(holding.status === 'drafted', JSON.stringify(holding));
  return {
    changes: [invoicing, receiving, holding.change],
    authored: over(over(invoiced, receiving), holding.change),
  };
}

test(
  'a board names the money a record still holds before its card is closed or cancelled',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'board-held-money',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'board-held-money',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const live = await opened.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          };
          const { changes, authored } = designs();
          for (const change of changes) await ship(change);
          const target = (await opened.service.targets()).boards?.find(
            (b) => b.frame.entityId === `${NS}entity.${ORDER}`,
          );
          assert.ok(target, 'the orders offer no board');
          const board = draftBoardRevision(
            target,
            'Order board',
            defaultBoardChoices(target),
          );
          // TICK-ACT-1: the same move, over the ticked rows of the orders' list.
          const ticked = tickedButton(authored, {
            list: `${NS}surface.${ORDER}_list`,
            label: 'Close the ticked orders',
            action: `${NS}operation.${ORDER}_action_close`,
            together: 'each',
          });
          await ship({ kind: 'changeSet', patches: [board, ticked] });

          // Fixture state: the company's books, one account for each role.
          const { tenantId, environmentId } = app.runtime.identity;
          const scope = [tenantId, environmentId, COMPANY];
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
            [...scope, '2000-01-01'],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, kind] of [
            ['1050', 'undeposited_funds'],
            ['1100', 'receivable'],
            ['2350', 'other_current_liability'],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, `northstar.ledger:role.${kind}`],
            );

          const world = worldOver(app.runtime, String(connection.database));
          const { operationGateway, operationMediation, entry } = app.runtime;
          const as = { headers: { cookie: manager } };
          const customer = seededId('Alpine Office Supply');
          // The company's day: in its evening the UTC day is already tomorrow.
          const day = new Intl.DateTimeFormat('sv-SE', {
            timeZone: 'America/Edmonton',
          }).format(new Date());
          const create = async (
            type: string,
            values: Record<string, string>,
            relations: Record<string, string>,
          ) => (await world.create(type, values, relations)).recordId;
          /** Issue a document: its own review, then its confirmation. */
          const issue = async (type: string, id: string, source?: string) => {
            const operationId = `${NS}operation.${type}_action_issue`;
            const sourceRevision =
              source && (await world.read(RECEIPT, source)).revision;
            const result = await entry.run(as, async (view) => {
              const { review, grant } =
                await operationGateway.prepareIssueConfirmation(
                  view,
                  operationId,
                  id,
                  COMPANY,
                  source
                    ? {
                        source,
                        applicationId: randomUUID(),
                        sourceRevision: Number(sourceRevision),
                      }
                    : undefined,
                );
              return operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: review.input,
                  confirmationGrant: grant,
                  idempotencyKey: randomUUID(),
                },
                operationMediation.issueInvocation(view, 'UI'),
              );
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const order = await create(
            ORDER,
            { name: 'Order 1', currency: 'CAD' },
            { location: seededId('Calgary warehouse'), buyer: customer },
          );
          const money = { currency: 'CAD', document_date: day, amount: '300' };
          const receipt = await create(
            RECEIPT,
            { name: 'Money received', ...money },
            { customer },
          );
          await issue(RECEIPT, receipt);
          const hold = await create(
            HOLD,
            { name: 'Held for order 1', ...money },
            { customer, held_for: order },
          );
          await issue(HOLD, hold, receipt);

          // ---- The board's own pages, as a person's browser posts them.
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', board.surfaceId);
          url.searchParams.set(
            `${NS}parameter.${ORDER}_list_legal_entity_scope`,
            COMPANY,
          );
          const send = async (form: Record<string, string>) => {
            const response = await fetch(url, {
              method: 'POST',
              headers: {
                cookie: manager,
                origin: url.origin,
                'content-type': 'application/x-www-form-urlencoded',
              },
              body: new URLSearchParams(form).toString(),
            });
            return response.text();
          };
          const hidden = (html: string, name: string) =>
            new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
            assert.fail(`no ${name} in ${html.slice(-1500)}`);
          /** Open the card and choose a move: the board's review page. */
          const review = async (from: string, label: string) => {
            const stage = target.stages.find((s) => s.label === from)!;
            const move = target.moves.find(
              (m) => m.label === label && m.fromStateId === stage.stateId,
            );
            assert.ok(move, `the board offers no ${label}`);
            const card = {
              recordId: order,
              expectedRevision: String(
                (await world.read(ORDER, order)).revision,
              ),
              sourceState: stage.stateId,
            };
            const carried = (html: string) => ({
              ...card,
              idempotencyKey: hidden(html, 'idempotencyKey'),
              boardTicket: hidden(html, 'boardTicket'),
              operationId: move.operationId,
            });
            const chosen = await send({
              boardAction: 'choose',
              ...carried(await send({ boardAction: 'open', ...card })),
            });
            assert.ok(chosen.includes(`Confirm ${label}</button>`), chosen);
            return {
              warning: /<p role="alert" data-held-money>([^<]*)<\/p>/u.exec(
                chosen,
              )?.[1],
              confirm: () =>
                send({
                  boardAction: 'confirm',
                  ...carried(chosen),
                  confirmationGrant: hidden(chosen, 'confirmationGrant'),
                }),
            };
          };
          assert.match(
            await (await review('Draft', 'Open')).confirm(),
            /Open completed/u,
          );
          for (const label of ['Close', 'Cancel'])
            assert.match(
              (await review('Open', label)).warning ?? '',
              /^Still booked as held for this record and owed back: CAD 300\.00\. .* first release the money from the receipt and void the hold\./u,
              'the board closes a record without a word about the money it holds',
            );

          // Its ticked row says the same, and the yes covers it.
          const list = new URL('/', app.baseUrl);
          list.searchParams.set('surface', `${NS}surface.${ORDER}_list`);
          list.searchParams.set(
            `${NS}parameter.${ORDER}_list_legal_entity_scope`,
            COMPANY,
          );
          const { tick, yes } = tickPresses(async (form) => {
            const response = await fetch(list, {
              headers: {
                cookie: manager,
                ...(form && { origin: list.origin }),
              },
              ...(form && {
                method: 'POST',
                body: new URLSearchParams(form),
              }),
            });
            return { status: response.status, html: await response.text() };
          }, 'Close the ticked orders');
          const read = await tick([order]);
          assert.match(
            pageText(read.html),
            /Still booked as held for this record and owed back: CAD 300\.00\. .* first release the money from the receipt and void the hold\./u,
            'an order is closed from a list without a word about the money it holds',
          );

          // Released, not voided: the books still owe it back.
          const [line] = await world.list(
            `${NS}query.custom_hold_allocation_list`,
          );
          const released = await world.invoke(
            'custom_hold_allocation_archive',
            {
              recordId: receipt,
              expectedRevision: (await world.read(RECEIPT, receipt)).revision,
              arguments: { applicationIds: [line!.recordId] },
            },
          );
          assert.equal(released.outcome, 'succeeded', JSON.stringify(released));
          assert.match(
            (await review('Open', 'Close')).warning ?? '',
            /owed back: CAD 300\.00\. .* first void the hold/u,
            'the board passes over money released but not voided',
          );
          // The yes was given to other words: it is asked again, and not closed.
          const late = await fetch(list, {
            method: 'POST',
            headers: { cookie: manager, origin: list.origin },
            body: new URLSearchParams(yes(read)),
          });
          const again = pageText(await late.text());
          assert.match(again, /changed since you read it/u);
          assert.match(
            again,
            /owed back: CAD 300\.00\. .* first void the hold/u,
          );

          // Void: nothing is held, so the board closes it without a warning.
          const voided = await world.invoke(`${HOLD}_action_void`, {
            recordId: hold,
            expectedRevision: (await world.read(HOLD, hold)).revision,
            arguments: {},
          });
          assert.equal(voided.outcome, 'succeeded', JSON.stringify(voided));
          const last = await review('Open', 'Close');
          assert.equal(last.warning, undefined, 'a warning of money not held');
          assert.match(await last.confirm(), /Close completed/u);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
