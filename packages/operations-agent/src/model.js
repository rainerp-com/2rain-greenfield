export function scriptedModel(steps) {
    let index = 0;
    let calls = 0;
    return {
        modelId: 'scripted',
        next({ conversation }) {
            const step = steps[index];
            index += 1;
            if (!step)
                return Promise.resolve({
                    text: 'script exhausted',
                    toolCalls: [],
                    stop: 'end',
                    usage: zeroUsage,
                });
            const turn = step(conversation);
            const toolCalls = (turn.toolCalls ?? []).map((call) => {
                calls += 1;
                return { ...call, id: `scripted-${String(calls)}` };
            });
            return Promise.resolve({
                text: turn.text ?? '',
                toolCalls,
                stop: toolCalls.length > 0 ? 'tools' : 'end',
                usage: zeroUsage,
            });
        },
    };
}
const zeroUsage = Object.freeze({
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
});
/** The parsed content of the last tool result in a conversation. */
export function lastToolResult(conversation) {
    for (let index = conversation.length - 1; index >= 0; index -= 1) {
        const entry = conversation[index];
        if (entry.role === 'tool') {
            const last = entry.results.at(-1);
            return last ? JSON.parse(last.content) : {};
        }
    }
    return {};
}
