"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = require("node:path");
const architecture_boundaries_js_1 = require("./architecture-boundaries.js");
const rootArgumentIndex = process.argv.indexOf('--root');
const suppliedRoot = rootArgumentIndex >= 0 ? process.argv[rootArgumentIndex + 1] : undefined;
if (rootArgumentIndex >= 0 && !suppliedRoot) {
    console.error('architecture-boundaries: --root requires a directory');
    process.exitCode = 2;
}
else {
    const result = (0, architecture_boundaries_js_1.checkArchitecture)((0, node_path_1.resolve)(suppliedRoot ?? process.cwd()));
    const output = (0, architecture_boundaries_js_1.formatViolations)(result);
    if (result.violations.length === 0) {
        console.log(output);
    }
    else {
        console.error(output);
        process.exitCode = 1;
    }
}
