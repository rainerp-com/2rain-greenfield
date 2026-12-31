import { request } from 'node:http';
import { isAbsolute } from 'node:path';
import type { StagedDocumentScanner } from '../../../packages/postgres-provider/src/document-content.js';
import {
  DOCUMENT_BLOB_MAX_BYTES,
  transferMilliseconds,
} from '../../../packages/canonical-model/src/documents.js';
import { DocumentRequestError } from '../../../packages/runtime/src/document-gateway.js';

export function stagedScannerClient(
  socketPath: string,
  revision: string,
): StagedDocumentScanner {
  if (!isAbsolute(socketPath) || !/^[A-Za-z0-9._-]{1,64}$/u.test(revision))
    throw new Error('Configure a scanner socket and policy revision.');
  return {
    label: 'ClamAV',
    policyVersion: 'clamd/' + revision,
    scanStaged(binding, signal) {
      return new Promise((resolve, reject) => {
        const unavailable = () =>
          reject(
            new DocumentRequestError(503, 'Document scanning is unavailable.'),
          );
        const req = request(
          {
            socketPath,
            path: '/scan',
            method: 'POST',
            signal: AbortSignal.any([
              signal,
              AbortSignal.timeout(
                30000 + transferMilliseconds(DOCUMENT_BLOB_MAX_BYTES),
              ),
            ]),
          },
          (res) => {
            res.resume();
            res.once('end', () =>
              res.statusCode === 204
                ? resolve(true)
                : res.statusCode === 422
                  ? resolve(false)
                  : res.statusCode === 409
                    ? reject(
                        new DocumentRequestError(
                          409,
                          'This file is no longer waiting. Add it again.',
                        ),
                      )
                    : unavailable(),
            );
            res.once('error', unavailable);
          },
        );
        req.once('error', unavailable);
        req.end(JSON.stringify({ ...binding, revision }));
      });
    },
  };
}
