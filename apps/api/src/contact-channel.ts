import { createHmac, timingSafeEqual } from 'node:crypto';
import { request } from 'node:https';
import { check } from './staff-protocol.js';
import type { ContactVerification } from './contact-http.js';

function channelMac(key: Buffer, path: string, input: Record<string, unknown>) {
  return createHmac('sha256', key)
    .update(path)
    .update('\0')
    .update(JSON.stringify(input))
    .digest();
}
export function verifyContactChannel(
  key: Buffer,
  path: string,
  input: Record<string, unknown>,
  value: unknown,
) {
  check(
    typeof value === 'string' &&
      /^[a-f0-9]{64}$/u.test(value) &&
      timingSafeEqual(channelMac(key, path, input), Buffer.from(value, 'hex')),
  );
}
export function contactBackchannel(
  origin: string,
  key: Buffer,
  ca?: Buffer,
): ContactVerification {
  check(key.length >= 32);
  return (path, input) =>
    new Promise((resolve, reject) => {
      const req = request(
        new URL(path, origin),
        {
          method: 'POST',
          ca,
          signal: AbortSignal.timeout(10000),
          headers: {
            'content-type': 'application/json',
            'x-contact-channel': channelMac(key, path, input).toString('hex'),
          },
        },
        (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('error', reject);
          res.on('data', (value: string) => {
            body += value;
            if (body.length > 65536)
              res.destroy(new Error('Contact verification refused.'));
          });
          res.on('end', () => {
            try {
              check(res.statusCode === 200);
              resolve(JSON.parse(body) as Record<string, unknown>);
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      req.on('error', reject);
      req.end(JSON.stringify(input));
    });
}
