/**
 * SAY-2: the button that drafts the credit for goods that came back
 * (`documentGenerations`, `target.kind: 'credit'`), as it works today. Every
 * need stands in the code of the engine; the place is beside it. `C` is
 * `packages/postgres-provider/src/docgen-credit.ts` (`prepared`), `R`
 * `return-credit-plan.ts` beside it.
 *
 * What is stated was pressed on PostgreSQL (`config-taken.proof.ts`). A button
 * with a part that was not is “not known”, and `creditGap` says which part.
 */
import { billGap, keptTo } from './config-blocks-bills.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Makes,
  type Need,
  type Statement,
  type Want,
} from './config-contract.js';
import { active, rows, target, type Json } from './record-fact.js';

const BLOCK = 'credit for goods back';
const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const itemOf = (design: unknown, entityId: unknown) =>
  live(design, 'openItems').find((one) => one.entityId === entityId);

/** The papers such a button is about, and what of its goods is taken how. */
function partsOf(design: unknown, button: Json) {
  const goal = button.target as Json;
  const credit = itemOf(design, goal.documentEntityId);
  const credits = credit?.credits as Json | undefined;
  const bill = itemOf(
    design,
    target(linkOf(design, credits?.invoiceRelationId)?.targetEntity),
  );
  const take = live(design, 'operations').find(
    ({ operationId }) => operationId === goal.takeOperationId,
  )?.lineStock as Json | undefined;
  return { goal, credit, credits, bill, take };
}
/** Why this button is not stated; null: it is, and nothing is left out. */
function creditGap(design: unknown, button: Json): string | null {
  const { goal, credit, credits, bill, take } = partsOf(design, button);
  if (!credit?.lines || !credits || !bill?.lines || !take)
    return 'documentEntityId';
  if (['rules', 'readyStateIds'].some((key) => button[key] !== undefined))
    return 'rules';
  // `fitWithTax`: what is left of a bill holds its tax.
  const taxed = live(design, 'documentTaxes').some((one) =>
    [one.openItemEntityId, one.entityId].some((id) =>
      [credit.entityId, bill.entityId].includes(id),
    ),
  );
  if (taxed) return 'documentTaxes';
  // R, `bySlip`: a bill of what was taken is read by its slips.
  const billed = live(design, 'documentGenerations').some(
    (one) =>
      (one.target as Json).documentEntityId === bill.entityId &&
      billGap(design, one) !== null,
  );
  if (billed) return 'how its bill is made';
  return goal.quantityFieldId === credits.quantityFieldId
    ? null
    : 'quantityFieldId';
}
/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';

