import {
  SAVED_PRICES_COLUMNS,
  SAVED_PRICES_SOURCE,
  FILE_COLUMNS,
  FILE_SOURCE,
  NOT_CHARGED_COLUMNS,
  NOT_CHARGED_SOURCE,
  RAISED_FROM_COLUMNS,
  RAISED_FROM_SOURCE,
  TAX_CODES_COLUMNS,
  TAX_CODES_SOURCE,
} from '../../../../packages/canonical-model/src/paper-facts-source.js';
import type { ChargeSourceValues } from '../../../../packages/canonical-model/src/record-members.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { taxReasonRows } from '../../../../packages/canonical-model/src/tax-answer-words.js';
import { displayInstant } from '../date-time-field.js';
import { canonicalStoredDecimal } from '../stored-decimal.js';
import { savedChargeDifferences } from '../saved-charge-differences.js';
import { chargeLineOf } from '../charge-line.js';
import { PROOF_WORDS } from '../tax-settings.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row, toldOr } from './rows.js';

/** The chosen line and the one it was received on, as they were saved. */
export function savedPricesAnswer(
  sources: ChargeSourceValues,
): RecordPartAnswer {
  const amount = ({ quantity, unit }: ChargeSourceValues['order']) =>
    `${canonicalStoredDecimal(quantity)} ${unit}`;
  const line = (label: string, one: ChargeSourceValues['receipt']) =>
    row(SAVED_PRICES_COLUMNS, label, [
      label,
      amount(one),
      `${one.currency} ${canonicalStoredDecimal(one.price)}`,
    ]);
  return {
    source: SAVED_PRICES_SOURCE,
    columns: named(SAVED_PRICES_COLUMNS),
    caption: 'Linked lines',
    rows: [line('Receipt', sources.receipt), line('Charge', sources.charge)],
    say: [
      `Requested quantity for this line is ${amount(sources.order)}.`,
      ...savedChargeDifferences(sources),
      'These saved values do not confirm posting, remaining quantity or approval.',
    ],
  };
}

registerEngineSourceReader({
  provider: 'northstar.origin',
  recordSources: [RAISED_FROM_SOURCE, FILE_SOURCE, SAVED_PRICES_SOURCE],
  record: async (at, wants) => {
    const { view, record, company, companies, working, names } = at;
    const { raisedFrom, fileImport, chargeSources } = composed(at);
    const line = chargeLineOf(
      at.beside.lines,
      at.beside.selections,
      record,
      at.query,
    );
    const answers = await Promise.all([
      wants(SAVED_PRICES_SOURCE) && company && chargeSources && line
        ? toldOr(SAVED_PRICES_SOURCE, async () => {
            const found = await chargeSources(
              view,
              company,
              record,
              line.chosen,
              line.all,
            ).catch((error: unknown) => {
              // Another kind of line, or one this person may not follow to its
              // receipt: said only where the company placed the part.
              if (at.placed.has(SAVED_PRICES_SOURCE)) throw error;
              return null;
            });
            return found && savedPricesAnswer(found);
          })
        : null,
      wants(RAISED_FROM_SOURCE) && company && raisedFrom
        ? toldOr(RAISED_FROM_SOURCE, async () => {
            const found = await raisedFrom(view, company, record);
            return found.records.length
              ? {
                  source: RAISED_FROM_SOURCE,
                  ...(found.records.length <= 4 &&
                  !found.more &&
                  found.records.every(({ record }) => record)
                    ? { related: true as const }
                    : {}),
                  columns: named(RAISED_FROM_COLUMNS),
                  rows: found.records.map(({ entityId, record: from }, k) =>
                    row(
                      RAISED_FROM_COLUMNS,
                      String(k),
                      from
                        ? [
                            `${names.type(entityId) ?? 'Record'}:`,
                            {
                              text: names.title(from),
                              record: { entityId, recordId: from.recordId },
                            },
                          ]
                        : ['A record you cannot open'],
                    ),
                  ),
                  say: found.more ? [`And ${String(found.more)} more.`] : [],
                }
              : null;
          })
        : null,
      wants(FILE_SOURCE) && fileImport
        ? toldOr(FILE_SOURCE, async () => {
            const origin = await fileImport.origin(
              view,
              record.entityId,
              record.recordId,
              company ?? companies[0] ?? working,
            );
            if (!origin) return null;
            const nobody = 'somebody whose name you may not see';
            const when = (instant: string) =>
              displayInstant(instant, origin.zone);
            const { returned } = origin;
            return {
              source: FILE_SOURCE,
              columns: named(FILE_COLUMNS),
              rows: [
                row(FILE_COLUMNS, 'file', [
                  `From “${origin.fileName}”, row ${String(origin.row)}, by ${origin.by ?? nobody}, ${when(origin.at)}.`,
                  origin.fileName,
                  String(origin.row),
                  origin.by ?? nobody,
                  { text: when(origin.at), value: origin.at },
                ]),
              ],
              say: returned
                ? [
                    `Taken back by ${returned.by ?? nobody}, ${when(returned.at)}.`,
                  ]
                : [],
            };
          })
        : null,
    ]);
    return answers.flatMap((one) => one ?? []);
  },
});

registerEngineSourceReader({
  provider: 'northstar.tax',
  recordSources: [TAX_CODES_SOURCE, NOT_CHARGED_SOURCE],
  record: async (at, wants) => {
    const { view, record } = at;
    const { taxReasons, draftProofs } = composed(at);
    const queryId = String(at.beside.queryId);
    const answers = await Promise.all([
      wants(TAX_CODES_SOURCE) && taxReasons
        ? toldOr(TAX_CODES_SOURCE, async () => {
            const reasons = await taxReasons(view, record, queryId);
            return reasons?.lines.length
              ? {
                  source: TAX_CODES_SOURCE,
                  columns: named(TAX_CODES_COLUMNS),
                  caption: reasons.issued
                    ? 'As it was when the invoice was issued'
                    : 'As it stands now; it is worked out again when the invoice is issued',
                  rows: taxReasonRows(reasons).map((cells, k) =>
                    row(TAX_CODES_COLUMNS, String(k), cells),
                  ),
                  say: [],
                }
              : null;
          })
        : null,
      // Said on the draft, before anybody types a code without tax.
      wants(NOT_CHARGED_SOURCE) && draftProofs
        ? toldOr(NOT_CHARGED_SOURCE, async () => {
            const proofs = await draftProofs(view, record, queryId);
            return proofs.length
              ? {
                  source: NOT_CHARGED_SOURCE,
                  columns: named(NOT_CHARGED_COLUMNS),
                  rows: proofs.map(({ taxName, proof }, k) =>
                    row(NOT_CHARGED_COLUMNS, String(k), [
                      `${taxName}:`,
                      `“${proof}”`,
                    ]),
                  ),
                  say: [PROOF_WORDS.codes],
                }
              : null;
          })
        : null,
    ]);
    return answers.flatMap((one) => one ?? []);
  },
});
