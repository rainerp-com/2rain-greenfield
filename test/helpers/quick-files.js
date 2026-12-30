"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.contractFile = void 0;
exports.fixedQuickFile = fixedQuickFile;
exports.quickRepeat = quickRepeat;
exports.quickFiles = quickFiles;
exports.contractFile = 'apps/web/test/surface-runtime-contract.test.ts';
function fixedQuickFile(path) {
    return (/^test\/(?:architecture|compiler|unit)\//u.test(path) &&
        path !== 'test/compiler/performance-budget.test.ts');
}
/** The ids of the full-only jobs a quick run repeats (`repeat` of select). */
function quickRepeat() {
    const jobs = JSON.parse(process.env.CI_REPEAT || '[]');
    if (!Array.isArray(jobs) ||
        !jobs.every((job) => typeof job === 'string'))
        throw new Error('Unreadable list of jobs to repeat');
    return jobs;
}
function quickFiles() {
    const selected = JSON.parse(process.env.CI_FILES ?? '');
    if (!Array.isArray(selected) ||
        !selected.every((file) => typeof file === 'string'))
        throw new Error('Missing quick CI file selection');
    const files = selected;
    const browserFiles = files.filter((file) => file.endsWith('.spec.ts'));
    return { files, browserFiles };
}
