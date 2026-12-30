import { RECORD_FACT_ANSWERS, } from './record-facts.js';
export { bookingsOfRecord, } from './record-facts.js';
/** What this record does not meet now: each in words, and as a value. */
export async function unmetFacts(client, storage, given, conditions, names) {
    const facts = [];
    for (const condition of conditions) {
        const fact = await RECORD_FACT_ANSWERS[condition.kind]({
            client,
            storage,
            given,
            condition: condition,
            names,
        });
        if (fact)
            facts.push(fact);
    }
    return facts;
}
/** The same in words only: what a refusal and a warning say. */
export const unmetConditions = async (...of) => (await unmetFacts(...of)).map(({ sentence }) => sentence);
