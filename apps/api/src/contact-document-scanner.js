import { createHash } from 'node:crypto';
import { createConnection } from 'node:net';
import { isAbsolute } from 'node:path';
import { DocumentRequestError } from '../../../packages/runtime/src/document-gateway.js';
export function pilotDocumentScanner(socketPath, revision) {
    if (!isAbsolute(socketPath) || !/^[A-Za-z0-9._-]{1,64}$/u.test(revision))
        throw new Error('Configure the local scanner socket and scan policy revision.');
    return {
        mode: 'real',
        label: 'ClamAV',
        policyVersion: 'clamd/' + revision,
        async scan({ bytes, signal }) {
            signal.throwIfAborted();
            const digest = createHash('sha256').update(bytes).digest('hex');
            const length = Buffer.alloc(4);
            length.writeUInt32BE(bytes.length);
            const socket = createConnection({ path: socketPath, signal });
            try {
                socket.write('zINSTREAM\0');
                socket.write(length);
                socket.write(bytes);
                socket.write(Buffer.alloc(4));
                let reply = '';
                for await (const part of socket) {
                    reply += Buffer.from(part).toString('latin1');
                    if (reply.length > 1024)
                        break;
                }
                if (reply === 'stream: OK\0')
                    return { clean: true, digest };
                if (/^stream: [^\0\r\n]+ FOUND\0$/u.test(reply))
                    return { clean: false, digest };
            }
            catch {
                signal.throwIfAborted();
            }
            finally {
                socket.destroy();
            }
            throw new DocumentRequestError(503, 'Document scanning is unavailable.');
        },
    };
}
