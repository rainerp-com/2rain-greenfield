/**
 * PAY-ONLINE-1: the reading half of `online-payment-source.ts`. The engine says who may see
 * payments at all; each row is joined with its own paper as the list of that type reads it,
 * so nobody is told of a paper they may not open.
 */
import {
  payCameFigure,
  payLinkFigure,
} from '../../canonical-model/src/online-payment-source.js';
import {
  PAY,
  PAY_PROVIDER,
  PAYOUT,
  PAYOUTS_SOURCE,
} from '../../canonical-model/src/online-payment-types.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { sqlText, typedRecords } from './engine-typed-rows.js';
import { dueStorage } from './meter-readings.js';

const COLUMNS = {
  of_record: PAY.record,
  title: PAY.title,
  type: PAY.type,
  paper: PAY.number,
  amount: PAY.amount,
  fee: PAY.fee,
  currency: PAY.currency,
  stands: PAY.stands,
  why: PAY.why,
  asked_at: PAY.asked,
  open_until: PAY.until,
  paid_at: PAY.paid,
  page: PAY.page,
  waits_for: PAY.waitsFor,
  service: PAY.service,
  paid_out_at: PAY.paidOut,
  went_back: PAY.wentBack,
} as const;
const PAYOUT_COLUMNS = {
  reference: PAYOUT.reference,
  sent_at: PAYOUT.sent,
  net: PAYOUT.net,
  payments: PAYOUT.payments,
  returned: PAYOUT.returned,
  fees: PAYOUT.fees,
  charges: PAYOUT.charges,
  many: PAYOUT.many,
  currency: PAYOUT.currency,
  stands: PAYOUT.stands,
  why: PAYOUT.why,
  service: PAYOUT.service,
  way: PAYOUT.way,
} as const;
/** An amount as a person reads it, with its currency. */
const said = (amount: string) =>
  `to_char(trunc(abs(${amount})), 'FM999,999,999,990') || coalesce(substring(${amount}::text from '[.][0-9]+$'), '') || ' ' || p.currency`;
/**
 * What becomes of a payout that this program never brings to the bank: a person books it with a
 * journal entry, and matches that with the line of the bank. `stuck` is what its payments stand
 * with in the money that waits for the bank, `apart` the same in every other currency; that entry
 * takes it off to the cent. While a payment in it is not booked, not taken back or not confirmed,
 * neither is the whole of it, and no figure is named.
 */
const ONCE = ', if that was not done already';
const WAY = `CASE WHEN p.why = 'account' AND (p.stuck IS NOT NULL OR p.to_book OR p.to_hear) THEN 'Ask whoever made the connection. If it is money of this company, book it with a journal entry${ONCE}, and match that with the line of the bank.'
  WHEN p.to_book THEN 'First book the payments in it, and take back what went back, under the payments online'
    || CASE WHEN p.to_hear THEN '. The service has still to confirm a part of it: wait for that too' ELSE '' END || '. Then this row says the journal entry.'
  WHEN p.to_hear THEN 'The service has not confirmed a payment or a return in it yet: wait for that. Then this row says the journal entry.'
  WHEN p.stuck IS NULL THEN NULL
  WHEN p.why = 'before' THEN 'Book what arrived, ' || ${said('p.net')} || ', with a journal entry${ONCE}, and match it with the line of the bank.'
    || CASE WHEN p.stuck <> 0 OR p.apart IS NOT NULL THEN ' Payments booked in this company are in it with ' || concat_ws(' and ', CASE WHEN p.stuck <> 0 THEN ${said('p.stuck')} END, p.apart) || ': '
      || CASE WHEN p.stuck < 0 AND p.apart IS NULL THEN 'put that back to' ELSE 'take that off' END || ' the money that waits for the bank in the same entry.' ELSE '' END
  ELSE 'Look at the payout at the service. It is not brought to the bank here any more: book it with a journal entry${ONCE}, '
    || CASE WHEN p.net < 0 THEN ${said('p.net')} || ' off the bank account' ELSE ${said('p.net')} || ' to the bank account' END
    || CASE WHEN p.stuck <> 0 THEN ' and ' || ${said('p.stuck')} || CASE WHEN p.stuck < 0 THEN ' back to' ELSE ' off' END || ' the money that waits for the bank' ELSE '' END
    || CASE WHEN p.apart IS NOT NULL THEN ' and ' || p.apart || ' off the money that waits for the bank. These are different currencies: whoever keeps your books says how the difference is booked'
      WHEN p.stuck <> p.net THEN ', the ' || ${said('(p.stuck - p.net)')} || ' between them to where it belongs: what the service kept is a cost, what it holds back is still yours' ELSE '' END
    || '. Then match the entry with the line of the bank.' END`;
