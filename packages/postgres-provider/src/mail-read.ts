/**
 * The reading half of `mail-source.ts` (MAIL-1). The rows of the outbox come
 * from the one function that says how each email stands (0459), joined to the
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
  PAPER,
  PAPER_STANDS,
  paperState,
  RECEIVED,
  SENDER_CHECKS,
  senderCheck,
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

/** MAIL-2: how much of a text stands in a list; the whole is at the mailbox. */
const LISTED_WORDS = 10_000;
const SAYS_WHY = {
  tooLarge: 'too large to keep',
  tooMany: 'too many files',
  inText: 'a picture inside the text',
  kind: 'not a kind of file that is kept, or not what it says it is',
  check: 'it did not pass the safety check',
  noRoom: 'no room left in this mailbox',
  blanked: 'taken away',
} as const;
/** What became of an email for a workflow that begins at its mailbox. */
const STARTED = {
  waits: 'waits for its turn',
  started: 'started',
  copy: 'not started, the same email came before',
  older: 'not started, it is older than the day this mailbox was connected',
  checkFailed: 'not started, the check of its sender failed',
  notChecked: 'not started, nobody checked its sender',
  automatic: 'not started, a machine wrote it or it came back',
  own: 'not started, it says it is from your own company',
  paused: 'not started, it was paused',
  ended: 'not started, its start or this mailbox was ended',
  holder: 'not started, whose start it was may have none any more',
  noRight: 'not started, whose start it is may not read this mailbox',
  otherVersion:
    'not started, the version that is live now asks for something else',
  gone: 'not started, its words were taken away before its turn came',
  failed: 'not started, something went wrong five times',
} as const;
/** What a reader has to know of an email, each as a sentence of its own. */
const MIND: readonly (readonly [string, string])[] = [
  [
    'a.blanked',
    'Its words were taken away, by a person or because its time was over.',
  ],
  [
    "'unreadable' = ANY(a.notes)",
    'It could not be read. Look at it in the mailbox.',
  ],
  ["'headOnly' = ANY(a.notes)", 'Too large to take. Read it in the mailbox.'],
  [
    'a.other_sender',
    'It answers an email of yours, but not from the address you wrote to.',
  ],
  ['a.from_own', 'It says it is from an address of your own company.'],
  ['a.automatic', 'A machine wrote it.'],
  ["'severalSenders' = ANY(a.notes)", 'It names no sender, or several.'],
  [
    "'unclear' = ANY(a.notes)",
    'Some signs could not be read and stand as \ufffd.',
  ],
  ["'deep' = ANY(a.notes)", 'It has too many parts; not all were read.'],
  [
    `'textCut' = ANY(a.notes) OR char_length(a.words) > ${String(LISTED_WORDS)}`,
    'Its text goes on in the mailbox.',
  ],
  ['a.copy_of IS NOT NULL', 'The same email came before.'],
  ['a.before_passkey', 'It is older than the day this mailbox was connected.'],
];

/** One row for each email of a mailbox this person reads; the function says
 * which. The record it answers is named only where they may open it. */
function received(
  at: EngineReadAt,
  sourceId: string,
  partIds: readonly string[],
  only?: EngineOnly,
): EngineRelation {
  const values: unknown[] = [at.companies[0]!.company];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const records = recordsAsked(only);
  const types = typedRecords(at, sourceId, partIds, MAIL_PROVIDER, values);
  const answered = types
    .map(
      ({ entityId, at: of, title, from, where }) =>
        `SELECT ${sqlText(entityId)} AS type, r.${of.id} AS id, ${title} AS title FROM ${from}
          WHERE ${where} AND r.${of.id} IN (SELECT m.record_id FROM mails m WHERE m.entity_id = ${sqlText(entityId)})`,
    )
    .join('\nUNION ALL\n');
  const steps = `mails AS MATERIALIZED (SELECT * FROM north_star_internal.mail_in_read($1::uuid, ${bind(at.period?.from ?? null)}::date, ${bind(only?.rowIds ?? null)}::uuid[], ${bind(records)}::uuid[], ${String(LISTED_WORDS + 1)})),
    started AS MATERIALIZED (SELECT * FROM north_star_internal.mail_started_read($1::uuid, ARRAY(SELECT m.message_id FROM mails m))),
    answered AS MATERIALIZED (${answered || 'SELECT NULL::text AS type, NULL::uuid AS id, NULL::text AS title WHERE false'})`;
  const files = `(SELECT string_agg(coalesce(nullif(f->>'name', ''), 'A file without a name') || CASE WHEN f->>'why' IS NULL THEN ''
      ELSE ' (left out: ' || ${sqlOptions("f->>'why'", SAYS_WHY)} || ')' END, '; ' ORDER BY (f->>'no')::integer) FROM jsonb_array_elements(a.files) f)
    || CASE WHEN a.more_files > 0 THEN '; and ' || a.more_files || ' more, left out' ELSE '' END`;
  return {
    kind: 'statement',
    steps,
    text: `SELECT a.message_id::text AS row_id, a.blanked::text AS version, r.type || ' ' || r.id::text AS of_record, r.title, r.type,
             a.mailbox, a.came_at, a.from_address, a.from_name,
             coalesce(a.subject, CASE WHEN NOT a.blanked AND NOT 'unreadable' = ANY(a.notes) THEN 'No subject' END) AS subject,
             left(a.words, ${String(LISTED_WORDS)}) AS words, CASE WHEN a.blanked THEN NULL ELSE ${files} END AS files,
             coalesce(jsonb_array_length(a.files), 0) > 0 AS has_file,
             ${sqlOptions('a.sender_check', byKey(SENDER_CHECKS, senderCheck))} AS sender_check,
             (SELECT string_agg(s.workflow_id || ': ' || ${sqlOptions('s.became', STARTED)}, '; ' ORDER BY s.workflow_id)
                FROM started s WHERE s.message_id = a.message_id) AS started,
             nullif(concat_ws(' ', ${MIND.map(([when, says]) => `CASE WHEN ${when} THEN ${sqlText(says)} END`).join(', ')}), '') AS mind
        FROM mails a LEFT JOIN answered r ON (r.type, r.id) = (a.entity_id, a.record_id)
       WHERE ${records ? 'r.id IS NOT NULL' : partIds.includes(`${MAIL_PROVIDER}:part.received`) ? 'true' : 'r.id IS NOT NULL'}`,
    values,
    versioned: true,
    columns: {
      of_record: RECEIVED.record,
      title: RECEIVED.title,
      type: RECEIVED.type,
      mailbox: RECEIVED.mailbox,
      came_at: RECEIVED.came,
      from_address: RECEIVED.from,
      from_name: RECEIVED.name,
      subject: RECEIVED.subject,
      words: RECEIVED.text,
      files: RECEIVED.files,
      has_file: RECEIVED.hasFile,
      sender_check: RECEIVED.check,
      mind: RECEIVED.warning,
      started: RECEIVED.started,
    },
  };
}

