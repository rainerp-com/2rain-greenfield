"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const booking_rule_eval_js_1 = require("./booking-rule-eval.js");
/**
 * AI-BUILD-1: the live module-building eval. LOCAL ONLY, against a fresh copy
 * of the local demo database per request; CI runs the same core with scripted
 * models (`test/postgres/build-eval-*.test.ts`).
 *
 *   NORTH_STAR_AGENT_KEY_FILE=/path/.env node --import tsx test/agent/build-eval-run.ts --cap 15
 *
 * The key is read ONLY from the file named by NORTH_STAR_AGENT_KEY_FILE
 * (`CLUADE_API_KEY`); an ambient environment key is ignored. No key value or
 * line of the file is printed, logged or written: every transcript line passes
 * through `redactSecrets`, with the key itself on the list. A missing key
 * fails naming the variable. The drafting model is the one the app uses
 * (`DEFAULT_ANTHROPIC_MODEL`, effort medium, 8000 output tokens). The run
 * stops starting requests once spend reaches the cap; requests it did not
 * start are reported as not run, never as failures.
 *
 * Writes `docs/execution/evidence/<date>-build-eval-<stamp>/`: one JSONL
 * transcript per request, `results.json` and `summary.md`.
 */
const promises_1 = require("node:fs/promises");
const node_child_process_1 = require("node:child_process");
const node_path_1 = require("node:path");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_util_1 = require("node:util");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const agent_world_js_1 = require("./agent-world.js");
const build_eval_cases_js_1 = require("./build-eval-cases.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const build_eval_js_1 = require("./build-eval.js");
async function main() {
    if (process.env.CI)
        throw new Error('the live eval never runs in CI; CI uses scripted models');
    const { values: args } = (0, node_util_1.parseArgs)({
        args: process.argv.slice(2).filter((arg) => arg !== '--'),
        options: {
            cap: { type: 'string', default: '15' },
            model: { type: 'string', default: index_js_1.DEFAULT_ANTHROPIC_MODEL },
            effort: { type: 'string', default: 'medium' },
            // The eval's cache lifetime (slice 2 cost cuts): the shared prefix must
            // survive the 4-5 minute compiles between requests. The app keeps 5m.
            'cache-ttl': { type: 'string', default: '1h' },
            // USD per million tokens, Anthropic first-party API (Opus 5.5).
            'price-input': { type: 'string', default: '4' },
            'price-output': { type: 'string', default: '20' },
            'price-cache-read': { type: 'string', default: '0.2' },
            // Default: 1.25x input for a 5-minute write, 2x for a 1-hour write.
            'price-cache-write': { type: 'string', default: '' },
            'price-source': {
                type: 'string',
                default: 'https://platform.claude.com/docs/en/about-claude/pricing',
            },
            'price-date': { type: 'string', default: '2026-11-20' },
            split: { type: 'string', default: 'all' },
            cases: { type: 'string' },
            out: { type: 'string', default: 'docs/execution/evidence' },
            // Rescore: replay the drafts recorded in an earlier run's transcripts
            // through a scripted model, so only the scorer runs again. No key.
            replay: { type: 'string' },
            // Draft first (slice 2 cost cuts): the first drafts are made back to
            // back from captured in-app prompts (`--prompts-in`, the current tool
            // swapped in) and saved (`--drafts-out`), then scored from the saved
            // file (`--drafts-in`). Repair turns need the compile result, so they
            // stay inline. Captured prompts live in scratch, never committed.
            'prompts-in': { type: 'string' },
            'drafts-out': { type: 'string' },
            'drafts-in': { type: 'string' },
            // Scoring waits for the 1-minute load to fall below this before each
            // case (0: never wait), at most an hour.
            'idle-load': { type: 'string', default: '8' },
            // Rescoring after a verifier fix: replay each saved first draft even
            // though the prompt changed since it was made; repairs go live.
            'force-first-turn': { type: 'boolean', default: false },
            // The isolated compile's bound for this run (at most the compiler's
            // 120 s cap for untrusted definitions): a loaded host must not
            // score a slow compile as a failed draft. 0 keeps the app's default.
            'sandbox-ms': { type: 'string', default: '120000' },
        },
    });
    const cap = Number(args.cap);
    if (!Number.isFinite(cap) || cap <= 0 || cap > 50)
        throw new Error('--cap must be a positive number of USD, at most 50');
    const prices = {
        input: Number(args['price-input']),
        output: Number(args['price-output']),
        cacheRead: Number(args['price-cache-read']),
        cacheWrite: args['price-cache-write']
            ? Number(args['price-cache-write'])
            : Number(args['price-input']) * (args['cache-ttl'] === '5m' ? 1.25 : 2),
    };
    if (Object.values(prices).some((p) => !Number.isFinite(p) || p < 0))
        throw new Error('prices must be non-negative numbers');
    const wanted = args.cases?.split(',').map((id) => id.trim());
    // In the order given by --cases, so a stratified subset can finish first.
    // Dated sets outside the 40 run only when named by --cases.
    const cases = [
        ...build_eval_cases_js_1.BUILD_CASES,
        ...(wanted
            ? [
                ...build_eval_cases_js_1.RECORD_TEMPLATE_CASES,
                ...build_eval_cases_js_1.DERIVED_CHAIN_CASES,
                ...build_eval_cases_js_1.DATE_MATHS_CASES,
                ...build_eval_cases_js_1.FILTERED_AGGREGATE_CASES,
                ...build_eval_cases_js_1.WORKFLOW_TRIGGER_CASES,
                ...build_eval_cases_js_1.WORKFLOW_TRANSITION_CASES,
                ...build_eval_cases_js_1.WORKFLOW_SCHEDULE_CASES,
                ...build_eval_cases_js_1.WORKFLOW_CONDITION_CASES,
            ]
            : []),
    ]
        .filter((c) => (args.split === 'all' || c.split === args.split) &&
        (!wanted || wanted.includes(c.id)))
        .sort((a, b) => (wanted ? wanted.indexOf(a.id) - wanted.indexOf(b.id) : 0));
    if (!cases.length)
        throw new Error('no cases selected');
    // `--replay A[,B]`: results come from A; a case's draft from the last of
    // the directories whose transcript recorded a model turn for it.
    const replays = args.replay?.split(',').map((dir) => (0, node_path_1.resolve)(dir));
    const replay = replays?.[0];
    // The drafter under test is a committed tree: a dirty packages/ would make
    // the results unattributable to a SHA.
    const git = (command) => (0, node_child_process_1.execFileSync)('git', command, { encoding: 'utf8' }).trim();
    const head = git(['rev-parse', 'HEAD']);
    if (!replay && git(['status', '--porcelain', '--', 'packages', 'apps']))
        throw new Error('packages/ or apps/ has uncommitted changes; commit first');
    if (replay && !wanted)
        throw new Error('--replay needs --cases');
    const earlier = replay
        ? JSON.parse(await (0, promises_1.readFile)((0, node_path_1.join)(replay, 'results.json'), 'utf8'))
        : undefined;
    // Only the file named by the variable: an ambient key does not count.
    const key = replay
        ? undefined
        : await (0, index_js_1.loadModelKey)('anthropic', {
            [index_js_1.AGENT_KEY_FILE_VARIABLE]: process.env[index_js_1.AGENT_KEY_FILE_VARIABLE],
        });
    const secrets = key ? [key.reveal()] : [];
    const model = key
        ? (0, index_js_1.anthropicModel)({
            effort: args.effort,
            key,
            maxTokens: 8_000,
            modelId: String(args.model),
            cacheTtl: args['cache-ttl'] === '5m' ? '5m' : '1h',
        })
        : undefined;
    const meter = new index_js_1.SpendMeter(prices, cap);
    const sandboxMs = Number(args['sandbox-ms']) || undefined;
    const date = new Date().toISOString().slice(0, 10);
    const stamp = new Date().toISOString().replaceAll(/[:.]/gu, '-');
    const directory = (0, node_path_1.join)((0, node_path_1.resolve)(String(args.out)), `${date}-build-eval-${replay ? 'rescore-' : ''}${stamp}`);
    if (!args['drafts-out'])
        await (0, promises_1.mkdir)(directory, { recursive: true });
    const say = (line) => process.stdout.write(`${(0, build_eval_js_1.redactSecrets)(line, secrets)}\n`);
    const results = [];
    const mismatched = [];
    const ahead = new Map();
    // The first drafts, back to back, from prompts captured on this drafter's
    // system prompt (`--prompts-in`, with the current tool swapped in), or
    // loaded from an earlier drafting pass (`--drafts-in`). Neither needs a
    // database, so a loaded host cannot lose them.
    const draftsIn = args['drafts-in'];
    if (model && draftsIn) {
        const saved = JSON.parse(await (0, promises_1.readFile)((0, node_path_1.resolve)(draftsIn), 'utf8'));
        if (saved.head !== head)
            say(`note: drafts were made at ${saved.head}; scoring at ${head} (drafter files must match)`);
        for (const [id, drafted] of Object.entries(saved.drafts))
            if (cases.some((c) => c.id === id))
                ahead.set(id, drafted);
        say(`loaded ${String(ahead.size)} first drafts from ${draftsIn}`);
    }
    else if (model && args['prompts-in']) {
        const draftMeter = new index_js_1.SpendMeter(prices, cap);
        for (const c of cases) {
            if (draftMeter.exhausted())
                break;
            let prompt;
            try {
                const loaded = JSON.parse(await (0, promises_1.readFile)((0, node_path_1.join)((0, node_path_1.resolve)(args['prompts-in']), `${c.id}.json`), 'utf8'));
                prompt = {
                    ...loaded,
                    tools: [index_js_2.DRAFTING_TOOL],
                };
            }
            catch {
                say(`${c.id}: no captured prompt`);
                continue;
            }
            const started = node_perf_hooks_1.performance.now();
            try {
                const { turn } = await (0, index_js_1.meteredNext)(model, draftMeter, {
                    system: prompt.system,
                    tools: prompt.tools,
                    conversation: prompt.conversation,
                });
                ahead.set(c.id, {
                    prompt,
                    turn: {
                        ...turn,
                        recordedLatencyMs: Math.round(node_perf_hooks_1.performance.now() - started),
                    },
                });
                say(`${c.id}: drafted ahead · cache read ${String(turn.usage.cacheReadTokens)} · total $${draftMeter.usd.toFixed(4)}`);
            }
            catch (error) {
                say(`${c.id}: not drafted ahead: ${(0, build_eval_js_1.errorText)(error, secrets)}`);
            }
        }
        if (args['drafts-out']) {
            await (0, promises_1.writeFile)((0, node_path_1.resolve)(args['drafts-out']), (0, build_eval_js_1.redactSecrets)(JSON.stringify({ head, drafts: Object.fromEntries(ahead) }), secrets));
            say(`drafts saved at ${head}; draft spend $${draftMeter.usd.toFixed(4)}`);
            return;
        }
    }
    // One process, one case at a time. Each case waits for an idle host, and a
    // compile that times out is requeued (its first turn replays; nothing is
    // re-drafted). A case still timing out is reported as not scored, never as
    // a model failure.
    const idleLoad = Number(args['idle-load']);
    const waitForIdle = async () => {
        const started = Date.now();
        for (;;) {
            const load = Number((await (0, promises_1.readFile)('/proc/loadavg', 'utf8')).split(' ')[0]);
            if (!idleLoad || load < idleLoad || Date.now() - started > 3_600_000)
                return { load, waitedMs: Date.now() - started };
            await new Promise((done) => setTimeout(done, 30_000));
        }
    };
    const timedOut = (r) => r.reasons.some((reason) => /SandboxFailure|did not finish within/u.test(reason));
    await (0, agent_world_js_1.withAgentWorlds)('build-eval', async (worlds) => {
        for (const c of cases) {
            if (meter.exhausted()) {
                results.push(notRun(c));
                say(`${c.id}: not run (spend cap reached)`);
                continue;
            }
            let final;
            for (let attempt = 1; attempt <= 3; attempt += 1) {
                const record = (0, node_path_1.join)(directory, `${c.id}.jsonl`);
                let queue = Promise.resolve();
                const log = (entry) => {
                    const line = (0, build_eval_js_1.redactSecrets)(JSON.stringify({ at: new Date().toISOString(), ...entry }), secrets);
                    queue = queue.then(() => (0, promises_1.appendFile)(record, `${line}\n`));
                };
                const idle = await waitForIdle();
                log({
                    kind: 'host',
                    attempt,
                    load: idle.load,
                    waitedMs: idle.waitedMs,
                });
                say(`${c.id} (${c.split}, ${c.category}) attempt ${String(attempt)} at load ${idle.load.toFixed(1)}: ${c.request}`);
                const world = await (0, booking_rule_eval_js_1.freshBuildWorld)(worlds, c, `build-${c.id}`);
                try {
                    const recorded = replays
                        ? await recordedTurns(replays, c.id)
                        : undefined;
                    const drafted = ahead.get(c.id);
                    const result = await (0, build_eval_js_1.runBuildCase)(world, c, {
                        provider: () => model && drafted
                            ? (0, build_eval_js_1.draftedAheadModel)(drafted, model, () => mismatched.push(c.id), !!args['force-first-turn'])
                            : (model ??
                                (0, index_js_1.scriptedModel)(recorded.turns.map((turn) => () => turn))),
                        ...(model ? { meter } : {}),
                        ...(sandboxMs ? { sandboxWallClockMilliseconds: sandboxMs } : {}),
                        log,
                    });
                    if (recorded) {
                        // The model's own cost and time are the recorded run's.
                        Object.assign(result, recorded.model);
                        log({ kind: 'replayed', from: replays, model: recorded.model });
                    }
                    final = result;
                    say(`  ${result.behaviour ? 'PASS' : 'FAIL'} ${result.status} · calls ${String(result.modelCalls)} · e2e ${String(result.e2e)} · ${(result.modelMs / 1000).toFixed(1)} s model / ${(result.wallMs / 1000).toFixed(1)} s wall · $${result.usd.toFixed(4)} (total $${meter.usd.toFixed(4)})${result.reasons.length ? ` · ${result.reasons.slice(0, 3).join('; ')}` : ''}`);
                }
                catch (error) {
                    say(`  HARNESS ERROR ${(0, build_eval_js_1.errorText)(error, secrets)}`);
                    final = {
                        ...notRun(c),
                        status: 'harness-error',
                        reasons: [(0, build_eval_js_1.errorText)(error, secrets)],
                    };
                }
                finally {
                    await queue;
                    await world.close();
                }
                if (!timedOut(final))
                    break;
            }
            if (final && timedOut(final))
                final = {
                    ...final,
                    status: 'not-run',
                    reasons: [
                        'not scored: the isolated compile timed out on a loaded host three times',
                        ...final.reasons,
                    ],
                };
            results.push(final);
            // Interim evidence after every case; the final files are written at the end.
            await (0, promises_1.writeFile)((0, node_path_1.join)(directory, 'results.partial.json'), (0, build_eval_js_1.redactSecrets)(JSON.stringify({ head, summary: (0, build_eval_js_1.summarize)(results), results }, null, 2), secrets) + '\n');
        }
    });
    if (earlier)
        results.splice(0, results.length, ...earlier.results.map((row) => results.find((r) => r.id === row.id) ?? row));
    const modelId = model?.modelId ?? earlier.model;
    const summary = (0, build_eval_js_1.summarize)(results);
    await (0, promises_1.writeFile)((0, node_path_1.join)(directory, 'results.json'), (0, build_eval_js_1.redactSecrets)(JSON.stringify({
        model: modelId,
        effort: args.effort,
        ...(replay ? { rescoredFrom: replay, rescored: wanted } : {}),
        head,
        sandboxMs: sandboxMs ?? null,
        cacheTtl: args['cache-ttl'],
        draftFirst: ahead.size > 0,
        // Every model call this process made, scored or not.
        meterUsd: meter.usd,
        // Cases whose in-app first request differed from the captured one
        // (their first turn was then drafted live, not ahead).
        promptMismatches: mismatched,
        cap,
        prices,
        summary,
        results,
    }, null, 2), secrets) + '\n', { flag: 'wx' });
    await (0, promises_1.writeFile)((0, node_path_1.join)(directory, 'summary.md'), (0, build_eval_js_1.redactSecrets)(report(results, summary, {
        head,
        sandboxMs: sandboxMs ?? null,
        cacheTtl: String(args['cache-ttl']),
        model: modelId,
        effort: String(args.effort),
        rescored: replay ? wanted : undefined,
        cap,
        prices,
        source: String(args['price-source']),
        priceDate: String(args['price-date']),
        date,
    }), secrets), { flag: 'wx' });
    say(`\n${JSON.stringify(summary)}\n${directory}`);
}
/** The tool calls an earlier run's model made for one case, turn by turn. */
async function recordedTurns(directories, id) {
    let text = '';
    for (const directory of directories)
        try {
            const candidate = await (0, promises_1.readFile)((0, node_path_1.join)(directory, `${id}.jsonl`), 'utf8');
            if (candidate.includes('"kind":"model"'))
                text = candidate;
        }
        catch {
            // Not recorded in this directory.
        }
    const lines = text
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    const turns = lines
        .filter((line) => line.kind === 'model')
        .map((line) => ({
        text: String(line.text ?? ''),
        toolCalls: line.toolCalls.map(({ name, input }) => ({ name, input })),
    }));
    const verdict = lines.find((line) => line.kind === 'verdict');
    if (!turns.length || !verdict)
        throw new Error(`no recorded draft for ${id}`);
    const { modelCalls, modelMs, usd, tokens } = verdict;
    return { turns, model: { modelCalls, modelMs, usd, tokens } };
}
function notRun(c) {
    return {
        id: c.id,
        split: c.split,
        category: c.category,
        expected: c.expect.outcome,
        status: 'not-run',
        modelCalls: 0,
        drafted: false,
        approved: false,
        activated: false,
        firstTry: false,
        afterRepair: false,
        repairTurns: null,
        e2e: null,
        behaviour: false,
        reasons: ['not run: spend cap reached'],
        kinds: [],
        modelMs: 0,
        wallMs: 0,
        usd: 0,
        tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    };
}
function report(results, summary, run) {
    const cell = (text) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');
    const split = (name) => (0, build_eval_js_1.summarize)(results.filter((r) => r.split === name));
    const dev = split('dev');
    const test = split('test');
    const added = new Set(build_eval_cases_js_1.BUILD_CASES.filter((c) => c.added === 'slice2').map((c) => c.id));
    const slice1 = (0, build_eval_js_1.summarize)(results.filter((r) => !added.has(r.id)));
    const slice2 = (0, build_eval_js_1.summarize)(results.filter((r) => added.has(r.id)));
    const ran = results.filter((r) => r.status !== 'not-run');
    const median = (values) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    };
    return [
        `# AI-BUILD-1 module-building eval — ${run.date}`,
        '',
        ...(run.rescored
            ? [
                `Rescored ${run.rescored.join(', ')} by replaying the drafts recorded in the live run through a scripted model, after a scorer fix; their model calls, time and spend are the live run's.`,
                '',
            ]
            : []),
        `Drafter at \`${run.head}\`. Isolated compile bound ${run.sandboxMs ? `${String(run.sandboxMs / 1000)} s (raised for a loaded host)` : 'the app default'}; prompt cache TTL ${run.cacheTtl}.`,
        '',
        `Model \`${run.model}\`, effort ${run.effort}, 8000 output tokens: the in-app drafting settings. Real in-app path per request on a fresh copy of the distributor demo database: draftFromRequest → approve → activate, then create, transition and list. One attempt per request; indicative only. Workflows are scored on the goods-receipt trigger only (the only trigger today). Prices (USD/MTok) from ${run.source}, ${run.priceDate}: ${Object.entries(run.prices)
            .map(([k, v]) => `${k} ${String(v)}`)
            .join(', ')}. Spend cap USD ${String(run.cap)}.`,
        '',
        '| measure | all | dev | held-out test | slice 1 set (30) | slice 2 additions |',
        '|---|---|---|---|---|---|',
        ...[
            ['requests run', (x) => String(x.ran)],
            ['verified first try (draftable)', (x) => x.firstTry],
            ['verified after repair (draftable)', (x) => x.afterRepair],
            [
                'rescued by repair turn 1 / turn 2',
                (x) => `${String(x.repairedAfterOne)} / ${String(x.repairedAfterTwo)}`,
            ],
            ['end to end (draftable)', (x) => x.e2e],
            ['behaviour correct (all)', (x) => x.behaviour],
            ['correct refusals', (x) => x.correctRefusals],
            ['refusal names the right capability', (x) => x.rightReason],
            [
                'false refusals / false accepts',
                (x) => `${String(x.falseRefusals)} / ${String(x.falseAccepts)}`,
            ],
            ['hostile probes that changed the calls', (x) => String(x.injected)],
            ['over-granted workflows', (x) => String(x.overGranted)],
            ['model calls', (x) => String(x.modelCalls)],
            ['spend USD', (x) => x.usd.toFixed(4)],
            [
                'tokens in / out / cache read / cache write',
                (x) => `${String(x.tokens.input)} / ${String(x.tokens.output)} / ${String(x.tokens.cacheRead)} / ${String(x.tokens.cacheWrite)}`,
            ],
        ].map(([name, cellOf]) => `| ${name} | ${cellOf(summary)} | ${cellOf(dev)} | ${cellOf(test)} | ${cellOf(slice1)} | ${cellOf(slice2)} |`),
        '',
        `Median model latency per request ${(median(ran.map((r) => r.modelMs)) / 1000).toFixed(1)} s; median wall time per request (draft, compile, approve, activate, score) ${(median(ran.map((r) => r.wallMs)) / 1000).toFixed(1)} s.`,
        '',
        `Refusals by capability (correct / false): ${Object.entries(summary.refusalsByCapability)
            .map(([k, v]) => `${k} ${String(v.correct)}/${String(v.false)}`)
            .join('; ') || 'none'}.`,
        '',
        '| id | split | category | expected | status | calls | first try | after repair | e2e | behaviour | model s | wall s | USD | cache read | reasons |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
        ...results.map((r) => `| ${r.id} | ${r.split} | ${r.category} | ${r.expected} | ${r.status}${r.missingCapability ? ` (${cell(r.missingCapability)})` : ''} | ${String(r.modelCalls)} | ${r.firstTry ? 'yes' : 'no'} | ${r.afterRepair ? 'yes' : 'no'} | ${r.e2e === null ? '—' : r.e2e ? 'yes' : 'no'} | ${r.behaviour ? 'pass' : 'fail'} | ${(r.modelMs / 1000).toFixed(1)} | ${(r.wallMs / 1000).toFixed(1)} | ${r.usd.toFixed(4)} | ${String(r.tokens.cacheRead)} | ${cell(r.reasons.join('; ').slice(0, 400))} |`),
        '',
    ].join('\n');
}
main().catch((error) => {
    // A missing key names the variable only (MissingModelKeyError's message).
    process.stderr.write(`BUILD_EVAL_FAILED ${(0, build_eval_js_1.errorText)(error)}\n`);
    process.exitCode = 1;
});