const SHOWN =
  'p.paper, p.amount, p.fee, p.currency, p.stands, p.why, p.asked_at, p.open_until, p.paid_at, p.page, p.waits_for, p.service, p.paid_out_at, p.went_back';

registerEngineSourceReader({
  provider: PAY_PROVIDER,
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const { release, pointer } = at.view;
    const gate = [at.companies[0]!.company, release.releaseId, pointer.fence];
    const engine =
      sourceId === PAYOUTS_SOURCE
        ? 'pay_source_payouts'
        : 'pay_source_payments';
    const { rows } = await at.client.query(
      `SELECT FROM north_star_internal.${engine}($1, $2, $3, true)`,
      gate,
    );
    if (!rows.length) return { kind: 'refused' };
    if (sourceId === PAYOUTS_SOURCE)
      return partIds.length
        ? {
            kind: 'statement',
            text: `SELECT p.row_id, ${Object.keys(PAYOUT_COLUMNS)
              .map((name) => (name === 'way' ? `${WAY} AS way` : `p.${name}`))
              .join(', ')}
              FROM north_star_internal.pay_source_payouts($1, $2, $3, false) p
             WHERE ($4::text[] IS NULL OR p.row_id = ANY($4::text[]))`,
            values: [...gate, only?.rowIds ?? null],
            columns: PAYOUT_COLUMNS,
          }
        : { kind: 'rows', rows: [] };
    const values: unknown[] = [...gate];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const types = typedRecords(at, sourceId, partIds, PAY_PROVIDER, values);
    const records = only?.by
      ? `${bind(only.by.values.map((one) => one.split(' ').at(-1)!))}::uuid[]`
      : null;
    const rowIds = only?.rowIds ? `${bind(only.rowIds)}::text[]` : null;
    const kept = `${records ? ` AND p.record = ANY(${records})` : ''}${rowIds ? ` AND p.row_id = ANY(${rowIds})` : ''}`;
    const text = [
      ...types.map(
        ({ entityId, at: of, title, from, where }) => `
          SELECT p.row_id, ${sqlText(entityId)} || ' ' || p.record::text AS of_record, ${title} AS title, ${sqlText(entityId)} AS type, ${SHOWN}
            FROM pays p JOIN ${from} ON r.${of.id} = p.record
           WHERE p.entity = ${sqlText(entityId)} AND ${where}${kept}`,
      ),
      ...(partIds.includes(`${PAY_PROVIDER}:part.unknown`)
        ? [
            `SELECT p.row_id, NULL::text AS of_record, NULL::text AS title, NULL::text AS type, ${SHOWN}
               FROM pays p WHERE p.record IS NULL${kept}`,
          ]
        : []),
    ].join('\nUNION ALL\n');
    return text
      ? {
          kind: 'statement',
          steps:
            'pays AS MATERIALIZED (SELECT * FROM north_star_internal.pay_source_payments($1, $2, $3, false))',
          text,
          values,
          columns: COLUMNS,
        }
      : { kind: 'rows', rows: [] };
  },
  figure: ({ view, storage, companies }, figureId, recordIds) => {
    const { ofTypeId } = view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!;
    const at = dueStorage(storage, ofTypeId);
    const link = figureId === payLinkFigure(ofTypeId);
    return Promise.resolve<EngineRelation>({
      kind: 'statement',
      text: `SELECT r.${at.id}::text AS row_id, ${
        link
          ? 'p.page, p.open_until'
          : `p.came, p.currency, to_char(trunc(p.came), 'FM999,999,999,990') || coalesce(substring(p.came::text from '[.][0-9]+$'), '') || ' ' || p.currency || ' came online on ' || p.came_on || ' and waits to be booked' AS says`
      }
          FROM ${at.table} r JOIN north_star_internal.pay_source_papers($1, $2) p ON p.record = r.${at.id}
         WHERE ${at.live('r')} AND ${link ? 'p.page' : 'p.came'} IS NOT NULL AND ($3::uuid[] IS NULL OR r.${at.id} = ANY($3::uuid[]))`,
      values: [companies[0]!.company, ofTypeId, recordIds ?? null],
      columns: link
        ? { page: figureId, open_until: PAY.until }
        : {
            came: payCameFigure(ofTypeId),
            currency: PAY.currency,
            says: PAY.why,
          },
    });
  },
});
