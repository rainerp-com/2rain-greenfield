import ts from 'typescript';

import {
  LOGIC_BLOCK_LIMITS,
  pictureDeclarations,
  type LogicBlockDefinition,
  type LogicBlockOutputPort,
} from '@north-star/canonical-model';

/**
 * SANDBOXED-LOGIC-1: a logic block body is the inside of
 * `function compute(input: Input): Output`, type-checked under strict
 * TypeScript against types generated from its declared ports, with the
 * workflow ban list (no clock, randomness, globals, I/O or code generation)
 * and no handle to anything but its own input.
 */
export const LOGIC_BLOCK_SIGNATURE =
  'function compute(input: Input): Output' as const;

/**
 * The workflow compiler's ban list and more (test/unit/logic-block.test.ts
 * holds it a superset). Kept here so this module imports nothing that can
 * reach a reader, writer or operation.
 */
export const LOGIC_BLOCK_FORBIDDEN_NAMES: ReadonlySet<string> = new Set([
  'arguments',
  'Date',
  'Temporal',
  'performance',
  'crypto',
  'process',
  'require',
  'module',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'navigator',
  'Deno',
  'Bun',
  'std',
  'os',
  'readFile',
  'writeFile',
  'setTimeout',
  'setInterval',
  'globalThis',
  'eval',
  'Function',
  'WebAssembly',
  'WeakRef',
  'FinalizationRegistry',
  'Atomics',
  'SharedArrayBuffer',
  'Promise',
  'Proxy',
  'Intl',
  'random',
  'sdk',
  'compute',
  'constructor',
  '__proto__',
]);
const forbidden = LOGIC_BLOCK_FORBIDDEN_NAMES;

function scalarType(type: LogicBlockOutputPort['type']): string {
  switch (type) {
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'text':
    case 'date':
      return 'string';
    case 'picture':
      return 'Picture';
    case 'rows':
      throw new Error('rows is not a scalar');
  }
}

function portsType(
  ports: readonly LogicBlockOutputPort[],
  readonly: boolean,
): string {
  const mark = readonly ? 'readonly ' : '';
  return `{ ${ports
    .map(
      (port): string =>
        `${mark}${port.key}: ${
          port.type === 'rows'
            ? `${mark}${portsType(port.columns, readonly)}[]`
            : `${scalarType(port.type)}${'optional' in port && port.optional ? ' | null' : ''}`
        };`,
    )
    .join(' ')} }`;
}

/** The declarations the body is checked against; shown to the AI drafter. */
export function logicBlockDeclarations(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs'>,
): string {
  return [
    ...(block.outputs.some(({ type }) => type === 'picture')
      ? [pictureDeclarations()]
      : []),
    `type Input = ${portsType(block.inputs, true)};`,
    `type Output = ${portsType(block.outputs, false)};`,
  ].join('\n');
}

export class LogicBlockCompileRefusal extends Error {
  override readonly name = 'LogicBlockCompileRefusal';
}

export function compileLogicBlock(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs' | 'body'>,
): { readonly executable: string } {
  if (Buffer.byteLength(block.body) > LOGIC_BLOCK_LIMITS.bodyBytes)
    throw new LogicBlockCompileRefusal('The logic block body is too large');
  const fileName = '/logic-block.ts';
  const declarationsName = '/logic-block-ports.d.ts';
  const declarations = logicBlockDeclarations(block);
  const prefix = `${LOGIC_BLOCK_SIGNATURE} {\n`;
  const source = `${prefix}${block.body}\n}`;
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2022.d.ts'],
    types: [],
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    noImplicitReturns: true,
    noEmitOnError: true,
    skipLibCheck: true,
  };
  const file = ts.createSourceFile(fileName, source, options.target!, true);
  const declaration = file.statements[0];
  if (
    file.statements.length !== 1 ||
    !declaration ||
    !ts.isFunctionDeclaration(declaration) ||
    declaration.body?.getStart(file) !== prefix.lastIndexOf('{') ||
    declaration.body.end !== source.length ||
    file.referencedFiles.length ||
    file.typeReferenceDirectives.length ||
    file.libReferenceDirectives.length ||
    file.hasNoDefaultLib
  )
    throw new LogicBlockCompileRefusal(
      'The logic block must fit inside one function body',
    );
  const lint = (node: ts.Node): void => {
    if (ts.isToken(node)) {
      if (
        /@ts-(?:ignore|nocheck|expect-error)\b/u.test(
          source.slice(node.pos, node.getStart(file)),
        )
      )
        throw new LogicBlockCompileRefusal(
          'Compiler suppression is not allowed in a logic block',
        );
    }
    const named =
      (ts.isIdentifier(node) && forbidden.has(node.text)) ||
      (ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        forbidden.has(node.argumentExpression.text)) ||
      (ts.isBindingElement(node) &&
        node.propertyName &&
        ts.isStringLiteralLike(node.propertyName) &&
        forbidden.has(node.propertyName.text)) ||
      (ts.isComputedPropertyName(node) &&
        ts.isStringLiteralLike(node.expression) &&
        forbidden.has(node.expression.text));
    if (
      named ||
      node.kind === ts.SyntaxKind.ImportKeyword ||
      node.kind === ts.SyntaxKind.ExportKeyword ||
      node.kind === ts.SyntaxKind.AsyncKeyword ||
      node.kind === ts.SyntaxKind.AwaitKeyword ||
      node.kind === ts.SyntaxKind.DebuggerStatement ||
      ts.isImportTypeNode(node) ||
      ts.isModuleDeclaration(node)
    )
      throw new LogicBlockCompileRefusal(
        `The logic block uses something it may not: ${node.getText(file).slice(0, 80)}`,
      );
    for (const child of node.getChildren(file)) lint(child);
  };
  lint(declaration.body);

  const host = ts.createCompilerHost(options);
  const defaultLibPath = host.getDefaultLibLocation!();
  const isDefaultLib = (name: string) =>
    name.startsWith(`${defaultLibPath}/`) &&
    /^lib\.[a-z0-9.]+\.d\.ts$/u.test(name.slice(defaultLibPath.length + 1));
  const readFile = host.readFile.bind(host);
  const getSourceFile = host.getSourceFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const declarationFile = ts.createSourceFile(
    declarationsName,
    declarations,
    options.target!,
    true,
  );
  host.readFile = (name) =>
    name === fileName
      ? source
      : name === declarationsName
        ? declarations
        : isDefaultLib(name)
          ? readFile(name)
          : undefined;
  host.fileExists = (name) =>
    name === fileName ||
    name === declarationsName ||
    (isDefaultLib(name) && fileExists(name));
  host.getSourceFile = (name, ...args) =>
    name === fileName
      ? file
      : name === declarationsName
        ? declarationFile
        : isDefaultLib(name)
          ? getSourceFile(name, ...args)
          : undefined;
  const program = ts.createProgram([fileName, declarationsName], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length)
    throw new LogicBlockCompileRefusal(
      ts
        .formatDiagnostics(diagnostics, {
          getCanonicalFileName: (name) => name,
          getCurrentDirectory: () => '/',
          getNewLine: () => '\n',
        })
        .trim()
        .slice(0, 4000),
    );
  let executable: string | undefined;
  program.emit(file, (_path, code) => {
    executable = code;
  });
  if (
    !executable ||
    Buffer.byteLength(executable) > 4 * LOGIC_BLOCK_LIMITS.bodyBytes
  )
    throw new LogicBlockCompileRefusal('The logic block emitted no code');
  return Object.freeze({ executable });
}
