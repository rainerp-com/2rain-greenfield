/**
 * KIND-2: what a line of a paper is booked for: the record that a cost or an
 * income belongs to, and the shop, department or place that a company named
 * (`openItemPostings.counterRole.costObjectLink` and `dimensionLinks`). The paper
 * itself stands with the others (`config-blocks-papers.ts`).
 *
 * `0375`: `open_item_post_marked_plan`; `0450`: the one writer of an entry, which
 * asks it again of every mark. Before the books begin nothing is booked, and a
 * line that names what may bear none is refused all the same.
 */
import {
  fieldLabel,
  labelOf,
  linkTo,
  live,
  needOf,
  rowOf,
} from './config-blocks.js';
import { keptTo } from './config-blocks-bills.js';
import {
  registerConfigBlock,
  type Statement,
  type Want,
} from './config-contract.js';
import { linksKeptAfterArchive } from './kept-records.js';
import { rows, type Json } from './record-fact.js';

const text = (value: unknown) => String(value ?? '');
type Needs = NonNullable<Statement['needs']>[number][];
/** Kinds of account that are an income or a cost: `ledger_core_roles`, as far as
 * the papers that are stated may use them. What is none of these is in the
 * balance, and belongs to no record and no shop. */
const RESULT = ['expense', 'revenue', 'other_income'].map(
  (one) => `northstar.ledger:role.${one}`,
);

registerConfigBlock({
  block: 'named on a line',
  nature: {
    ...{ money: true, stock: false, givesRight: false },
    changed: { by: ['declareResultMark', 'declareOpenItemPosting'] },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    openItemPostings: `openItemEntityId lifecycle
      counterRole(allowedRoleIds costObjectLink
        dimensionLinks(lineRelationId headerRelationId))`,
    openItems: 'entityId lifecycle issue(operationId) lines(relationId)',
    relations: `relationId targetEntity@ref required
      archiveBehavior=restrict|retainReference`,
    operations: 'effect:archiveRecordEffect(keeps(afterArchive))',
    entities: 'entityId label',
  },
  quiet: {
    // `result-marks.ts`: a figure of a page, and who may read one of them alone.
    'what the company calls it, and whose it is: a statement is read by it': {
      ledgerDimensions: 'dimensionId entityId label personLink',
      openItemPostings: 'counterRole(dimensionLinks(dimensionId))',
    },
  },
  open: {
    'ledgerDimensions.goodsLinks':
      'engine: goods that are taken, used or scrapped for a shop or a place',
  },
  states: (design): Statement => {
    const needs: Needs = [];
    const stay = linksKeptAfterArchive(design);
    for (const rule of live(design, 'openItemPostings')) {
      const item = live(design, 'openItems').find(
        (one) => one.entityId === rule.openItemEntityId,
      );
      if (!item) continue;
      const { allowedRoleIds, costObjectLink, dimensionLinks } =
        rule.counterRole as Json;
      const actId = text((item.issue as Json).operationId);
      const ask = (refusal: string, says: string, want: Want, cure: string) =>
        needs.push({
          actId,
          need: { ...needOf('named on a line', says, want, cure), refusal },
        });
      const kinds = (allowedRoleIds as readonly string[]).map(String);
      const marks = [
        ...(costObjectLink === undefined
          ? []
          : [{ id: text(costObjectLink), code: 'costObject', line: true }]),
        ...rows({ dimensionLinks }, 'dimensionLinks').flatMap((one) =>
          (['lineRelationId', 'headerRelationId'] as const).flatMap((key) =>
            one[key] === undefined
              ? []
              : [
                  {
                    id: text(one[key]),
                    code: 'dimension',
                    line: key === 'lineRelationId',
                  },
                ],
          ),
        ),
      ];
      for (const { id, code, line } of marks) {
        const name = `the ${labelOf(design, linkTo(design, id))} that ${line ? 'a line' : 'it'} names`;
        // `ledger_may`, for whoever presses it. Where every line names one, that
        // right is a right of the act (`readsOfNamed`).
        if (
          code === 'costObject' &&
          rowOf(design, 'relations', 'relationId', id)?.required !== true
        )
          ask(
            `ledger.${code}Unavailable`,
            `whoever presses it has to be able to read ${name}`,
            { kind: 'limit', values: [] },
            `Let whoever presses it read ${labelOf(design, linkTo(design, id))}.`,
          );
        // `ledger_cost_target_sql`, `ledger_dimension_target_sql`: there, and not
        // archived. Nobody gets there: what a line names is not put away
        // (`MODULE_ARCHIVE_RESTRICTED`), and no link that a paper books by may be
        // one that stays then (`CUSTOMIZE_KEPT_LINKS_INVALID`).
        if (
          stay.has(id) ||
          rowOf(design, 'relations', 'relationId', id)?.archiveBehavior !==
            'restrict'
        )
          ask(
            `ledger.${code}Unavailable`,
            `${name} may not be put away`,
            {
              kind: 'open',
              why: `“${fieldLabel(design, id)}” stays when that record is put away, and then it is refused; whether it is put away is not followed.`,
            },
            'Bring it back, or name another one.',
          );
        // What the paper itself names passes such a line by.
        if (!line || kinds.every((one) => RESULT.includes(one))) continue;
        const must =
          rowOf(design, 'relations', 'relationId', id)?.required === true;
        const none = !kinds.some((one) => RESULT.includes(one));
        ask(
          `openItemPost.${code}Role`,
          `a line that names a ${labelOf(design, linkTo(design, id))} has to be an income or a cost`,
          must && none
            ? {
                kind: 'never',
                why: `Every line has to name one (“${fieldLabel(design, id)}”), and this paper books no income and no cost.`,
              }
            : keptTo(design, [id], { kind: 'limit', values: [] }),
          'Say an income or a cost on that line, or let it name none.',
        );
      }
    }
    return { needs };
  },
});
