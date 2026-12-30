const readers = new Map();
const HALVES = [
    'figure',
    'shownFigure',
    'mayFigure',
    'source',
    'prepare',
    'count',
    'shown',
    'record',
];
/** One registration for each provider and half; the halves may be registered
 * apart, and none can take the place of another. */
export function registerEngineSourceReader(reader) {
    const prior = readers.get(reader.provider);
    if (prior === reader)
        return;
    const halves = (one) => HALVES.filter((half) => one[half]);
    if (prior &&
        (halves(reader).length === 0 ||
            halves(prior).length === 0 ||
            halves(reader).some((half) => prior[half])))
        throw new Error(`Engine source reader ${reader.provider} is registered twice`);
    readers.set(reader.provider, prior ? { ...prior, ...reader } : reader);
}
/** The reader of a declared provider: without one nothing can be told. */
export function engineSourceReader(provider) {
    const reader = readers.get(provider);
    if (!reader)
        throw new Error(`Engine source provider ${provider} has no reader`);
    return reader;
}
/** Whether an engine registered an answer of its own about one record; any other
 * source is read like a list, narrowed to the record. */
export const tellsOfOneRecord = (sourceId) => [...readers.values()].some(({ record, recordSources }) => record && recordSources?.includes(sourceId));
/**
 * What every engine that is wanted knows of one record. Nothing here knows an
 * engine: a source ID leads to whoever registered it. One that cannot be read
 * says so for each of its sources that somebody looks at.
 */
export async function answersOfRecord(at, wanted) {
    const wants = (...sources) => sources.some((source) => wanted.has(source));
    const answers = await Promise.all([...readers.values()].map(async ({ record, recordSources = [] }) => {
        if (!record || !wants(...recordSources))
            return [];
        const found = await record(at, wants).catch(() => recordSources.map((source) => ({
            source,
            state: 'unread',
            columns: [],
            rows: [],
            say: [],
        })));
        return found.filter(({ source }) => wanted.has(source));
    }));
    return answers.flat();
}
