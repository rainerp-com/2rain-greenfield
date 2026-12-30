import { importRecordReader } from './record-import-rehearsal.js';
import { recordLabel, recordLabelFields } from './record-labels.js';
import { recordsCalled, takenIds } from './row-matches.js';
/** Of these archived records, those that went when an import was taken back,
 * and that nobody touched since. */
export async function wentBack(client, view, company, entityId, 
/** The right to read the type; none: nothing is known of its records. */
permission, ids) {
    if (!ids.length || !permission)
        return new Set();
    const { rows } = await client.query(`SELECT a.id::text AS id FROM unnest($4::uuid[]) a(id)
      CROSS JOIN LATERAL platform.file_import_of($1, $2, $3, a.id) o
       JOIN platform.trust_business_change_documents d
         ON (d.tenant_id, d.environment_id, d.change_document_id) = ($5, $6, o.returned_document)
      WHERE NOT EXISTS (SELECT FROM platform.trust_business_change_documents l
        WHERE (l.tenant_id, l.environment_id, l.record_type, l.record_id) = ($5, $6, $2, a.id::text)
          AND l.revision > d.revision)`, [permission, entityId, company, ids, view.tenantId, view.environmentId]);
    return new Set(rows.map(({ id }) => id));
}
/** The rows whose record a person archived, each with that record.
 * `archived`: the archived records of each row. */
export async function archivedByHand(client, view, t, archived) {
    const { entityId, company } = t.input;
    const went = await wentBack(client, view, company, entityId, t.part.permissionId, [...archived.values()].flat());
    const found = new Map();
    for (const [row, ids] of archived) {
        const byHand = ids.find((id) => !went.has(id));
        if (byHand !== undefined)
            found.set(row, byHand);
    }
    return found;
}
/** Why the row of such a record is refused. It asks the ordinary read, so never
 * inside another read's transaction: a signed-in person has one at a time. */
export async function archivedWords(queries, view, t, recordId) {
    const { records } = await importRecordReader(queries, view, t.scope, t.readBackQueryId, t.owned, true)(recordId);
    // One that this person may not open is not told.
    return records[0]
        ? `Its record “${recordLabel(records[0], recordLabelFields(view, t.input.entityId)).slice(0, 300)}” is archived, and not because an import was taken back. It is left as it is: bring it back by hand, or leave this row out.`
        : 'This row cannot be brought in.';
}
/** Rows that nothing but their content tells apart: the first of the IDs of
 * each that no record has. One that went with its import leaves the next one
 * to its row. */
export async function recordsOfContent(client, view, t, storage, rows, idOf) {
    const answer = new Map();
    for (let again = 0, open = rows; open.length; again++) {
        const ids = new Map(open.map((row) => [row, idOf(row, again)]));
        const taken = await takenIds(client, storage, t.input.entityId, [
            ...ids.values(),
        ]);
        const byHand = await archivedByHand(client, view, t, new Map([...ids].flatMap(([row, id]) => taken.get(id) === 'archived' ? [[row, [id]]] : [])));
        const next = [];
        for (const [row, id] of ids) {
            const now = taken.get(id);
            if (now === undefined)
                answer.set(row, { id, again: again > 0 });
            else if (byHand.has(row))
                answer.set(row, { byHand: id });
            else if (now === 'archived')
                next.push(row);
            else
                answer.set(row, { same: true });
        }
        open = next;
    }
    return answer;
}
/** So many are named, and so many looked at to find them. */
const CALLED = { named: 5, looked: 200 };
/** Rows that a list calls by a name of its own and that come in as new, where a
 * record of that name is in from an earlier file with another day: a corrected
 * day makes a second one, and nobody could know which was meant. */
export async function inWithAnotherDay(
/** Each question is a read of its own: a signed-in person has one at a time,
 * and `goneOf` asks too. */
read, t, storage, rows, 
/** Those that were undone since. */
goneOf) {
    const { same, step, permissionId } = t.part;
    const ask = step?.asks.find(({ column, before }) => before && same?.columns.includes(column));
    const day = same?.columns
        .map((column) => t.fields.find(({ fieldId }) => fieldId === column))
        .find((field) => field?.kind === 'dateFieldType');
    if (!ask?.before || !day || !rows.length)
        return null;
    const called = (row) => row.key[ask.column].trim();
    const text = ask.before;
    const found = await read((client) => recordsCalled(client, storage, {
        entityId: t.input.entityId,
        company: t.owned ? t.input.company : null,
        text,
        beside: day.fieldId,
    }, rows.map(called)));
    const byName = new Map();
    for (const one of found)
        byName.set(one.called, [...(byName.get(one.called) ?? []), one]);
    const said = [];
    let looked = 0;
    let more = false;
    for (const row of rows) {
        const others = (byName.get(called(row)) ?? []).filter(({ beside }) => beside !== row.key[day.fieldId]);
        if (!others.length)
            continue;
        if (said.length >= CALLED.named || looked >= CALLED.looked) {
            more = true;
            break;
        }
        looked += others.length;
        // Only one that a file brought in was called so by a list.
        const { rows: came } = await read((client) => client.query(`SELECT a.id::text AS id FROM unnest($4::uuid[]) a(id)
          CROSS JOIN LATERAL platform.file_import_of($1, $2, $3, a.id) o
          WHERE o.returned_at IS NULL`, [
            permissionId,
            t.input.entityId,
            t.input.company,
            others.map(({ id }) => id),
        ]));
        const gone = await goneOf(came.map(({ id }) => id));
        const stands = came.find(({ id }) => !gone.has(id));
        const there = others.find(({ id }) => id === stands?.id);
        if (there)
            said.push(`row ${String(row.row)}, ${ask.label} ${called(row)}: ${row.key[day.fieldId]} here, ${there.beside ?? 'no day'} there`);
    }
    return said.length
        ? `Some of the new ones are in already with another ${day.label}: ${said.join('; ')}${more ? '; and maybe more' : ''}. Both will be there. Where the day was only corrected, take the earlier one back first.`
        : null;
}
/** What a page without a key says before the yes, once a file came in before:
 * nobody can know that a corrected row means a record that is still there. */
export async function besideEarlier(client, t) {
    if (t.part.same)
        return null;
    const { rows } = await client.query('SELECT FROM platform.file_import_list($1,$2,$3) WHERE records > returned LIMIT 1', [t.part.permissionId, t.input.entityId, t.owned ? t.input.company : null]);
    return rows.length
        ? 'No column of this page says which record a row belongs to. So a row that was corrected since an earlier file comes in as a new record. Where the earlier record is still in, also because somebody changed it and it stayed when that file was taken back, both will be there.'
        : null;
}
