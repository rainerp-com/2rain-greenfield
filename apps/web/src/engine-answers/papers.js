import { FILE_COLUMNS, FILE_SOURCE, NOT_CHARGED_COLUMNS, NOT_CHARGED_SOURCE, RAISED_FROM_COLUMNS, RAISED_FROM_SOURCE, TAX_CODES_COLUMNS, TAX_CODES_SOURCE, } from '../../../../packages/canonical-model/src/paper-facts-source.js';
import { taxReasonRows } from '../../../../packages/canonical-model/src/tax-answer-words.js';
import { displayInstant } from '../date-time-field.js';
import { PROOF_WORDS } from '../tax-settings.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row, toldOr } from './rows.js';
registerEngineSourceReader({
    provider: 'northstar.origin',
    recordSources: [RAISED_FROM_SOURCE, FILE_SOURCE],
    record: async (at, wants) => {
        const { view, record, company, companies, working, names } = at;
        const { raisedFrom, fileImport } = composed(at);
        const answers = await Promise.all([
            wants(RAISED_FROM_SOURCE) && company && raisedFrom
                ? toldOr(RAISED_FROM_SOURCE, async () => {
                    const found = await raisedFrom(view, company, record);
                    return found.records.length
                        ? {
                            source: RAISED_FROM_SOURCE,
                            columns: named(RAISED_FROM_COLUMNS),
                            rows: found.records.map(({ entityId, record: from }, k) => row(RAISED_FROM_COLUMNS, String(k), from
                                ? [
                                    `${names.type(entityId) ?? 'Record'}:`,
                                    {
                                        text: names.title(from),
                                        record: { entityId, recordId: from.recordId },
                                    },
                                ]
                                : ['A record you cannot open'])),
                            say: found.more ? [`And ${String(found.more)} more.`] : [],
                        }
                        : null;
                })
                : null,
            wants(FILE_SOURCE) && fileImport
                ? toldOr(FILE_SOURCE, async () => {
                    const origin = await fileImport.origin(view, record.entityId, record.recordId, company ?? companies[0] ?? working);
                    if (!origin)
                        return null;
                    const nobody = 'somebody whose name you may not see';
                    const when = (instant) => displayInstant(instant, origin.zone);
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
                            rows: taxReasonRows(reasons).map((cells, k) => row(TAX_CODES_COLUMNS, String(k), cells)),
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
                            rows: proofs.map(({ taxName, proof }, k) => row(NOT_CHARGED_COLUMNS, String(k), [
                                `${taxName}:`,
                                `“${proof}”`,
                            ])),
                            say: [PROOF_WORDS.codes],
                        }
                        : null;
                })
                : null,
        ]);
        return answers.flatMap((one) => one ?? []);
    },
});