/** Why one waits. Nothing of it is lost: it goes on by itself. */
const PAPER_WAITS = {
  dayFull:
    'As many papers were read as this workflow may read in a day. It goes on by itself.',
  limitReached:
    'The part of the monthly limit that papers may use is used up. It goes on in the next month, or when the limit is higher.',
  readerAway:
    'The AI service gave no answer. It is asked again by itself, after a longer pause each time.',
  noLimit: 'No monthly limit is set for the AI service, so nothing is read.',
} as const;
/** A row names its record where this person may open it. Who does not read the
 * mailbox sees only rows that do, and no word of the paper. */
function papers(
  at: EngineReadAt,
  sourceId: string,
  partIds: readonly string[],
  only?: EngineOnly,
): EngineRelation {
  const values: unknown[] = [at.companies[0]!.company];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const records = recordsAsked(only);
  const types = typedRecords(at, sourceId, partIds, MAIL_PROVIDER, values);
  const became = types
    .map(
      ({ entityId, at: of, title, from, where }) =>
        `SELECT ${sqlText(entityId)} AS type, r.${of.id} AS id, ${title} AS title FROM ${from}
          WHERE ${where} AND r.${of.id} IN (SELECT p.record_id FROM papers p WHERE p.record_type = ${sqlText(entityId)})`,
    )
    .join('\nUNION ALL\n');
  const whole = partIds.includes(`${MAIL_PROVIDER}:part.papers`) && !records;
  return {
    kind: 'statement',
    steps: `papers AS MATERIALIZED (SELECT * FROM north_star_internal.file_readings_read($1::uuid, ${bind(at.period?.from ?? null)}::date, ${bind(only?.rowIds ?? null)}::uuid[], ${bind(records)}::uuid[])),
      became AS MATERIALIZED (${became || 'SELECT NULL::text AS type, NULL::uuid AS id, NULL::text AS title WHERE false'})`,
    text: `SELECT a.reading_id::text AS row_id, r.type || ' ' || r.id::text AS of_record, r.title, r.type, a.began_at, a.file_name, a.workflow_id,
             ${sqlOptions('a.stands', byKey(PAPER_STANDS, paperState))} AS stands,
             CASE WHEN a.blanked THEN 'Its words were taken away, or their time was over.' WHEN a.stands = 'waits' THEN ${sqlOptions('a.waits', PAPER_WAITS)}
               WHEN a.record_id IS NOT NULL AND r.id IS NULL THEN 'The record is one you may not open.' ELSE a.reason END AS why,
             coalesce(jsonb_array_length(a.marks), 0) + a.kept_back AS doubts,
             nullif(concat_ws(' ', (SELECT string_agg(coalesce((m->>'kind') || ' ' || (m->>'line') || ', ', '') || coalesce((m->>'column') || ': ', '') || (m->>'reason'), ' ' ORDER BY at)
                 FROM jsonb_array_elements(a.marks) WITH ORDINALITY every(m, at) WHERE at <= 20),
               CASE WHEN a.kept_back > 0 THEN 'And ' || a.kept_back || ' more. Compare the record with its file.' END), '') AS look
        FROM papers a LEFT JOIN became r ON (r.type, r.id) = (a.record_type, a.record_id)
       WHERE r.id IS NOT NULL${whole ? ' OR a.whole' : ''}`,
    values,
    columns: {
      of_record: PAPER.record,
      title: PAPER.title,
      type: PAPER.type,
      began_at: PAPER.read,
      file_name: PAPER.file,
      workflow_id: PAPER.workflow,
      stands: PAPER.stands,
      why: PAPER.why,
      doubts: PAPER.doubts,
      look: PAPER.look,
    },
  };
}

registerEngineSourceReader({
  provider: MAIL_PROVIDER,
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    if (sourceId === MAIL_SOURCES.received)
      return received(at, sourceId, partIds, only);
    if (sourceId === MAIL_SOURCES.papers)
      return papers(at, sourceId, partIds, only);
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
