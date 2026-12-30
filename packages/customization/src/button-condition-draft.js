import { z } from 'zod';
import { DeclareDocumentGenerationSchema, } from './document-generation.js';
import { relationLabels } from './relation-labels.js';
import { factOffers, factWords, RecordFact, } from './when-then.js';
/**
 * FACTS-OF-DATES-1: when a button a person already has is there. Every button
 * that makes a record, a bill or a credit; the facts are of the record it
 * stands on, never of one a link leads to.
 */
export const ButtonWhen = z.strictObject({
    button: z.string().min(1).max(180),
    /** All must hold; none takes the condition off. */
    facts: z.array(RecordFact).max(3),
});
/** The facts of the record itself, without what only a linked one has. */
const ofItself = (offers) => ({
    ...offers,
    links: offers.links
        .filter(({ optional }) => optional)
        .map(({ id, label, optional }) => ({
        id,
        label,
        optional,
        stages: [],
        stageOnSave: false,
        yes: [],
    })),
});
export function conditionButtons(source) {
    const design = (source ?? {});
    const known = new Map();
    const labels = relationLabels(source);
    return (design.documentGenerations ?? []).flatMap((one) => {
        let facts = known.get(one.sourceEntityId);
        if (!facts)
            known.set(one.sourceEntityId, (facts = ofItself(factOffers(design, one.sourceEntityId, labels))));
        if (![facts.choices, facts.fields, facts.links, facts.yes].some((l) => l.length))
            return [];
        const type = design.entities?.find(({ entityId }) => entityId === one.sourceEntityId)?.label;
        return [
            {
                button: one.operationId,
                source: one.sourceEntityId,
                label: one.label,
                description: `${String(type ?? one.sourceEntityId)} · ${one.label}`,
                facts,
                ...(one.gateWhen && { now: one.gateWhen.message }),
            },
        ];
    });
}
/** What the approver reads when it changes. */
export const buttonConditionSentence = (type, button, offers, facts) => facts.length
    ? `“${button}” on a ${type} is there only while ${facts.map((fact) => factWords(offers, fact)).join(' and ')}. The page leaves it out otherwise, and a press by anybody else, the assistant or another action is refused.`
    : `“${button}” on a ${type} is there again whatever the record says.`;
export function draftButtonCondition(buttons, wanted) {
    const found = buttons.find((one) => one.button === wanted.button);
    if (!found)
        throw new Error('Choose a listed button.');
    return DeclareDocumentGenerationSchema.parse({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: found.label,
        source: found.source,
        target: { kind: 'condition', button: found.button, facts: wanted.facts },
    });
}
