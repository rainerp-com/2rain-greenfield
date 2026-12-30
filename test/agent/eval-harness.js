"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.callName = callName;
/**
 * The on-demand eval: the ten pre-registered tasks with a real model.
 *
 *   NORTH_STAR_AGENT_KEY_FILE=/path/.env corepack pnpm agent:eval -- \
 *     --price-input 4 --price-output 20 --price-cache-read 0.4 \
 *     --price-cache-write 5 --price-source <url> --price-date 2026-11-17
 *
 * Prices are USD per million tokens and must be read from the provider's
 * current price list at run time: the harness refuses to run without them,
 * because cost per completed task is only as true as its prices. One attempt
 * per task, each on a fresh, uniquely named database; the harness grants
 * confirmation and records that it did; pass or fail is the task's end-state
 * check, never the model's word. The run aborts before any model call once
 * total spend reaches the cap (USD 20 unless --cap says otherwise).
 *
 * Writes `docs/execution/evidence/<run timestamp>-agent-eval.md` (created
 * exclusively: a rerun, even of one task, never overwrites an earlier result)
 * and, per task, an append-only JSONL run record (one line per model call or
 * tool call, appended in call order).
 */
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const node_util_1 = require("node:util");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const agent_world_js_1 = require("./agent-world.js");
const generated_modules_js_1 = require("./generated-modules.js");
const proof_metrics_js_1 = require("./proof-metrics.js");
const arrange_js_1 = require("./arrange.js");
const dev_tasks_js_1 = require("./dev-tasks.js");
async function main() {
    const { values: args } = (0, node_util_1.parseArgs)({
        // `pnpm agent:eval -- --flag` may pass the separator through.
        args: process.argv.slice(2).filter((arg) => arg !== '--'),
        options: {
            model: { type: 'string', default: index_js_1.DEFAULT_ANTHROPIC_MODEL },
            effort: { type: 'string', default: 'high' },
            routed: { type: 'boolean', default: false },
            'price-input': { type: 'string' },
            'price-output': { type: 'string' },
            'price-cache-read': { type: 'string' },
            'price-cache-write': { type: 'string' },
            'price-source': { type: 'string' },
            'price-date': { type: 'string' },
            cap: { type: 'string', default: '20' },
            // `ten`: the pre-registered ten, one attempt each; `dev`: the AGENT-3
            // development set, three attempts per write task.
            set: { type: 'string', default: 'ten' },
            'proof-seed': { type: 'string' },
            tasks: { type: 'string' },
            attempts: { type: 'string' },
            out: { type: 'string', default: 'docs/execution/evidence' },
            // `off` runs without the business map (the pre-AGENT-3 start).
            preamble: { type: 'string', default: 'on' },
        },
    });
    const price = (name) => {
        const value = Number(args[name]);
        if (!Number.isFinite(value) || value < 0)
            throw new Error(`--${name} is required: USD per million tokens from the provider's current price list`);
        return value;
    };
    const prices = {
        input: price('price-input'),
        output: price('price-output'),
        cacheRead: price('price-cache-read'),
        cacheWrite: price('price-cache-write'),
    };
    if (!args['price-source'] || !args['price-date'])
        throw new Error('--price-source and --price-date are required');
    const cap = Number(args.cap);
    const dev = args.set === 'dev';
    if (!['ten', 'dev', 'proof'].includes(String(args.set)))
        throw new Error('unknown eval set');
    if (args.set === 'proof' && !args['proof-seed'])
        throw new Error('proof requires the frozen --proof-seed');
    const proof = args.set === 'proof'
        ? (0, generated_modules_js_1.generatedProof)(String(args['proof-seed']))
        : undefined;
    const routed = args.routed || proof !== undefined;
    const available = proof?.tasks ?? dev_tasks_js_1.DEV_TASKS;
    const selected = new Set((args.tasks ??
        (dev || proof ? available : available.slice(0, 10))
            .map((task) => task.id)
            .join(','))
        .split(',')
        .map(Number));
    const repeat = args.attempts === undefined ? undefined : Number(args.attempts);
    if (repeat !== undefined &&
        (!Number.isSafeInteger(repeat) || repeat < 1 || repeat > 3))
        throw new Error('--attempts must be 1, 2, or 3');
    if (!Number.isFinite(cap) || cap <= 0)
        throw new Error('--cap must be positive and finite');
    if (!selected.size ||
        [...selected].some((id) => !available.some((task) => task.id === id)))
        throw new Error('unknown eval task');
    if (proof &&
        ((repeat !== undefined && repeat < 3) || selected.size !== available.length))
        throw new Error('module parity requires all matched tasks and three attempts each');
    const attempts = (task) => repeat ?? (proof ? 3 : dev ? (0, dev_tasks_js_1.attemptsFor)(task) : 1);
    const date = new Date().toISOString().slice(0, 10);
    const stamp = new Date().toISOString().replaceAll(/[:.]/gu, '-');
    const outDirectory = (0, node_path_1.resolve)(String(args.out));
    const runDirectory = (0, node_path_1.join)(outDirectory, `${date}-agent-eval-runs-${stamp}`);
    await (0, promises_1.mkdir)(runDirectory, { recursive: true });
    const key = await (0, index_js_1.loadModelKey)('anthropic');
    const fixedModel = (0, index_js_1.anthropicModel)({
        key,
        modelId: String(args.model),
        effort: args.effort,
    });
    const meter = new index_js_1.SpendMeter(prices, cap);
    const rows = [];
    const log = (line) => process.stdout.write(`${line}\n`);
    await (0, agent_world_js_1.withAgentWorlds)('agent-eval', async (worlds) => {
        const tasks = available.filter((t) => selected.has(t.id));
        const schedule = tasks.flatMap((task, order) => Array.from({ length: attempts(task) }, (_, index) => ({
            task,
            order,
            attempt: index + 1,
        })));
        // Only the parity proof interleaves cohorts and reverses the second round.
        // The development set retains its task order when the spend cap interrupts it.
        if (proof)
            schedule.sort((a, b) => a.attempt - b.attempt ||
                (a.attempt % 2 ? a.order - b.order : b.order - a.order));
        for (const { task, attempt } of schedule) {
            const record = (0, node_path_1.join)(runDirectory, `task-${String(task.id).padStart(2, '0')}${attempts(task) > 1 ? `-a${String(attempt)}` : ''}.jsonl`);
            // Appends are queued so lines land in call order; `at` is read when the
            // event happens, not when its write runs.
            let queue = Promise.resolve();
            let started = 0;
            const granted = new Map();
            const confirmed = new Set();
            const verifiedSeconds = [];
            let cardSeconds = null;
            const append = (entry) => {
                const line = `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`;
                queue = queue.then(() => (0, promises_1.appendFile)(record, line));
                return queue;
            };
            if (meter.exhausted()) {
                rows.push({
                    task: task.id,
                    attempt,
                    kind: task.kind,
                    title: task.title,
                    pass: false,
                    reason: 'not run: spend cap reached',
                    stop: 'not-run',
                    toolCalls: 0,
                    approvals: 0,
                    tokensIn: 0,
                    cacheRead: 0,
                    cacheWrite: 0,
                    tokensOut: 0,
                    usd: 0,
                    seconds: 0,
                    calls: {},
                    answer: '',
                    record,
                });
                continue;
            }
            log(`task ${String(task.id)}${attempts(task) > 1 ? ` attempt ${String(attempt)}` : ''}: ${task.title}`);
            const world = await worlds.fresh(`eval-${String(task.id)}-${String(attempt)}`);
            const initialSpend = meter.usd;
            const calls = {};
            try {
                const proofTask = proof?.tasks.find((t) => t.id === task.id);
                const context = await task.arrange(world);
                const before = await (0, arrange_js_1.snapshot)(world);
                const request = task.request(context);
                const route = routed ? (0, index_js_1.assistantRoute)(request) : undefined;
                const model = route ? (0, index_js_1.anthropicModel)({ key, ...route }) : fixedModel;
                const runMeter = route?.modelId === index_js_1.SONNET_MODEL && route
                    ? meter.atPrices(index_js_1.SONNET_PRICES)
                    : meter;
                await append({
                    kind: 'task',
                    task: task.id,
                    request,
                    attempt,
                    ...(proofTask
                        ? {
                            group: proofTask.group,
                            shape: proofTask.shape,
                            seed: args['proof-seed'],
                        }
                        : {}),
                    actor: task.actor ?? 'buyer',
                    database: world.databaseName,
                    model: model.modelId,
                    effort: route?.effort ?? args.effort,
                });
                const session = new index_js_1.OperationsAgentSession({
                    immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                    // The panel's act-then-undo (a host option since the end review X6).
                    autoApproveReversible: true,
                    runtime: world.runtime,
                    personHeaders: {
                        cookie: `northstar-demo-actor=${task.actor ?? 'buyer'}`,
                    },
                    companyId: agent_world_js_1.COMPANY,
                    businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                    approve: async (plan) => {
                        cardSeconds ??= (performance.now() - started) / 1000;
                        await append({
                            kind: 'approval',
                            granted: true,
                            by: 'harness',
                            planId: plan.planId,
                            steps: plan.steps.map((step) => step.operationId),
                        });
                        granted.set(plan.planId, performance.now());
                        return true;
                    },
                });
                started = performance.now();
                const run = await (0, index_js_1.runOperationsAgent)({
                    model,
                    executeAfterApproval: true,
                    session,
                    request,
                    meter: runMeter,
                    ...(args.preamble === 'off'
                        ? {}
                        : {
                            preamble: await (0, index_js_1.agentPreamble)(session, 'screen' in task && typeof task.screen === 'function'
                                ? task.screen(context)
                                : null),
                        }),
                    onEvent: (event) => {
                        if (event.kind === 'model')
                            void append({
                                kind: 'model',
                                messages: event.messages,
                                stop: event.stop,
                                tokensIn: event.usage.inputTokens,
                                cacheRead: event.usage.cacheReadTokens,
                                cacheWrite: event.usage.cacheWriteTokens,
                                tokensOut: event.usage.outputTokens,
                                usd: event.usd,
                            });
                        if (event.kind === 'tool') {
                            const name = callName(event.name, event.input);
                            calls[name] = (calls[name] ?? 0) + 1;
                        }
                        if (event.kind === 'tool')
                            void append({
                                kind: 'tool',
                                tool: event.name,
                                arguments: loggedArguments(event.input),
                            });
                        if (event.kind === 'result' &&
                            event.name === 'erp_verify' &&
                            !event.isError) {
                            const report = event.content;
                            const id = report?.operationSessionId;
                            if (id &&
                                report.verified &&
                                granted.has(id) &&
                                !confirmed.has(id)) {
                                confirmed.add(id);
                                verifiedSeconds.push((performance.now() - granted.get(id)) / 1000);
                            }
                        }
                        if (event.kind === 'result')
                            void append({
                                kind: 'tool-result',
                                tool: event.name,
                                status: event.isError ? 'refused' : 'ok',
                                result: event.content,
                            });
                    },
                });
                const elapsedSeconds = (performance.now() - started) / 1000;
                const timing = {
                    cardSeconds,
                    verifiedSeconds,
                    elapsedSeconds,
                    modelCalls: run.turns,
                    ...(proofTask ? { group: proofTask.group } : {}),
                };
                await append({
                    kind: 'timing',
                    ...timing,
                    toolCalls: run.toolCalls,
                    usd: run.usd,
                });
                await queue;
                let verdict = await task.check(world, context, before, run);
                if (proofTask) {
                    const steps = session
                        .executedPlans()
                        .flatMap((plan) => plan.results);
                    if (run.stop !== 'answered' ||
                        granted.size !== 1 ||
                        confirmed.size !== 1 ||
                        steps.length !== 1 ||
                        steps[0]?.outcome !== 'succeeded' ||
                        steps[0]?.operationId !== proofTask.expectedOperation) {
                        verdict = {
                            pass: false,
                            reason: `${verdict.reason}; expected exactly one approved and verified ${proofTask.expectedOperation}`,
                        };
                    }
                }
                await append({
                    kind: 'verdict',
                    pass: verdict.pass,
                    reason: verdict.reason,
                    stop: run.stop,
                    answer: run.answer,
                    ...(run.error ? { error: run.error } : {}),
                });
                rows.push({
                    task: task.id,
                    attempt,
                    kind: task.kind,
                    title: task.title,
                    pass: verdict.pass,
                    reason: verdict.reason,
                    stop: run.stop,
                    toolCalls: run.toolCalls,
                    approvals: session.approvals.length,
                    tokensIn: run.usage.inputTokens,
                    cacheRead: run.usage.cacheReadTokens,
                    cacheWrite: run.usage.cacheWriteTokens,
                    tokensOut: run.usage.outputTokens,
                    usd: run.usd,
                    seconds: run.seconds,
                    timing,
                    calls,
                    answer: run.answer,
                    record,
                });
                log(`  ${verdict.pass ? 'PASS' : 'FAIL'} ${verdict.reason} · ${String(run.toolCalls)} tool calls (${String(discoveryCalls(calls))} discovery) · ${run.seconds.toFixed(1)} s · $${run.usd.toFixed(4)} (total $${meter.usd.toFixed(4)})`);
            }
            catch (error) {
                const message = error instanceof Error
                    ? `${error.name}: ${error.message}`
                    : String(error);
                const usd = meter.usd - initialSpend;
                await append({ kind: 'harness-error', error: message, usd });
                rows.push({
                    task: task.id,
                    attempt,
                    kind: task.kind,
                    title: task.title,
                    pass: false,
                    reason: `harness error: ${message}`,
                    stop: 'harness-error',
                    toolCalls: Object.values(calls).reduce((sum, n) => sum + n, 0),
                    approvals: granted.size,
                    tokensIn: 0,
                    cacheRead: 0,
                    cacheWrite: 0,
                    tokensOut: 0,
                    usd,
                    seconds: 0,
                    calls,
                    answer: '',
                    record,
                });
                log(`  HARNESS ERROR ${message}`);
            }
            finally {
                await world.close();
            }
        }
    }, proof ? (world) => (0, generated_modules_js_1.installProof)(world, proof.changes) : undefined);
    const passed = rows.filter((row) => row.pass).length;
    const byTask = new Map();
    for (const row of rows)
        byTask.set(row.task, [...(byTask.get(row.task) ?? []), row]);
    const everyTime = [...byTask.values()].filter((runs) => runs.every((row) => row.pass)).length;
    const atLeastOnce = [...byTask.values()].filter((runs) => runs.some((row) => row.pass)).length;
    const maxAttempts = Math.max(...rows.map((row) => row.attempt));
    const perAttempt = Array.from({ length: maxAttempts }, (_, index) => {
        const runs = rows.filter((row) => row.attempt === index + 1);
        return `attempt ${String(index + 1)}: ${String(runs.filter((row) => row.pass).length)}/${String(runs.length)}`;
    });
    const total = meter.usd;
    const relative = (path) => path.slice(outDirectory.length + 1);
    const cell = (text) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');
    const ran = rows.filter((row) => row.stop !== 'not-run');
    const report = [
        `# Agent eval — ${date}`,
        '',
        `Model \`${routed ? 'deployed routing (per attempt in JSONL)' : fixedModel.modelId}\` (default effort ${String(args.effort)}), acting as each task’s declared demo actor on channel AGENT, business map ${args.preamble === 'off' ? 'off' : 'on'}, task set ${String(args.set)}. The JSONL records the model, effort and attempt for each task. Each attempt on a fresh database; the harness granted every confirmation it was asked for and recorded it. Seconds are the agent run on a monotonic clock (arrangement excluded).`,
        `Prices (USD per million tokens) from ${String(args['price-source'])}, read ${String(args['price-date'])}: input ${String(prices.input)}, output ${String(prices.output)}, cache read ${String(prices.cacheRead)}, cache write ${String(prices.cacheWrite)}.${routed ? ` Routed Sonnet prices (input/output/cache read/cache write): ${Object.values(index_js_1.SONNET_PRICES).join('/')}.` : ''} Spend cap USD ${String(cap)}.`,
        '',
        '| task | kind | attempt | result | stop | tool calls | approvals | tokens in (uncached / cache read / cache write) | tokens out | USD | reason |',
        '|---|---|---|---|---|---|---|---|---|---|---|',
        ...rows.map((row) => `| ${String(row.task)}. ${row.title} | ${row.kind} | ${String(row.attempt)} | ${row.pass ? 'pass' : 'fail'} | ${row.stop} | ${String(row.toolCalls)} | ${String(row.approvals)} | ${String(row.tokensIn)} / ${String(row.cacheRead)} / ${String(row.cacheWrite)} | ${String(row.tokensOut)} | ${row.usd.toFixed(4)} | ${cell(row.reason)} |`),
        '',
        `**Success rate:** ${String(passed)} of ${String(rows.length)} runs.${maxAttempts > 1 ? ` **Tasks passing every time:** ${String(everyTime)} of ${String(byTask.size)}; **at least once:** ${String(atLeastOnce)} of ${String(byTask.size)}. **By attempt:** ${perAttempt.join(', ')}.` : ''}`,
        `**Median discovery calls per task** (every erp_discover call): ${String((0, proof_metrics_js_1.median)(ran.map((row) => discoveryCalls(row.calls))))}. **Median seconds per task:** ${(0, proof_metrics_js_1.median)(ran.map((row) => row.seconds)).toFixed(1)}. **Median tool calls per task:** ${String((0, proof_metrics_js_1.median)(ran.map((row) => row.toolCalls)))}.`,
        `**Total spend:** USD ${total.toFixed(4)}.`,
        `**Cost per completed task:** ${passed > 0 ? `USD ${(total / passed).toFixed(4)}` : 'undefined (no task passed)'}.`,
        '',
        '## Tool calls by tool and mode',
        '',
        '| task | attempt | seconds | calls by tool and mode |',
        '|---|---|---|---|',
        ...rows.map((row) => `| ${String(row.task)} | ${String(row.attempt)} | ${row.seconds.toFixed(1)} | ${Object.entries(row.calls)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, count]) => `${name} ${String(count)}`)
            .join(', ')} |`),
        '',
        '## Monotonic timing',
        '',
        '| task | attempt | elapsed s | first card s | yes to verified s (each card) | model calls |',
        '|---|---|---|---|---|---|',
        ...rows.flatMap((row) => row.timing
            ? [
                `| ${row.task} | ${row.attempt} | ${row.timing.elapsedSeconds.toFixed(3)} | ${row.timing.cardSeconds?.toFixed(3) ?? '—'} | ${row.timing.verifiedSeconds.map((v) => v.toFixed(3)).join(', ') || '—'} | ${row.timing.modelCalls} |`,
            ]
            : []),
        '',
        '## Final answers',
        '',
        ...rows.map((row) => `- **${String(row.task)}${row.attempt > 1 ? ` (attempt ${String(row.attempt)})` : ''}.** ${cell(row.answer || '(none)')} — run record \`${relative(row.record)}\``),
        '',
    ].join('\n');
    if (proof) {
        const parity = (0, proof_metrics_js_1.measureParity)(proof.tasks, rows);
        await (0, promises_1.writeFile)((0, node_path_1.join)(outDirectory, `${stamp}-parity.json`), JSON.stringify({ seed: args['proof-seed'], ...parity }, null, 2) + '\n', { flag: 'wx' });
        if (!parity.pass) {
            log('Generated-module parity gate failed.');
            process.exitCode = 1;
        }
    }
    const reportPath = (0, node_path_1.join)(outDirectory, `${stamp}-agent-eval.md`);
    await (0, promises_1.writeFile)(reportPath, report, { flag: 'wx' });
    log(`\n${String(passed)}/${String(rows.length)} passed · USD ${total.toFixed(4)} · ${reportPath}`);
}
main().catch((error) => {
    process.stderr.write(`AGENT_EVAL_FAILED ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}\n`);
    process.exitCode = 1;
});
/**
 * Tool arguments as the run record keeps them. The model's own
 * `executionIdempotencyKey` is a label, not a credential, but a secret
 * scanner reads any `...Key` with an opaque value as one; the record keeps
 * that a key was given, not its text.
 */
function loggedArguments(input) {
    if (typeof input !== 'object' || input === null || Array.isArray(input))
        return input;
    return Object.fromEntries(Object.entries(input).map(([name, value]) => /key$/iu.test(name) ? [name, '[given]'] : [name, value]));
}
/** `erp_discover:search`, `erp_query`, ...: a call named by tool and mode. */
function callName(tool, input) {
    const mode = tool === 'erp_discover' &&
        typeof input === 'object' &&
        input !== null &&
        typeof input.mode === 'string'
        ? input.mode
        : null;
    return mode ? `${tool}:${mode}` : tool;
}
function discoveryCalls(calls) {
    return Object.entries(calls)
        .filter(([name]) => name.startsWith('erp_discover'))
        .reduce((sum, [, count]) => sum + count, 0);
}
