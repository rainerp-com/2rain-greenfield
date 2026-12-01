import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { TextDecoder } from 'node:util';
import ts from 'typescript';

import { git } from './renumber-shared.mjs';

const packagePath = 'package.json';
const enginesPath = 'test/architecture/engines.manifest.json';
const hygienePath = 'test/architecture/repository-hygiene.test.ts';
const producersPath = 'test/helpers/reachability-producers.ts';
const readersPath = 'packages/canonical-model/src/reader-rungs.ts';
const marker = /^(?:<{7,} |\|{7,} |={7,}$|>{7,} )/mu;
const hunk =
  /^<{7} [^\n]*\n([\s\S]*?)^\|{7} [^\n]*\n([\s\S]*?)^={7}\n([\s\S]*?)^>{7} [^\n]*\n/gmu;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const testScript = /^test:[a-z0-9:_-]+$/u;
const isTestFile = (key) =>
  /^test\/(?:[a-z0-9_-][a-z0-9_./-]*\/)?[a-z0-9_-][a-z0-9_.-]*\.test\.ts$/iu.test(
    key,
  ) &&
  !key.split('/').some((part) => part === '.' || part === '..' || part === '');
const engineFile =
  /^(?:apps|db|packages|test)\/[a-z0-9_./-]+\.(?:sql|tsx?|mjs)$/iu;

function requireRegistry(condition) {
  if (!condition) throw new Error('Conflict is not an append-only registry');
}

function properties(node) {
  requireRegistry(node && ts.isObjectLiteralExpression(node));
  const entries = new Map();
  for (const property of node.properties) {
    requireRegistry(
      ts.isPropertyAssignment(property) &&
        (ts.isStringLiteral(property.name) || ts.isIdentifier(property.name)),
    );
    const key = property.name.text;
    requireRegistry(!entries.has(key));
    entries.set(key, property);
  }
  return entries;
}

function string(node) {
  requireRegistry(node && ts.isStringLiteral(node));
  return node.text;
}

function declaration(file, name) {
  const declarations = file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .filter((item) => ts.isIdentifier(item.name) && item.name.text === name);
  requireRegistry(declarations.length <= 1);
  return declarations[0]?.initializer;
}

function call(node, name) {
  return (
    node &&
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === name
  );
}

function list(node, entries, allowed, sorted) {
  return {
    start: node.getStart() + 1,
    end: node.end - 1,
    entries,
    allowed,
    sorted,
  };
}

function entry(key, node, nested) {
  return {
    key,
    start: node.getStart(),
    end: node.end,
    text: node.getText(),
    nested,
  };
}

function strings(node, allowed, sorted) {
  requireRegistry(node && ts.isArrayLiteralExpression(node));
  return list(
    node,
    node.elements.map((item) => entry(string(item), item)),
    allowed,
    sorted,
  );
}

function scriptFiles(property) {
  // Only a literal tail of test file arguments is eligible. The command,
  // runner, options and quoting must agree byte for byte.
  const command = property.initializer;
  const raw = command.getText();
  const tail = /(?: test\/[a-z0-9_./-]+\.test\.ts)+(?="\s*$)/iu.exec(raw);
  if (
    !tail ||
    !/^"(?:node scripts\/run-with-test-lock\.mjs .* --test-reporter-destination=stdout|node --import tsx --test)$/u.test(
      raw.slice(0, tail.index),
    )
  ) {
    return undefined;
  }
  const start = command.getStart() + tail.index;
  return {
    start,
    end: start + tail[0].length,
    entries: tail[0]
      .slice(1)
      .split(' ')
      .map((key) => ({ key, text: key })),
    allowed: isTestFile,
    render: (entries) => ' ' + entries.map(({ text }) => text).join(' '),
  };
}

function jsonRegistries(path, file, regions) {
  const root = properties(file.statements[0]?.expression);
  if (path === packagePath) {
    const scripts = root.get('scripts')?.initializer;
    regions.set(
      'scripts',
      list(
        scripts,
        [...properties(scripts)].map(([key, property]) => {
          string(property.initializer);
          return entry(
            key,
            property,
            testScript.test(key) ? scriptFiles(property) : undefined,
          );
        }),
        (key) => testScript.test(key),
      ),
    );
    return;
  }
  const engines = root.get('engines')?.initializer;
  requireRegistry(engines && ts.isArrayLiteralExpression(engines));
  regions.set(
    'engines',
    list(
      engines,
      engines.elements.map((engine) => {
        const fields = properties(engine);
        const id = string(fields.get('id')?.initializer);
        const files = fields.get('files')?.initializer;
        return entry(
          id,
          engine,
          files && strings(files, (key) => engineFile.test(key)),
        );
      }),
      (id) => /^[a-z][a-z0-9-]*$/u.test(id),
      false,
    ),
  );
}

