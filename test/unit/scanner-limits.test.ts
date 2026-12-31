/**
 * FILE-ROOM-1: a virus scanner that leaves large files out and calls them clean
 * is trusted with none. No scanner runs here; what clamd answers is played.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';

import {
  saysWhatItLeftOut,
  scannerProbe,
} from '../../apps/api/src/scanner-limits.js';
import type { DocumentScanner } from '../../packages/postgres-provider/src/document-content.js';

const MiB = 1024 * 1024;

test('what a scanner is asked with is small, and its bad part lies in one file of more than our own check lets through', async () => {
  const probe = await scannerProbe();
  assert.ok(probe.length < 4 * MiB);
  assert.equal(probe.readUInt16LE(8), 8, 'the outer file is packed');
  const size = probe.readUInt32LE(22);
  assert.ok(size > 512 * MiB);
  const name = probe.readUInt16LE(26);
  const inner = inflateRawSync(
    probe.subarray(30 + name, 30 + name + probe.readUInt32LE(18)),
  );
  assert.equal(inner.length, size);
  assert.ok(inner.indexOf('ANTIVIRUS-TEST-FILE') > 512 * MiB);
  assert.equal(await scannerProbe(), probe);
});

test('a scanner that calls it clean gets no file; one that says so is asked once; one that is away is asked again', async () => {
  let answer: boolean | Error = true;
  let asked = 0;
  const said: string[] = [];
  const scanner: DocumentScanner = {
    mode: 'real',
    label: 'played',
    policyVersion: 'played/v1',
    scan() {
      asked++;
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve({ clean: answer, digest: '' });
    },
  };
  const trusted = saysWhatItLeftOut(scanner, (sentence) => said.push(sentence));
  await assert.rejects(
    trusted(),
    { status: 503 },
    'a scanner that leaves files out was trusted',
  );
  assert.match(said[0]!, /AlertExceedsMax yes/u);
  answer = new Error('away');
  await assert.rejects(trusted(), /away/u);
  answer = false;
  await trusted();
  await trusted();
  assert.equal(asked, 3);
});
