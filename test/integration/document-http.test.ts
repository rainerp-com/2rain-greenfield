import assert from 'node:assert/strict';
import childProcess, { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { Socket, type AddressInfo } from 'node:net';
import test from 'node:test';
import { mountDocumentHttp } from '../../apps/web/src/document-http.js';
import type {
  DocumentGateway,
  DocumentMetadata,
} from '../../packages/runtime/src/document-gateway.js';
import type { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';

test(
  'the file transport caps reads and uploads independently before handing off bytes',
  { timeout: 10_000 },
  async () => {
    const entry = {
      run(_request: unknown, handler: (view: unknown) => Promise<void>) {
        return handler({});
      },
    } as AuthenticatedRequestRuntimeEntryAdapter;
    const metadata: DocumentMetadata = {
      linkId: 'link',
      versionId: 'version',
      fieldId: null,
      categoryId: null,
      fileName: 'file.png',
      contentType: 'image/png',
      byteLength: 1,
    };
    const gate = Promise.withResolvers<void>();
    const twoReads = Promise.withResolvers<void>();
    const twoWrites = Promise.withResolvers<void>();
    let reads = 0;
    let writes = 0;
    const gateway: DocumentGateway = {
      scannerLabel: 'test',
      async list() {
        return [];
      },
      async upload() {
        if (++writes === 2) twoWrites.resolve();
        await gate.promise;
        return metadata;
      },
      async read(_view, _target, _link, _version, deliver) {
        if (++reads === 2) twoReads.resolve();
        await gate.promise;
        deliver(metadata, Buffer.of(1));
      },
    };
    const handle = mountDocumentHttp(entry, gateway);
    const server = createServer((request, response) => {
      void handle(
        request,
        response,
        new URL(request.url!, 'http://localhost'),
        true,
      );
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const read = () => fetch(origin + '/?mode=preview');
    const upload = () => fetch(origin + '/?mode=upload', { method: 'POST' });
    const requests = [read(), read(), upload(), upload()];
    try {
      await Promise.all([twoReads.promise, twoWrites.promise]);
      assert.equal((await read()).status, 429);
      assert.equal((await upload()).status, 429);
      assert.deepEqual({ reads, writes }, { reads: 2, writes: 2 });
    } finally {
      gate.resolve();
      const responses = await Promise.all(requests);
      assert.deepEqual(
        responses.map(({ status }) => status),
        [200, 200, 201, 201],
      );
      await Promise.all(responses.map((response) => response.arrayBuffer()));
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  },
);

test('FILE-OFF-1: a file is taken off by a press of the same site only, with the reason in the body', async () => {
  const entry = {
    run(_request: unknown, handler: (view: unknown) => Promise<void>) {
      return handler({});
    },
  } as AuthenticatedRequestRuntimeEntryAdapter;
  const turns: unknown[] = [];
  let open = true;
  const gateway: DocumentGateway = {
    scannerLabel: null,
    list: () => Promise.resolve([]),
    read: () => Promise.reject(new Error('unused')),
    upload: () => Promise.reject(new Error('unused')),
    fileChanges: () =>
      Promise.resolve(
        open
          ? {
              mayTakeOff: [],
              older: false,
              zone: 'America/Edmonton',
              files: [
                {
                  linkId: 'link',
                  versionId: 'version',
                  fileName: 'plate.png',
                  contentType: 'image/png',
                  off: true,
                  may: false,
                  seen: 1,
                  turns: [
                    {
                      off: true,
                      at: '2026-12-15T20:05:00.000Z',
                      by: null,
                      elsewhere: true,
                      reason: 'wrong machine',
                    },
                  ],
                },
              ],
            }
          : null,
      ),
    takesFilesOff: () => Promise.resolve(open),
    turnFile: (_view, _target, turn) => {
      turns.push(turn);
      return Promise.resolve();
    },
  };
  let same = true;
  const handle = mountDocumentHttp(entry, gateway);
  const server = createServer((request, response) => {
    void handle(
      request,
      response,
      new URL(request.url!, 'http://localhost'),
      same,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const press = (mode: string, body: string) =>
    fetch(`${origin}/?mode=${mode}&link=link&seen=1`, { method: 'POST', body });
  try {
    assert.equal((await press('take-off', 'wrong “machine”')).status, 200);
    assert.equal((await press('put-back', '')).status, 200);
    const wanted = [
      { linkId: 'link', off: true, seen: 1, reason: 'wrong “machine”' },
      { linkId: 'link', off: false, seen: 1, reason: '' },
    ];
    assert.deepEqual(turns, wanted);
    assert.equal((await press('take-off', 'x'.repeat(8_001))).status, 422);
    assert.equal(
      (await fetch(`${origin}/?mode=take-off&link=link&seen=1`)).status,
      405,
    );
    same = false;
    assert.equal((await press('take-off', 'from elsewhere')).status, 403);
    assert.deepEqual(turns, wanted, 'a refused press reached the record');
    const told = await fetch(`${origin}/?mode=changes`);
    const [file] = (
      (await told.json()) as { files: { turns: Record<string, unknown>[] }[] }
    ).files;
    assert.deepEqual(file!.turns, [
      {
        off: true,
        reason: 'wrong machine',
        when: file!.turns[0]!.when,
        who: 'somebody at another company',
      },
    ]);
    assert.match(String(file!.turns[0]!.when), /Dec 15, 2026/u);
    // The list of files says whether the part is open; a page asks nothing.
    const list = async () =>
      (await fetch(`${origin}/?mode=list`)).headers.get('x-files-off');
    assert.equal(await list(), '1');
    open = false;
    assert.equal(await list(), null);
    assert.equal((await fetch(`${origin}/?mode=changes`)).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

function pdfWithPageTree(depth: number, nesting = 0) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  for (let index = 0; index < depth; index++)
    objects.push(`<< /Type /Pages /Count 1 /Kids [${index + 3} 0 R] >>`);
  objects.push(
    `<< /Type /Page /Parent ${depth + 1} 0 R /MediaBox [0 0 32 32] >>`,
  );
  if (nesting)
    objects.push(
      '<< /Fixture ' + '['.repeat(nesting) + '0' + ']'.repeat(nesting) + ' >>',
    );
  let source = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [index, object] of objects.entries()) {
    offsets.push(String(source.length).padStart(10, '0') + ' 00000 n ');
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = source.length;
  return Buffer.from(
    source +
      `xref\n0 ${offsets.length}\n${offsets.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
}

test('classic PDFs are accepted up to the parser page-tree depth limit', async (t) => {
  const { validateDocumentContent } =
    await import('../../packages/postgres-provider/src/document-content.js');

  assert.equal(
    await validateDocumentContent(pdfWithPageTree(64), 'application/pdf'),
    'application/pdf',
  );
  await assert.rejects(
    validateDocumentContent(pdfWithPageTree(65), 'application/pdf'),
    { status: 415 },
  );
  const entry = './dist/packages/postgres-provider/src/document-content.js';
  await t.test(
    'the compiled provider runs the bounded PDF worker',
    { skip: existsSync(entry) ? false : 'requires the production build' },
    () => {
      const probe = `
        import { register } from 'node:module';
        import { readFileSync } from 'node:fs';
        register('./scripts/production-resolve.mjs', import.meta.url);
        const { validateDocumentContent } = await import(process.argv[1]);
        process.stdout.write(await validateDocumentContent(readFileSync(0), 'application/pdf'));
      `;
      assert.equal(
        execFileSync(
          process.execPath,
          ['--input-type=module', '-e', probe, entry],
          {
            input: pdfWithPageTree(1),
            encoding: 'utf8',
          },
        ),
        'application/pdf',
      );
    },
  );
});

test('parse-time nesting is checked outside the page tree', async () => {
  const { validateDocumentContent } =
    await import('../../packages/postgres-provider/src/document-content.js');
  assert.equal(
    await validateDocumentContent(pdfWithPageTree(1, 10), 'application/pdf'),
    'application/pdf',
  );
  await assert.rejects(
    validateDocumentContent(pdfWithPageTree(1, 65), 'application/pdf'),
    { status: 415 },
  );
});
test('the PDF subprocess inherits the OS resource limits', async (t) => {
  const { validateDocumentContent } =
    await import('../../packages/postgres-provider/src/document-content.js');
  const spawn = childProcess.spawn;
  t.mock.method(
    childProcess,
    'spawn',
    (command: string, args: string[], options: childProcess.SpawnOptions) => {
      const probe = `
      import { readFileSync } from 'node:fs';
      const limits = readFileSync('/proc/self/limits', 'utf8');
      if (!/^Max address space\\s+1073741824\\s+1073741824/m.test(limits) ||
          !/^Max cpu time\\s+4\\s+4/m.test(limits) ||
          !/^Max core file size\\s+0\\s+0/m.test(limits)) process.exitCode = 1;
      for await (const chunk of process.stdin) { void chunk; }
      process.stdout.write('{"pages":1}');
    `;
      return spawn(
        command,
        [...args.slice(0, -1), '--input-type=module', '-e', probe],
        options,
      );
    },
  );
  syncBuiltinESMExports();
  try {
    assert.equal(
      await validateDocumentContent(pdfWithPageTree(1), 'application/pdf'),
      'application/pdf',
    );
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test('the API entry point refuses the demo scanner with an external database URL', () => {
  const started = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'apps/api/src/main.ts'],
    {
      env: {
        ...process.env,
        DATABASE_URL: 'invalid-external-database-url',
        NORTH_STAR_DOCUMENT_DEMO_SCANNER: '1',
        NORTH_STAR_DEV_DATABASE_CONTAINER:
          'dev-composed-app-postgres-docs-1-test',
        PORT: '0',
      },
      encoding: 'utf8',
      timeout: 90_000,
    },
  );
  assert.ifError(started.error);
  assert.equal(started.status, 1, started.stderr);
  assert.match(
    started.stderr,
    /The demo scanner requires a managed local demo database\./u,
  );
});

test(
  'OUTSIDE-1: pictures of a page wait for their turn, and nobody waits behind them',
  { timeout: 10_000 },
  async () => {
    const entry = {
      run(_request: unknown, handler: (view: unknown) => Promise<void>) {
        return handler({});
      },
    } as AuthenticatedRequestRuntimeEntryAdapter;
    let ready = true;
    let now = 0;
    let most = 0;
    let gate = Promise.withResolvers<void>();
    let asked = Promise.withResolvers<void>();
    const gateway: DocumentGateway = {
      scannerLabel: 'test',
      list: () => Promise.resolve([]),
      upload: () => Promise.reject(new Error('unused')),
      // Of a picture only its small copy is ever asked for.
      async smallPicture() {
        most = Math.max(most, ++now);
        asked.resolve();
        await gate.promise;
        now--;
        return ready ? { copy: Buffer.of(1) } : { why: 'waits' };
      },
      async read(_view, _target, link, _version, deliver) {
        deliver(
          {
            linkId: link,
            versionId: 'version',
            fieldId: null,
            categoryId: null,
            fileName: 'file',
            contentType: 'application/pdf',
            byteLength: 1,
          },
          Buffer.of(1),
        );
      },
    };
    const handle = mountDocumentHttp(entry, gateway);
    let arrived = 0;
    const server = createServer((request, response) => {
      arrived++;
      void handle(
        request,
        response,
        new URL(request.url!, 'http://localhost'),
        true,
      );
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const picture = (signal?: AbortSignal) =>
      fetch(origin + '/?mode=picture', signal ? { signal } : {});
    const allArrived = async (count: number) => {
      while (arrived < count)
        await new Promise((resolve) => setTimeout(resolve, 5));
    };
    try {
      // One is read, 64 wait, and the next is told that it is busy.
      const left = new AbortController();
      const gone = picture(left.signal).catch(() => null);
      await asked.promise;
      const waiting = Array.from({ length: 64 }, () => picture());
      await allArrived(65);
      const busy = await picture();
      assert.equal(busy.status, 429);
      const download = await fetch(origin + '/?mode=download&link=download');
      assert.equal(download.status, 200, 'a download waited behind pictures');
      // Whoever leaves while being read gives the place to the next.
      left.abort();
      await gone;
      gate.resolve();
      const all = await Promise.all(waiting);
      assert.deepEqual([...new Set(all.map(({ status }) => status))], [200]);
      assert.equal(all[0]!.headers.get('content-type'), 'image/jpeg');
      // Nothing says what the file was called.
      assert.equal(all[0]!.headers.get('content-disposition'), null);
      assert.equal(most, 1);
      // Who leaves the queue takes no turn with them.
      gate = Promise.withResolvers<void>();
      asked = Promise.withResolvers<void>();
      const first = picture();
      await asked.promise;
      const leaver = new AbortController();
      const before = arrived;
      const quit = picture(leaver.signal).catch(() => null);
      await allArrived(before + 1);
      leaver.abort();
      await quit;
      const last = picture();
      await allArrived(before + 2);
      gate.resolve();
      assert.equal((await first).status, 200);
      assert.equal((await last).status, 200);
      // And one that is not made yet is none.
      ready = false;
      assert.equal((await picture()).status, 404);
      assert.equal((await fetch(origin + '/?mode=preview')).status, 200);
    } finally {
      gate.resolve();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

test(
  'OUTSIDE-1: a response that never gets a connection gives its place back',
  { timeout: 10_000 },
  async () => {
    const entry = {
      run(_request: unknown, handler: (view: unknown) => Promise<void>) {
        return handler({});
      },
    } as AuthenticatedRequestRuntimeEntryAdapter;
    let reads = 0;
    const gateway: DocumentGateway = {
      scannerLabel: null,
      list: () => Promise.resolve([]),
      upload: () => Promise.reject(new Error('unused')),
      read: () => Promise.reject(new Error('unused')),
      smallPicture() {
        reads++;
        return Promise.resolve({ copy: Buffer.of(1) });
      },
    };
    const handle = mountDocumentHttp(entry, gateway, 100);
    // The second of two requests on one connection that is closed early.
    const ask = () => {
      const request = new IncomingMessage(new Socket());
      request.method = 'GET';
      return handle(
        request,
        new ServerResponse(request),
        new URL('http://localhost/?mode=picture'),
        true,
      );
    };
    await ask();
    await ask();
    assert.equal(reads, 2);
  },
);
