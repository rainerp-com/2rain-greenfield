import type { IncomingMessage, ServerResponse } from 'node:http';
import type pg from 'pg';
import { escapeHtml } from '../../web/src/html.js';
import {
  DOCUMENT_BLOB_MAX_BYTES,
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_LARGE_BYTES,
  transferMilliseconds,
} from '../../../packages/canonical-model/src/documents.js';
import {
  fileTakenIn,
  mostOnTheWay,
} from '../../../packages/postgres-provider/src/file-taken-in.js';
import {
  documentDigest,
  type StagedDocumentScanner,
} from '../../../packages/postgres-provider/src/document-content.js';
import { DocumentRequestError } from '../../../packages/runtime/src/document-gateway.js';
import { check, cookieValue, csrf, digest, json } from './staff-protocol.js';
import type { ContactRealm } from './contact-identity.js';
import { WHOLE_ID } from '../../../packages/canonical-model/src/record-id.js';

// X14 slice 2 · Submit files on the contact origin. PostgreSQL resolves the
// session, grant, recipient and company inside every call; this process never
// chooses a record, field or company. Bytes reach a version only after the
// separate scanner process inspected the staged copy and publication rechecked
// the live grant.
const sessionCookie = '__Host-contact-session';
const contentTypes = new Set<string>(DOCUMENT_CONTENT_TYPES);

export const contactUploadScript = `
const csrfToken=document.querySelector('meta[name=csrf]').content;
const grant=location.pathname.split('/').pop();
const keys=new Map();
const show=(form,r)=>{const s=form.querySelector('[role=status]');s.textContent='Received · '+r.fileName+' · receipt '+r.receipt+' · '+r.submittedAt;
  form.querySelector('input').hidden=true;form.querySelector('button').hidden=true;};
for(const form of document.querySelectorAll('form[data-category]')){
  form.addEventListener('submit',async e=>{
    e.preventDefault();const file=form.querySelector('input').files[0],status=form.querySelector('[role=status]'),button=form.querySelector('button');
    if(!file){status.textContent='Choose a file first.';return;}
    if(!keys.has(form))keys.set(form,crypto.randomUUID());
    button.disabled=true;status.textContent='Uploading and checking the file…';
    try{
      const sent=await fetch('/upload/'+grant,{method:'POST',credentials:'same-origin',redirect:'error',body:file,headers:{
        'content-type':file.type||'application/octet-stream','x-contact-csrf':csrfToken,'x-upload-category':form.dataset.category,
        'x-upload-key':keys.get(form),'x-upload-name':encodeURIComponent(file.name)}});
      if(sent.status===422){keys.delete(form);status.textContent='This file did not pass screening. Choose another file.';return;}
      if(!sent.ok)throw 0;show(form,await sent.json());
    }catch{status.textContent='This upload is unavailable. Try again, or contact the person who issued the request.';}
    finally{button.disabled=false;}
  });
}`;

interface Slot {
  category: string;
  label: string;
  content_types: string[];
  max_bytes: number;
  receipt: {
    receipt: string;
    fileName: string;
    submittedAt: string;
  } | null;
}

