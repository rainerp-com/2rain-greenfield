"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/observability/src/index.js");
const correlationId = 'request-correlation-001';
const traceId = '11111111111111111111111111111111';
const spanId = '2222222222222222';
const traceParent = `00-${traceId}-${spanId}-01`;
(0, node_test_1.default)('request observation context preserves correlation and W3C trace identity', () => {
    const propagated = (0, index_js_1.createObservationContext)({
        correlationId,
        traceParent: traceParent.toUpperCase(),
    });
    strict_1.default.deepEqual(propagated, {
        correlationId,
        traceId,
        traceParent,
    });
    const generated = (0, index_js_1.createObservationContext)({}, {
        correlationId: () => 'generated-correlation',
        spanId: () => 'AAAAAAAAAAAAAAAA',
        traceId: () => 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    });
    strict_1.default.deepEqual(generated, {
        correlationId: 'generated-correlation',
        traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        traceParent: '00-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-aaaaaaaaaaaaaaaa-01',
    });
});
(0, node_test_1.default)('structured logs are deterministic and redact error messages', () => {
    const lines = [];
    const logger = new index_js_1.StructuredLogger({
        clock: () => new Date('2026-07-21T12:00:00.000Z'),
        sink: (line) => lines.push(line),
    });
    const context = (0, index_js_1.createObservationContext)({ correlationId, traceParent });
    logger.error('readiness.check.failed', context, 'readiness.postgres_unavailable', new Error('password=must-not-appear'), { zeta: 2, alpha: 1 });
    strict_1.default.equal(lines.length, 1);
    strict_1.default.equal(lines[0]?.includes('must-not-appear'), false);
    strict_1.default.deepEqual(JSON.parse(lines[0] ?? ''), {
        correlationId,
        error: { code: 'readiness.postgres_unavailable', type: 'Error' },
        event: 'readiness.check.failed',
        fields: { alpha: 1, zeta: 2 },
        level: 'error',
        timestamp: '2026-07-21T12:00:00.000Z',
        traceId,
    });
    strict_1.default.ok((lines[0] ?? '').indexOf('"alpha"') < (lines[0] ?? '').indexOf('"zeta"'));
});
(0, node_test_1.default)('metrics expose stable bounded request, readiness, and error evidence', () => {
    const metrics = new index_js_1.ObservabilityMetrics();
    metrics.recordRequest('/healthz', 200);
    metrics.recordRequest('/readyz', 200);
    metrics.recordRequest('/readyz', 503);
    metrics.recordReadiness('ready');
    metrics.recordReadiness('not_ready');
    metrics.recordError('readiness.postgres_unavailable');
    metrics.recordRegisteredQueryLatency('answered', 12.5);
    metrics.recordRegisteredQueryLatency('answered', 3_400);
    metrics.recordRegisteredQueryLatency('answered', 250);
    metrics.recordRegisteredQueryLatency('refused', 640);
    metrics.recordRegisteredQueryLatency('answered', Number.NaN);
    strict_1.default.equal(metrics.renderPrometheus(), [
        '# HELP north_star_http_requests_total Observed HTTP requests.',
        '# TYPE north_star_http_requests_total counter',
        'north_star_http_requests_total{route="/healthz",status_code="200"} 1',
        'north_star_http_requests_total{route="/readyz",status_code="200"} 1',
        'north_star_http_requests_total{route="/readyz",status_code="503"} 1',
        '# HELP north_star_readiness_checks_total PostgreSQL readiness outcomes.',
        '# TYPE north_star_readiness_checks_total counter',
        'north_star_readiness_checks_total{dependency="postgres",result="not_ready"} 1',
        'north_star_readiness_checks_total{dependency="postgres",result="ready"} 1',
        '# HELP north_star_errors_total Redacted platform error evidence.',
        '# TYPE north_star_errors_total counter',
        'north_star_errors_total{code="readiness.postgres_unavailable"} 1',
        '# HELP north_star_registered_query_latency_band_total Registered query invocations by ADR-0032 feedback-ladder band.',
        '# TYPE north_star_registered_query_latency_band_total counter',
        'north_star_registered_query_latency_band_total{band="under_100ms",outcome="answered"} 1',
        'north_star_registered_query_latency_band_total{band="100ms_400ms",outcome="answered"} 1',
        'north_star_registered_query_latency_band_total{band="3s_10s",outcome="answered"} 1',
        'north_star_registered_query_latency_band_total{band="400ms_1s",outcome="refused"} 1',
        '# HELP north_star_registered_query_latency_rejected_total Latency samples refused by name instead of graded as a band.',
        '# TYPE north_star_registered_query_latency_rejected_total counter',
        'north_star_registered_query_latency_rejected_total{reason="not_finite"} 1',
        '',
    ].join('\n'));
    // Ladder order, not lexical: 3s_10s precedes 400ms_1s in the exposition.
    const rendered = metrics.renderPrometheus();
    strict_1.default.ok(rendered.indexOf('band="100ms_400ms"') < rendered.indexOf('band="3s_10s"'));
});
/**
 * ADR-0032 §1 is a table of boundaries; this is that table, executed. Both
 * sides of every boundary are asserted, so a band that swallowed its neighbour
 * — or a classifier that answered the same band for everything — cannot pass.
 */
