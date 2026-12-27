import { OVER_BILLED_UNSEEN } from '../../../../packages/customization/src/rate-price-words.js';
import { billedSoFar } from '../../../../packages/canonical-model/src/bill-share.js';
import {
  dueNote,
  type ChargesSoFar,
} from '../../../../packages/canonical-model/src/billing-running-charge.js';
import {
  CHARGE_COLUMNS,
  CHARGE_SOURCE,
  OVER_BILLED_COLUMNS,
  OVER_BILLED_SOURCE,
  SHARES_COLUMNS,
  SHARES_SOURCE,
} from '../../../../packages/canonical-model/src/charge-source.js';
import type { LineShares } from '../../../../packages/postgres-provider/src/billed-shares-read.js';
import type {
  PartWay,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
import { billedSharesTold } from '../bill-stage-words.js';
import { companyMomentWords } from '../../../../packages/runtime/src/company-time.js';
import { openCreditDrafts } from '../surface-runtime.js';

/** RUNNING-CHARGE-2: what the price rules have charged of this record so far.
 * `null`: it could not be read now. */
export function chargeAnswers(
  read: ChargesSoFar | null,
  recordId: string,
  /** In the company's own words: the moment, and the credits drafted for it. */
  told: {
    readonly asOf: (instant: string) => string;
    readonly credits: readonly PartWay[];
  },
): readonly RecordPartAnswer[] {
  const base = {
    source: CHARGE_SOURCE,
    columns: named(CHARGE_COLUMNS),
    rows: [],
  };
  if (!read)
    return [
      {
        ...base,
        say: ['The charge so far cannot be shown now. Try again.'],
      },
    ];
  if (read.status === 'withheld')
    return read.overBilled?.length
      ? [
          {
            source: OVER_BILLED_SOURCE,
            columns: named(OVER_BILLED_COLUMNS),
            rows: [],
            say: [OVER_BILLED_UNSEEN],
          },
        ]
      : [];
  if (read.status !== 'read') return [];
  const charge = read.cells[recordId];
  if (!charge) return [];
  if (charge.status === 'refused')
    return [{ ...base, say: [`No figure can be shown. ${charge.reason}`] }];
  const money = (amount: string) => `${charge.currency} ${amount}`;
  const due = dueNote(charge);
  return [
    {
      ...base,
      rows: [
        row(CHARGE_COLUMNS, recordId, [
          money(charge.billed),
          money(charge.unbilled),
          money(charge.total),
        ]),
      ],
      say: [
        ...(charge.overBilled ?? []),
        ...(charge.byHand ?? []),
        ...(charge.reasons?.length
          ? ['How the part not yet billed is worked out:', ...charge.reasons]
          : []),
        `As of ${told.asOf(charge.asOf)}. Before tax. Generate charges drafts the part not yet billed, one billing period at a time.${due ? ` ${due}` : ''}`,
      ],
      ways: told.credits,
    },
  ];
}

/** EVERY-LINKED-1: what the bills of a record's lines charge so far, for each
 * set of lines that is billed in shares; `null`: not this person's to see. */
export function sharesAnswer(
  sets: readonly (readonly LineShares[] | null)[],
): RecordPartAnswer | null {
  if (!sets.length) return null;
  const known = sets.flatMap((lines) => lines ?? []);
  return {
    source: SHARES_SOURCE,
    columns: named(SHARES_COLUMNS),
    rows: known.map((line, k) => {
      const [first = '', ...more] = billedSoFar(line);
      return row(SHARES_COLUMNS, String(k), [line.name, first], more);
    }),
    say: [
      ...(sets.includes(null) ? ['Not shown to you.'] : []),
      ...(sets.some((lines) => lines?.length === 0)
        ? ['There is no line yet.']
        : []),
    ],
  };
}

registerEngineSourceReader({
  provider: 'northstar.billing',
  recordSources: [CHARGE_SOURCE, OVER_BILLED_SOURCE, SHARES_SOURCE],
  record: async (at, wants) => {
    const { view, record, companies } = at;
    const { chargesSoFar, pressTold, unbilledLines } = composed(at);
    if (record.archived) return [];
    const found: RecordPartAnswer[] = [];
    const [only, ...others] = companies;
    if (only && !others.length && wants(SHARES_SOURCE)) {
      const shares = sharesAnswer(
        await billedSharesTold(view, unbilledLines, record, only),
      );
      if (shares) found.push(shares);
    }
    // One company's figure: with several chosen there is none.
    const company = others.length ? null : (only ?? at.working);
    const quoteQueryId = chargesSoFar?.quoteFor(view, record.entityId);
    if (
      !company ||
      !chargesSoFar ||
      !quoteQueryId ||
      !wants(CHARGE_SOURCE, OVER_BILLED_SOURCE)
    )
      return found;
    // A figure that cannot be read never takes the record page down with it.
    const read = await chargesSoFar
      .read(view, {
        quoteQueryId,
        records: [{ recordId: record.recordId, revision: record.revision }],
        company,
      })
      .catch(() => null);
    const cell =
      read?.status === 'read' ? read.cells[record.recordId] : undefined;
    const charge = cell?.status === 'charge' ? cell : undefined;
    const zone = charge
      ? ((await pressTold?.zoneOf(view, company)) ?? null)
      : null;
    const drafts = charge
      ? await openCreditDrafts(at, charge.creditDrafts, company)
      : [];
    return [
      ...found,
      ...chargeAnswers(read, record.recordId, {
        asOf: (instant) => companyMomentWords(instant, zone),
        credits: drafts.map((draft) => ({
          label: 'Open the drafted credit',
          opens: { record: draft },
        })),
      }),
    ];
  },
});
