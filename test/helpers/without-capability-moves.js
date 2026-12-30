"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutCapabilityMoves = withoutCapabilityMoves;
/**
 * The composed application without the purchase order's declared capability
 * moves, gated writes, ordinary move arguments and delegated amendment (X30). Their reader tops the
 * operation-catalog ladder (STAGED_CHANGE_WRITER_OPERATION_READER), so a test that
 * measures a lower feature's floor on the composed application measures it
 * without them, as withoutDocumentPosting does for Books' post; the
 * declaration's own floor is proved in test/unit/x30-capability-moves.test.ts.
 * Stripping them is safe here: no approval is declared in these bases, so the
 * single state writer never needs them.
 */
function withoutCapabilityMoves(authored) {
    const source = authored;
    const movesWithArguments = new Set();
    const stateMachines = source.stateMachines?.map((machine) => ({
        ...machine,
        transitions: machine.transitions.map((transition) => {
            if (!Object.hasOwn(transition, 'argumentFields'))
                return transition;
            movesWithArguments.add(String(transition.transitionId));
            const { argumentFields: _arguments, ...rest } = transition;
            void _arguments;
            return rest;
        }),
    }));
    const operations = source.operations;
    const operationsWithArguments = new Set(operations.flatMap((operation) => {
        const effect = operation.effect;
        return effect.transition &&
            movesWithArguments.has(effect.transition.targetId)
            ? [operation.operationId]
            : [];
    }));
    const surfaces = source.surfaces?.map((surface) => {
        if (!operationsWithArguments.size)
            return surface;
        const editor = surface.documentEditor;
        const saveThen = editor?.saveThen;
        const { arguments: _arguments, ...saveThenWithoutArguments } = saveThen ?? {};
        void _arguments;
        const composition = surface.composition;
        return {
            ...surface,
            ...(saveThen &&
                operationsWithArguments.has(saveThen.operationId) && {
                documentEditor: {
                    ...editor,
                    saveThen: saveThenWithoutArguments,
                },
            }),
            ...(composition && {
                composition: {
                    ...composition,
                    actions: composition.actions.map((action) => {
                        const removed = new Set();
                        const steps = action.steps.map((step) => operationsWithArguments.has(step.operation.targetId)
                            ? {
                                ...step,
                                bindings: step.bindings.filter((binding) => {
                                    if (binding.path[0] !== 'arguments')
                                        return true;
                                    removed.add(binding.value.inputId);
                                    return false;
                                }),
                            }
                            : step);
                        return {
                            ...action,
                            inputs: action.inputs.filter(({ inputId }) => !removed.has(inputId)),
                            steps,
                        };
                    }),
                },
            }),
        };
    });
    return {
        ...source,
        ...(stateMachines && { stateMachines }),
        ...(surfaces && { surfaces }),
        operations: operations.map((operation) => {
            if (Object.hasOwn(operation, 'stagedChangeWriter')) {
                const { stagedChangeWriter: _writer, ...rest } = operation;
                void _writer;
                return rest;
            }
            const effect = operation.effect;
            if (effect.kind !== 'registeredCapabilityEffect' ||
                (!Object.hasOwn(effect, 'transitions') &&
                    !Object.hasOwn(effect, 'gatedWrites')))
                return operation;
            const { transitions: _moves, gatedWrites: _writes, ...rest } = effect;
            void _moves;
            void _writes;
            return { ...operation, effect: rest };
        }),
    };
}
