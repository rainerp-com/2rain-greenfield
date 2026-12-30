"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("../../packages/compiler/src/index.js");
const encoded = process.argv[2];
if (!encoded)
    throw new Error('missing normalized fixture bytes');
const normalizedDefinitionBytes = Uint8Array.from(Buffer.from(encoded, 'base64'));
// Version-from-artifact: this subprocess must compile the fixture it is handed
// at the version that fixture declares, not at whatever the default profile
// currently adopts. Pinning the default made a determinism control fail the
// moment adoption moved, which measures the constant rather than determinism.
const declared = JSON.parse(new TextDecoder().decode(normalizedDefinitionBytes));
const result = (0, index_js_1.compileApplication)({
    dependencies: [],
    expectedActiveRelease: null,
    kind: 'compilerInput',
    limits: { ...index_js_1.DEFAULT_COMPILER_LIMITS },
    normalizedDefinitionBytes,
    profile: {
        ...index_js_1.DEFAULT_COMPILER_PROFILE,
        ...(declared.languageVersion === undefined
            ? {}
            : {
                languageVersion: declared.languageVersion,
            }),
        ...(declared.normalizationProfileVersion === undefined
            ? {}
            : {
                normalizationProfileVersion: declared.normalizationProfileVersion,
            }),
    },
});
if (result.status !== 'compiled') {
    process.stdout.write(JSON.stringify(result));
    process.exitCode = 1;
}
else {
    process.stdout.write(JSON.stringify({
        artifactHashes: result.bundle.artifacts.map((entry) => entry.contentHash),
        releaseManifest: new TextDecoder().decode(result.bundle.releaseManifestBytes),
        releaseRoot: result.releaseRoot,
    }));
}