export function contactUploads(
  realm: ContactRealm & { tenantId: string; environmentId: string },
  reader: pg.Pool,
  scanner: StagedDocumentScanner,
) {
  let active = 0;
  let large = false;
  const scope = (handle: string, grant: string) => [
    realm.tenantId,
    realm.environmentId,
    digest(handle),
    realm.generation,
    grant,
  ];
  return {
    // The Task page for a Submit files grant: one form per requested slot.
    async page(
      res: ServerResponse,
      title: string,
      handle: string,
      grant: string,
    ) {
      const { rows } = await reader.query<Slot>(
        'SELECT * FROM platform.contact_upload_status($1,$2,$3,$4,$5)',
        scope(handle, grant),
      );
      check(rows.length);
      const forms = rows
        .map((slot) => {
          const done = slot.receipt
            ? 'Received · ' +
              slot.receipt.fileName +
              ' · receipt ' +
              slot.receipt.receipt +
              ' · ' +
              slot.receipt.submittedAt
            : '';
          return `<form data-category="${escapeHtml(slot.category)}"><h2>${escapeHtml(slot.label)}</h2><label>Choose or take a file<input type="file" name="file" accept="${escapeHtml(slot.content_types.join(','))}"${slot.content_types.some((t) => t.startsWith('image/')) ? ' capture="environment"' : ''}${done ? ' hidden' : ''} required></label><button${done ? ' hidden' : ''}>Upload ${escapeHtml(slot.label.toLowerCase())}</button><p role="status">${escapeHtml(done)}</p></form>`;
        })
        .join('');
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(
        `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="csrf" content="${csrf(handle)}"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/contact.css"><script src="/contact-upload.js" defer></script></head><body><main data-archetype="task"><h1>${escapeHtml(title)}</h1>${forms}</main></body></html>`,
      );
    },
    // POST /upload/<grant>: the body is the file; headers name the slot, the
    // retry key and the file name.
    async upload(req: IncomingMessage, res: ServerResponse, grant: string) {
      const handle = cookieValue(req.headers.cookie, sessionCookie);
      // What a computer does not know, or calls by another name, is told by its
      // bytes; the slot says which kinds it takes.
      const said = req.headers['content-type']?.split(';')[0] ?? '';
      const declared = contentTypes.has(said)
        ? said
        : 'application/octet-stream';
      const category = req.headers['x-upload-category'];
      const key = req.headers['x-upload-key'];
      const name = decodeURIComponent(
        String(req.headers['x-upload-name'] ?? ''),
      )
        .trim()
        .replace(/[\\/\p{Cc}\p{Cf}]/gu, '_');
      check(
        handle &&
          req.headers['x-contact-csrf'] === csrf(handle) &&
          typeof category === 'string' &&
          category.length <= 180 &&
          typeof key === 'string' &&
          WHOLE_ID.test(key) &&
          name.length >= 1 &&
          name.length <= 180,
      );
      // The cookie and its csrf value can be forged together, so the session
      // and its live grant are resolved before any body byte is read or an
      // upload slot is taken. A retry of a filled slot still reads its receipt.
      const { rows: slots } = await reader.query<Slot>(
        'SELECT * FROM platform.contact_upload_status($1,$2,$3,$4,$5)',
        scope(handle, grant),
      );
      const slot = slots.find((s) => s.category === category);
      check(slot);
      const limit = Math.min(DOCUMENT_BLOB_MAX_BYTES, slot.max_bytes);
      const length = req.headers['content-length'];
      const isLarge = !(length && Number(length) <= DOCUMENT_LARGE_BYTES);
      if (isLarge ? large : active >= 2) {
        res.statusCode = 429;
        res.end();
        return;
      }
      if (isLarge) large = true;
      else active++;
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          const part = Buffer.from(chunk as Buffer);
          size += part.length;
          if (size > mostOnTheWay(limit, slot.content_types)) {
            res.statusCode = 413;
            json(res, { message: 'The file exceeds this upload limit.' });
            return;
          }
          chunks.push(part);
        }
        const signal = AbortSignal.timeout(60000 + transferMilliseconds(size));
        const { bytes, contentType, fileName } = await fileTakenIn(
          { bytes: Buffer.concat(chunks), declared, fileName: name },
          { most: limit, takes: slot.content_types },
          signal,
        );
        const staged = await reader.query<{
          upload: string;
          principal: string;
          receipt: unknown;
        }>(
          'SELECT * FROM platform.contact_upload_stage($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [
            ...scope(handle, grant),
            key,
            category,
            fileName,
            contentType,
            bytes,
          ],
        );
        const stage = staged.rows[0];
        check(stage);
        if (stage.receipt) {
          json(res, stage.receipt);
          return;
        }
        // Throws 503 when the scanner is unavailable; nothing publishes.
        const clean = await scanner.scanStaged(
          {
            tenantId: realm.tenantId,
            environmentId: realm.environmentId,
            principalId: stage.principal,
            uploadId: stage.upload,
            digest: documentDigest(bytes),
          },
          signal,
        );
        if (!clean) {
          res.statusCode = 422;
          json(res, { message: 'The file did not pass content screening.' });
          return;
        }
        const published = await reader.query<{ receipt: unknown }>(
          'SELECT platform.contact_upload_publish($1,$2,$3,$4,$5,$6,$7) AS receipt',
          [...scope(handle, grant), key, scanner.policyVersion],
        );
        const receipt = published.rows[0]?.receipt;
        check(receipt);
        json(res, receipt);
      } catch (error) {
        if (res.headersSent) throw error;
        res.statusCode =
          error instanceof DocumentRequestError &&
          [413, 415, 503].includes(error.status)
            ? error.status
            : 403;
        json(res, { message: 'This request is unavailable.' });
      } finally {
        if (isLarge) large = false;
        else active--;
      }
    },
  };
}
export type ContactUploads = ReturnType<typeof contactUploads>;
export function isUploadTask(descriptor: unknown) {
  return (
    typeof descriptor === 'object' &&
    descriptor !== null &&
    (descriptor as { primaryAction?: { operation?: unknown } }).primaryAction
      ?.operation === 'submitRequestedFiles'
  );
}
