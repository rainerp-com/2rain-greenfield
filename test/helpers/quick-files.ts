export const contractFile = 'apps/web/test/surface-runtime-contract.test.ts';
export function fixedQuickFile(path: string): boolean {
  return (
    /^test\/(?:architecture|compiler|unit)\//u.test(path) &&
    path !== 'test/compiler/performance-budget.test.ts'
  );
}
/** The ids of the full-only jobs a quick run repeats (`repeat` of select). */
export function quickRepeat(): string[] {
  const jobs: unknown = JSON.parse(process.env.CI_REPEAT || '[]');
  if (
    !Array.isArray(jobs) ||
    !jobs.every((job): job is string => typeof job === 'string')
  )
    throw new Error('Unreadable list of jobs to repeat');
  return jobs;
}
export function quickFiles() {
  const selected: unknown = JSON.parse(process.env.CI_FILES ?? '');
  if (
    !Array.isArray(selected) ||
    !selected.every((file): file is string => typeof file === 'string')
  )
    throw new Error('Missing quick CI file selection');
  const files: string[] = selected;
  const browserFiles = files.filter((file) => file.endsWith('.spec.ts'));
  return { files, browserFiles };
}
