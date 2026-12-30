import { z } from 'zod';
import { canShowChanges, changeHistoriesOf, } from '../../../canonical-model/src/change-history.js';
import { applyChangeHistory } from '../apply/declare-change-history.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';
/** The persisted member (and the drafter input: the model emits it as is). */
export const ChangeHistoryPatch = z.strictObject({
    kind: z.literal('declareChangeHistory'),
    entity: draftId,
    show: z.boolean(),
});
export function changeHistoryOffers(definition) {
    const shown = changeHistoriesOf(definition);
    return (definition.entities ?? [])
        .filter((entity) => canShowChanges(definition, String(entity.entityId)))
        .map((entity) => ({
        entityId: String(entity.entityId),
        label: String(entity.label),
        shown: shown.includes(String(entity.entityId)),
    }))
        .sort((left, right) => left.label.localeCompare(right.label));
}
/** What the approver reads for each type whose list comes or goes. */
export function changeHistorySentences(from, to) {
    const before = changeHistoriesOf(from);
    const after = changeHistoriesOf(to);
    const label = (def, id) => String((def.entities ?? []).find((e) => e.entityId === id)
        ?.label ?? id);
    return [
        ...after
            .filter((id) => !before.includes(id))
            .map((id) => `The page of “${label(to, id)}” lists its changes: who changed what, when, from which value to which, on the record and its lines, also changes made before today. Whoever may open the record sees the list, with the names of the people; somebody the reader shares no company with is not named, only the company they work for. A field a person may not read is left out, and the page says so; every other field is listed, also a field that was taken off the page but may still be read. It only shows; nothing can be changed there.`),
        ...before
            .filter((id) => !after.includes(id))
            .map((id) => `The page of “${label(from, id)}” no longer lists its changes. They stay stored.`),
    ];
}
/** HISTORY-1 descriptor: one schema for the form and the drafter. */
export const changeHistoryKind = defineChangeKind({
    kind: 'declareChangeHistory',
    upgrade: true,
    refusal: {
        code: 'CUSTOMIZE_CHANGE_HISTORY_INVALID',
        repairable: true,
        rules: [
            'declareChangeHistory names a listed record type; show true puts the list of changes on its page, show false takes it off. Lines have no list of their own: their changes stand on the record they belong to. It is refused when it changes nothing.',
        ],
    },
    replayEntity: (patch) => patch.entity,
    targets: { key: 'changeHistoryOffers', offers: changeHistoryOffers },
    apply: (authored, patch) => applyChangeHistory(authored, patch),
    drafter: {
        input: ChangeHistoryPatch,
        guidance: 'Use declareChangeHistory when people must see on a record who changed what, when, and from which value to which. Examples: "who changed this price", "history of this order". The page of the record type then lists the changes of the record and its lines, newest first, also those made before. A person sees only fields they may read. show false takes the list off. Publishing adds no permissions, stores nothing and changes no record.',
        examples: [
            {
                kind: 'declareChangeHistory',
                entity: 'northstar.app:entity.custom_example',
                show: true,
            },
        ],
    },
    builder: {
        // The Customize page asks for the heading without a name.
        reviewLabel: (label) => label ? `Changes on the page: “${label}”` : 'Changes on the page',
        fields: [],
        offerInput: (offer) => ({
            entity: offer.entityId,
            show: !offer.shown,
        }),
        offerLabel: (offer) => offer.shown
            ? `${offer.label}: take the list of changes off its page`
            : `${offer.label}: list its changes on its page`,
        listed: true,
    },
});
