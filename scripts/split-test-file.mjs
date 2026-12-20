#!/usr/bin/env node
// CI-SPEED-1: split one node:test file by its top-level tests, changing no test.
//
//   node scripts/split-test-file.mjs <file.test.ts> --parts <n> [--suite <id>]
//        [--seconds <json {title: seconds}>] [--helper <path>]
//
// Every top-level `test(...)` statement is copied byte for byte, in its
// original order, into one of <n> files `<base>-part-<k>.test.ts` beside the
// original (contiguous groups, balanced by --seconds when given, else by
// count). Everything else at the top level -- declarations and the
// before/after hooks -- moves unchanged, with `export` added to each
// declaration, into one helper module (default test/helpers/<base>-suite.ts).
// The hooks are registered when a part imports the helper, exactly as they
// were when the file ran them itself: each part is its own process. Imports
// are pruned per output to the identifiers it uses. The original file is
// removed. A file whose tests reference a top-level name that is reassigned
// (other than by a hook in the helper) is refused, since an ESM import is
// read-only.
//
// The first-line `// postgres-suite:` tag of each part is the original's
// suite (or --suite) with the part's share of the estimate; re-pack after.
import console from 'node:console';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import process from 'node:process';
import ts from 'typescript';

function usage(message) {
  console.error(`split-test-file: ${message}`);
  console.error(
    'usage: node scripts/split-test-file.mjs <file.test.ts> --parts <n> [--suite <id>] [--seconds <json>] [--helper <path>]',
  );
  process.exit(2);
}

function parseArgs(argv) {
  const [file, ...rest] = argv;
  if (!file?.endsWith('.test.ts')) usage('the first argument is a .test.ts');
  const options = { file };
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i];
    const value = rest[i + 1];
    if (value === undefined) usage(`${key} has no value`);
    if (key === '--parts') options.parts = Number(value);
    else if (key === '--suite') options.suite = value;
    else if (key === '--seconds')
      options.seconds = JSON.parse(readFileSync(value, 'utf8'));
    else if (key === '--helper') options.helper = value;
    else usage(`unknown option ${key}`);
  }
  if (!Number.isInteger(options.parts) || options.parts < 2)
    usage('--parts is an integer of at least 2');
  return options;
}

const isTopLevelCall = (statement, names) =>
  ts.isExpressionStatement(statement) &&
  ts.isCallExpression(statement.expression) &&
  ts.isIdentifier(statement.expression.expression) &&
  names.includes(statement.expression.expression.text);

/** The title of a top-level `test('title', ...)`, or undefined. */
function testTitle(statement) {
  if (!isTopLevelCall(statement, ['test'])) return undefined;
  const [first] = statement.expression.arguments;
  if (
    first &&
    (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))
  )
    return first.text;
  throw new Error(
    `a top-level test at offset ${statement.pos} has no literal title`,
  );
}

/**
 * Top-level names (imports and declarations) a node refers to, resolved by
 * the checker so a local that shadows a top-level name is not counted.
 */
function usedNames(node, checker, topLevel) {
  const names = new Set();
  const visit = (current) => {
    if (ts.isIdentifier(current)) {
      const symbol = ts.isShorthandPropertyAssignment(current.parent)
        ? checker.getShorthandAssignmentValueSymbol(current.parent)
        : checker.getSymbolAtLocation(current);
      if (
        symbol?.declarations?.some((declaration) => topLevel.has(declaration))
      )
        names.add(symbol.name);
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  return names;
}

/** Declaration nodes of every top-level import binding and statement. */
function topLevelDeclarations(source) {
  const found = new Set();
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (!clause) continue;
      if (clause.name) found.add(clause);
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) found.add(bindings);
      else if (bindings)
        for (const element of bindings.elements) found.add(element);
    } else if (ts.isVariableStatement(statement)) {
      const collect = (declaration) => {
        found.add(declaration);
        if (!ts.isIdentifier(declaration.name))
          for (const element of declaration.name.elements)
            if (!ts.isOmittedExpression(element)) collect(element);
      };
      for (const declaration of statement.declarationList.declarations)
        collect(declaration);
    } else found.add(statement);
  }
  return found;
}

/** Names a top-level declaration introduces. */
function declaredNames(statement) {
  if (ts.isVariableStatement(statement)) {
    const names = [];
    const collect = (name) => {
      if (ts.isIdentifier(name)) names.push(name.text);
      else
        for (const element of name.elements)
          if (!ts.isOmittedExpression(element)) collect(element.name);
    };
    for (const declaration of statement.declarationList.declarations)
      collect(declaration.name);
    return names;
  }
  if (
    (ts.isFunctionDeclaration(statement) ||
      ts.isClassDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      ts.isEnumDeclaration(statement)) &&
    statement.name
  )
    return [statement.name.text];
  return [];
}

