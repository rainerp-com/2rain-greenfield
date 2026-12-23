import { hasPartReturns, recordedLineStock } from './apply/line-stock.js';

/**
 * RETURN-CREDIT-1: the one more box of "Add to <record type>": a button that
 * drafts a credit note, already filled in, for billed goods that came back. It
 * is there only where its two halves are: part of a slip of the record can
 * come back, and its lines are billed by a button onto an invoice that a
 * credit note takes back line by line. The members are existing ones: a
 * number on the credit's lines (what came back) and the button.
 */
export const RETURN_CREDIT_LABEL = 'Draft a credit for what came back';
/** The number the button writes on each line of a credit note that has no
 * quantity of its own (one made before BILL-TAKEN-1). */
export const RETURNED_QUANTITY_LABEL = 'Quantity back';
/** Beside a quantity of its own: the words "2 EA of Seal kit came back", apart
 * from the text a person types. Stored, so the box can be sent for review by
 * itself: a change without new storage cannot. */
export const RETURNED_WORDS_LABEL = 'What came back';

/** What the button does, the same to the author, the approver and the page. */
export const RETURN_CREDIT_SENTENCE =
  'After a return is confirmed, it drafts one credit note per invoice concerned, with one line per billed line: how many came back and are not credited yet, at the price that line was billed at. A person reads the draft, may lower or remove lines, and issues it. Nothing is issued, refunded or used by itself, and a line never takes back more than was billed less what is credited already.';

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const targetOf = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;

interface Offered {
  readonly take: string;
  readonly quantity: string;
  readonly credit: string;
  readonly creditLines: string;
  /** BILL-TAKEN-1: the credit's own "how much comes back". */
  readonly own: string | undefined;
}

/** Every pair of a stock-taking line table and a credit note of its invoice. */
function offeredOn(authored: unknown, entityId: string): Offered[] {
  const relations = rows(authored, 'relations').filter(active);
  const linked = (relationId: unknown) =>
    targetOf(relations.find((r) => r.relationId === relationId)?.targetEntity);
  const buttons = rows(authored, 'documentGenerations');
  return relations
    .filter(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === entityId,
    )
    .flatMap(({ relationId }) => {
      const found = recordedLineStock(authored as Row, String(relationId));
      if (!found || !hasPartReturns(authored as Row, found)) return [];
      const host = (found.take.lineStock as Row).host as Row;
      const invoices = new Map(
        buttons.flatMap((g) => {
          const target = g.target as Row;
          const lines = target.lines as Row | undefined;
          return g.sourceEntityId === entityId &&
            target.kind === 'bill' &&
            (lines?.kind === 'relation' || lines?.kind === 'taken') &&
            lines.relationId === relationId
            ? [[target.documentEntityId, lines.kind] as const]
            : [];
        }),
      );
      return rows(authored, 'openItems').flatMap((item) => {
        const credits = item.credits as Row | undefined;
        const lines = item.lines as Row | undefined;
        const creditLines = targetOf(
          relations.find((r) => r.relationId === lines?.relationId)
            ?.sourceEntity,
        );
        const billed = invoices.get(linked(credits?.invoiceRelationId));
        // What a slip took is freed only by the credit's own Quantity: with
        // another number the billing button would call it an amount.
        return credits &&
          creditLines !== undefined &&
          billed !== undefined &&
          (billed !== 'taken' || credits.quantityFieldId !== undefined)
          ? [
              {
                take: String(found.take.operationId),
                quantity: String(host.quantity),
                credit: String(item.entityId),
                creditLines,
                own: credits.quantityFieldId as string | undefined,
              },
            ]
          : [];
      });
    });
}

/**
 * The members that add the button; `null` where the two halves are not both
 * there, none when each pair has its button already.
 */
export function returnCreditMembers(
  authored: unknown,
  entityId: string,
): Row[] | null {
  const offered = offeredOn(authored, entityId);
  if (!offered.length) return null;
  const buttons = rows(authored, 'documentGenerations').map(
    (g) => g.target as Row,
  );
  const fields = rows(authored, 'fields').filter(active);
  const added = new Set<string>();
  return offered
    .filter(
      (one) =>
        !buttons.some(
          (t) =>
            t.kind === 'credit' &&
            t.documentEntityId === one.credit &&
            t.takeOperationId === one.take,
        ),
    )
    .flatMap((one, index) => {
      const own = `${one.creditLines.replace(':entity.', ':field.')}_`;
      const { scale } = (fields.find((f) => f.fieldId === one.quantity)
        ?.fieldType ?? {}) as { scale?: number };
      // Another record billed onto the same invoice already stores it.
      const stored = buttons.find(
        (t) => t.kind === 'credit' && t.documentEntityId === one.credit,
      );
      const words =
        one.own === undefined ? `${own}item` : `${own}what_came_back`;
      const members: Row[] = [];
      if (stored === undefined && !added.has(one.creditLines)) {
        added.add(one.creditLines);
        members.push({
          kind: 'addField',
          entity: one.creditLines,
          field:
            one.own === undefined
              ? {
                  label: RETURNED_QUANTITY_LABEL,
                  type: 'decimal',
                  scale: Number(scale ?? 0),
                }
              : { label: RETURNED_WORDS_LABEL, type: 'text' },
        });
      }
      const describe = stored ? stored.describeFieldId : words;
      members.push({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label:
          index === 0
            ? RETURN_CREDIT_LABEL
            : `${RETURN_CREDIT_LABEL} (${String(index + 1)})`,
        source: entityId,
        target: {
          kind: 'credit',
          document: one.credit,
          take: one.take,
          quantity: stored?.quantityFieldId ?? one.own ?? `${own}quantity_back`,
          ...((stored !== undefined || one.own !== undefined
            ? describe !== undefined
            : fields.some(
                (f) =>
                  f.fieldId === describe &&
                  (f.fieldType as Row).kind === 'textFieldType',
              )) && { describe }),
        },
      });
      return members;
    });
}
