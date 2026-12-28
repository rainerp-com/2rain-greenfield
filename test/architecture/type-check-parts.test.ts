/**
 * BATCH-283: the whole tree in one program needs more memory than the type
 * check has (5,120 MB), so `typecheck` runs two programs. Together they hold
 * every file `tsconfig.json` names, with the same options, and no other.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import ts from 'typescript';

const read = (path: string) => {
  const { config, error } = ts.readConfigFile(path, (file) =>
    ts.sys.readFile(file),
  );
  assert.equal(error, undefined, path);
  const parsed = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    resolve('.'),
    undefined,
    path,
  );
  assert.deepEqual(parsed.errors, [], path);
  const { configFilePath: _path, ...options } = parsed.options;
  void _path;
  return { files: parsed.fileNames, options };
};

test('the parts of the type check hold every file, with the same options', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts: Record<string, string>;
  };
  const commands = scripts.typecheck!.split(' && ');
  const parts = commands.map((command) => {
    const [, project] =
      /^tsc --project (tsconfig\.[\w.-]+\.json) --noEmit$/u.exec(command) ?? [];
    assert.ok(project, `${command} is no whole type check of one part`);
    return read(project);
  });
  const whole = read('tsconfig.json');
  assert.deepEqual(
    [...new Set(parts.flatMap(({ files }) => files))].toSorted(),
    whole.files.toSorted(),
    'a file is type-checked by no part',
  );
  for (const { options } of parts) assert.deepEqual(options, whole.options);
});
