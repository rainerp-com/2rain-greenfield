import { escapeHtml } from '../../web/src/html.js';
import { finished } from 'node:stream/promises';
import { ContactTaskSchema } from '../../../packages/canonical-model/src/document-template-schema.js';
import { check, cookie, cookieValue, csrf, digest, json, opaque, readJson, sameOriginPost, secret, secureResponse, clientAddress, } from './staff-protocol.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { canonicalize } from '../../../packages/canonical-model/src/canonicalize.js';
import { captureDigest, intentText, publishedKeySet, sealVerdicts, trustedKeys, verifyReceiptBundle, } from '../../../packages/postgres-provider/src/signature-receipt.js';
import { verifyInstructions, writeReceiptBundle, } from '../../../packages/postgres-provider/src/stored-zip.js';
import { contactUploadScript, isUploadTask, } from './contact-upload-http.js';
const flowCookie = '__Host-contact-flow', sessionCookie = '__Host-contact-session';
// D5: a task page's flow lives as long as the contact session, so a slow
// reader can still sign; enrollment and redeem pages keep ten minutes.
export const CONTACT_SESSION_SECONDS = 86400, CONTACT_FLOW_SECONDS = 600;
// LINK-DAYS-1: said on the page of a link that asks for an answer, to the
// signed-in person of that link only.
const asks = {
    changed: 'This has changed since the link was sent, so this version can no longer be approved or declined. A new link follows from the person who sent it.',
    // CANCELLED-ASKS-1: cancelled, or answered another way.
    over: 'This no longer waits for your answer, so nothing is asked of you. If you did not expect this, contact the person who sent it.',
    passkey: 'To approve or decline today, open the link in your message again and confirm with your passkey.',
    // READ-LINK-90-1: a link that can still be read when its answer is over.
    elsewhere: 'This has already been answered. You can still read it.',
    past: 'The time to answer this is over. You can still read it. Ask for a new one.',
    overtaken: 'A newer one was sent after this, so this one can no longer be approved or declined. You can still read it. Ask for a new one if you did not get it.',
};
/** Whether such a page still has the two answers on it. */
const answerable = ({ outcome, asks: why }) => !outcome &&
    why !== 'over' &&
    why !== 'past' &&
    why !== 'overtaken' &&
    why !== 'elsewhere';
