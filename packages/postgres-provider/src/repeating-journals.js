import { hasMonthlyBook, repeatMonths, } from '../../canonical-model/src/monthly-books.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { fieldsHiddenFromRoles } from '../../runtime/src/role-reads.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import { standingAuthorityOf } from '../../runtime/src/request-context.js';
import { storageOf } from './charge-so-far.js';
import { CURRENT_POLICY_RUNTIME_BINDINGS } from './current-policy.js';
import { scheduleRuns, } from './prepared-bills.js';
import { queryOf } from './line-stock-position-read.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withRecordWrite, withRecordWriterChildRequest, writeTogether, } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
const JOURNAL = 'northstar.ledger:capability.general_ledger';
/** The release's journal draft: how one is written, line by line. */
export function journalShapeOf(view, target) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const posting = catalog
        .filter((op) => op.lifecycle === 'active')
        .map((op) => op
        .documentPosting)
        .find((binding) => binding?.engine === JOURNAL);
    const relation = target.relations.find((r) => r.relationId === posting?.lines.relation);
    if (!posting || !relation)
        return null;
    const { entity: entityId } = posting.header;
    const createOf = (id) => catalog.find((op) => op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === id)?.operationId;
    const create = createOf(entityId);
    const createLine = createOf(relation.sourceEntityId);
    return create && createLine
        ? {
            entityId,
            lineEntityId: relation.sourceEntityId,
            relationId: relation.relationId,
            stateFieldId: posting.state.field,
            posted: posting.state.to,
            roles: posting.roles,
            options: posting.options,
            create,
            createLine,
        }
        : null;
}
/** The same, when the company added the part to it. */
function shapeOf(view, target) {
    const shape = journalShapeOf(view, target);
    return shape &&
        hasMonthlyBook(view.projections.surface.payload, 'repeatingJournal', shape.entityId)
        ? shape
        : null;
}
/** The record a month's draft is made as, whoever makes it. */
export const repeatDraftId = (repeatId, month) => openedRecordKey(repeatId, `${month} record`);
class DraftNotMade extends Error {
    code = 'SEMANTIC_OPERATION_INPUT_INVALID';
}
/** The journals that repeat, with every month whose day has come. Who may read
 * them is asked before. */