/** What this button asks, and what it makes; null: it is not stated. */
export function statedCredit(
  design: unknown,
  button: Json,
): {
  readonly needs: readonly Need[];
  readonly alsoMakes: readonly Makes[];
  /** Whoever presses it may open these. */
  readonly sees: readonly string[];
} | null {
  if (
    (button.target as Json).kind !== 'credit' ||
    creditGap(design, button) !== null
  )
    return null;
  const { goal, credit, credits, bill, take } = partsOf(design, button);
  const paper = labelOf(design, String(bill!.entityId));
  const own = labelOf(design, String(credit!.entityId));
  const needs: Need[] = [];
  const ask = (says: string, want: Want, cure: string, refusal = SAID) =>
    needs.push({
      ...{ block: BLOCK, says, where: OWN, want, cure, refusal },
      otherwise: 'refuse',
    });
  const keeps = (says: string, cure: string) =>
    ask(says, { kind: 'limit', values: [] }, cure);
  // C, `companyAccountHorizon`: refused with no word of what is missing.
  ask(
    'it is dated with the day it is, by the business calendar of the company',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
    'SEMANTIC_OPERATION_EXECUTION_FAILED',
  );
  // C, `NOTHING_BACK`.
  ask(
    'something that was taken for it has to be back in stock',
    {
      kind: 'settled',
      by: [String((take!.return as Json).returnOperation)],
    },
    'Let somebody confirm what comes back.',
  );
  // R, “nothing was billed for …”, “is on an invoice that is still a draft”.
  ask(
    `what came back has to be on a ${paper} that is issued, and not void`,
    { kind: 'settled', by: [String((bill!.issue as Json).operationId)] },
    `Issue the ${paper} first.`,
  );
  // R, “… are on a credit note already”, “has an open draft credit already”.
  keeps(
    `something of it has to be left that no ${own} takes back already, an open draft of one included`,
    `Issue the ${own} that is a draft, or remove it.`,
  );
  // R, “Only … is left to credit”, `worked.status === 'unknown'`.
  keeps(
    `something has to be left to credit of the ${paper}, and its line may not have been changed since it was billed`,
    `Write that ${own} by hand.`,
  );
  // C, DOCGEN_CREDIT_CAP and DOCGEN_LINE_CAP: opened, and not pressed.
  keeps(
    `it makes no more ${own} at once, and no more lines of one, than fit`,
    'Write these by hand.',
  );
  const [header, lines] = [credit!.entityId, credit!.lines as Json].map(
    (one) => one,
  ) as [string, Json];
  const linesOf = target(linkOf(design, lines.relationId)?.sourceEntity);
  const given = (...ids: readonly unknown[]) =>
    ids.filter((to) => typeof to === 'string').map((to) => ({ to }));
  const field = (of: string, local: string) =>
    `${of.replace(':entity.', ':field.')}_${local}`;
  return {
    needs,
    // C, `inputFor` and `rowsFor`: through the create of the credit's own form.
    alsoMakes: [
      {
        entityId: header,
        copies: [],
        gives: given(
          field(header, 'name'),
          ...[credit!.currencyFieldId, credit!.documentDateFieldId],
          ...[credit!.counterpartyRelationId, credits!.invoiceRelationId],
        ),
      },
      {
        entityId: linesOf,
        copies: [],
        gives: given(
          ...[lines.relationId, lines.amountFieldId, goal.quantityFieldId],
          ...[goal.describeFieldId, credits!.lineRelationId],
          field(linesOf, 'line_number'),
        ),
      },
    ],
    // `readsInvoices`: “You need the right to read the invoice”.
    sees: [
      String(bill!.entityId),
      target(linkOf(design, (bill!.lines as Json).relationId)?.sourceEntity),
    ],
  };
}

/** The act itself, and what it needs, stands with the other buttons
 * (`button`), as `statedCredit` gives it. */
registerConfigBlock({
  block: BLOCK,
  nature: {
    ...{ money: true, stock: false, givesRight: true },
    changed: { none: 'No change alters what such a button drafts.' },
    takenOff: { none: 'No change takes a button off a live design.' },
  },
  reads: {
    documentGenerations: `target:credit(documentEntityId takeOperationId
      quantityFieldId describeFieldId)`,
  },
  states: (design): Statement => ({
    open: live(design, 'documentGenerations').flatMap((button) => {
      const goal = button.target as Json;
      const gap = goal.kind === 'credit' ? creditGap(design, button) : null;
      return gap === null
        ? []
        : [
            {
              ...{
                block: BLOCK,
                subject: `credits ${String(button.operationId)}`,
              },
              entityIds: [button.sourceEntityId, goal.documentEntityId].map(
                String,
              ),
              why: `“${String(button.label)}” has a part that nobody has pressed yet: ${gap}.`,
            },
          ];
    }),
    // R, `returnedQuantity`: asked again when the credit is issued.
    needs: live(design, 'documentGenerations').flatMap((button) => {
      if (statedCredit(design, button) === null) return [];
      const { credit } = partsOf(design, button);
      return [
        [
          'the quantity that came back may stay empty, and has to be above nothing where it is said',
          'Type how many came back, or leave it empty.',
        ],
        [
          'it may not say that more came back than did, and are on no other one',
          'Lower the quantity, or leave it empty.',
        ],
      ].map(([says, cure]) => ({
        actId: String((credit!.issue as Json).operationId),
        need: {
          ...{ block: BLOCK, says: says!, cure: cure!, refusal: SAID },
          ...{ where: OWN, otherwise: 'refuse' },
          want: keptTo(
            design,
            [String((button.target as Json).quantityFieldId)],
            { kind: 'limit', values: [] },
          ),
        } satisfies Need,
      }));
    }),
  }),
});
