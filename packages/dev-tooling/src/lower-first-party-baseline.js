"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * The reviewed way to rewrite the first-party name baseline (GUARD-WIDEN).
 *
 * It only lowers: each count drops to what the guard observes and a row
 * observed zero times disappears. When any name-law rule is red (a count rose,
 * a new file or name appeared, or an input is malformed) it refuses and writes
 * nothing, so it can never be used to admit new debt. In build mode
 * (BUILD-MODE-1) rises are warnings: they keep their allowance and only the
 * names that fell are lowered. A packet that converts a
 * cluster runs this in the same commit and the diff shows the debt it paid.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const module_press_law_js_1 = require("./module-press-law.js");
const rootArgumentIndex = process.argv.indexOf('--root');
const root = (0, node_path_1.resolve)((rootArgumentIndex >= 0 ? process.argv[rootArgumentIndex + 1] : undefined) ??
    process.cwd());
process.exitCode = lower(root);
function lower(root) {
    const result = (0, module_press_law_js_1.checkModulePressLaw)(root);
    if (!result.nameLaw.active) {
        console.error('guard:lower-baseline: this tree has no name-law policy');
        return 2;
    }
    const refusals = result.violations.filter((violation) => (0, module_press_law_js_1.isNameLawRule)(violation.ruleId));
    if (refusals.length > 0) {
        console.error([
            `guard:lower-baseline: refused, ${String(refusals.length)} name-law violation(s); the baseline is never raised`,
            ...refusals.map((violation) => `${violation.file}:${String(violation.line)} [${violation.ruleId}] ${violation.message}`),
        ].join('\n'));
        return 1;
    }
    const path = (0, node_path_1.join)(root, module_press_law_js_1.NAME_LAW_BASELINE_PATH);
    const before = (0, module_press_law_js_1.parseNameLawBaseline)(JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8')));
    const moved = movedBaselineFiles(root, Object.keys(before.files));
    if (moved.length > 0) {
        console.error([
            'guard:lower-baseline: refused, a baselined file vanished but a file of the same name still exists; a move is re-measured deliberately, never lowered away',
            ...moved,
        ].join('\n'));
        return 1;
    }
    const after = (0, module_press_law_js_1.lowerNameLawBaseline)(before, result.nameLaw.observations, result.warnings.length > 0 ? 'report' : 'enforce');
    (0, node_fs_1.writeFileSync)(path, `${JSON.stringify(after, null, 2)}\n`);
    console.log(`guard:lower-baseline: ${String(total(before))} -> ${String(total(after))} uses, ${String(Object.keys(before.files).length)} -> ${String(Object.keys(after.files).length)} files`);
    return 0;
}
function total(baseline) {
    let sum = 0;
    for (const row of Object.values(baseline.files)) {
        for (const count of Object.values(row.names))
            sum += count;
    }
    return sum;
}
/**
 * A baselined file that no longer exists may be dropped only when its uses
 * vanished with it. If a file of the same name still exists anywhere in the
 * tree, it most likely moved (perhaps out of the scope), so refuse.
 */
function movedBaselineFiles(root, files) {
    const vanished = files.filter((file) => !(0, node_fs_1.existsSync)((0, node_path_1.join)(root, file)));
    if (vanished.length === 0)
        return [];
    const present = new Map();
    const walk = (directory) => {
        for (const entry of (0, node_fs_1.readdirSync)(directory, { withFileTypes: true })) {
            if (['.git', 'node_modules'].includes(entry.name))
                continue;
            const path = (0, node_path_1.join)(directory, entry.name);
            if (entry.isDirectory())
                walk(path);
            else
                present.set(entry.name, (0, node_path_1.relative)(root, path));
        }
    };
    walk(root);
    return vanished.flatMap((file) => {
        const elsewhere = present.get((0, node_path_1.basename)(file));
        return elsewhere === undefined ? [] : [`  ${file} -> ${elsewhere}`];
    });
}
