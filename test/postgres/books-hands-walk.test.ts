// postgres-suite: postgres-247 (estimate 44 s)
/**
 * BOOKS-HANDS-1, the walk: every operation a person may press on a type that
 * posts, and every act of the step catalogue. The assistant tries each with
 * right values; what it can and what it cannot must be what is written down
 * (`books-hands-answers.ts`). Both lists come from the release and the
 * catalogue, so an act that is new is in it by itself.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import {
  STEP_CATALOG,
  type StepKind,
} from '../../packages/canonical-model/src/step-catalog.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import {
  actOf,
  OPERATION_ANSWERS,
  STEP_ANSWERS,
  type Answer,
} from '../helpers/books-hands-answers.js';
import {
  assistantOf,
  byHand,
  DOCKET,
  entity,
  handsChanges,
  INVOICE,
  invoiceChange,
  PAID,
  PUT,
} from '../helpers/books-hands-world.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';

const op = (local: string) => `${NS}:operation.${local}`;
const DRAFT = 'bookkeeping_draft';
const TYPES = [
  DOCKET,
  `${DOCKET}_lines`,
  PAID,
  PUT,
  INVOICE,
  `${INVOICE}_lines`,
  DRAFT,
  `${DRAFT}_line`,
];
const group = (answer: Answer) =>
  'does' in answer ? 'does' : 'person' in answer ? 'person' : 'cannot';

test('the assistant does, leaves to a person or cannot do each act as it is written down', async (t) => {
  await withMonthlyBooks(
    'books-hands-walk',
    [...handsChanges(), invoiceChange()],
    async (w) => {
      const hand = byHand(w);
      const party = await w.supplier('Slate Hollow');
      const a = assistantOf(w);
      // The company's own currency, by its first entry.
      const opening = await w.journal(today(), 'Start', [
        ['1010', 'D', '5000'],
        ['3000', 'C', '5000'],
      ]);
      await hand.made(`${DRAFT}_ready`, {
        recordId: opening,
        expectedRevision: 1,
      });
      await hand.made(`${DRAFT}_post`, {
        recordId: opening,
        expectedRevision: 2,
      });

      const operations = await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) => {
          const catalog = pinnedCatalog(view);
          return Promise.resolve(
            catalog.operations.filter((one) =>
              TYPES.some(
                (type) => catalog.operationEntity(one) === entity(type),
              ),
            ),
          );
        },
      );
      const done = new Set<string>();
      const lineOf = async (type: string, link: string, parent: string) => {
        const { name, column } = w.table(entity(type));
        const { rows } = await w.pool.query<{ id: string }>(
          `SELECT record_id AS id FROM ${name} WHERE ${column(`${NS}:relation.${type}_${link}`)} = $1 ORDER BY 1`,
          [parent],
        );
        return rows[0]!.id;
      };
      /** One without lines: only such a one is archived. */
      const bare = (type: string) =>
        type === DRAFT
          ? w.journal(today(), 'Walked', [])
          : type === DOCKET || type === INVOICE
            ? hand.docket(party, 'Walked', [], { type, issued: false })
            : standing(type);
      const paper = (type: string, issued: boolean) =>
        type === PAID
          ? hand.payment(party, '10', issued ? '1010' : null)
          : hand.docket(party, 'Walked', ['10'], { type, issued });
      const journal = () =>
        w.journal(today(), 'Walked', [
          ['6000', 'D', '10'],
          ['1010', 'C', '10'],
        ]);
      /** A record of the type as it has to stand for an act, made by hand. */
      const standing = async (type: string, issued = false) => {
        if (type === DRAFT) return journal();
        if (type === `${DRAFT}_line`)
          return lineOf(type, 'draft', await journal());
        if (type.endsWith('_lines'))
          return lineOf(
            type,
            'parent',
            await paper(type.slice(0, -'_lines'.length), false),
          );
        return paper(type, issued);
      };
      const look = async (type: string, id: string) => {
        await a.look(type, id);
        return id;
      };

      for (const operation of operations) {
        const local = operation.operationId.slice(op('').length);
        const act = actOf(operation);
        const type = TYPES.find(
          (one) =>
            entity(one) ===
            pinnedEntity(operation as unknown as { effect: Json }, local),
        )!;
        await t.test(`${act}: ${local}`, async () => {
          const answer = OPERATION_ANSWERS[act];
          assert.ok(
            answer,
            `${act} is new: let the assistant do it, or say why not in books-hands-answers.ts`,
          );
          const contract = operation.inputContract!;
          const right = async (): Promise<Json> => {
            const at = { operationId: operation.operationId };
            switch (act) {
              case 'createRecordEffect': {
                const parents: Record<string, string> = {
                  [entity('party')]: await look('party', party),
                  [entity(DOCKET)]: await look(
                    DOCKET,
                    await paper(DOCKET, false),
                  ),
                  [entity(INVOICE)]: await look(
                    INVOICE,
                    await paper(INVOICE, false),
                  ),
                  [entity(DRAFT)]: await look(DRAFT, await journal()),
                };
                return {
                  ...at,
                  values: Object.fromEntries(
                    contract.fields
                      .filter(({ required }) => required)
                      .map((field) => [
                        field.fieldId,
                        field.fieldId.endsWith('_currency')
                          ? 'CAD'
                          : (field.enumOptionIds[0] ??
                            (field.fieldKind === 'dateFieldType'
                              ? today()
                              : field.fieldKind === 'textFieldType'
                                ? '1010'
                                : '7')),
                      ]),
                  ),
                  relations: Object.fromEntries(
                    contract.relationInputs
                      .filter(({ required }) => required)
                      .map((one) => [
                        one.relationId,
                        parents[String(one.targetEntityId)]!,
                      ]),
                  ),
                };
              }
              case 'updateRecordEffect': {
                const field = contract.fields.find(
                  ({ fieldKind, fieldId, enumOptionIds }) =>
                    fieldKind === 'textFieldType' &&
                    !enumOptionIds.length &&
                    /_(?:name|item|memo|account_code)$/u.test(fieldId),
                )!;
                return {
                  ...at,
                  target: await look(type, await standing(type)),
                  patch: { [field.fieldId]: '1000' },
                };
              }
              case 'restoreRecordEffect': {
                const id = await look(type, await bare(type));
                await a.does({
                  operationId: op(`${type}_archive`),
                  target: id,
                });
                // Found again by who did not archive it: a session of its own.
                const listed = JSON.stringify(
                  await assistantOf(w).call('erp_query', {
                    queryId: `${NS}:query.${type}_list`,
                    arguments: { archived: true },
                    limit: 100,
                  }),
                );
                assert.ok(listed.includes(id), listed.slice(0, 300));
                return { ...at, target: id };
              }
              case 'transitionStateEffect':
              case 'post': {
                const id = await look(type, await standing(type));
                const { effect } = operation as unknown as {
                  effect: { fromStateId?: string };
                };
                if (act === 'post' || /_ready$/u.test(effect.fromStateId ?? ''))
                  await a.does({
                    operationId: op(`${DRAFT}_ready`),
                    target: id,
                  });
                return { ...at, target: id };
              }
              case 'openItem.issue/v2':
                return {
                  ...at,
                  target: await look(type, await standing(type)),
                  ...(type === PAID && { arguments: { account: '1010 Bank' } }),
                };
              case 'openItem.apply/v1':
              case 'openItem.unapply/v1': {
                const money = await look(PAID, await paper(PAID, true));
                const owed = await look(DOCKET, await paper(DOCKET, true));
                if (act === 'openItem.apply/v1')
                  return {
                    ...at,
                    target: money,
                    arguments: { lines: [{ target: owed, amount: '4' }] },
                  };
                await hand.use(money, [[owed, '4']]);
                const { name } = w.table(entity(PUT));
                const { rows } = await w.pool.query<{ id: string }>(
                  `SELECT record_id AS id FROM ${name} p WHERE to_jsonb(p)::text LIKE '%' || $1 || '%'`,
                  [money],
                );
                return {
                  ...at,
                  target: money,
                  arguments: {
                    applicationIds: [await look(PUT, rows[0]!.id)],
                  },
                };
              }
              case 'send sent':
              case 'send notSent': {
                const id = await look(type, await standing(type, true));
                const sent = {
                  target: id,
                  arguments: {
                    sentOn: today(),
                    way: 'post',
                    sentTo: 'The office',
                  },
                };
                if (act === 'send sent') return { ...at, ...sent };
                await a.does({
                  operationId: operations.find(
                    (one) =>
                      actOf(one) === 'send sent' &&
                      one.operationId.startsWith(op(`${type}_`)),
                  )!.operationId,
                  ...sent,
                });
                return {
                  ...at,
                  target: id,
                  arguments: { reason: 'It came back' },
                };
              }
              case 'archiveRecordEffect':
                return {
                  ...at,
                  target: await look(type, await bare(type)),
                };
              default:
                return {
                  ...at,
                  target: await look(type, await standing(type, true)),
                };
            }
          };
          const step = await right();
          if (!('does' in answer)) {
            const before = await w.pool.query(
              'SELECT count(*) FROM platform.ledger_entries',
            );
            await a.refused(step);
            const after = await w.pool.query(
              'SELECT count(*) FROM platform.ledger_entries',
            );
            assert.deepEqual(after.rows, before.rows);
            return;
          }
          await a.does(step);
          done.add(act);
        });
      }

      await t.test('every act of the step catalogue has its answer', () => {
        const kinds = Object.keys(STEP_CATALOG) as StepKind[];
        assert.deepEqual(
          kinds.filter((kind) => !Object.hasOwn(STEP_ANSWERS, kind)),
          [],
          'new acts: let the assistant do them, or say why not in books-hands-answers.ts',
        );
        assert.deepEqual(
          Object.keys(STEP_ANSWERS).filter(
            (kind) => !Object.hasOwn(STEP_CATALOG, kind),
          ),
          [],
          'an answer to an act there is none of',
        );
        for (const kind of kinds) {
          const answer = STEP_ANSWERS[kind];
          if ('does' in answer)
            assert.deepEqual(
              answer.does.filter((act) => !done.has(act)),
              [],
              `${kind} rests on an act that the assistant did not do here`,
            );
          if ('does' in answer)
            assert.ok(
              answer.does.length ||
                (answer.seenIn && existsSync(answer.seenIn)),
              `${kind}: nothing shows that the assistant does it`,
            );
          // What an owner alone may do is never the assistant's.
          const { button } = STEP_CATALOG[kind];
          if (typeof button !== 'string' && button.ownerOnly)
            assert.equal(group(answer), 'person', kind);
        }
        const count = (answers: readonly Answer[]) =>
          ['does', 'person', 'cannot'].map(
            (one) => answers.filter((answer) => group(answer) === one).length,
          );
        // The three numbers of the record: does, a person's, not yet.
        assert.deepEqual(
          count(kinds.map((kind) => STEP_ANSWERS[kind])),
          // payWhole uses settle. Naming an account stays with a person.
          // Adding and removing stock remain unavailable to the assistant.
          [16, 120, 70],
        );
        assert.deepEqual(
          count(operations.map((one) => OPERATION_ANSWERS[actOf(one)]!)),
          [38, 4, 0],
        );
      });
    },
  );
});

/** The type an operation stands on, by its longest name. */
function pinnedEntity(operation: { effect: Json }, local: string): string {
  const named = (operation.effect.entity as Json | undefined)?.targetId;
  return typeof named === 'string'
    ? named
    : entity(
        [...TYPES]
          .sort((x, y) => y.length - x.length)
          .find((type) => local.startsWith(`${type}_`))!,
      );
}