function typescriptRegistries(path, file, regions) {
  const add = (id, node, sorted) => {
    if (node) {
      requireRegistry(!regions.has(id));
      regions.set(id, strings(node, isTestFile, sorted));
    }
  };
  if (path === hygienePath) {
    const definitions = declaration(file, 'suiteDefinitions');
    requireRegistry(definitions && ts.isArrayLiteralExpression(definitions));
    for (const suite of definitions.elements) {
      const fields = properties(suite);
      const script = string(fields.get('script')?.initializer);
      add(
        `${script}.expectedFiles`,
        fields.get('expectedFiles')?.initializer,
        true,
      );
      add(`${script}.excludedFiles`, fields.get('excludedFiles')?.initializer);
    }
  } else if (path === producersPath) {
    const producers = declaration(file, 'reachabilityProducers');
    requireRegistry(producers && ts.isArrayLiteralExpression(producers));
    for (const producer of producers.elements) {
      if (!call(producer, 'nodeProducer')) continue;
      const id = string(producer.arguments[0]);
      add(id, producer.arguments[3]);
    }
  } else if (path === readersPath) {
    for (const family of ['SURFACE', 'OPERATION', 'QUERY', 'AGENT']) {
      const name = `${family}_READER_RUNGS`;
      const table = declaration(file, name);
      if (!table) continue;
      requireRegistry(call(table, 'rungTable') && table.arguments.length === 1);
      const [object] = table.arguments;
      requireRegistry(ts.isObjectLiteralExpression(object));
      regions.set(
        name,
        list(
          object,
          object.properties.map((property) => {
            requireRegistry(
              ts.isShorthandPropertyAssignment(property) &&
                !property.objectAssignmentInitializer,
            );
            return entry(property.name.text, property);
          }),
          (key) => /^[A-Z][A-Z0-9_]*(?:_READER|_FLOOR)$/u.test(key),
        ),
      );
    }
  }
}

function validateJsonKeys(node) {
  if (ts.isObjectLiteralExpression(node)) properties(node);
  ts.forEachChild(node, validateJsonKeys);
}

function parse(path, source) {
  requireRegistry(!marker.test(source));
  const isJson = path.endsWith('.json');
  if (isJson) JSON.parse(source);
  const file = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    isJson ? ts.ScriptKind.JSON : ts.ScriptKind.TS,
  );
  requireRegistry(file.parseDiagnostics.length === 0);
  const regions = new Map();
  if (isJson) {
    validateJsonKeys(file);
    jsonRegistries(path, file, regions);
  } else {
    typescriptRegistries(path, file, regions);
  }
  return [...regions]
    .map(([id, region]) => ({ id, ...region }))
    .sort((left, right) => left.start - right.start);
}

function replaceSpans(source, spans) {
  let result = '';
  let position = 0;
  for (const { start, end, text } of spans) {
    requireRegistry(start >= position);
    result += source.slice(position, start) + text;
    position = end;
  }
  return result + source.slice(position);
}

function keyed(entries) {
  const map = new Map(entries.map((item) => [item.key, item]));
  requireRegistry(map.size === entries.length);
  return map;
}

// Base keys must occur in their original order. Keep additions in the gap
// they were made in, with main's entries first when both use the same gap.
function gaps(base, side, allowed) {
  const present = keyed(base);
  const groups = [[]];
  let offset = 0;
  keyed(side);
  for (const item of side) {
    if (present.has(item.key)) {
      requireRegistry(item.key === base[offset]?.key);
      offset += 1;
      groups.push([]);
    } else {
      requireRegistry(allowed(item.key));
      groups[offset].push(item);
    }
  }
  requireRegistry(offset === base.length);
  return groups;
}

function listRenderer(source, region) {
  if (region.render) return region.render;
  const original = region.entries;
  const before = source.slice(region.start, original[0]?.start ?? region.end);
  const after = source.slice(original.at(-1)?.end ?? region.end, region.end);
  const separators = original
    .slice(1)
    .map((item, index) => source.slice(original[index].end, item.start));
  // Comments and unusual delimiters require a manual resolution.
  requireRegistry(
    /^\s*$/u.test(before) &&
      /^,?\s*$/u.test(after) &&
      separators.every((separator) => /^,\s*$/u.test(separator)),
  );
  const separator =
    separators[0] ?? (before.includes('\n') ? ',' + before : ', ');
  return (entries) =>
    before + entries.map(({ text }) => text).join(separator) + after;
}