async function readRepeats(pool, view, company, shape) {
    const { found } = (await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT platform.ledger_repeats($1,$2) AS found', [
        view.release.releaseId,
        company,
    ]))).rows[0];
    // A company without books has no journal that repeats.
    if (!found)
        return {
            today: '',
            closedThrough: null,
            booksStart: null,
            total: 0,
            repeats: [],
            run: { runs: [], left: [] },
        };
    const { today, closedThrough, booksStart, total, inactive, run } = found;
    const drafts = found.repeats.flatMap((r) => Object.values(r.made));
    const removed = new Set();
    if (drafts.length) {
        const storage = new LineStockStorage(await storageOf(pool, view));
        const header = storage.entity(shape.entityId);
        const { rows } = await moduleRead(pool, view, (client) => client.query(`SELECT x.${storage.id(header)}::text AS id FROM ${storage.table(header)} x
              WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
                AND x.environment_id = north_star_internal.trusted_environment_id()
                AND x.${storage.company(header)} = $1::uuid
                AND x.${storage.id(header)} = ANY ($2::uuid[]) AND x.${storage.archived(header)} IS NOT NULL`, [company, drafts]));
        for (const { id } of rows)
            removed.add(id);
    }
    const repeats = found.repeats.map(({ made, ...one }) => ({
        ...one,
        removed: Object.values(made).filter((id) => removed.has(id)),
        ...repeatMonths({
            versions: one.versions,
            made,
            today,
            closedThrough,
            booksStart,
            inactive,
        }),
    }));
    // What it could not make and nobody made since.
    const left = (run?.left ?? []).flatMap(({ recordId, reason, day }) => repeats.flatMap(({ repeatId, months }) => months
        .filter((m) => m.state === 'due' && repeatDraftId(repeatId, m.month) === recordId)
        .map(({ month }) => ({ repeatId, month, reason, day }))));
    return {
        today,
        closedThrough,
        booksStart,
        total,
        repeats,
        run: {
            runs: run ? scheduleRuns(run.schedules, run.now) : [],
            left,
        },
    };
}
/** The same for a list over them; null where the part was not added. */
export async function repeatsOf(pool, view, company) {
    const shape = shapeOf(view, await storageOf(pool, view));
    return (shape && {
        entityId: shape.entityId,
        all: await readRepeats(pool, view, company, shape),
    });
}
export function repeatingJournals(pool, policy, queries, operations, mediation) {
    /** Every journal and its lines, whole: who sees only their own records, or
     * not one of these fields, is shown nothing here rather than a part. */
    const mayRead = async (view, company, shape) => (await queries.authorizeWholeTypes(view, [shape.entityId, shape.lineEntityId].map((entityId) => ({
        entityId,
        queryId: queryOf(entityId),
    })), company)) !== null &&
        (await fieldsHiddenFromRoles(policy, view, [shape.stateFieldId, ...Object.values(shape.roles)], [company])).length === 0;
    const prepare = async (client, view, company, words) => (await client.query('SELECT platform.ledger_repeat_prepare($1,$2,$3,$4,$5) AS said', [
        view.release.releaseId,
        company,
        words.repeatId,
        words.version,
        words.byRun,
    ])).rows[0].said;
    const shaped = async (view, company) => {
        const shape = shapeOf(view, await storageOf(pool, view));
        return shape && (await mayRead(view, company, shape)) ? shape : null;
    };
    const gateway = {
        /** The record type the part stands beside, or null: then nothing shows. */
        async beside(view) {
            const shape = shapeOf(view, await storageOf(pool, view));
            return (shape && {
                entityId: shape.entityId,
                createOperationIds: [shape.create, shape.createLine],
            });
        },
        async read(view, company) {
            const shape = await shaped(view, company);
            if (!shape)
                return 'withheld';
            return readRepeats(pool, view, company, shape);
        },
        /** The months the daily run may make now: asked for by a person, none before
         * the month they asked in, their day come, and nothing in the way. Read as the run; a person gets the same. */
        async toPrepare(view, company) {
            const all = await gateway.read(view, company);
            return all === 'withheld'
                ? all
                : all.repeats.flatMap(({ repeatId, byRun, months }) => byRun?.state === 'on'
                    ? months
                        .filter((m) => m.state === 'due' &&
                        m.waits === undefined &&
                        m.month >= byRun.from)
                        .map(({ month, version }) => ({
                        repeatId,
                        month,
                        version,
                        draftId: repeatDraftId(repeatId, month),
                    }))
                    : []);
        },
        /** Everything the daily run may ask and do: read a journal draft and its
         * lines, and create both. Null without the part. */
        async runRights(view) {
            const shape = shapeOf(view, await storageOf(pool, view));
            if (!shape)
                return null;
            const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
            const entries = [
                ...CURRENT_POLICY_RUNTIME_BINDINGS.map(({ permissionId, resourceId }) => ({
                    operation: null,
                    permission: permissionId,
                    resource: resourceId,
                })),
                ...[shape.entityId, shape.lineEntityId].flatMap((entityId) => [
                    pinnedRecordReadQuery(view, entityId)?.queryId,
                    queryOf(entityId),
                ].flatMap((queryId) => {
                    const read = queryId && registeredSemanticQueryFromPinnedView(view, queryId);
                    return read
                        ? [
                            {
                                operation: null,
                                permission: read.permissionId,
                                resource: read.sourceEntityId,
                            },
                        ]
                        : [];
                })),
                ...[
                    [shape.create, shape.entityId],
                    [shape.createLine, shape.lineEntityId],
                ].map(([operationId, entityId]) => ({
                    operation: operationId,
                    permission: catalog.find((op) => op.operationId === operationId)
                        .permissionId,
                    resource: entityId,
                })),
            ];
            return {
                createOperationId: shape.create,
                allowed: [
                    ...new Map(entries.map((entry) => [JSON.stringify(entry), entry])).values(),
                ],
            };
        },
        /** The journal a person opened, to be repeated. */
        async journal(view, company, recordId) {
            const shape = await shaped(view, company);
            if (!shape)
                return null;
            const target = await storageOf(pool, view);
            const storage = new LineStockStorage(target);
            const header = storage.entity(shape.entityId);
            const line = storage.entity(shape.lineEntityId);
            const known = new Set([
                shape.stateFieldId,
                shape.relationId,
                ...Object.values(shape.roles),
            ]);
            /** Every stored field and link by its ID, as text. */
            const all = (entity) => [
                ...entity.columns.map((c) => [c.canonicalFieldId, c.physicalName]),
                ...target.relations
                    .filter((r) => r.sourceEntityId === entity.entityId)
                    .map((r) => [r.relationId, r.relationColumn.physicalName]),
            ].map(([id, column]) => `'${id}', x."${column}"::text`);
            const read = (entity, where) => `SELECT ${all(entity)
                .reduce((groups, one, i) => {
                if (i % 40 === 0)
                    groups.push([]);
                groups.at(-1).push(one);
                return groups;
            }, [])
                .map((group) => `jsonb_build_object(${group.join(',')})`)
                .join('||')} AS held
           FROM ${storage.table(entity)} x
          WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
            AND x.environment_id = north_star_internal.trusted_environment_id()
            AND x.${storage.company(entity)} = $1::uuid AND x.${storage.archived(entity)} IS NULL
            AND ${where} = $2::uuid`;
            const [head, lines] = await moduleRead(pool, view, async (client) => {
                const h = await client.query(read(header, `x.${storage.id(header)}`), [company, recordId]);
                const l = await client.query(`${read(line, `x.${storage.relation(line, shape.relationId)}`)}
           ORDER BY x.${storage.column(line, shape.roles.number)}, x.${storage.id(line)}`, [company, recordId]);
                return [h.rows[0]?.held, l.rows.map((r) => r.held)];
            });
            if (!head)
                return null;
            const { roles, options } = shape;
            const held = [
                ...new Set([head, ...lines].flatMap((row) => Object.entries(row).flatMap(([id, value]) => value === null || value === '' || known.has(id) ? [] : [id]))),
            ];
            // What is kept from this person is not named to them either.
            const kept = new Set(held.length
                ? await fieldsHiddenFromRoles(policy, view, held, [company])
                : []);
            const trimmed = (amount) => amount.includes('.')
                ? amount.replace(/0+$/u, '').replace(/\.$/u, '')
                : amount;
            return {
                date: head[roles.date] ?? '',
                opening: head[roles.kind] === options.opening,
                reverses: !!(roles.reverseOn && head[roles.reverseOn]),
                leftOut: held.filter((id) => !kept.has(id)),
                journal: {
                    currency: head[roles.currency] ?? '',
                    memo: head[roles.memo] ?? '',
                    lines: lines.map((row) => ({
                        account: row[roles.account] ?? '',
                        side: row[roles.side] === options.debit ? 'D' : 'C',
                        amount: trimmed(row[roles.amount] ?? ''),
                    })),
                },
            };
        },
        /** Sets one up, changes it or stops it; the refusal is the ledger's own. */
        async put(view, company, words) {
            if (!(await shaped(view, company)))
                return 'withheld';
            return withRecordWrite(pool, trustedContextForRequestRuntimeView(view), async (client) => {
                const { version } = (await client.query('SELECT platform.ledger_repeat_put($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9::jsonb,$10) AS version', [
                    view.release.releaseId,
                    company,
                    words.repeatId,
                    words.expected,
                    words.source,
                    words.from,
                    words.until,
                    words.day,
                    words.journal === null ? null : JSON.stringify(words.journal),
                    words.second === true,
                ])).rows[0];
                if (words.byRun !== undefined)
                    await prepare(client, view, company, {
                        ...words,
                        version,
                        byRun: words.byRun,
                    });
                return version;
            });
        },
        /** Says whether the drafts of one journal are prepared by themselves. */
        async prepareByRun(view, company, words) {
            if (!(await shaped(view, company)))
                return 'withheld';
            return withRecordWrite(pool, trustedContextForRequestRuntimeView(view), (client) => prepare(client, view, company, words));
        },
        /** One month's draft, or why not. Another month is not touched by it. The
         * press and the daily run both come here; `runKey` is the run's own request
         * key, which its item keeps. */
        async make(view, company, wanted, runKey) {
            const shape = await shaped(view, company);
            if (!shape)
                return 'withheld';
            const context = trustedContextForRequestRuntimeView(view);
            const part = (name) => openedRecordKey(wanted.repeatId, `${wanted.month} ${name}`);
            const run = standingAuthorityOf(context) !== null;
            const draftId = repeatDraftId(wanted.repeatId, wanted.month);
            const create = (operationId, idempotencyKey, input) => withRecordWriterChildRequest(view, async (child) => {
                const done = await operations.invoke(child, {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    idempotencyKey,
                    confirmationGrant: null,
                }, mediation.issueInvocation(child, run ? 'SYSTEM' : 'UI', company));
                if (done.outcome !== 'succeeded')
                    throw new DraftNotMade('You may not make a journal draft.');
            });
            const { roles, options } = shape;
            try {
                return await writeTogether(pool, context, async () => {
                    const taken = await withRecordWrite(pool, context, async (client) => (await client.query('SELECT platform.ledger_repeat_take($1,$2,$3,$4::date,$5,$6) AS taken', [
                        view.release.releaseId,
                        company,
                        wanted.repeatId,
                        wanted.month,
                        wanted.version,
                        draftId,
                    ])).rows[0].taken);
                    if (taken.made !== undefined)
                        return { status: 'before', draftId: taken.made };
                    const { day, journal, lineKeys } = taken;
                    await create(shape.create, runKey ?? part('create'), {
                        recordId: draftId,
                        legalEntityId: company,
                        values: {
                            [roles.kind]: options.manual,
                            [roles.currency]: journal.currency,
                            [roles.date]: day,
                            ...(journal.memo && { [roles.memo]: journal.memo }),
                        },
                        relations: {},
                    });
                    for (const [at, line] of journal.lines.entries())
                        await create(shape.createLine, lineKeys?.[at] ?? part(`line ${String(at)}`), {
                            recordId: part(`line ${String(at)} record`),
                            legalEntityId: company,
                            values: {
                                [roles.number]: String(at + 1),
                                [roles.account]: line.account,
                                [roles.side]: line.side === 'D' ? options.debit : options.credit,
                                [roles.amount]: line.amount,
                            },
                            relations: { [shape.relationId]: draftId },
                        });
                    return { status: 'made', draftId };
                });
            }
            catch (error) {
                return { status: 'refused', error };
            }
        },
    };
    return gateway;
}
