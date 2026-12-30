import { budgetRowsTaken } from './company-budget.js';
const ENGINES = [
    budgetRowsTaken,
];
/** Read once for a design, by the type. What two engines say of one type holds
 * together: figures if either reads them so, the page of the first that has one. */
export const rowsTakenOf = (def, engines = ENGINES) => {
    const taken = new Map();
    for (const one of engines.flatMap((says) => says(def))) {
        const first = taken.get(one.entityId);
        const starts = [first?.starts, one.starts].flatMap((of) => of ?? []);
        taken.set(one.entityId, {
            ...first,
            ...one,
            ...(starts.length && {
                starts: () => starts.reduce((page, of) => page ?? of(), null),
            }),
        });
    }
    return taken;
};
