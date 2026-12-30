export const OPENAI_BASE_URL = 'https://api.openai.com/v1';
/** The request body for one turn; shared with the Batch API path. */
export function openAiResponsesBody(options, request) {
    return {
        model: options.modelId,
        instructions: request.system,
        max_output_tokens: options.maxTokens ?? 8_000,
        ...(options.effort ? { reasoning: { effort: options.effort } } : {}),
        input: toInput(request.conversation),
        tools: request.tools.map((tool) => ({
            type: 'function',
            name: tool.name,
            description: tool.description,
            parameters: tool.inputSchema,
            strict: false,
        })),
    };
}
/** One response as a turn; used for live calls and Batch API results. */
export function openAiTurn(response) {
    const output = response.output ?? [];
    const toolCalls = output
        .filter((item) => item.type === 'function_call')
        .map((item) => {
        let input;
        try {
            input = JSON.parse(item.arguments ?? '{}');
        }
        catch {
            input = { unparsedArguments: (item.arguments ?? '').slice(0, 2000) };
        }
        return { id: item.call_id ?? '', name: item.name ?? '', input };
    });
    const parts = output
        .filter((item) => item.type === 'message')
        .flatMap((item) => item.content ?? []);
    const text = parts
        .filter((part) => part.type === 'output_text')
        .map((part) => part.text ?? '')
        .join('\n')
        .trim();
    const cached = response.usage?.input_tokens_details?.cached_tokens ?? 0;
    return {
        text,
        toolCalls,
        stop: parts.some((part) => part.type === 'refusal')
            ? 'refusal'
            : response.status === 'incomplete' &&
                response.incomplete_details?.reason === 'max_output_tokens'
                ? 'limit'
                : toolCalls.length > 0
                    ? 'tools'
                    : 'end',
        usage: {
            // Anthropic's convention: input excludes cache reads.
            inputTokens: Math.max(0, (response.usage?.input_tokens ?? 0) - cached),
            outputTokens: response.usage?.output_tokens ?? 0,
            cacheReadTokens: cached,
            cacheWriteTokens: 0,
        },
        providerContent: output,
    };
}
export function openAiModel(options) {
    const base = options.baseURL ?? OPENAI_BASE_URL;
    return {
        modelId: options.modelId,
        async next(request) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 300_000);
            request.signal?.addEventListener('abort', () => controller.abort());
            try {
                let last = '';
                for (let attempt = 0; attempt < 3; attempt += 1) {
                    const response = await fetch(`${base}/responses`, {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${options.key.reveal()}`,
                            'content-type': 'application/json',
                        },
                        body: JSON.stringify(openAiResponsesBody({
                            ...options,
                            maxTokens: Math.min(options.maxTokens ?? 8_000, request.maxOutputTokens ?? Number.POSITIVE_INFINITY),
                        }, request)),
                        signal: controller.signal,
                    });
                    if (response.ok)
                        return openAiTurn((await response.json()));
                    // The body may echo request details; keep only a bounded,
                    // key-scrubbed status line.
                    last = `${String(response.status)} ${(await response.text())
                        .split(options.key.reveal())
                        .join('[model key]')
                        .slice(0, 300)}`;
                    if (![408, 409, 429, 500, 502, 503, 504].includes(response.status))
                        break;
                    await new Promise((resolve) => setTimeout(resolve, 2_000 * (attempt + 1)));
                }
                const error = new Error(last);
                error.name = 'OpenAiAPIError';
                throw error;
            }
            catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                const scrubbed = new Error(message.split(options.key.reveal()).join('[model key]'));
                scrubbed.name =
                    error instanceof Error && error.name === 'OpenAiAPIError'
                        ? 'OpenAiAPIError'
                        : 'OpenAiModelError';
                throw scrubbed;
            }
            finally {
                clearTimeout(timer);
            }
        },
    };
}
function toInput(conversation) {
    return conversation.flatMap((entry) => {
        if (entry.role === 'user')
            return [{ role: 'user', content: entry.text }];
        if (entry.role === 'assistant') {
            // The response's own items, reasoning included, go back unchanged.
            if (Array.isArray(entry.providerContent))
                return entry.providerContent;
            return [
                ...(entry.text ? [{ role: 'assistant', content: entry.text }] : []),
                ...entry.toolCalls.map((call) => ({
                    type: 'function_call',
                    call_id: call.id,
                    name: call.name,
                    arguments: JSON.stringify(call.input ?? {}),
                })),
            ];
        }
        return entry.results.map((result) => ({
            type: 'function_call_output',
            call_id: result.id,
            output: result.content,
        }));
    });
}
