import { buttonContract, buttonPlace, buttonStands, } from '../../canonical-model/src/popup-actions.js';
import { BUTTON_REFUSALS, buttonEntry, stepEffects, } from '../../canonical-model/src/step-catalog.js';
import { canonicalizeAndHash } from '@north-star/canonical-model';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { scannedText, scannedThing, } from '../../runtime/src/record-codes.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { withTrustedRequestTransaction } from './request-context.js';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
/** The same as plain words, for a place that links nothing. */
export const plainSentence = (one) => typeof one === 'string'
    ? one
    : one
        .map((value) => (typeof value === 'string' ? value : value.label))
        .join('');
/** TICK-ACT-1: an engine that is only there over ticked rows. */
export const tickedOnly = (kind, half) => ({
    kind,
    ...('papers' in half ? half : { ticked: half }),
    may: () => Promise.resolve(false),
    read: () => Promise.resolve({ kind: 'refused', reason: 'unavailable' }),
});
/** TICK-ACT-1: the same engines but this one, whose acts are then nowhere. */
export const withoutEngine = ({ of }, kind) => ({ of: (one) => (one === kind ? null : of(one)) });
export function stepEngines(engines) {
    const byKind = new Map(engines.map((one) => [one.kind, one]));
    if (byKind.size !== engines.length)
        throw new Error('A step has two engines');
    for (const { kind, did, companies } of engines) {
        const button = buttonEntry(kind)?.button;
        // In parts it finds by itself what is done; any other would do it twice.
        if (button?.keys === 'derived' && !button.inParts && !did)
            throw new Error(`${kind} does not say what a form did already`);
        if (button?.company && !companies)
            throw new Error(`${kind} does not say which companies a person has`);
    }
    return Object.freeze({ of: (kind) => byKind.get(kind) ?? null });
}
const carried = (text) => {
    if (!text || text.length > 4_000)
        return null;
    try {
        const value = JSON.parse(text);
        return value &&
            typeof value === 'object' &&
            !Array.isArray(value) &&
            Object.values(value).every((one) => typeof one === 'string')
            ? value
            : null;
    }
    catch {
        return null;
    }
};
const DECIMAL = /^\d{1,24}(?:\.\d{1,12})?$/u;
const realDay = (value) => /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
/** Why an answer is none of its type, in words; null where it is one. */
export function wrongAnswer({ type, required, maximumLength, scanned }, label, value) {
    if (!value)
        return required ? `Fill in “${label}”.` : null;
    switch (type) {
        case 'quantity':
        case 'amount':
            return DECIMAL.test(value) && Number(value) > 0
                ? null
                : `“${label}” is a number above 0, for example 12.50.`;
        case 'day':
            return realDay(value) ? null : `“${label}” is a day that exists.`;
        case 'minute':
            // The time as such is the engine's to judge, in the zone it knows.
            return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/u.test(value)
                ? null
                : `“${label}” is a day and a time.`;
        case 'yesNo':
            return value === 'yes' || value === 'no'
                ? null
                : `Say yes or no to “${label}”.`;
        case 'record':
        case 'company':
            // A scan may name one batch or unit of a record.
            return UUID.test(value) || (scanned && scannedThing(value))
                ? null
                : `Choose “${label}” from the list.`;
        case 'choice':
            return value.length <= 200 ? null : `Choose “${label}” from the list.`;
        case 'text':
            return value.length <= (maximumLength ?? 2_000)
                ? null
                : `Keep “${label}” within ${String(maximumLength ?? 2_000)} characters.`;
    }
}
/** The lines of a group that say anything at all, by their number. */
const linesIn = ({ id, asks }, answers) => [
    ...new Set(Object.keys(answers).flatMap((key) => {
        const [, group, at, ask] = /^([^.]+)\.(\d{1,4})\.([^.]+)$/u.exec(key) ?? [];
        return group === id &&
            answers[key] &&
            asks.some((one) => one.id === ask)
            ? [Number(at)]
            : [];
    })),
].sort((a, b) => a - b);
export const formReceipts = (pool) => (view, operationIds, requestKey) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => ((await client.query(`SELECT 1 FROM platform.semantic_operation_receipts
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3)
                AND action_id = ANY($4::text[]) AND idempotency_key = $5::uuid`, [
    view.tenantId,
    view.environmentId,
    view.principalId,
    operationIds,
    requestKey,
])).rowCount ?? 0) > 0, 'read committed');
/** Never "nothing was done": another press of the same form may still be at
 * work. An engine has no words of its own for this. */
