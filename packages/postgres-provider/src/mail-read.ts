/**
 * The reading half of `mail-source.ts` (MAIL-1). The rows of the outbox come
 * from the one function that says how each email stands (0403), joined to the
 * record this person may open. A test, and an email of no listed record, is
 * told to the owner of the company alone.
 */
import {
  MAIL_NOT_RUNNING,
  EMAIL_OUTCOMES,
  EMAIL_REASONS,
  type EmailOutcome,
} from '../../canonical-model/src/document-email.js';
import {
  MAIL,
  MAIL_PROVIDER,
  MAIL_SOURCES,
  MAIL_TAKEN,
  MAILBOX,
  MAILBOX_STANDS,
  MAILBOX_WAYS,
  mailboxState,
  mailboxWay,
  mailState,
  STOP,
  STOP_WHY,
  stopWhy,
  type MailboxStands,
} from '../../canonical-model/src/mail-source.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  recordsAsked,
  sqlOptions,
  sqlText,
  typedRecords,
} from './engine-typed-rows.js';
import type { EngineOnly } from '../../canonical-model/src/engine-sources.js';

const byKey = <K extends string>(
  words: Readonly<Record<K, string>>,
  id: (key: K) => string,
) =>
  Object.fromEntries((Object.keys(words) as K[]).map((key) => [key, id(key)]));
const STANDS = sqlOptions('a.state', byKey(EMAIL_OUTCOMES, mailState));
const REASON = (of: string) => sqlOptions(of, EMAIL_REASONS);
/** Why, in words: what waits in a mailbox stays while nothing sends; after a day also why it was not taken the last time. */
const WHY = `CASE WHEN a.state = 'waiting' AND a.from_address IS NOT NULL THEN ${sqlText(MAIL_NOT_RUNNING)}
    WHEN a.reason = 'triedForADay' AND a.tried IS NOT NULL
    THEN ${REASON('a.reason')} || ' The last time: ' || ${REASON('a.tried')} ELSE ${REASON('a.reason')} END`;
const SAID = `CASE a.said WHEN 'saidSent' THEN COALESCE(a.said_by, 'Somebody') || ' said that it went'
    WHEN 'saidNotSent' THEN COALESCE(a.said_by, 'Somebody') || ' said that it did not go' END`;

function emails(
  at: EngineReadAt,
  sourceId: string,
  partIds: readonly string[],
  only?: EngineOnly,
): EngineRelation {
  const values: unknown[] = [at.companies[0]!.company];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const records = recordsAsked(only);
  const types = typedRecords(at, sourceId, partIds, MAIL_PROVIDER, values);
  const steps = `mails AS MATERIALIZED (SELECT * FROM north_star_internal.mail_rows_read($1::uuid, ${bind(at.period?.from ?? null)}::date, ${bind(only?.rowIds ?? null)}::uuid[], ${bind(records)}::uuid[])
    WHERE (state = ${sqlText(MAIL_TAKEN satisfies EmailOutcome)}) = ${sourceId === MAIL_SOURCES.sent ? 'true' : 'false'})`;
  const row = (record: string, title: string, type: string) => `
    SELECT a.message_id::text AS row_id, ${record} AS of_record, ${title} AS title, ${type} AS type,
           a.subject, a.to_address, a.from_address, a.approved_on::date AS approved_on, a.approved_by,
           ${STANDS} AS stands, ${WHY} AS why, a.attempts, a.last_at, ${SAID} AS said`;
  return {
    kind: 'statement',
    steps,
    text: [
      ...types.map(
        ({ entityId, at: of, title, from, where }) =>
          `${row(`a.entity_id || ' ' || a.record_id::text`, title, 'a.entity_id')}
             FROM mails a JOIN ${from} ON r.${of.id} = a.record_id
            WHERE a.entity_id = ${sqlText(entityId)} AND ${where}`,
      ),
      `${row('NULL::text', `CASE a.purpose WHEN 'test' THEN 'A test of the mailbox' ELSE 'A statement' END`, 'NULL::text')}
         FROM mails a WHERE a.owner_only`,
    ].join('\nUNION ALL\n'),
    values,
    columns: {
      of_record: MAIL.record,
      title: MAIL.title,
      type: MAIL.type,
      subject: MAIL.subject,
      to_address: MAIL.to,
      from_address: MAIL.from,
      approved_on: MAIL.approved,
      approved_by: MAIL.by,
      stands: MAIL.stands,
      why: MAIL.why,
      attempts: MAIL.tries,
      last_at: MAIL.last,
      said: MAIL.said,
    },
  };
}

registerEngineSourceReader({
  provider: MAIL_PROVIDER,
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    if (sourceId === MAIL_SOURCES.sent || sourceId === MAIL_SOURCES.open)
      return emails(at, sourceId, partIds, only);
    const values = [at.companies[0]!.company, only?.rowIds ?? null];
    if (sourceId === MAIL_SOURCES.stops)
      return {
        kind: 'statement',
        text: `SELECT s.stop_id::text AS row_id, s.address, ${sqlOptions('s.why', byKey(STOP_WHY, stopWhy))} AS why, s.stopped_at,
                      concat_ws(': ', s.stopped_by, s.note) AS stopped_by, s.lifted_at IS NULL AS stopped_now,
                      concat_ws(': ', s.lifted_by, s.lift_note) AS lifted
                 FROM north_star_internal.mail_stops_read($1::uuid) s WHERE $2::uuid[] IS NULL OR s.stop_id = ANY($2::uuid[])`,
        values,
        columns: {
          address: STOP.address,
          why: STOP.why,
          stopped_at: STOP.since,
          stopped_by: STOP.by,
          stopped_now: STOP.now,
          lifted: STOP.lifted,
        },
      };
    return {
      kind: 'statement',
      versioned: true,
      text: `SELECT b.connection_id::text AS row_id, b.revision::text AS version, b.address,
                    ${sqlOptions('b.sender', byKey(MAILBOX_WAYS, mailboxWay))} AS way,
                    ${sqlOptions('b.stands', byKey<MailboxStands>(MAILBOX_STANDS, mailboxState))} AS stands, b.since, b.handed_today,
                    CASE WHEN b.stands IN ('live','needsTest') THEN greatest(0, b.day_limit - b.handed_today - b.waiting) ELSE 0 END AS left_today,
                    b.connected_by, b.answers_to
               FROM north_star_internal.mail_boxes_read($1::uuid) b WHERE $2::uuid[] IS NULL OR b.connection_id = ANY($2::uuid[])`,
      values,
      columns: {
        address: MAILBOX.address,
        way: MAILBOX.way,
        stands: MAILBOX.stands,
        since: MAILBOX.since,
        handed_today: MAILBOX.sent,
        left_today: MAILBOX.left,
        connected_by: MAILBOX.person,
        answers_to: MAILBOX.answers,
      },
    };
  },
});