(0, node_test_1.default)('the feedback ladder grades every ADR-0032 boundary into exactly one band', () => {
    strict_1.default.deepEqual([...index_js_1.FEEDBACK_LADDER_BOUNDARIES_MILLISECONDS], [100, 400, 1_000, 3_000, 10_000], 'the boundaries are ADR-0032 §1, and 400 ms is Doherty');
    strict_1.default.equal(index_js_1.DOHERTY_THRESHOLD_MILLISECONDS, 400);
    strict_1.default.equal(index_js_1.FEEDBACK_LADDER_BANDS.length, 6);
    const expected = [
        [0, 'under_100ms'],
        [99.999, 'under_100ms'],
        [100, '100ms_400ms'],
        [399.999, '100ms_400ms'],
        [400, '400ms_1s'],
        [999.999, '400ms_1s'],
        [1_000, '1s_3s'],
        [2_999.999, '1s_3s'],
        [3_000, '3s_10s'],
        [9_999.999, '3s_10s'],
        [10_000, 'over_10s'],
        [86_400_000, 'over_10s'],
    ];
    for (const [durationMilliseconds, band] of expected) {
        strict_1.default.deepEqual((0, index_js_1.classifyFeedbackLadder)(durationMilliseconds), { band, kind: 'band' }, `${String(durationMilliseconds)} ms belongs to ${band}`);
    }
    strict_1.default.deepEqual([...new Set(expected.map(([, band]) => band))], [...index_js_1.FEEDBACK_LADDER_BANDS], 'every declared band is reachable and none is unreachable');
});
/**
 * ADR-0032 §2, executed. The rule is that a treatment is admitted only above
 * the Doherty threshold, so the two bands at or under it must refuse one.
 */
(0, node_test_1.default)('a loading treatment is admitted only above the Doherty threshold', () => {
    const admitted = index_js_1.FEEDBACK_LADDER_BANDS.filter((band) => (0, index_js_1.loadingTreatmentAdmitted)(band));
    strict_1.default.deepEqual([...admitted], ['400ms_1s', '1s_3s', '3s_10s', 'over_10s'], 'a sub-400 ms band that admitted a treatment would let a spinner hide a budget');
    const admits = (durationMilliseconds) => {
        const classification = (0, index_js_1.classifyFeedbackLadder)(durationMilliseconds);
        strict_1.default.equal(classification.kind, 'band', 'the sample must grade');
        return (classification.kind === 'band' &&
            (0, index_js_1.loadingTreatmentAdmitted)(classification.band));
    };
    for (const inside of [0, 99, 100, index_js_1.DOHERTY_THRESHOLD_MILLISECONDS - 0.001]) {
        strict_1.default.equal(admits(inside), false, `${String(inside)} ms is inside budget`);
    }
    for (const outside of [
        index_js_1.DOHERTY_THRESHOLD_MILLISECONDS,
        1_000,
        3_000,
        10_000,
    ]) {
        strict_1.default.equal(admits(outside), true, `${String(outside)} ms exceeds budget`);
    }
});
/**
 * AGENTS.md §6 records that this machine's WSL2 kernel steps its wall clock
 * backward under load. A clamp would file that as an instantaneous response,
 * which is the exact shape of an unratified aspiration: a green number that
 * measured nothing.
 */
(0, node_test_1.default)('an unusable latency sample is refused by name, never graded as a fast band', () => {
    for (const [sample, reason] of [
        [-1, 'negative'],
        [-0.000_001, 'negative'],
        [Number.NaN, 'not_finite'],
        [Number.POSITIVE_INFINITY, 'not_finite'],
        [Number.NEGATIVE_INFINITY, 'not_finite'],
    ]) {
        strict_1.default.deepEqual((0, index_js_1.classifyFeedbackLadder)(sample), {
            kind: 'rejected',
            reason,
        });
    }
    strict_1.default.deepEqual((0, index_js_1.classifyFeedbackLadder)(-0), {
        band: 'under_100ms',
        kind: 'band',
    });
    const metrics = new index_js_1.ObservabilityMetrics();
    metrics.recordRegisteredQueryLatency('answered', -3);
    metrics.recordRegisteredQueryLatency('refused', Number.NaN);
    const snapshot = metrics.snapshot();
    strict_1.default.deepEqual(snapshot.queryLatency, []);
    strict_1.default.deepEqual(snapshot.queryLatencyRejections, [
        ['negative', 1],
        ['not_finite', 1],
    ]);
});
/**
 * Bounded means bounded by the ladder, not by the workload. Ten thousand
 * samples across the whole range still expose twelve series, because the
 * recorder keys on `outcome x band` and never on the query that produced it.
 */
