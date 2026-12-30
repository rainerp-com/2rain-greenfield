const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
/** The rules that propose steps on one action, in the order they run. */
function proposedOn(design) {
    const found = new Map();
    for (const block of rows(design, 'logicBlocks'))
        for (const use of rows(block, 'uses')) {
            if (!use.proposes)
                continue;
            const { transitionId, position, steps } = use.proposes;
            const logicBlockId = String(block.logicBlockId);
            found.set(transitionId, [
                ...(found.get(transitionId) ?? []),
                {
                    position,
                    logicBlockId,
                    steps: steps.map(({ port, step }) => ({
                        ...step,
                        rule: { logicBlockId, port },
                    })),
                },
            ]);
        }
    return new Map([...found].map(([transitionId, rules]) => [
        transitionId,
        rules
            .sort((a, b) => a.position - b.position ||
            (a.logicBlockId < b.logicBlockId ? -1 : 1))
            .flatMap(({ steps }) => steps),
    ]));
}
/**
 * The action's own hand-overs, returns and moves in the owner's order, then
 * the rules' moves by position; then its own drafts, then the rules' drafts.
 * A field step of its own stays first.
 */
function joined(own, proposed) {
    const draft = own.findIndex((step) => step.operationKind === 'action' && !step.setField);
    const at = draft < 0 ? own.length : draft;
    const drafts = (step) => step.operationKind === 'action';
    return [
        ...own.slice(0, at),
        ...proposed.filter((step) => !drafts(step)),
        ...own.slice(at),
        ...proposed.filter(drafts),
    ];
}
/**
 * The design with each action's whole list. A design without a rule is
 * returned as it is, the same object; one that is merged already as well.
 */
export function mergedSteps(design) {
    const proposed = proposedOn(design);
    const machines = rows(design, 'stateMachines');
    if (!proposed.size ||
        machines.some((machine) => rows(machine, 'transitions').some((transition) => rows(transition, 'linkedSteps').some((step) => step.rule !== undefined))))
        return design;
    return {
        ...design,
        stateMachines: machines.map((machine) => ({
            ...machine,
            transitions: rows(machine, 'transitions').map((transition) => {
                const steps = proposed.get(String(transition.transitionId));
                return steps
                    ? {
                        ...transition,
                        linkedSteps: joined(rows(transition, 'linkedSteps'), steps),
                    }
                    : transition;
            }),
        })),
    };
}
/** Every step an action of the merged design may do, in the order they run. */
export function stepsOfMove(_design, transition) {
    return rows(transition, 'linkedSteps');
}
