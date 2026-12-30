import { isRecord } from './catalog.js';
import { goesRound, RUN_LIMITS } from './run-state.js';
import { MANY_AT_ONCE_PROMPT, OPERATIONS_AGENT_SYSTEM_PROMPT, operationsAgentTools, } from './tools.js';
import { askModel, fitConversation, withoutReasoning, } from './turn.js';
/**
 * The business map and the turn's context for one acting person, read
 * through their session (so filtered by their eligibility now).
 */
export async function agentPreamble(session, screen) {
    const [businessMap, turnContext] = await Promise.all([
        session.businessMap(),
        session.turnContext(screen),
    ]);
    return { businessMap, turnContext, manyAtOnce: session.manyAtOnce };
}
/** The system prompt the model is given, with the map when there is one. */
export function systemPrompt(preamble) {
    const how = preamble?.manyAtOnce
        ? `${OPERATIONS_AGENT_SYSTEM_PROMPT}\n\n${MANY_AT_ONCE_PROMPT}`
        : OPERATIONS_AGENT_SYSTEM_PROMPT;
    return preamble?.businessMap
        ? `${how}\n\n# Business map (what you may read and do; ! = the person must confirm)\n${BUSINESS_MAP_LEGEND}\n${preamble.businessMap}`
        : how;
}
const BUSINESS_MAP_LEGEND = 'Each "## name" is a record type with its states. "read:" lists queries as id[type] (by = what resolve matches on; views = preset list views by id). Each "- id: does" is an operation; values/patch list writable fields (* required, (a|b) options, :kind otherwise text). A field, option, relation or view is written here without its record type\'s prefix; use it as written or as its full id. "screen" lines are the steps a screen button runs, with where each input comes from.';
export async function runOperationsAgent(options) {
    const system = [
        systemPrompt(options.preamble),
        ...(options.executeAfterApproval
            ? [
                "After the person's yes the host immediately executes and verifies that plan. Its tool result contains execution and verification. Do not execute it again. Report the verified change in one line, or explain what stopped. If more of the person's request remains, continue from the observed result.",
            ]
            : []),
    ].join('\n');
    // A replayed reasoning block is bound to the exact system prompt and
    // history it was produced after (AI-RELY-1 task 0: the provider then
    // serves it stale, or rejects the request where the check is enforced).
    // A rebuilt prompt (a release or permission change) replays the history
    // without its reasoning.
    const history = options.history ?? [];
    const conversation = [
        ...(options.historySystem === system ? history : withoutReasoning(history)),
        {
            role: 'user',
            text: options.preamble?.turnContext
                ? `${options.request}\n\n${options.preamble.turnContext}`
                : options.request,
        },
    ];
    // The person's own words: currencies they name are theirs to use.
    if (typeof options.session.noteRequest === 'function')
        options.session.noteRequest(options.request);
    // What the host can do decides what the model is told that it can do.
    const tools = options.session.tools ?? operationsAgentTools(options.preamble?.manyAtOnce);
    // Remove complete old exchanges if their replay would crowd out this request.
    conversation.splice(0, conversation.length, ...fitConversation(conversation, system, options.meter, tools));
    const historyLength = conversation.length - 1;
    const started = performance.now();
    const usage = {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
    };
    const startUsd = options.meter.usd;
    let toolCalls = 0;
    let turns = 0;
    const finish = (stop, answer, error) => {
        return {
            answer,
            stop,
            turns,
            toolCalls,
            usage: { ...usage },
            usd: options.meter.usd - startUsd,
            conversation,
            system,
            seconds: (performance.now() - started) / 1000,
            ...(error ? { error } : {}),
        };
    };
    const invoke = async (name, input) => {
        toolCalls += 1;
        options.onEvent?.({ kind: 'tool', name, input });
        const outcome = await options.session.call(name, input, options.signal ? { signal: options.signal } : {});
        options.onEvent?.({ kind: 'result', name, ...outcome });
        return outcome;
    };
    const maximumTurns = options.maximumTurns ?? Infinity;
    /** The last calls with what came back, and how many brought nothing new. */
    const seen = [];
    let same = 0;
    while (turns < maximumTurns) {
        if (options.signal?.aborted)
            return finish('stopped', 'Stopped by the person.');
        if (options.meter.exhausted())
            return finish('spend-cap', 'Stopped: the run reached its spend cap.');
        turns += 1;
        const step = await askModel({
            model: options.model,
            meter: options.meter,
            system,
            tools,
            conversation,
            ...(options.signal ? { signal: options.signal } : {}),
            ...(options.onEvent ? { onEvent: options.onEvent } : {}),
        });
        if (step.usage) {
            usage.inputTokens += step.usage.inputTokens;
            usage.outputTokens += step.usage.outputTokens;
            usage.cacheReadTokens += step.usage.cacheReadTokens;
            usage.cacheWriteTokens += step.usage.cacheWriteTokens;
        }
        if (step.next === 'no-room') {
            if (turns === 1)
                conversation.splice(historyLength);
            return finish('spend-cap', step.answer);
        }
        if (step.entry)
            conversation.push(step.entry);
        if (step.next !== 'tools')
            return finish(step.next, step.answer, step.error);
        const results = [];
        let customization = false;
        for (const call of step.entry.toolCalls) {
            if (options.signal?.aborted) {
                // Every tool_use needs its result before the next model call.
                results.push({
                    id: call.id,
                    content: JSON.stringify({ error: 'stopped by the person' }),
                    isError: true,
                });
                continue;
            }
            const approvalIndex = options.executeAfterApproval && call.name === 'erp_plan'
                ? options.session.approvals.length
                : undefined;
            const outcome = await invoke(call.name, call.input);
            if (step.entry.toolCalls.length === 1 &&
                call.name === 'erp_plan' &&
                !outcome.isError &&
                isRecord(outcome.content) &&
                outcome.content.outcome === 'customization-request')
                customization = true;
            // Only the approval produced by this call may start a host execution.
            // The raw erp_plan remains non-mutating; risk-class approvals retain Undo.
            const grant = approvalIndex === undefined
                ? undefined
                : options.session.approvals[approvalIndex];
            let content = outcome.content;
            if (grant?.approved &&
                grant.by === 'person' &&
                !options.signal?.aborted) {
                const execution = await invoke('erp_execute', {
                    planId: grant.planId,
                    executionIdempotencyKey: grant.planId,
                });
                // Even on Stop or a partial failure, verify the writes that did commit.
                const verification = await invoke('erp_verify', {
                    operationSessionId: grant.planId,
                });
                content = {
                    planId: grant.planId,
                    approval: 'approved by the person',
                    execution: execution.content,
                    verification: verification.content,
                };
            }
            const answer = JSON.stringify(content);
            const one = `${call.name}\n${JSON.stringify(call.input ?? null)}\n${answer}`;
            same = seen.includes(one) ? same + 1 : 0;
            seen.push(one);
            if (seen.length > 40)
                seen.shift();
            results.push({
                id: call.id,
                content: same < RUN_LIMITS.same
                    ? answer
                    : JSON.stringify({ answer: content, host: goesRound(same) }),
                isError: outcome.isError,
            });
        }
        conversation.push({ role: 'tool', results });
        if (customization && !options.signal?.aborted)
            return {
                ...finish('answered', 'Customization requested.'),
                handoff: { change: options.request },
            };
        if (options.signal?.aborted)
            return finish('stopped', 'Stopped by the person.');
        if (same >= RUN_LIMITS.circle)
            return finish('going-round', 'I do not get further: the same answer comes back each time. Tell me how to go on, or what I am missing.');
    }
    return finish('turn-limit', 'Stopped: the run reached its turn limit.');
}