/** What the page says of its link, above the button. */
function besideWords(link) {
    // CANCELLED-ASKS-1: such a page has no answers, so this stands on it at once.
    const over = link.asks === 'over' ? [asks.over] : [];
    const said = !link.sent
        ? [...(link.until ? [`Open until ${link.until}.`] : []), ...over]
        : [
            `Sent on ${link.sent}. You read it as it was sent, until ${link.until} at the latest.`,
            ...(link.newer
                ? [`A newer one was sent to you on ${link.newer}.`]
                : []),
            ...(link.outcome
                ? [
                    `You ${link.outcome === 'approve' ? 'approved' : 'declined'} this on ${link.answered ?? ''}.`,
                ]
                : link.asks === 'over' ||
                    link.asks === 'overtaken' ||
                    link.asks === 'elsewhere'
                    ? [asks[link.asks]]
                    : link.answerUntil
                        ? [
                            link.asks === 'past'
                                ? `You could answer until ${link.answerUntil}. Ask for a new one.`
                                : `You can answer until ${link.answerUntil}.`,
                        ]
                        : []),
        ];
    return said.map((words) => `<p>${escapeHtml(words)}</p>`).join('');
}
const expiredFlow = 'This page was open too long. Reload the page, then sign.';
const script = `
let fragment,reviewed,proofs;
const key=crypto.randomUUID();
const capture=()=>{if(location.hash){fragment=new URLSearchParams(location.hash.slice(1)); history.replaceState(null,'',location.pathname);}};
capture();addEventListener('hashchange',capture);
const form=document.querySelector('form'),status=document.querySelector('[role=status]');
const post=(path,body)=>fetch(path,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json','x-contact-csrf':document.querySelector('meta[name=csrf]').content},body:JSON.stringify(body)});
const decided=r=>{status.textContent=(r.outcome==='approve'?'Approved':'Declined')+' · Decision receipt '+r.decision+' · '+r.decidedAt;
  form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.remove());};
const asks=${JSON.stringify(asks)};
const owed=(why,kept)=>{reviewed=proofs=null;form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.hidden=true);
  if(kept)status.prepend(asks[why]+' ');else status.textContent=asks[why];};
// A lost response or a reload shows the decision already stored for this invitation.
const stored=async()=>{if(!form.querySelector('[value=approve]')&&form.dataset.answered===undefined)return false;const r=await post(location.pathname.replace('/task/','/receipt/'),{});
  if(r.status===409){owed((await r.json()).asks);return true;}
  if(!r.ok)return false;decided(await r.json());return true;};
stored().catch(()=>false);
// Sign links: read, consent, typed name, passkey; then the stored receipt state.
const sign=form.querySelector('[value=sign]'),to=p=>location.pathname.replace('/task/','/'+p+'/');
const show=(q,on)=>{const el=form.querySelector(q);if(el)el.hidden=!on;};
const signed=r=>{const parts=['Signed v'+r.pointerRevision+' on '+r.occurredAt+' · receipt R-'+r.outcome.slice(0,8)];
  if(r.state==='pending')parts.push('Signed — receipt being sealed. Reload in a moment.');
  if(r.state==='unverifiable')parts.push('Signed — the receipt cannot be verified yet. Reload later, or contact the person who sent it.');
  if(r.void)parts.push('Voided by '+r.void.name+' on '+r.void.occurredAt+': '+r.void.reason);
  document.querySelector('#signed').textContent=parts.join(' · ');
  show('#signing',false);show('[value=bundle]',r.state==='sealed');show('[value=reload]',r.state!=='sealed');};
const signedState=async()=>{if(!sign)return false;const r=await post(to('signed'),{});if(!r.ok)return false;signed(await r.json());return true;};
signedState().catch(()=>false);
const signing=async()=>{const r=await post(to('signing'),{});if(!r.ok)throw 0;const c=await r.json();
  if(c.status!=='open'){if(!(await signedState()))throw 'This agreement is not open for signing. Contact the person who sent it.';return;}
  form.querySelector('#consent-title').textContent=c.consent.title;form.querySelector('#consent-text').textContent=c.consent.text;
  form.querySelector('#consent-meta').textContent=[c.slotLabel,c.signerLabel,c.capacityLabel,'Consent revision '+c.consent.revision,'Document '+c.pdfSha256+'…'].filter(Boolean).join(' · ');
  show('#signing',true);};
// Pressing the invitation again on the device that opened it returns to the open page.
const again=async token=>{try{const g=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).grant,to='/task/'+encodeURIComponent(g);
  if(!(await fetch(to,{credentials:'same-origin',redirect:'error'})).ok)return false;fragment=null;location.replace(to);return true;}catch{return false;}};
form.addEventListener('submit',async e=>{
  e.preventDefault();capture();form.querySelectorAll('button').forEach(b=>b.disabled=true);status.replaceChildren();
  try {
    const enroll=location.pathname==='/enroll', token=fragment?.get(enroll?'enroll':'invite');
    if(token){
      const start=await post('/begin',{token,enroll});
      if(!start.ok){if(!enroll&&await again(token))return;throw 0;}
      const options=await start.json();
      const cred=enroll?await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)}):
        await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
      const finish=await post('/finish',{token,credential:cred.toJSON()});if(!finish.ok){if(!enroll&&await again(token))return;throw 0;}
      fragment=null;
      if(enroll){status.textContent='Passkey enrolled. Open the separate invitation to read your update.';form.hidden=true;return;}
      location.replace('/task/'+(await finish.json()).grant);return;
    }
    const choice=e.submitter?.value;
    if(choice==='sign'){
      const name=form.elements.name.value.normalize('NFC').trim();
      if(!name){status.textContent='Type your full name, then press Sign.';return;}
      const open=await post(to('sign-open'),{name});if(!open.ok)throw (await open.json().catch(()=>({}))).expired?'${expiredFlow}':'Read the agreement again, then sign.';
      const begun=await open.json();
      const cred=await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(begun.options)});
      const done=await post(to('sign'),{name,key,authentication:begun.authentication,credential:cred.toJSON()});
      if(!done.ok){if(await signedState().catch(()=>false))return;if((await done.json().catch(()=>({}))).expired)throw '${expiredFlow}';throw 'Your signature was not recorded. Press Sign again and confirm with your passkey.';}
      signed(await done.json());return;
    }
    if(choice==='reload'){if(!(await signedState()))throw 0;return;}
    if(choice==='bundle'){
      const r=await post(to('receipt-bundle'),{});if(!r.ok)throw 'The signed receipt cannot be verified yet. Reload in a moment.';
      const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download='signature-receipt.zip';a.textContent='Save the signed receipt';
      status.append(a);a.click();return;
    }
    if(choice==='approve'||choice==='decline'){
      if(!reviewed||!proofs?.[choice]){status.textContent='Review the issued version first.';return;}
      const sent=await post(location.pathname.replace('/task/','/decide/'),{choice,reviewed,key,proof:proofs[choice]});
      if(!sent.ok){if(await stored().catch(()=>false))return;
        const why=sent.status===409?await sent.json():{};if(why.asks){owed(why.asks);return;}
        if(why.review){reviewed=proofs=null;
          form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.hidden=true);
          status.textContent='This review has expired. Press Review issued version to read it again, then decide.';return;}
        throw 0;}
      decided(await sent.json());return;
    }
    const read=await post(location.pathname.replace('/task/','/read/'),{}); if(!read.ok) throw 0;
    const bytes=await read.blob(),url=URL.createObjectURL(bytes),a=document.createElement('a');
    reviewed=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await bytes.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('');
    proofs={approve:read.headers.get('x-decision-approve'),decline:read.headers.get('x-decision-decline')};
    a.href=url;a.download='published-update.pdf';a.textContent='Save this published update';status.append(a);a.click();
    status.append(document.createTextNode(' · Access receipt '+read.headers.get('x-access-receipt')));
    const why=read.headers.get('x-decision-asks');if(why)owed(why,true);
    if(proofs?.approve&&proofs.decline) form.querySelectorAll('[value=approve],[value=decline]').forEach(b=>b.hidden=false);
    if(sign)await signing();
  }catch(error){status.textContent=typeof error==='string'?error:'This request is unavailable. Contact the person who issued it.';}
  finally{form.querySelectorAll('button').forEach(b=>b.disabled=false);}
});`;
const style = 'body{max-width:32rem;margin:3rem auto;padding:0 1rem;font:1rem/1.5 system-ui}button,input{min-height:48px;width:100%;font:inherit;box-sizing:border-box}form:not(.sign){position:sticky;bottom:1rem}';
export function contactTaskHeading(descriptor) {
    return ContactTaskSchema.parse(descriptor).decision.label;
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const plain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const b64u = (v, max) => typeof v === 'string' && v.length <= max && /^[A-Za-z0-9_-]+$/u.test(v);
// A typed name: NFC, trimmed, one line, as the database stores it.
export function validSignerName(v) {
    return (typeof v === 'string' &&
        v.length >= 1 &&
        v.length <= 200 &&
        v.trim() === v &&
        v.normalize('NFC') === v &&
        !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(v));
}
// The browser's PublicKeyCredential.toJSON() for an assertion, nothing more.
export function validAssertion(v) {
    if (!plain(v) || !plain(v.response))
        return false;
    const r = v.response;
    return (Object.keys(v).every((k) => [
        'id',
        'rawId',
        'type',
        'response',
        'clientExtensionResults',
        'authenticatorAttachment',
    ].includes(k)) &&
        Object.keys(r).every((k) => [
            'authenticatorData',
            'clientDataJSON',
            'signature',
            'userHandle',
        ].includes(k)) &&
        b64u(v.id, 1400) &&
        v.rawId === v.id &&
        v.type === 'public-key' &&
        (v.clientExtensionResults === undefined ||
            plain(v.clientExtensionResults)) &&
        (v.authenticatorAttachment === undefined ||
            v.authenticatorAttachment === null ||
            v.authenticatorAttachment === 'platform' ||
            v.authenticatorAttachment === 'cross-platform') &&
        b64u(r.authenticatorData, 4096) &&
        b64u(r.clientDataJSON, 4096) &&
        b64u(r.signature, 1024) &&
        (r.userHandle === undefined || b64u(r.userHandle, 128)));
}
// The 32-byte challenge the assertion answers, from its clientDataJSON.
function assertedChallenge(credential) {
    const response = credential.response;
    const data = JSON.parse(Buffer.from(response.clientDataJSON, 'base64url').toString('utf8'));
    check(plain(data) &&
        typeof data.challenge === 'string' &&
        /^[A-Za-z0-9_-]{43}$/u.test(data.challenge));
    const bytes = Buffer.from(data.challenge, 'base64url');
    check(bytes.length === 32);
    return bytes;
}
const errorLine = (a) => process.stderr.write(JSON.stringify({ level: 'error', service: 'contact', ...a }) + '\n');
const SIGN_ROUTES = new Set([
    'signing',
    'sign-open',
    'sign',
    'signed',
    'receipt-bundle',
]);
export function contactHandler(realm, reader, verification, ingress = [], uploads, receiptRoots = []) {
    const source = clientAddress(ingress);
    let reads = 0;
    // Key rows count only when they chain forward from a configured root.
    const trusted = async () => {
        const rows = (await reader.query('SELECT platform.receipt_key_history() AS keys')).rows[0]?.keys ?? [];
        const keys = trustedKeys(rows, receiptRoots);
        for (const ignored of keys.ignored)
            errorLine({ alarm: 'receipt-key-ignored', ...ignored });
        return keys;
    };
    // The contact's stored signature and any void, with the seals that
    // verified. The contact page never flags a seal (D3: only the office does,
    // inside a staff request); with no root configured nothing verifies.
    const signatureState = async (scope, withDocument) => {
        const rows = (await reader.query('SELECT * FROM platform.contact_signature_receipts($1,$2,$3,$4,$5,$6)', [...scope, withDocument])).rows;
        const signed = rows.find((r) => r.kind === 'signed');
        check(signed);
        const voided = rows.find((r) => r.kind === 'voided');
        const keys = receiptRoots.length ? await trusted() : null;
        const live = signed.seals.filter((s) => !s.flagged);
        const verdicts = keys ? sealVerdicts(signed.receipt, live, keys) : [];
        const ok = new Set(verdicts.filter((v) => v.status === 'ok').map((v) => v.sealId));
        const seals = live.filter((s) => ok.has(s.sealId));
        const r = JSON.parse(signed.receipt.toString('utf8'));
        if (!seals.length && Date.parse(r.occurredAt) < Date.now() - 300000)
            errorLine({ alarm: 'receipt-unsealed', outcomeId: signed.outcome });
        const v = voided
            ? JSON.parse(voided.receipt.toString('utf8'))
            : null;
        // Note 10c: the void receipt and its verified seals travel in the bundle.
        const voidOk = new Set(voided && keys
            ? sealVerdicts(voided.receipt, voided.seals.filter((x) => !x.flagged), keys)
                .filter((x) => x.status === 'ok')
                .map((x) => x.sealId)
            : []);
        return {
            signed,
            keys,
            seals,
            voided: voided
                ? {
                    receipt: voided.receipt,
                    seals: voided.seals
                        .filter((x) => voidOk.has(x.sealId))
                        .map(({ kid, sealedAt, sig }) => ({
                        kid,
                        alg: 'Ed25519',
                        sealedAt,
                        sig,
                    })),
                }
                : null,
            view: {
                // Note 15: a stored seal that does not verify reads "cannot be
                // verified yet", as on the office Record, not "being sealed".
                state: seals.length
                    ? 'sealed'
                    : signed.seals.length
                        ? 'unverifiable'
                        : 'pending',
                outcome: signed.outcome,
                occurredAt: r.occurredAt,
                pointerRevision: r.slot.pointerRevision,
                ...(v && voided
                    ? {
                        void: {
                            outcome: voided.outcome,
                            name: v.signer.displayName,
                            occurredAt: v.occurredAt,
                            reason: v.reason,
                        },
                    }
                    : {}),
            },
        };
    };
    /** The task of this session's own link, and what is said beside it. */
    const taskOf = async (scope) => {
        const { rows } = await reader.query('SELECT task FROM platform.contact_task($1,$2,$3,$4,$5)', scope);
        const { link, ...task } = rows[0]?.task ?? {};
        return { link, task };
    };
    return async (req, res) => {
        secureResponse(res);
        try {
            check(req.headers.host === new URL(realm.origin).host);
            const path = req.url;
            // X14 slice 2: a Submit files grant posts its file bytes, not JSON.
            const upload = /^\/upload\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u.exec(path ?? '');
            if (upload && uploads) {
                sameOriginPost(req, realm.origin);
                await uploads.upload(req, res, upload[1]);
                return;
            }
            if (req.method === 'GET' && path === '/contact-upload.js' && uploads) {
                res.setHeader('content-type', 'text/javascript');
                res.end(contactUploadScript);
                return;
            }
            const address = /^\/(task|read|decide|receipt|signing|sign-open|sign|signed|receipt-bundle)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u.exec(path ?? '');
            if (req.method === 'GET') {
                if (path === '/contact.js' || path === '/contact.css') {
                    const js = path.endsWith('.js');
                    res.setHeader('content-type', js ? 'text/javascript' : 'text/css');
                    res.end(js ? script : style);
                    return;
                }
                if (path === '/.well-known/northstar-receipt-keys.json') {
                    res.setHeader('content-type', 'application/json');
                    res.end(JSON.stringify(publishedKeySet(await trusted())));
                    return;
                }
                check(path === '/' || path === '/enroll' || address?.[1] === 'task');
                const flow = secret(), handle = cookieValue(req.headers.cookie, sessionCookie);
                const task = address?.[1] === 'task';
                check(!task || handle);
                let title = path === '/enroll'
                    ? 'Enroll your contact passkey'
                    : 'Open your published update';
                let action = path === '/enroll' ? 'Create passkey' : 'Continue with passkey';
                let decide = false, sign = false, link = {};
                if (task) {
                    const shown = await taskOf([
                        realm.tenantId,
                        realm.environmentId,
                        digest(handle),
                        realm.generation,
                        address[2],
                    ]);
                    const descriptor = ContactTaskSchema.parse(shown.task);
                    link = shown.link ?? {};
                    title = descriptor.decision.label;
                    if (isUploadTask(descriptor)) {
                        check(uploads);
                        await uploads.page(res, title, handle, address[2]);
                        return;
                    }
                    decide = descriptor.primaryAction.operation === 'decideIssuedVersion';
                    sign = descriptor.primaryAction.operation === 'signIssuedVersion';
                    action =
                        decide && answerable(link)
                            ? 'Review issued version'
                            : sign
                                ? 'Read agreement'
                                : 'Read published update';
                }
                res.setHeader('set-cookie', cookie(flowCookie, flow, task ? CONTACT_SESSION_SECONDS : CONTACT_FLOW_SECONDS));
                res.setHeader('content-type', 'text/html; charset=utf-8');
                res.end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="csrf" content="${csrf(task ? handle : flow)}"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/contact.css"><script src="/contact.js" defer></script></head><body><main data-archetype="task"><h1>${escapeHtml(title)}</h1>${besideWords(link)}<p role="status"></p><p id="signed" aria-live="polite"></p><form${sign ? ' class="sign"' : ''}${link.outcome ? ' data-answered' : ''}><button value="read">${action}</button>${decide && answerable(link) ? '<button value="approve" hidden>Approve this version</button><button value="decline" hidden>Decline this version</button>' : ''}${sign ? '<section id="signing" hidden><h2 id="consent-title"></h2><p id="consent-text"></p><p id="consent-meta"></p><label>Type your full name<input name="name" maxlength="200" autocomplete="name"></label><button value="sign">Sign</button></section><button value="bundle" hidden>Download signed receipt</button><button value="reload" hidden>Reload</button>' : ''}</form></main></body></html>`);
                return;
            }
            sameOriginPost(req, realm.origin);
            const flow = cookieValue(req.headers.cookie, flowCookie);
            const input = await readJson(req);
            if (address?.[1] === 'read') {
                const handle = cookieValue(req.headers.cookie, sessionCookie);
                check(handle &&
                    req.headers['x-contact-csrf'] === csrf(handle) &&
                    !Object.keys(input).length);
                if (reads >= 2) {
                    res.statusCode = 429;
                    res.end();
                    return;
                }
                reads++;
                try {
                    // One autocommitted statement. PostgreSQL commits the access fact
                    // before node-postgres resolves and the first byte can be written.
                    const result = await reader.query('SELECT bytes,receipt FROM platform.contact_read($1,$2,$3,$4,$5)', [
                        realm.tenantId,
                        realm.environmentId,
                        digest(handle),
                        realm.generation,
                        address[2],
                    ]);
                    const row = result.rows[0];
                    check(row);
                    // X14 Decide: opening a decision issues one single-use challenge
                    // per outcome, bound in PostgreSQL to this session, grant, issued
                    // version and answer. Only their digests are stored.
                    const approve = secret(), decline = secret();
                    const opened = await reader.query('SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7) AS opened', [
                        realm.tenantId,
                        realm.environmentId,
                        digest(handle),
                        realm.generation,
                        address[2],
                        digest(approve),
                        digest(decline),
                    ]);
                    // The two answers only when the record waits for this one, nothing
                    // else is owed and both proofs were really stored; else the paper alone.
                    const { link } = await taskOf([
                        realm.tenantId,
                        realm.environmentId,
                        digest(handle),
                        realm.generation,
                        address[2],
                    ]);
                    if (link?.asks)
                        res.setHeader('x-decision-asks', link.asks);
                    else if (link?.open && opened.rows[0]?.opened === true) {
                        res.setHeader('x-decision-approve', approve);
                        res.setHeader('x-decision-decline', decline);
                    }
                    res.setHeader('content-type', 'application/pdf');
                    res.setHeader('content-disposition', 'attachment; filename="published-update.pdf"');
                    res.setHeader('x-access-receipt', row.receipt);
                    if (res.destroyed)
                        return;
                    res.setTimeout(30000, () => res.destroy());
                    res.end(row.bytes);
                    await finished(res, { cleanup: true });
                }
                finally {
                    reads--;
                }
                return;
            }
            if (address && SIGN_ROUTES.has(address[1])) {
                // X14 Sign: the grant, obligation and version are resolved in
                // PostgreSQL from the session; the page sends only the typed name,
                // the passkey assertion and a retry key.
                const handle = cookieValue(req.headers.cookie, sessionCookie);
                const route = address[1];
                const keys = Object.keys(input).sort().join(',');
                check(handle &&
                    req.headers['x-contact-csrf'] === csrf(handle) &&
                    (route === 'sign-open'
                        ? keys === 'name' && validSignerName(input.name)
                        : route === 'sign'
                            ? keys === 'authentication,credential,key,name' &&
                                validSignerName(input.name) &&
                                typeof input.key === 'string' &&
                                uuid.test(input.key) &&
                                typeof input.authentication === 'string' &&
                                uuid.test(input.authentication) &&
                                validAssertion(input.credential)
                            : keys === ''));
                if ((route === 'sign-open' || route === 'sign') && !flow) {
                    // D5: an expired page flow has its own plain sentence.
                    res.statusCode = 403;
                    json(res, { message: expiredFlow, expired: true });
                    return;
                }
                const scope = [
                    realm.tenantId,
                    realm.environmentId,
                    digest(handle),
                    realm.generation,
                    address[2],
                ];
                const context = async () => {
                    const ctx = (await reader.query('SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS context', scope)).rows[0]?.context;
                    check(ctx);
                    return ctx;
                };
                if (route === 'signing') {
                    const ctx = await context();
                    const consent = ctx.consent;
                    check(consent);
                    json(res, {
                        status: ctx.status,
                        pointerRevision: ctx.pointerRevision,
                        consent: {
                            title: consent.title,
                            text: consent.text,
                            revision: consent.revision,
                        },
                        slotLabel: ctx.slotLabel,
                        signerLabel: ctx.signerLabel,
                        capacityLabel: ctx.capacityLabel,
                        pdfSha256: String(ctx.pdfSha256).slice(0, 12),
                    });
                    return;
                }
                if (route === 'sign-open') {
                    check(flow && validSignerName(input.name));
                    const ctx = await context();
                    check(ctx.status === 'open');
                    const capture = captureDigest(input.name);
                    const intent = intentText({
                        grantId: String(ctx.grantId),
                        obligationId: String(ctx.obligationId),
                        pointerRevision: Number(ctx.pointerRevision),
                        position: Number(ctx.position),
                        versionId: String(ctx.versionId),
                        pdfSha256: String(ctx.pdfSha256),
                        consentDigest: String(ctx.consentDigest),
                        outcome: 'sign',
                        captureDigest: capture,
                        nonce: randomBytes(32).toString('base64url'),
                    });
                    const challenge = (await reader.query('SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS challenge', [...scope, 'sign', input.name, Buffer.from(intent, 'utf8')])).rows[0]?.challenge;
                    check(challenge);
                    const begun = await verification('/contact/sign-begin', {
                        flow,
                        handle: digest(handle).toString('hex'),
                        challenge: challenge.toString('base64url'),
                        source: source(req),
                    });
                    check(plain(begun.options) &&
                        typeof begun.authenticationId === 'string' &&
                        uuid.test(begun.authenticationId));
                    json(res, {
                        options: begun.options,
                        authentication: begun.authenticationId,
                        capture: capture.slice(0, 12),
                    });
                    return;
                }
                if (route === 'sign') {
                    check(flow && validAssertion(input.credential));
                    const challenge = assertedChallenge(input.credential);
                    const proof = await verification('/contact/sign-finish', {
                        flow,
                        authentication: input.authentication,
                        credential: input.credential,
                        source: source(req),
                    });
                    check(proof.verified === true &&
                        proof.authenticationId === input.authentication);
                    const draft = (await reader.query('SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS draft', [...scope, challenge, input.authentication, input.name])).rows[0]?.draft;
                    check(draft);
                    // Note 8: the time is proposed after the passkey check, but
                    // contact_sign samples its clock after its lock waits; a wait over
                    // its 5 s bound refuses and stores nothing. The verified ceremony
                    // is spent, so the request re-proposes the time and tries once more.
                    const attempt = async () => {
                        const at = (await reader.query('SELECT platform.signature_proposed_time() AS at')).rows[0]?.at;
                        check(at);
                        const receipt = Buffer.from(canonicalize({
                            ...draft,
                            receiptId: randomUUID(),
                            occurredAt: at,
                        }), 'utf8');
                        return (await reader.query('SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...scope, input.key, challenge, receipt, input.authentication])).rows[0];
                    };
                    const stored = (await attempt()) ?? (await attempt());
                    check(stored);
                    // Up to 10 s for a verified seal, then the page offers a reload.
                    let state = await signatureState(scope, false);
                    for (let waited = 0; state.view.state !== 'sealed' && waited < 10000 && !res.destroyed; waited += 500) {
                        await sleep(500);
                        state = await signatureState(scope, false);
                    }
                    json(res, state.view);
                    return;
                }
                if (route === 'signed') {
                    json(res, (await signatureState(scope, false)).view);
                    return;
                }
                // receipt-bundle: offered only for a receipt with a verified seal.
                if (reads >= 2) {
                    res.statusCode = 429;
                    res.end();
                    return;
                }
                reads++;
                try {
                    check((await signatureState(scope, false)).seals.length);
                    const { signed, keys, seals, voided } = await signatureState(scope, true);
                    check(keys && seals.length && signed.document);
                    const bundle = {
                        receipt: signed.receipt,
                        pdf: signed.document,
                        seals: seals.map(({ kid, sealedAt, sig }) => ({
                            kid,
                            alg: 'Ed25519',
                            sealedAt,
                            sig,
                        })),
                        keys: keys.keys,
                    };
                    check(verifyReceiptBundle(bundle, {
                        keySet: keys.keys,
                        rootKids: receiptRoots,
                    }).ok);
                    const zip = writeReceiptBundle({
                        ...bundle,
                        voided,
                        verifyText: verifyInstructions(receiptRoots),
                    });
                    res.setHeader('content-type', 'application/zip');
                    res.setHeader('content-disposition', 'attachment; filename="signature-receipt.zip"');
                    if (res.destroyed)
                        return;
                    res.setTimeout(30000, () => res.destroy());
                    res.end(zip);
                    await finished(res, { cleanup: true });
                }
                finally {
                    reads--;
                }
                return;
            }
            if (address?.[1] === 'decide' || address?.[1] === 'receipt') {
                // X14 Decide: one outcome over the digest of the bytes the browser
                // reviewed, the server-issued challenge for that outcome and a retry
                // key. The grant, record and move are resolved in PostgreSQL from the
                // session alone. `receipt` reloads a stored decision after a lost
                // response or a refused retry.
                const handle = cookieValue(req.headers.cookie, sessionCookie);
                const receipt = address[1] === 'receipt';
                check(handle &&
                    req.headers['x-contact-csrf'] === csrf(handle) &&
                    (receipt
                        ? !Object.keys(input).length
                        : Object.keys(input).sort().join(',') ===
                            'choice,key,proof,reviewed' &&
                            (input.choice === 'approve' || input.choice === 'decline') &&
                            typeof input.reviewed === 'string' &&
                            /^[0-9a-f]{64}$/u.test(input.reviewed) &&
                            typeof input.proof === 'string' &&
                            /^[a-zA-Z0-9_-]{43}$/u.test(input.proof) &&
                            typeof input.key === 'string' &&
                            /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(input.key)));
                const scope = [
                    realm.tenantId,
                    realm.environmentId,
                    digest(handle),
                    realm.generation,
                    address[2],
                ];
                const result = await reader.query(receipt
                    ? 'SELECT decision,outcome,decided_at FROM platform.contact_decision_receipt($1,$2,$3,$4,$5)'
                    : 'SELECT decision,outcome,decided_at FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)', receipt
                    ? scope
                    : [
                        ...scope,
                        input.key,
                        input.choice,
                        input.reviewed,
                        digest(input.proof),
                    ]);
                const row = result.rows[0];
                const owed = row ? undefined : (await taskOf(scope)).link?.asks;
                if (owed) {
                    res.statusCode = 409;
                    json(res, { asks: owed });
                    return;
                }
                if (!row && !receipt) {
                    // Only this session's own used or expired challenge asks for a new
                    // review; every other refusal stays the generic one.
                    const spent = await reader.query('SELECT platform.contact_decision_challenge_spent($1,$2,$3,$4,$5,$6) AS spent', [...scope, digest(input.proof)]);
                    if (spent.rows[0]?.spent) {
                        res.statusCode = 409;
                        json(res, { review: true });
                        return;
                    }
                }
                check(row);
                json(res, {
                    decision: row.decision,
                    outcome: row.outcome,
                    decidedAt: row.decided_at.toISOString(),
                });
                return;
            }
            check(flow && req.headers['x-contact-csrf'] === csrf(flow));
            check(path === '/begin' || path === '/finish');
            const keys = Object.keys(input).sort().join(',');
            check(path === '/begin'
                ? keys === 'enroll,token' && typeof input.enroll === 'boolean'
                : keys === 'credential,token');
            const result = await verification(path === '/begin' ? '/contact/begin' : '/contact/finish', { ...input, flow, source: source(req) });
            if (path === '/finish' && 'session' in result) {
                res.setHeader('set-cookie', [
                    cookie(sessionCookie, opaque(result.session), CONTACT_SESSION_SECONDS),
                    cookie(flowCookie, '', 0),
                ]);
                json(res, { grant: result.grant });
                return;
            }
            json(res, result);
        }
        catch {
            if (!res.headersSent) {
                res.statusCode = 403;
                json(res, { message: 'This request is unavailable.' });
            }
            else
                res.destroy();
        }
    };
}