/** Assignment targets anywhere in a node (x = ..., x += ..., x++, ...). */
function assignedNames(node) {
  const names = new Set();
  const visit = (current) => {
    if (
      ts.isBinaryExpression(current) &&
      current.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      current.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      ts.isIdentifier(current.left)
    )
      names.add(current.left.text);
    if (
      (ts.isPrefixUnaryExpression(current) ||
        ts.isPostfixUnaryExpression(current)) &&
      (current.operator === ts.SyntaxKind.PlusPlusToken ||
        current.operator === ts.SyntaxKind.MinusMinusToken) &&
      ts.isIdentifier(current.operand)
    )
      names.add(current.operand.text);
    ts.forEachChild(current, visit);
  };
  visit(node);
  return names;
}

/** One import declaration narrowed to `keep`, or '' when nothing is kept. */
function narrowImport(statement, text, keep) {
  const clause = statement.importClause;
  const from = text.slice(
    statement.moduleSpecifier.getStart(),
    statement.moduleSpecifier.end,
  );
  if (!clause) return ''; // side-effect imports belong to the helper only
  const typeOnly = clause.isTypeOnly ? 'type ' : '';
  const parts = [];
  if (clause.name && keep.has(clause.name.text)) parts.push(clause.name.text);
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) {
    if (keep.has(bindings.name.text)) parts.push(`* as ${bindings.name.text}`);
  } else if (bindings) {
    const named = bindings.elements
      .filter((element) => keep.has(element.name.text))
      .map((element) => text.slice(element.getStart(), element.end));
    if (named.length) parts.push(`{ ${named.join(', ')} }`);
  }
  if (!parts.length) return '';
  return `import ${typeOnly}${parts.join(', ')} from ${from};`;
}

/** Contiguous groups of `weights`, `parts` of them, minimising the heaviest. */
export function contiguousGroups(weights, parts) {
  if (weights.length < parts)
    throw new Error(`${weights.length} tests cannot fill ${parts} parts`);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let low = Math.max(...weights);
  let high = total;
  const fits = (limit) => {
    let count = 1;
    let load = 0;
    for (const weight of weights) {
      if (load + weight > limit) {
        count += 1;
        load = 0;
      }
      load += weight;
    }
    return count <= parts;
  };
  while (high - low > 1e-6) {
    const mid = (low + high) / 2;
    if (fits(mid)) high = mid;
    else low = mid;
  }
  // Greedy fill at the best limit, then make sure every part has a test.
  const groups = [[]];
  let load = 0;
  weights.forEach((weight, index) => {
    const remainingTests = weights.length - index;
    const remainingParts = parts - groups.length;
    if (
      groups.at(-1).length &&
      (load + weight > high + 1e-6 || remainingTests <= remainingParts)
    ) {
      groups.push([]);
      load = 0;
    }
    groups.at(-1).push(index);
    load += weight;
  });
  if (groups.length !== parts)
    throw new Error(`grouping made ${groups.length} parts, not ${parts}`);
  return groups;
}

