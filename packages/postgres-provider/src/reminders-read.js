import { REMINDER, REMINDERS_LIMIT, REMINDERS_PROVIDER, } from '../../canonical-model/src/reminder-source.js';
import { lastReminder } from '../../runtime/src/document-email-words.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
import { asRuntime } from './record-holds.js';
import { openDocumentStatement } from './open-documents-read.js';
const COLUMNS = {
    record: REMINDER.record,
    title: REMINDER.title,
    number: REMINDER.number,
    type: REMINDER.type,
    party: REMINDER.party,
    party_name: REMINDER.partyName,
    due: REMINDER.due,
    late: REMINDER.late,
    days: REMINDER.days,
    balance: REMINDER.left,
    currency: REMINDER.currency,
    address: REMINDER.address,
    last: REMINDER.last,
};
registerEngineSourceReader({
    provider: REMINDERS_PROVIDER,
    source: async (at, _sourceId, partIds, only) => {
        const { client, view } = at;
        const { company, day } = at.companies[0];
        // These two are asked as the runtime, in the same snapshot.
        const read = (sql, given) => asRuntime(client, async () => (await client.query(sql, given)).rows);
        const values = [company, day];
        const wanted = (only?.rowIds ?? only?.by?.values.map((one) => one.split(' ').at(-1)))?.map(String);
        const byParty = only?.by?.columnId === REMINDER.party;
        const texts = [];
        let found = 0;
        for (const one of view.engines?.reminders ?? []) {
            if (!partIds.includes(one.partId))
                continue;
            const due = await read(`SELECT record_id::text AS id, days
           FROM platform.document_email_reminders($1, $2, $3)`, [one.gateOperationId, company, REMINDERS_LIMIT + 1]);
            found += due.length;
            if (found > REMINDERS_LIMIT)
                return { kind: 'tooMany' };
            const shown = wanted && !byParty ? due.filter(({ id }) => wanted.includes(id)) : due;
            if (!shown.length)
                continue;
            // Only what became of the last reminder: never to whom, or its words.
            const emails = await read(`SELECT record_id::text AS id, outcome, reason, approved_on AS on, reminder
           FROM platform.document_emails_of($1, ARRAY[$2::uuid], $3::uuid[])`, [one.entityId, company, shown.map(({ id }) => id)]);
            const of = Map.groupBy(emails, ({ id }) => id);
            const bind = (value) => `$${String(values.push(value))}`;
            const ids = bind(shown.map(({ id }) => id));
            const days = bind(shown.map((row) => row.days));
            const last = bind(shown.map(({ id }) => lastReminder((of.get(id) ?? []).map((email) => ({
                messageId: '',
                outcome: email.outcome,
                reason: email.reason,
                approvedOn: email.on,
                approvedBy: null,
                reminder: email.reminder,
                fileName: '',
                said: null,
            })))));
            texts.push(`SELECT o.*, n.days, n.last
  FROM (${openDocumentStatement(at, one, values, { column: 'document', ids }, one.addressFieldId)}) o
  JOIN unnest(${ids}::text[], ${days}::int[], ${last}::text[]) n(id, days, last) ON n.id = o.row_id${byParty
                ? ` WHERE split_part(o.party, ' ', 2) = ANY(${bind(wanted)}::text[])`
                : ''}`);
        }
        return texts.length
            ? {
                kind: 'statement',
                text: texts.join('\nUNION ALL\n'),
                values,
                columns: COLUMNS,
                versioned: true,
            }
            : { kind: 'rows', rows: [] };
    },
});
