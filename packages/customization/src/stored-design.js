import { canonicalAuthoredProjection, parseNormalizedApplicationPackageJson, } from '@north-star/canonical-model';
/**
 * WRITTEN-AT-APPLY-1: the authored form of a stored, live design, which the
 * next change is applied to. Nothing recorded is applied again to get it.
 *
 * Normalizing it gives the stored design back. It differs from the plain
 * projection in three ways, so that a change reads what it read when the whole
 * chain was applied anew:
 * - the field a lifecycle keeps its stage in is left out. It is made from the
 *   lifecycle each time; carried along, it would be taken for a field a person
 *   made, and it would contradict a lifecycle that gets one more stage;
 * - a stored design is sorted by ID. The fields of a record type stand in
 *   the order they were made in again (their own `orderKey`): the first one
 *   names the record, and a change that writes them on a new page or list
 *   takes them in this order;
 * - a stored design leaves out what goes without saying. Applying a change
 *   writes it out ("optional", "not required"), and a later change may look for
 *   the word: it stands there again.
 */
export function authoredOfStored(normalizedDefinitionBytes) {
    const authored = canonicalAuthoredProjection(parseNormalizedApplicationPackageJson(normalizedDefinitionBytes));
    const made = new Set(authored.stateMachines.map((machine) => String(machine.machineId).replace(':', ':derived_state_field.')));
    authored.fields = authored.fields
        .filter((field) => !made.has(String(field.fieldId)))
        .sort((left, right) => Number(left.orderKey) - Number(right.orderKey))
        .map((field) => ({ presence: 'optional', searchable: false, ...field }));
    authored.relations = authored.relations.map((relation) => ({
        required: false,
        ...relation,
    }));
    authored.stateMachines = authored.stateMachines.map((machine) => ({
        ...machine,
        states: machine.states.map((state) => ({
            terminal: false,
            ...state,
        })),
    }));
    return authored;
}
/**
 * A platform upgrade also makes the OLD designs with today's code, to find
 * what no longer fits. Where a later change needs our older words there (it
 * had to equal them), the replay stops at that change; it is then given the
 * very design it was drafted on and asked again. Old words of ours never stop
 * an upgrade; a change that still does not fit is reported as before.
 */
export async function replayOnStoredParents(origins, replay, draftedOn) {
    let given = origins;
    for (;;) {
        const result = await replay(given);
        const { replayDiagnostics } = result;
        const stopped = replayDiagnostics?.findings.find(({ code }) => code === 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE')?.patchIndex;
        if (stopped === undefined || !given[stopped] || given[stopped].parent)
            return result;
        given = given.with(stopped, {
            ...given[stopped],
            parent: await draftedOn(stopped),
        });
    }
}
