"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
// RUN-FASTER-1, part 3: a broken build stops the run at once, any other red
// lets the rest go on, and no red becomes green. Whether GitHub hands on the
// output of a failed job is seen only on a real run (the packet record).
const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
function job(id) {
    const start = workflow.indexOf(`\n  ${id}:\n`);
    strict_1.default.notEqual(start, -1, id);
    const end = workflow.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/u);
    return workflow.slice(start, end === -1 ? undefined : start + 1 + end);
}
/** A GitHub expression of `==`, `&&`, `||`, `!` and dotted names, evaluated. */
function evaluate(expression, context) {
    const source = expression
        .replace(/^\$\{\{ | \}\}$/gu, '')
        .replaceAll('always()', 'true')
        .replaceAll('cancelled()', 'false')
        .replace(/\b(?:needs|steps)\.[\w.-]+/gu, (name) => {
        strict_1.default.ok(name in context, `the expression reads ${name}`);
        return JSON.stringify(context[name]);
    });
    strict_1.default.match(source, /^(?:'[^']*'|"[^"]*"|true|false|==|&&|\|\||[!() ])+$/u);
    // The text is the pinned workflow's own and holds only the tokens above.
    return Boolean(new Function(`return (${source});`)());
}
const quality = job('quality');
const allSteps = quality
    .split(/\n(?= {6}- )/u)
    .slice(1)
    .map((text) => ({
    name: /- name: (.+)/u.exec(text)?.[1] ?? '',
    condition: /^ {8}if: (.+)$/mu.exec(text)?.[1],
}));
// CI-CHECKOUT-1: the download stands before the checkout and has no condition.
const steps = allSteps.slice(1);
const broken = /^ {4}outputs:\n {6}broken: (.+)$/mu.exec(quality)?.[1] ?? '';
const stop = /^ {4}if: (.+)$/mu.exec(job('fail-fast'))?.[1] ?? '';
(0, node_test_1.default)('types and build run first in quality, right after the install', () => {
    strict_1.default.deepEqual(steps.slice(0, 6).map(({ name }) => name), [
        'Check out repository',
        'Set up pinned Node.js',
        'Enable Corepack',
        'Install frozen dependencies',
        'Typecheck',
        'Build',
    ]);
    strict_1.default.ok(steps.slice(0, 6).every(({ condition }) => !condition));
    strict_1.default.deepEqual(allSteps[0], {
        name: 'Download the commit under test',
        condition: undefined,
    });
});
(0, node_test_1.default)('only red types or a red build stop the run', () => {
    strict_1.default.match(job('fail-fast'), /^ {4}needs: quality$/mu);
    for (const [result, typecheck, build, stops] of [
        ['failure', 'failure', 'skipped', true],
        ['failure', 'success', 'failure', true],
        // A red format, lint or freshness check, or a failed install.
        ['failure', 'success', 'success', false],
        ['failure', 'skipped', 'skipped', false],
        ['success', 'success', 'success', false],
        ['cancelled', 'cancelled', 'skipped', false],
    ]) {
        const output = evaluate(broken, {
            'steps.typecheck.outcome': typecheck,
            'steps.build.outcome': build,
        });
        strict_1.default.equal(evaluate(stop, {
            'needs.quality.result': result,
            'needs.quality.outputs.broken': String(output),
        }), stops, `${result}: types ${typecheck}, build ${build}`);
    }
    // Nothing else cancels a run, but the job that started a full run which a
    // newer push replaced (CI-GATE-1; ci-tiers.test.ts holds when).
    strict_1.default.equal(workflow.match(/\/cancel"/gu)?.length, 2);
    for (const id of ['fail-fast', 'promote'])
        strict_1.default.equal(job(id).match(/\/cancel"/gu)?.length, 1, id);
});
(0, node_test_1.default)('after a good build every static check runs, whatever was red before it', () => {
    const checks = steps.slice(6).filter(({ name }) => !/^Retain /u.test(name));
    strict_1.default.deepEqual(checks.map(({ name }) => name), [
        'Check packet CI tier declarations',
        'Check formatting',
        'Check shared derived values match the tree (MERGE-TOOLING-1)',
        'Lint',
        'Check mutation manifests still name live production text',
        'Prove the expected-red gate can fail',
        'Check compiled demo release freshness',
        'Check compiled application release freshness',
        'Check the recorded releases only grew',
        'Check patch whitespace and repository cleanliness',
    ]);
    for (const { name, condition } of checks) {
        strict_1.default.ok(condition, `${name} stops at the first red`);
        for (const [build, runs] of [
            ['success', true],
            ['failure', false],
            ['skipped', false],
        ])
            strict_1.default.equal(evaluate(condition, { 'steps.build.outcome': build }), runs, name);
    }
    strict_1.default.doesNotMatch(workflow, /continue-on-error/u, 'a red step may pass');
});
