"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = require("node:path");
const surface_runtime_seam_js_1 = require("./surface-runtime-seam.js");
const rootArgumentIndex = process.argv.indexOf('--root');
const suppliedRoot = rootArgumentIndex >= 0 ? process.argv[rootArgumentIndex + 1] : undefined;
if (rootArgumentIndex >= 0 && !suppliedRoot) {
    console.error('surface-runtime-seam: --root requires a directory');
    process.exitCode = 2;
}
else {
    const root = (0, node_path_1.resolve)(suppliedRoot ?? process.cwd());
    const pin = (0, surface_runtime_seam_js_1.checkUxGrammarPin)(root);
    const seam = (0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root);
    const output = [
        (0, surface_runtime_seam_js_1.formatSurfaceContractViolations)('ux-grammar-pin', pin),
        (0, surface_runtime_seam_js_1.formatSurfaceContractViolations)('surface-runtime-seam', seam),
    ].join('\n');
    if (pin.violations.length === 0 && seam.violations.length === 0) {
        console.log(output);
    }
    else {
        console.error(output);
        process.exitCode = 1;
    }
}