(0, node_test_1.default)('registered query latency evidence stays bounded under unbounded input', () => {
    const metrics = new index_js_1.ObservabilityMetrics();
    for (let sample = 0; sample < 10_000; sample += 1) {
        metrics.recordRegisteredQueryLatency(sample % 2 === 0 ? 'answered' : 'refused', sample * 1.7);
    }
    const series = metrics
        .renderPrometheus()
        .split('\n')
        .filter((line) => line.startsWith('north_star_registered_query_latency_band_total{'));
    strict_1.default.equal(series.length, 12);
    strict_1.default.equal(new Set(series).size, 12, 'no series is emitted twice for one label pair');
    strict_1.default.equal(series.reduce((total, line) => total + Number(line.split(' ').at(-1)), 0), 10_000, 'every recorded sample lands in exactly one band');
});
/**
 * A proxy, and recorded as one per AGENTS.md §6: prose can only be matched, it
 * cannot be observed. It exists because §18 risk 4's failure mode has a mirror
 * image — code keeping a threshold the doctrine has since moved off — and three
 * documents now state this number where previously none did.
 */
(0, node_test_1.default)('the graded threshold and bands are the ones ADR-0032, the plan, and the grammar state', () => {
    const adr = (0, node_fs_1.readFileSync)('docs/decisions/ADR-0032-feedback-ladder-and-loading-states.md', 'utf8');
    const plan = (0, node_fs_1.readFileSync)('docs/greenfield-north-star-erp-platform-plan.md', 'utf8');
    const grammar = (0, node_fs_1.readFileSync)('.agents/skills/ux-grammar/SKILL.md', 'utf8');
    const threshold = `${String(index_js_1.DOHERTY_THRESHOLD_MILLISECONDS)} ms`;
    strict_1.default.ok(adr.includes(`It moves to **${threshold}**`), 'ADR-0032 §7 no longer tightens the budget to the graded threshold');
    strict_1.default.ok(plan.includes(`p95 under **${threshold}**`), 'plan §15.1 no longer carries the graded threshold');
    strict_1.default.ok(grammar.includes(`inside ${threshold} shows nothing`), 'the ux-grammar skill no longer states the graded threshold');
    // The six rows of ADR-0032 §1, verbatim, against the six graded bands.
    const ladderRows = [
        '< 100 ms',
        '100–400 ms',
        '400 ms – 1 s',
        '1 s – 3 s',
        '3 s – 10 s',
        '> 10 s',
    ];
    strict_1.default.equal(ladderRows.length, index_js_1.FEEDBACK_LADDER_BANDS.length);
    for (const row of ladderRows) {
        strict_1.default.ok(adr.includes(`| ${row} |`), `ADR-0032 §1 no longer has ${row}`);
    }
});
/**
 * The liveness control, and the reason it exists: round 1 asserted only that
 * this source was finite and nondecreasing, which `return 0` satisfies exactly.
 * Every other ladder gate injects its own clock, so a dead exported source
 * would have graded twenty real database reads into `under_100ms` and turned
 * the whole matrix green while measuring nothing.
 */
(0, node_test_1.default)('the monotonic source advances, so a dead clock cannot read as instantaneous', () => {
    const outerBefore = process.hrtime.bigint();
    const started = (0, index_js_1.monotonicMilliseconds)();
    strict_1.default.ok(Number.isFinite(started));
    let current = started;
    let reads = 0;
    // A bounded busy read, never a sleep (AGENTS.md §6). A live nanosecond source
    // advances within a few reads; a frozen one exhausts the bound and reds.
    while (current === started && reads < 5_000_000) {
        current = (0, index_js_1.monotonicMilliseconds)();
        reads += 1;
    }
    const outerAfter = process.hrtime.bigint();
    strict_1.default.ok(current > started, `the monotonic source never advanced across ${String(reads)} reads`);
    // The measured window sits strictly inside the hrtime window containing it,
    // so a per-call counter incrementing faster than time cannot pass either.
    const containingMilliseconds = Number(outerAfter - outerBefore) / 1e6;
    strict_1.default.ok(current - started <= containingMilliseconds, 'the source advanced further than the wall-independent window that contains it');
    let previous = current;
    for (let read = 0; read < 1_000; read += 1) {
        const next = (0, index_js_1.monotonicMilliseconds)();
        strict_1.default.ok(next >= previous, `monotonic read ${String(read)} went backward`);
        previous = next;
    }
});