const NOT_KNOWN = 'It is not known yet whether this was done: somebody else is working on the same records, or the answer got lost. “Look again” only looks whether it was done. The other button does it, if it was not done; however often you press, it is done once at most.';
const notSettled = (cause) => Object.assign(new Error('step.notKnown', { cause }), { code: 'STEP_BUSY' });
/** An engine that found out itself that it cannot know (it catches the errors of
 * the database) answers with the reason `notKnown`; every other one throws. */
const settled = (why) => {
    if (why.reason === 'notKnown')
        throw notSettled();
    return why;
};
const YES_RAN_OUT = new Set([
    'SEMANTIC_OPERATION_CONFIRMATION_INVALID',
    'SEMANTIC_OPERATION_CONFIRMATION_STALE',
]);
const BUSY = 'Somebody else is working on the same records just now. Look again in a moment.';
export function createStepButtonGateway(options) {
    const { engines } = options;
    /** A page of the release, its record type and every button it was given. */
    const pageOf = (view, surfaceId) => {
        const surface = view.projections.surface.payload.surfaces?.find((one) => one.surfaceId === surfaceId && one.lifecycle !== 'retired');
        const entityId = view.projections.query.payload.queries?.find(({ queryId }) => queryId === surface?.dataSourceQueryId)?.sourceEntityId;
        return {
            entityId: entityId ?? null,
            revisions: (surface?.popupActions ?? []).map(({ revision }) => revision),
        };
    };
    /** The buttons of a page that start an act and still are what was agreed. */
    const buttonsOf = (view, surfaceId) => {
        const { entityId, revisions } = pageOf(view, surfaceId);
        return revisions.flatMap((revision) => {
            const { target, status } = revision;
            const entry = status === 'active' && target.kind === 'engineAction'
                ? buttonEntry(target.action)
                : null;
            return entry && buttonStands(revision) && engines.of(entry.kind)
                ? [{ revision, entry, entityId }]
                : [];
        });
    };
    const shownAs = (revision) => ({
        actionId: revision.actionId,
        label: revision.label.text,
        title: revision.words?.title?.text ?? revision.label.text,
        yes: revision.words?.yes?.text ?? revision.label.text,
        place: buttonPlace(revision),
        ...(revision.part && { part: revision.part }),
    });
    const shown = ({ revision, entry }) => ({
        ...shownAs(revision),
        ...(typeof entry.button.on === 'object' && { source: entry.button.on.row }),
        ...(entry.button.onward && { onward: true }),
        ...(entry.button.window && { window: entry.button.window.address }),
    });
    const mayPress = async (view, { revision, entry }, thing, answers) => {
        const { target } = revision;
        if (target.kind !== 'engineAction')
            return false;
        const engine = engines.of(entry.kind);
        const { company, readsOnly, ownerOnly } = entry.button;
        // An owner's own act rests on no operation: its engine asks who it is.
        if (ownerOnly)
            return engine.may(view, thing, answers);
        // Its engine asks the exact right of what was answered; and no operation
        // carries the right to read.
        if (target.needs === 'any' || readsOnly)
            return engine.may(view, thing, answers);
        // The company answered, or before that any the person has.
        const asked = !company
            ? [thing.company]
            : answers[company.ask]
                ? [answers[company.ask]]
                : await engine.companies(view);
        for (const one of asked)
            if ((await options.operationGateway.previewTaskEligibility(view, target.operationIds, one)) === 'eligible')
                return engine.may(view, thing, answers);
        return false;
    };
    const refused = (button, { reason, sentence, wayOut, parts }, before) => {
        const { refusals } = button.entry.button;
        return {
            kind: 'refused',
            button: shown(button),
            // An entry that says the same of both does not tell them apart at all.
            reason: reason === 'notAllowed' && refusals.notAllowed === refusals.notFound
                ? 'notFound'
                : reason,
            sentence: sentence ?? refusals[reason] ?? BUTTON_REFUSALS.unavailable,
            ...(wayOut && { wayOut }),
            ...(parts?.length && { parts }),
            ...(before?.length && { before }),
        };
    };
    /** The digest of a yes: the same button of the same release, the same thing,
     * answers and reading. */
    const digestOf = (view, { revision, entry }, press, answers, agreed) => canonicalizeAndHash({
        schema: 'northstar.step-button/v1',
        releaseId: view.release.releaseId,
        button: [revision.revisionId, buttonContract(entry)],
        press: { ...press },
        answers: { ...answers },
        agreed,
    }).contentHash;
    const thingOf = (entityId, place, press, 
    // A button of a row acts on that row wherever it stands, in a part too.
    onRow) => {
        const named = (value) => value !== null && UUID.test(value);
        const rowNamed = (value) => value !== null && /^[\x21-\x7e]{1,200}$/u.test(value);
        if ((press.company !== null && !UUID.test(press.company)) ||
            (place === 'list'
                ? press.recordId !== null
                : onRow
                    ? press.recordId !== null && !named(press.recordId)
                    : !named(press.recordId)) ||
            (onRow ? !rowNamed(press.rowId) : press.rowId !== null))
            return null;
        return {
            entityId,
            company: press.company,
            recordId: press.recordId,
            surfaceId: press.surfaceId,
            rowId: press.rowId,
        };
    };
    const open = (view, press) => {
        const button = buttonsOf(view, press.surfaceId).find(({ revision }) => revision.actionId === press.actionId);
        const thing = button &&
            thingOf(button.entityId, buttonPlace(button.revision), press, typeof button.entry.button.on === 'object');
        return thing
            ? { button, engine: engines.of(button.entry.kind), thing }
            : null;
    };
    /** What this very form of this person did already, however things stand now:
     * the act may be closed, the button taken off, a right gone. An act in parts
     * finds by itself what is done. */
    const already = async (view, press, { requestKey, digest }) => {
        const page = pageOf(view, press.surfaceId);
        const revision = page.revisions.find(({ actionId }) => actionId === press.actionId);
        if (!UUID.test(requestKey) || revision?.target.kind !== 'engineAction')
            return null;
        const { action, operationIds } = revision.target;
        const entry = buttonEntry(action);
        const thing = thingOf(page.entityId, buttonPlace(revision), press, typeof entry?.button.on === 'object');
        if (!thing || entry?.button.inParts)
            return null;
        const engine = engines.of(action);
        let did = null;
        if (engine?.did)
            try {
                did = await engine.did(view, thing, requestKey);
            }
            catch (error) {
                // Under the form's own key the receipt below says whether it was done;
                // only what is said of the thing is out of reach. Keys made from it are
                // known to the engine alone: then a fault is never a "no".
                if (uncertainFailure(error))
                    throw error;
                if (entry?.button.keys !== 'form')
                    throw notSettled(error);
            }
        if (!did && (await options.receipts(view, operationIds, requestKey)))
            did = { kind: 'done', says: [] };
        if (!did)
            return null;
        const { carry: _carry, ...told } = did;
        void _carry;
        return {
            ...told,
            button: shownAs(revision),
            says: [
                'This was done already by this very form. Nothing was done a second time.',
                ...did.says,
            ],
            goesOn: null,
            digest,
        };
    };
    /** What is asked, in the company's order; the asks of a group in theirs. */
    const wordedAsks = ({ revision, entry }) => {
        const nameOf = (binding) => binding.slice(binding.indexOf(':ask.') + 5).split('.');
        const snake = (value) => value.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`);
        const worded = (asks, within) => revision.inputs.flatMap(({ binding, label, source, asked }) => {
            const path = nameOf(binding);
            if (path.length !== (within ? 2 : 1))
                return [];
            if (within && path[0] !== snake(within))
                return [];
            const ask = asks.find((one) => snake(one.id) === path.at(-1));
            return ask
                ? [
                    {
                        ask,
                        binding,
                        label: label?.text ?? ask.label,
                        source,
                        open: source.kind === 'userEntry' || asked === true,
                    },
                ]
                : [];
        });
        return {
            top: worded(entry.button.asks),
            of: (group) => worded(group.asks, group.id),
        };
    };
    /** What the company filled in, as words; a value of the record is read as
     * this person may read it, and is left to them where they may not. */
    const filledBefore = async (view, button, press) => {
        const before = {};
        const top = wordedAsks(button).top;
        let values;
        for (const { ask, source } of top) {
            if (source.kind === 'constant')
                before[ask.id] = source.value;
            if (source.kind !== 'recordField')
                continue;
            values ??= await recordValues(view, press);
            const value = values?.[source.fieldId];
            if (typeof value === 'string' || typeof value === 'number')
                before[ask.id] = String(value);
        }
        return before;
    };
    const recordValues = async (view, press) => {
        const surfaces = view.projections.surface.payload.surfaces;
        const queryId = surfaces.find(({ surfaceId }) => surfaceId === press.surfaceId).dataSourceQueryId;
        const query = view.projections.query.payload.queries.find((one) => one.queryId === queryId);
        const scope = query?.legalEntityScope;
        const read = await options.queryGateway
            .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
                recordId: press.recordId,
                ...(scope &&
                    press.company && {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                        ? press.company
                        : [press.company],
                }),
            },
        })
            .catch((error) => {
            // Not allowed or not there is empty, and is asked; a lost connection is
            // no answer at all.
            if (uncertainFailure(error))
                throw error;
            return null;
        });
        return read?.records[0]?.values ?? null;
    };
    /** A value the record does not have, or that this person may not read, is
     * asked where the act needs it: else there would be no way on. */
    const askingWhatIsMissing = (button, before) => {
        const missing = new Set(wordedAsks(button).top.flatMap(({ ask, binding, source, open }) => !open &&
            source.kind === 'recordField' &&
            ask.type !== 'lines' &&
            ask.required &&
            !before[ask.id]?.trim()
            ? [binding]
            : []));
        if (!missing.size)
            return button;
        return {
            ...button,
            revision: {
                ...button.revision,
                inputs: button.revision.inputs.map((input) => missing.has(input.binding)
                    ? { ...input, asked: true }
                    : input),
            },
        };
    };
    /** What the act is and what the company filled in, for the review. */
    const actOf = (button, before, answers) => ({
        label: button.entry.button.label,
        does: button.entry.button.does,
        effects: stepEffects(button.entry),
        fixed: wordedAsks(button).top.flatMap(({ ask, label, source, open }) => {
            if (ask.type === 'lines' || source.kind === 'userEntry')
                return [];
            // A name was looked up; where the person could change it, they chose it
            // on the form themselves.
            const byName = ['choice', 'record', 'company'].includes(ask.type);
            const value = byName
                ? open
                    ? undefined
                    : before[ask.id]
                : answers[ask.id];
            return value
                ? [
                    {
                        label: label === ask.label ? ask.label : `${ask.label} (“${label}”)`,
                        value: ask.type === 'yesNo' ? (value === 'yes' ? 'Yes' : 'No') : value,
                    },
                ]
                : [];
        }),
    });
    /** Only what the entry asks for; the rest of a form is none of its business. */
    const taken = (button, answers) => {
        const { top } = wordedAsks(button);
        const found = {};
        for (const { ask, open } of top) {
            if (ask.type === 'lines') {
                for (const at of linesIn(ask, answers))
                    for (const { id } of ask.asks)
                        found[`${ask.id}.${String(at)}.${id}`] = (answers[`${ask.id}.${String(at)}.${id}`] ?? '').trim();
            }
            else if (open)
                found[ask.id] = (answers[ask.id] ?? '').trim();
        }
        return found;
    };
    const problemOf = (button, answers, closed = {}) => {
        const worded = wordedAsks(button);
        for (const { ask, label, open } of worded.top) {
            if (Object.hasOwn(closed, ask.id))
                continue;
            if (ask.type === 'lines') {
                const lines = linesIn(ask, answers);
                if (!lines.length)
                    return `Fill in at least one line of “${label}”.`;
                if (lines.length > ask.most)
                    return `“${label}” takes ${String(ask.most)} lines at most; these are ${String(lines.length)}. Do it in parts.`;
                for (const at of lines)
                    for (const one of worded.of(ask)) {
                        const problem = wrongAnswer(one.ask, `${one.label}, line ${String(at + 1)}`, answers[`${ask.id}.${String(at)}.${one.ask.id}`] ?? '');
                        if (problem)
                            return problem;
                    }
            }
            else if (open || answers[ask.id]) {
                const problem = wrongAnswer(ask, label, answers[ask.id] ?? '');
                if (problem)
                    return problem;
            }
        }
        return null;
    };
    const BLANK_LINES = 5;
    const asked = (button, asking, answers, typed, problem = asking.problem) => {
        const worded = wordedAsks(button);
        const one = (ask, label, key, choices) => ({
            id: key,
            label,
            type: ask.type,
            required: ask.required,
            ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
            ...(ask.takes && { takes: ask.takes }),
            value: answers[key] ??
                (!typed && ask.starts === 'now' ? (asking.starts[key] ?? '') : ''),
            ...(['choice', 'record', 'company'].includes(ask.type) && {
                choices: choices ?? [],
            }),
        });
        return {
            kind: 'ask',
            button: shown(button),
            parts: asking.parts,
            hints: asking.hints ?? [],
            problem,
            ...(asking.closed && {
                closed: worded.top.flatMap(({ ask, label }) => Object.hasOwn(asking.closed, ask.id)
                    ? [{ label, says: asking.closed[ask.id] }]
                    : []),
            }),
            asks: worded.top
                .filter(({ ask, open }) => open && !Object.hasOwn(asking.closed ?? {}, ask.id))
                .map(({ ask, label }) => {
                if (ask.type !== 'lines')
                    return one(ask, label, ask.id, asking.choices?.[ask.id]);
                const last = linesIn(ask, answers).at(-1) ?? -1;
                const count = Math.min(ask.most, last + 1 + BLANK_LINES);
                return {
                    id: ask.id,
                    label,
                    type: 'lines',
                    most: ask.most,
                    lines: Array.from({ length: count }, (_, at) => worded
                        .of(ask)
                        .map((inner) => one(inner.ask, inner.label, `${ask.id}.${String(at)}.${inner.ask.id}`, asking.choices?.[`${ask.id}.${inner.ask.id}`]))),
                };
            }),
        };
    };
    /** What a company filled in by its name, as the engine's own choice of it. */
    const byName = (button, before, { choices }, answers) => {
        let next = null;
        for (const { ask, source } of wordedAsks(button).top) {
            const words = before[ask.id];
            if (source.kind !== 'constant' ||
                !words ||
                !['choice', 'record', 'company'].includes(ask.type) ||
                answers[ask.id])
                continue;
            const named = (choices?.[ask.id] ?? []).filter(({ label }) => label.trim().toLowerCase() === words.trim().toLowerCase());
            if (named.length === 1)
                next = { ...(next ?? answers), [ask.id]: named[0].id };
        }
        return next;
    };
    /** Everything up to the comparison: the same for a look and for a yes. */
    const reading = async (view, { button: stored, engine, thing }, press, typed, editing, proof = null) => {
        const before = await filledBefore(view, stored, press);
        const button = askingWhatIsMissing(stored, before);
        const act = (answers) => actOf(button, before, answers);
        const byWords = new Set(wordedAsks(button)
            .top.filter(({ ask, source }) => source.kind === 'constant' &&
            ['choice', 'record', 'company'].includes(ask.type))
            .map(({ ask }) => ask.id));
        const start = Object.fromEntries(Object.entries(before).filter(([id]) => !byWords.has(id)));
        let answers = typed
            ? { ...start, ...taken(button, typed.answers) }
            : start;
        // Nothing is left to ask: the button opens on its review, or on its page
        // where only a question is left that may stay without an answer.
        const nothingAsked = !wordedAsks(button).top.some(({ ask, open }) => open &&
            (ask.type === 'lines' || ask.required || !button.entry.button.opens));
        const filled = nothingAsked || (!editing && typed !== null);
        // A record the company named itself is looked for by that name.
        const search = {
            ...Object.fromEntries(wordedAsks(button).top.flatMap(({ ask }) => ask.type === 'record' && byWords.has(ask.id)
                ? [[ask.id, before[ask.id]]]
                : [])),
            ...typed?.search,
        };
        // Two choices that depend on one another are filled in one after the other.
        let closed = {};
        for (let turn = 0;; turn += 1) {
            const problem = filled ? problemOf(button, answers, closed) : null;
            // What the company filled in by a name has to be found before anything is
            // read with it.
            const open = [...byWords].find((id) => !answers[id]);
            const seen = await engine.read(view, thing, answers, {
                filled: filled && problem === null && open === undefined,
                search,
                proof,
                byButton: Object.keys(before).filter((id) => before[id] === answers[id]),
            });
            if (seen.kind !== 'ask') {
                // Something is still wrong or missing: it is asked, never run.
                if (seen.kind !== 'review' ||
                    (!problem && filled && open === undefined))
                    return { seen, answers, problem: null, button, act };
                return { seen: null, answers, problem, button, act };
            }
            // What this person is not asked is no answer that is missing.
            if (problem && turn < 8 && seen.closed) {
                const already = Object.keys(closed).length;
                closed = { ...closed, ...seen.closed };
                if (Object.keys(closed).length > already)
                    continue;
            }
            const named = turn < 8 ? byName(button, before, seen, answers) : null;
            if (!named) {
                const lost = open === undefined
                    ? undefined
                    : wordedAsks(button).top.find(({ ask }) => ask.id === open);
                return {
                    seen,
                    answers,
                    button,
                    act,
                    problem: problem ??
                        seen.problem ??
                        (lost && !lost.open
                            ? `“${lost.label}” is “${before[lost.ask.id]}” on this button, and that is not offered to you here.`
                            : null),
                };
            }
            answers = named;
        }
    };
    return Object.freeze({
        async scanned(view, at, record) {
            const found = [];
            for (const button of buttonsOf(view, at.surfaceId)) {
                const { scan, actionId, label } = button.revision;
                const engine = engines.of(button.entry.kind);
                if (scan?.on !== 'page' || !engine.takes)
                    continue;
                const ask = wordedAsks(button).top.find(({ binding }) => binding === scan.fills)?.ask;
                const thing = thingOf(button.entityId, 'record', { ...at, actionId, rowId: null }, false);
                if (!ask || !thing)
                    continue;
                // The number of a batch or unit goes along: it is that very one.
                const answers = { [ask.id]: scannedText(record) };
                if ((await engine.takes(view, thing, ask.id, record)) &&
                    (await mayPress(view, button, thing, answers)))
                    found.push({ actionId, label: label.text, answers });
            }
            return found;
        },
        async offered(view, at) {
            const found = await Promise.all(buttonsOf(view, at.surfaceId).map(async (button) => {
                if (at.archived && !button.entry.button.onRemoved)
                    return [];
                const engine = engines.of(button.entry.kind);
                const thing = {
                    entityId: button.entityId,
                    company: at.company,
                    recordId: at.recordId,
                    surfaceId: at.surfaceId,
                    rowId: null,
                };
                if (!(await mayPress(view, button, thing, {})))
                    return [];
                if (!engine.there)
                    return [shown(button)];
                const there = await engine.there(view, thing);
                return there
                    ? [
                        {
                            ...shown(button),
                            ...(there.count !== undefined && { count: there.count }),
                        },
                    ]
                    : [];
            }));
            return found.flat();
        },
        async read(view, press, typed, editing = false, sent) {
            try {
                // "Look again" first says whether this form has done it by now.
                const told = sent && (await already(view, press, sent));
                return told ?? (await look(view, press, typed, editing));
            }
            catch (error) {
                if (!uncertainFailure(error))
                    throw error;
                const found = open(view, press);
                if (!found)
                    return null;
                return sent?.digest
                    ? notKnown(found.button.revision, sent)
                    : refused(found.button, { reason: 'busy', sentence: BUSY });
            }
        },
        async confirm(view, press, typed, yes) {
            if (!UUID.test(yes.requestKey))
                return null;
            const before = () => {
                const found = open(view, press);
                const carry = found && carried(yes.carry);
                return found?.button.entry.button.inParts && carry
                    ? found.engine.soFar?.(carry)
                    : undefined;
            };
            const unknown = (error) => {
                const revision = pageOf(view, press.surfaceId).revisions.find(({ actionId }) => actionId === press.actionId);
                if (!revision || !uncertainFailure(error))
                    throw error;
                return notKnown(revision, yes, before());
            };
            try {
                // Sent again because an answer was lost: what it did is told, and
                // nothing is done a second time, however things stand now.
                const told = await already(view, press, yes);
                if (told)
                    return told;
                const answer = await act(view, press, typed, yes);
                // The same form pressed twice at the same moment: what the later press
                // finds changed is the work of the other, so it is asked once more.
                if (answer?.kind === 'refused' || answer?.kind === 'nothing')
                    return (await already(view, press, yes)) ?? answer;
                return answer;
            }
            catch (error) {
                // The other press may have gone through; if nobody can say, that is the
                // answer.
                try {
                    const told = await already(view, press, yes);
                    if (told)
                        return told;
                }
                catch (again) {
                    return unknown(again);
                }
                return unknown(error);
            }
        },
    });
    /** What an act is, where nothing was read: what the company fixed itself. */
    function plainAct(revision) {
        const entry = revision.target.kind === 'engineAction'
            ? buttonEntry(revision.target.action)
            : null;
        if (!entry)
            return null;
        const button = { revision, entry, entityId: null };
        const fixed = Object.fromEntries(wordedAsks(button).top.flatMap(({ ask, source, open }) => source.kind === 'constant' && !open ? [[ask.id, source.value]] : []));
        return actOf(button, fixed, fixed);
    }
    function notKnown(revision, yes, before) {
        return {
            kind: 'unknown',
            button: shownAs(revision),
            act: plainAct(revision),
            sentence: NOT_KNOWN,
            yes,
            ...(before?.length && { before }),
        };
    }
    /** The form, or what follows from it. */
    async function look(view, press, typed, editing) {
        const found = open(view, press);
        if (!found)
            return null;
        const { thing } = found;
        // With what was answered so far, and again with all of it below: a right in
        // another company is known only once that company is.
        if (!(await mayPress(view, found.button, thing, typed ? taken(found.button, typed.answers) : {})))
            return refused(found.button, { reason: 'notAllowed' });
        const { seen, answers, problem, button, act } = await reading(view, found, press, typed, editing);
        if (seen?.kind === 'refused')
            return refused(button, settled(seen));
        if (seen?.kind === 'nothing')
            return { ...seen, button: shown(button) };
        if (seen?.kind === 'opens') {
            if (!button.entry.button.opens)
                throw new Error(`${button.entry.kind} does more than open a page`);
            return { ...seen, button: shown(button) };
        }
        if (seen?.kind === 'ask') {
            const form = asked(button, seen, answers, typed !== null, problem);
            const { instead } = seen;
            const other = instead &&
                buttonsOf(view, press.surfaceId).find(({ entry, revision }) => entry.kind === instead.action &&
                    buttonPlace(revision) === buttonPlace(button.revision));
            return other && (await mayPress(view, other, thing, instead.answers))
                ? {
                    ...form,
                    instead: {
                        button: shown(other),
                        answers: instead.answers,
                        says: instead.says,
                    },
                }
                : form;
        }
        if (seen && !(await mayPress(view, button, thing, answers)))
            return refused(button, { reason: 'notAllowed' });
        if (!seen)
            return asked(button, { kind: 'ask', parts: [], starts: {}, problem }, answers, typed !== null, problem);
        if (seen.kind === 'onward')
            return { ...seen, button: shown(button), act: act(answers) };
        return {
            kind: 'review',
            button: shown(button),
            act: act(answers),
            parts: seen.parts,
            digest: digestOf(view, button, press, answers, seen.agreed),
            proof: seen.proof?.() ?? null,
        };
    }
    /** One yes, given once: the right, the comparison, and then the engine. */
    async function act(view, press, typed, yes) {
        const found = open(view, press);
        if (!found)
            return null;
        const { button, engine, thing } = found;
        const { inParts } = button.entry.button;
        const carry = inParts ? carried(yes.carry) : null;
        const before = carry ? engine.soFar?.(carry) : undefined;
        if (!(await mayPress(view, button, thing, taken(button, typed))))
            return refused(button, { reason: 'notAllowed' }, before);
        const stopped = (why) => refused(button, settled(why), before);
        const { seen, answers, problem, act: actNow, } = await reading(view, found, press, { answers: typed, search: {} }, false, yes.proof);
        if (seen?.kind === 'refused')
            return stopped(seen);
        if (seen?.kind === 'nothing')
            return {
                ...seen,
                button: shown(button),
                ...(before?.length && { before }),
            };
        if (!seen || seen.kind === 'ask' || seen.kind === 'opens')
            return stopped({
                reason: 'changed',
                ...(problem && { sentence: problem }),
            });
        if (!(await mayPress(view, button, thing, answers)))
            return refused(button, { reason: 'notAllowed' }, before);
        // There is no yes to it here, however it was sent.
        if (seen.kind === 'onward')
            return { ...seen, button: shown(button), act: actNow(answers) };
        const sameAs = (agreed) => digestOf(view, button, press, answers, agreed) === yes.digest;
        if (!sameAs(seen.agreed))
            return stopped({ reason: 'changed' });
        const done = await seen
            .run({
            requestKey: yes.requestKey,
            proof: yes.proof,
            stillAgreed: sameAs,
            carry,
        })
            .catch((error) => {
            // The yes ran out while the page stood open: nothing was started.
            const code = String(error?.code);
            if (YES_RAN_OUT.has(code))
                return { kind: 'refused', reason: 'changed' };
            // A right that went away after the comparison: its write was refused.
            if (code === 'SEMANTIC_OPERATION_POLICY_DENIED')
                return { kind: 'refused', reason: 'notAllowed' };
            throw error;
        });
        if (done.kind === 'refused')
            return stopped(done);
        const { carry: next, ...result } = done;
        return {
            ...result,
            button: shown(button),
            goesOn: next ? JSON.stringify(next) : null,
            ...(next && { act: plainAct(button.revision) }),
            digest: yes.digest,
        };
    }
}