function mergeEntry(sources, entries, added) {
  const [base, , main] = entries;
  if (entries.every(({ text }) => text === base.text)) return main;
  const nested = entries.map((item) => item.nested);
  requireRegistry(nested.every(Boolean));
  const wrappers = entries.map((item, index) => {
    const { start, end } = nested[index];
    return (
      item.text.slice(0, start - item.start) +
      '\0' +
      item.text.slice(end - item.start)
    );
  });
  requireRegistry(wrappers.every((text) => text === wrappers[0]));
  return {
    ...main,
    text: wrappers[2].replace('\0', () => mergeList(sources, nested, added)),
  };
}

function mergeList(sources, regions, added) {
  const [base, branch, main] = regions;
  const renderers = regions.map((region, side) =>
    listRenderer(sources[side], region),
  );
  const mainEntries = keyed(main.entries);
  const branchEntries = keyed(branch.entries);
  const branchGaps = gaps(base.entries, branch.entries, base.allowed);
  const mainGaps = gaps(base.entries, main.entries, base.allowed);
  const merged = [];
  for (let index = 0; index <= base.entries.length; index += 1) {
    for (const item of mainGaps[index]) {
      const shared = branchEntries.get(item.key);
      if (shared) {
        requireRegistry(
          shared.text === item.text && branchGaps[index].includes(shared),
        );
      } else {
        added.main = true;
      }
      merged.push(item);
    }
    for (const item of branchGaps[index]) {
      if (mainEntries.has(item.key)) continue;
      added.branch = true;
      merged.push(item);
    }
    const item = base.entries[index];
    if (item) {
      merged.push(
        mergeEntry(
          sources,
          [item, branchEntries.get(item.key), mainEntries.get(item.key)],
          added,
        ),
      );
    }
  }
  const sorted =
    base.sorted ??
    (base.entries.length > 1 &&
      base.entries.every(
        ({ key }, index) => index === 0 || base.entries[index - 1].key < key,
      ));
  if (sorted)
    merged.sort((left, right) =>
      left.key < right.key ? -1 : Number(left.key !== right.key),
    );
  return renderers[2](merged);
}

// The three views use Git's cleanly merged text and differ only at conflict
// hunks. Their text outside the declared AST regions must agree exactly.
function resolveViews(path, sources) {
  const regions = sources.map((source) => parse(path, source));
  const main = regions[2];
  const skeletons = sources.map((source, index) =>
    replaceSpans(
      source,
      regions[index].map((region) => ({
        ...region,
        text: '\0' + region.id + '\0',
      })),
    ),
  );
  requireRegistry(skeletons.every((text) => text === skeletons[0]));
  const added = { main: false, branch: false };
  const patches = main.flatMap((region, index) => {
    const versions = regions.map((version) => version[index]);
    const contents = versions.map(({ start, end }, side) =>
      sources[side].slice(start, end),
    );
    return contents.every((text) => text === contents[0])
      ? []
      : [{ ...region, text: mergeList(sources, versions, added) }];
  });
  requireRegistry(added.main && added.branch);
  const result = replaceSpans(sources[2], patches);
  parse(path, result);
  return result;
}

function resolve(path) {
  requireRegistry(
    [
      packagePath,
      enginesPath,
      hygienePath,
      producersPath,
      readersPath,
    ].includes(path),
  );
  requireRegistry(
    git(
      process.cwd(),
      'ls-files',
      '--unmerged',
      '--format=%(objectmode) %(stage)',
      '--',
      path,
    ) === '100644 1\n100644 2\n100644 3\n',
  );
  const marked = decoder.decode(
    execFileSync('git', ['cat-file', 'blob', `AUTO_MERGE:${path}`]),
  );
  requireRegistry(
    lstatSync(path).isFile() &&
      decoder.decode(readFileSync(path)) === marked &&
      !marked.includes('\0'),
  );
  const hunks = [...marked.matchAll(hunk)];
  requireRegistry(hunks.length > 0);
  const views = (only) =>
    [2, 1, 3].map((side) =>
      replaceSpans(
        marked,
        hunks.map((match, index) => ({
          start: match.index,
          end: match.index + match[0].length,
          text: match[only === undefined || only === index ? side : 2],
        })),
      ),
    );
  // A separate non-append hunk must never ride along with valid additions.
  if (hunks.length > 1) {
    for (let index = 0; index < hunks.length; index += 1)
      resolveViews(path, views(index));
  }
  return resolveViews(path, views());
}

try {
  const path = process.argv[2];
  writeFileSync(path, resolve(path));
} catch {
  process.exitCode = 1;
}