export function splitTestFile({ file, parts, suite, seconds, helper }) {
  const text = readFileSync(file, 'utf8');
  const program = ts.createProgram([file], {
    noResolve: true,
    noLib: true,
    allowJs: false,
    target: ts.ScriptTarget.Latest,
  });
  const source = program.getSourceFile(file);
  const checker = program.getTypeChecker();
  const topLevel = topLevelDeclarations(source);
  const base = basename(file, '.test.ts');
  const helperPath = helper ?? join('test/helpers', `${base}-suite.ts`);
  const tagMatch =
    /^\/\/ postgres-suite: ([a-z0-9-]+)(?: \(estimate (\d+) s\))?\n/u.exec(
      text,
    );

  const imports = [];
  const tests = [];
  const shared = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) imports.push(statement);
    else if (testTitle(statement) !== undefined) tests.push(statement);
    else shared.push(statement);
  }
  if (tests.length < parts)
    throw new Error(
      `${file} has ${tests.length} top-level tests, fewer than ${parts}`,
    );

  const sharedNames = new Set(shared.flatMap(declaredNames));
  for (const statement of tests)
    for (const name of assignedNames(statement))
      if (sharedNames.has(name))
        throw new Error(
          `${file}: a test assigns the shared top-level name ${name}; an import cannot be assigned`,
        );

  // The leading comment block of the file (after the tag) documents the suite.
  const firstStatement = source.statements[0];
  const leading = text
    .slice(tagMatch ? tagMatch[0].length : 0, firstStatement.getStart())
    .trim();

  const testWeights = tests.map(
    (statement) => seconds?.[testTitle(statement)] ?? 1,
  );
  const groups = contiguousGroups(testWeights, parts);
  const totalWeight = testWeights.reduce((sum, weight) => sum + weight, 0);
  const estimate =
    tagMatch?.[2] === undefined ? undefined : Number(tagMatch[2]);
  const suiteId = suite ?? tagMatch?.[1];

  const sharedText = shared.map((statement) => {
    const body = text.slice(statement.getFullStart(), statement.end);
    if (!declaredNames(statement).length) return body;
    // Add `export` before the declaration keyword, after its own comments.
    const start = statement.getStart() - statement.getFullStart();
    return `${body.slice(0, start)}export ${body.slice(start)}`;
  });
  const helperUses = new Set(
    shared.flatMap((statement) => [...usedNames(statement, checker, topLevel)]),
  );
  const helperImports = imports
    .map((statement) =>
      statement.importClause
        ? narrowImport(statement, text, helperUses)
        : text.slice(statement.getStart(), statement.end),
    )
    .filter(Boolean);
  const helperDir = dirname(helperPath);
  const rebase = (specifier) => {
    if (!specifier.startsWith('.')) return specifier;
    const target = join(dirname(file), specifier);
    const next = relative(helperDir, target).split('\\').join('/');
    return next.startsWith('.') ? next : `./${next}`;
  };
  const rebased = (line) =>
    line.replace(/ from '([^']+)';$/u, (_, spec) => ` from '${rebase(spec)}';`);
  const outputs = [];
  outputs.push({
    path: helperPath,
    text: `/**\n * CI-SPEED-1: the shared world of ${relative(helperDir, file).split('\\').join('/')}'s parts,\n * moved here unchanged when the file was split by top-level test\n * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.\n */\n${leading ? `${leading}\n` : ''}${helperImports.map(rebased).join('\n')}\n${sharedText.join('')}\n`,
  });

  const helperSpecifier = (partPath) => {
    const next = relative(dirname(partPath), helperPath)
      .replace(/\.ts$/u, '.js')
      .split('\\')
      .join('/');
    return next.startsWith('.') ? next : `./${next}`;
  };
  groups.forEach((group, index) => {
    const partPath = join(dirname(file), `${base}-part-${index + 1}.test.ts`);
    const partTests = group.map((testIndex) => tests[testIndex]);
    const uses = new Set(
      partTests.flatMap((statement) => [
        ...usedNames(statement, checker, topLevel),
      ]),
    );
    const partImports = imports
      .filter((statement) => statement.importClause)
      .map((statement) => narrowImport(statement, text, uses))
      .filter(Boolean);
    const typeNames = new Set(
      shared
        .filter(
          (statement) =>
            ts.isInterfaceDeclaration(statement) ||
            ts.isTypeAliasDeclaration(statement),
        )
        .flatMap(declaredNames),
    );
    const fromHelper = [...sharedNames]
      .filter((name) => uses.has(name))
      .sort()
      .map((name) => (typeNames.has(name) ? `type ${name}` : name));
    const share = group.reduce(
      (sum, testIndex) => sum + testWeights[testIndex],
      0,
    );
    const partEstimate =
      estimate === undefined
        ? undefined
        : Math.max(1, Math.round((estimate * share) / totalWeight));
    const tag = suiteId
      ? `// postgres-suite: ${suiteId}${partEstimate === undefined ? '' : ` (estimate ${partEstimate} s)`}\n`
      : '';
    const body = partTests
      .map((statement) => text.slice(statement.getFullStart(), statement.end))
      .join('');
    outputs.push({
      path: partPath,
      text: `${tag}/**\n * CI-SPEED-1: part ${index + 1} of ${parts} of ${base}.test.ts, split by top-level\n * test with no test changed; the shared world is ${relative(dirname(partPath), helperPath).split('\\').join('/')}.\n */\n${partImports.join('\n')}\n${fromHelper.length ? `import { ${fromHelper.join(', ')} } from '${helperSpecifier(partPath)}';` : `import '${helperSpecifier(partPath)}';`}\n${body}\n`,
      titles: partTests.map(testTitle),
    });
  });
  return outputs;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const options = parseArgs(process.argv.slice(2));
  const outputs = splitTestFile(options);
  for (const output of outputs) writeFileSync(output.path, output.text);
  rmSync(options.file);
  for (const output of outputs) {
    console.log(output.path);
    for (const title of output.titles ?? []) console.log(`  ${title}`);
  }
}
