// WRITTEN-AT-APPLY-1: the isolated worker as an older version of the platform
// shipped it: the same code, with two of the words we write worded otherwise.
import { registerHooks } from 'node:module';

const older = [
  [
    '/customization/src/apply/own-records-group.ts',
    "label: 'Custom',",
    "label: 'Own records',",
  ],
  [
    '/canonical-model/src/record-expansion.ts',
    "`${suffix === 'form' && one ? one.trim() : label.trim()} ${suffix}`",
    '`${label.trim()} ${suffix} page`',
  ],
];

registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    const change = older.find(([file]) => url.endsWith(file));
    if (!change) return loaded;
    const [file, now, before] = change;
    const source = String(loaded.source);
    if (source.split(now).length !== 2)
      throw new Error(`${file} no longer writes ${now} once`);
    return { ...loaded, source: source.replace(now, before) };
  },
});
