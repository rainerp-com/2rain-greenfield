/**
 * The assistant panel (AGENT-3 slice 2): one chat panel on every app page,
 * docked right on desktop and a full-height sheet on narrow screens
 * (ux-grammar decision log). It sits outside SurfaceRuntime under a ratified
 * seam exception, local demo only; it renders no surface and reads no
 * business data itself. Everything it shows comes from the assistant
 * endpoint (`apps/api/src/assistant-endpoint.ts`), which acts as the person.
 *
 * AI-BASE-1: in the local demo it shows many chats (CHAT-1.md, section 1a).
 * Each goes on by itself, whether a page looks or not. The panel holds no
 * truth of its own: it shows what the chat has written down, in that order, and
 * only the words that are just coming in come to it directly.
 *
 * Its script is static text pinned by hash in the page's CSP, like the
 * surface client. It writes model text with `textContent` only (a small
 * Markdown subset: paragraphs, bold, bullets and pipe tables), so nothing the
 * model or a record says becomes markup.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { escapeHtml } from './html.js';
import { registerStaticAsset } from './surface-assets.js';

/** The transport seam the app server mounts: `/?assistant=...` requests. */
export interface AssistantMount {
  handle(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<boolean>;
  /** SIGNIN-KEY-1: what the panel says before anybody types. */
  readonly notice?: string;
  /** AI-BASE-1: many chats that are kept, with their list and their tasks. */
  readonly kept?: boolean;
  /** EXCEL-IN-1: a person can give the chat a file of rows. */
  readonly files?: boolean;
  /** SIGNIN-KEY-1: whether this page's person gets the panel; absent, yes. */
  readonly offered?: (cookie: string | undefined) => Promise<boolean>;
}

/**
 * The only typed answers that approve a plan on screen: a whole, plain yes,
 * with trailing punctuation at most. "Okay, don't ship it" is not one.
 */
export const ASSISTANT_AFFIRMATIVE =
  /^(?:y|yes|yeah|yep|ok|okay|sure|go|go ahead|do it|confirm|approve|yes,? please|yes,? do it)[.!\s]*$/iu;

export const ASSISTANT_PANEL_SCRIPT = String.raw`(() => {
  const root = document.querySelector('[data-assistant-panel]');
  if (!root) return;
  // AI-BASE-1: chats that are kept, many side by side. Without it (the real
  // sign-in), and for a talk with an AI employee, there is one conversation.
  const KEPT = root.hasAttribute('data-assistant-kept');
  const toggle = document.querySelector('[data-assistant-toggle]');
  const part = (name) => root.querySelector('[data-assistant-' + name + ']');
  const log = part('log');
  const form = root.querySelector('form[data-assistant-form]');
  const input = form.querySelector('textarea');
  const send = form.querySelector('button[type=submit]');
  const status = part('status');
  const label = part('step');
  const timer = part('elapsed');
  const stop = part('stop');
  const fresh = part('new');
  const spend = part('spend');
  // What the conversation has spent, in the panel's foot, once it is not zero.
  const showSpend = (usd) => {
    const amount = Number(usd) || 0;
    spend.hidden = amount <= 0;
    spend.textContent = amount <= 0 ? '' : amount < 0.01 ? 'This conversation has used less than USD 0.01.' : 'This conversation has used USD ' + amount.toFixed(2) + '.';
  };
  const key = 'northstar-assistant-conversation';
  const read = (suffix) => {
    try { return sessionStorage.getItem(key + suffix); } catch { return null; }
  };
  const remember = (suffix, value) => {
    try {
      if (value === null) sessionStorage.removeItem(key + suffix);
      else sessionStorage.setItem(key + suffix, value);
    } catch { /* Storage may be unavailable in this tab. */ }
  };
  let employee = read('-employee') || '';
  /** Whether the talk on the screen is one of the kept chats. */
  const kept = () => KEPT && !employee;
  /** Where the number of the talk on the screen is remembered. */
  const slot = () => (kept() ? '-chat' : '');
  let conversation = read(slot());
  let running = false;
  let pending = null;
  let started = 0;
  let ticking = null;
  /** Goes up when another talk is on the screen: what comes late is dropped. */
  let generation = 0;

  const handle = root.querySelector('[role=separator]');
  let preferred = Number(read('-width')) || 420;
  const size = () => {
    const max = Math.max(320, Math.floor(document.documentElement.clientWidth / 2));
    const width = Math.round(Math.min(max, Math.max(320, preferred)));
    document.documentElement.style.setProperty('--assistant-width', width + 'px');
    handle.setAttribute('aria-valuemax', String(max));
    handle.setAttribute('aria-valuenow', String(width));
    return width;
  };
  const resize = (requested) => {
    preferred = requested;
    preferred = size();
    remember('-width', String(preferred));
  };
  handle.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    resize(size() + (event.key === 'ArrowLeft' ? 16 : -16));
  });
  let drag = null;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    handle.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, width: size() };
  });
  handle.addEventListener('pointermove', (event) => {
    if (drag && handle.hasPointerCapture(event.pointerId)) resize(drag.width + drag.x - event.clientX);
  });
  handle.addEventListener('lostpointercapture', () => { drag = null; });
  window.addEventListener('resize', size);
  size();

  // A signed-in page's own token; the demo's pages have none.
  const csrf = document.querySelector('meta[name="erp-csrf"]')?.content;
  const post = (action, body, signal) => fetch('/?assistant=' + action, {
    method: 'POST',
    headers: { ...(csrf ? { 'x-erp-csrf': csrf } : {}), 'content-type': 'application/json', 'x-northstar-assistant': '1' },
    body: JSON.stringify({ screen: { surfaceId: new URLSearchParams(location.search).get('surface') }, ...body, page: location.search }),
    keepalive: action === 'ask' || action === 'say',
    signal,
  });
  const screenNow = () => {
    const params = new URLSearchParams(location.search);
    return params.get('surface') ? { surfaceId: params.get('surface'), recordId: params.get('record') } : null;
  };
  /** The answer, or an error with the sentence that came with it. */
  const wants = async (action, body) => {
    const response = await post(action, body);
    const answer = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.text || 'This did not work. Try again.');
    return answer;
  };
  const element = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const button = (text, cls, press) => {
    const node = element('button', text, cls);
    node.type = 'button';
    node.addEventListener('click', press);
    return node;
  };
  /** Stays at the end, unless the person has scrolled up to read. */
  let follows = true;
  log.addEventListener('scroll', () => {
    follows = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  });
  const scroll = (always) => {
    if (always) follows = true;
    if (follows) log.scrollTop = log.scrollHeight;
  };

  // Bold runs inside one line, as text nodes only.
  const inline = (parent, text) => {
    const parts = text.split('**');
    parts.forEach((part, index) => {
      if (!part) return;
      parent.appendChild(index % 2 === 1 ? element('strong', part) : document.createTextNode(part));
    });
  };
  const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
  const render = (target, text) => {
    target.textContent = '';
    const lines = text.split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1] || '')) {
        const table = element('table');
        const head = element('tr');
        cells(line).forEach((cell) => { const th = element('th'); inline(th, cell); head.appendChild(th); });
        table.appendChild(element('thead')).appendChild(head);
        const body = table.appendChild(element('tbody'));
        index += 2;
        while (index < lines.length && /^\s*\|.*\|\s*$/.test(lines[index])) {
          const row = element('tr');
          cells(lines[index]).forEach((cell) => { const td = element('td'); inline(td, cell); row.appendChild(td); });
          body.appendChild(row);
          index += 1;
        }
        index -= 1;
        target.appendChild(table);
      } else if (/^\s*[-*] /.test(line)) {
        let list = target.lastChild;
        if (!list || list.tagName !== 'UL') list = target.appendChild(element('ul'));
        const item = element('li');
        inline(item, line.replace(/^\s*[-*] /, ''));
        list.appendChild(item);
      } else if (/^#+ /.test(line)) {
        const heading = element('p', null, 'assistant-heading');
        inline(heading, line.replace(/^#+ /, ''));
        target.appendChild(heading);
      } else if (line.trim()) {
        const paragraph = element('p');
        inline(paragraph, line);
        target.appendChild(paragraph);
      }
    }
  };

  /** With a clock it is working, and for how long; else it only waits. */
  const busy = (on, clock = on) => {
    status.hidden = !on;
    stop.hidden = !on;
    timer.hidden = !clock;
    // In a kept chat the box always takes a message, also while it works.
    send.disabled = on && !pending && !kept();
    if (clock && !ticking) {
      timer.textContent = '0 s';
      started = performance.now();
      ticking = setInterval(() => {
        timer.textContent = ((performance.now() - started) / 1000).toFixed(0) + ' s';
      }, 250);
    } else if (!clock && ticking) {
      clearInterval(ticking);
      ticking = null;
    }
  };

  // A card settles once: its buttons go dead and never speak for another plan.
  const settle = (card) => {
    if (pending && pending.card === card) {
      pending = null;
      send.disabled = Boolean(running) && !kept();
    }
    card.setAttribute('data-assistant-settled', '');
    card.querySelectorAll('button').forEach((one) => { one.disabled = true; });
  };
  // Each card answers only for its own conversation, plan and digest.
  const decideCard = async (card, own, approve, typed) => {
    if (card.hasAttribute('data-assistant-settled') || card.hasAttribute('aria-busy')) return;
    card.setAttribute('aria-busy', 'true');
    card.querySelectorAll('button').forEach((one) => { one.disabled = true; });
    try {
      const response = await post('decide', { conversation: own.conversation, planId: own.planId, digest: own.digest, approve, typed });
      if (!response.ok) throw new Error('The decision was not acknowledged.');
      settle(card);
      if (kept() && own.conversation === conversation) follow();
    } catch {
      if (!card.hasAttribute('data-assistant-settled')) {
        card.querySelectorAll('button').forEach((one) => { one.disabled = false; });
        card.appendChild(element('p', 'Your decision could not be sent. Try again.', 'assistant-error'));
        // Words that wait for the answer to another card are not lost.
        if (pending?.card === card) queued = null;
      }
    } finally { card.removeAttribute('aria-busy'); }
  };
  const decide = (approve, typed) => pending ? decideCard(pending.card, pending.own, approve, typed) : undefined;
  const affirmative = new RegExp(${JSON.stringify(ASSISTANT_AFFIRMATIVE.source)}, 'iu');
  let queued = null;

  const planCard = (event) => {
    const card = element('section', null, 'assistant-plan');
    card.setAttribute('data-assistant-plan', event.planId);
    card.appendChild(element('p', 'This needs your yes before it runs:', 'assistant-heading'));
    if (event.company) card.appendChild(element('p', 'In ' + event.company + '.', 'assistant-muted'));
    (event.reasons || []).forEach((reason) => card.appendChild(element('p', reason, 'assistant-muted')));
    // The rest of a long list of reasons: said that it is there, and one press away.
    if (event.more && event.more.length) {
      const more = card.appendChild(element('details'));
      more.setAttribute('data-assistant-more', '');
      more.appendChild(element('summary', event.moreTitle || 'And ' + event.more.length + ' more'));
      event.more.forEach((reason) => more.appendChild(element('p', reason, 'assistant-muted')));
    }
    const list = card.appendChild(element('ol'));
    event.steps.forEach((step) => {
      const item = list.appendChild(element('li', step.text));
      if (step.target) {
        const on = item.appendChild(element('div', 'On: ', 'assistant-muted'));
        const name = on.appendChild(element(step.href ? 'a' : 'span', step.target));
        if (step.href) name.href = step.href;
      }
      if (step.review && step.review.rows.length) {
        // Label and value pairs, as every page that posts shows on a phone: this
        // panel is as narrow on a desktop, and a figure must not be broken.
        const table = item.appendChild(element('table', null, 'review-pairs'));
        table.setAttribute('role', 'table');
        const header = table.createTHead().insertRow();
        for (const label of step.review.columns) {
          const cell = header.appendChild(element('th', label));
          cell.scope = 'col';
        }
        const body = table.createTBody();
        for (const values of step.review.rows) {
          const row = body.insertRow();
          row.setAttribute('role', 'row');
          values.forEach((value, at) => {
            const cell = row.insertCell();
            cell.textContent = value;
            cell.setAttribute('role', 'cell');
            cell.setAttribute('data-column-label', step.review.columns[at] || '');
          });
        }
      }
      for (const input of step.inputs || []) {
        const row = item.appendChild(element('div', null, 'assistant-muted'));
        row.appendChild(element('strong', input.field));
        if (input.type === 'clear') row.appendChild(element('span', ' clears'));
        else {
          row.appendChild(element('span', ' (' + input.type + '): '));
          row.appendChild(element('code', input.value));
        }
      }
    });
    const own = { conversation, planId: event.planId, digest: event.digest };
    card.appendChild(button('Yes, do it', null, () => decideCard(card, own, true))).setAttribute('data-assistant-yes', '');
    card.appendChild(button('No', null, () => decideCard(card, own, false))).setAttribute('data-assistant-no', '');
    pending = { own, card };
    send.disabled = false;
    log.appendChild(card);
    scroll();
  };

  // "Did: ..." with Undo for the conversation's latest change. Shown after
  // an answer, including when the page replays it from history.
  const showDid = (container, change) => {
    if (log.querySelector('[data-assistant-did="' + change.changeId + '"]')) return;
    log.querySelectorAll('[data-assistant-undo]').forEach((one) => { one.disabled = true; });
    const did = container.appendChild(element('p', 'Did: ' + change.summary + '. ', 'assistant-did'));
    did.setAttribute('data-assistant-did', change.changeId);
    if (change.href) {
      const open = did.appendChild(element('a', 'Open'));
      open.href = change.href;
      did.appendChild(document.createTextNode(' '));
    }
    if (!change.undoable) return;
    const owner = conversation;
    const undo = did.appendChild(button('Undo', null, async () => {
      undo.disabled = true;
      const answer = await post('undo', { conversation: owner, changeId: change.changeId });
      const result = await answer.json().catch(() => ({ text: 'Undo failed.' }));
      // A kept chat shows what came of it from what it has written down.
      if (answer.ok && kept()) { if (owner === conversation) follow(); return; }
      did.appendChild(element('span', ' ' + result.text, result.outcome === 'undone' ? 'assistant-muted' : 'assistant-error'));
      if (result.outcome !== 'undone') undo.disabled = false;
    }));
    undo.setAttribute('data-assistant-undo', '');
    scroll();
  };
  /** Only the latest change can be taken back, and only while nothing runs. */
  const undoable = (did, on) => log.querySelectorAll('[data-assistant-did]').forEach((row) => {
    const undo = row.querySelector('[data-assistant-undo]');
    if (undo) undo.disabled = !on || row.dataset.assistantDid !== did?.changeId;
  });

  /** What the AI is saying now; it becomes the answer. */
  let reply = null;
  let streamed = '';
  const replyNow = () => {
    if (!reply) {
      reply = element('div', null, 'assistant-reply');
      reply.setAttribute('data-assistant-reply', '');
      streamed = '';
    }
    if (reply !== log.lastChild) log.appendChild(reply);
    return reply;
  };
  const mine = (text) => {
    const said = log.appendChild(element('div', text, 'assistant-me'));
    said.setAttribute('data-assistant-said', '');
    if (reply) log.appendChild(reply);
    return said;
  };
  /** A message between two chats, with who wrote it. */
  const between = (event) => {
    const box = log.appendChild(element('section', null, 'assistant-between'));
    box.setAttribute('data-assistant-between', event.type);
    const head = box.appendChild(element('p', null, 'assistant-muted'));
    const other = nameNow(event.runId) || event.name || 'a chat without a name';
    head.append(event.type === 'heard' ? 'From the chat ' : event.as === 'opened' ? 'Opened the chat ' : 'To the chat ');
    head.append(button(other, 'assistant-link', () => openChat(event.runId)));
    const words = element('div');
    render(words, event.text);
    if (event.text.length > 400) {
      const more = box.appendChild(element('details'));
      more.appendChild(element('summary', event.text.slice(0, 120).replace(/\s+/g, ' ') + '…'));
      more.appendChild(words);
    } else box.appendChild(words);
    if (reply) log.appendChild(reply);
  };
  const display = (event) => {
    if (event.type === 'said') { mine(event.text); scroll(true); return; }
    if (event.type === 'confirmation') { log.appendChild(element('div', event.text, 'assistant-me')); return; }
    if (event.type === 'heard' || event.type === 'told') { between(event); scroll(); return; }
    if (event.type === 'undo') {
      const did = log.querySelector('[data-assistant-did="' + event.changeId + '"]');
      if (did) did.appendChild(element('span', ' ' + event.text, event.outcome === 'undone' ? 'assistant-muted' : 'assistant-error'));
      return;
    }
    if (event.type === 'step') {
      label.textContent = event.label;
    } else if (event.type === 'delta') {
      replyNow();
      streamed += event.text;
      render(reply, streamed);
      scroll();
    } else if (event.type === 'text') {
      if (streamed) streamed += '\n';
    } else if (event.type === 'plan') {
      planCard(event);
    } else if (event.type === 'decided') {
      const card = log.querySelector('[data-assistant-plan="' + event.planId + '"]');
      if (card) {
        settle(card);
        if (pending?.card === card) pending = null;
        card.appendChild(element('p', event.approved ? 'You said yes.' : 'Not done.', 'assistant-muted'));
      }
    } else if (event.type === 'answer') {
      const answer = replyNow();
      reply = null;
      render(answer, event.text);
      answer.setAttribute('data-assistant-stop-reason', event.stop);
      // Records the answer names; what this turn changed is on the Did row.
      const named = (event.links || []).filter((link) => !link.wrote);
      if (named.length) {
        const links = answer.appendChild(element('p', null, 'assistant-links'));
        named.forEach((link) => {
          const anchor = links.appendChild(element('a', link.label));
          anchor.href = link.href;
        });
      }
      if (event.draft) {
        const draft = answer.appendChild(element('section', null, 'assistant-plan'));
        draft.setAttribute('data-assistant-draft', '');
        draft.appendChild(element('pre', event.draft.diff, 'assistant-diff'));
        const open = draft.appendChild(element('a', 'Review it on the Customize screen'));
        open.href = '/?customize';
      }
      (event.changes || []).forEach((change) => showDid(answer, change));
      showSpend(event.spentUsd);
      scroll();
    } else if (event.type === 'error') {
      const answer = replyNow();
      reply = null;
      answer.appendChild(element('p', event.message, 'assistant-error'));
      (event.changes || []).forEach((change) => showDid(answer, change));
      scroll();
    }
  };
  /** An empty screen, for another talk. */
  const clear = () => {
    generation += 1;
    watching?.abort();
    watching = null;
    pending = null;
    queued = null;
    reply = null;
    streamed = '';
    running = false;
    shown = 0;
    sending = [];
    state = null;
    follows = true;
    busy(false);
    log.replaceChildren();
    showSpend(0);
  };

  // ------------------------------------------------------ one conversation

  const finish = () => {
    pending = null;
    running = false;
    reply = null;
    log.querySelectorAll('[data-assistant-plan]:not([data-assistant-settled])').forEach(settle);
    busy(false);
    scroll();
    if (queued) {
      const next = queued;
      queued = null;
      ask(next);
    }
  };
  // Only a reconnected page polls. Apply the suffix after its last rendered
  // event so a live plan retains its keyboard focus while waiting for a yes.
  const restore = async (owner, version, after = 0, missing = 0) => {
    if (generation !== version) return;
    running = true;
    busy(true);
    try {
      const response = await post('history', { conversation: owner, after });
      if (version !== generation) return;
      if (response.status === 204 || response.status === 409) {
        // Navigation can overtake creation of a just-submitted conversation.
        if (response.status === 204 && missing < 4) {
          setTimeout(() => restore(owner, version, after, missing + 1), 500);
          return;
        }
        conversation = null;
        remember('', null);
        finish();
        return;
      }
      if (!response.ok) throw new Error('Could not reconnect.');
      const now = await response.json();
      if (version !== generation) return;
      now.transcript.forEach(display);
      if (pending && (!now.pending || pending.own.digest !== now.pending.digest)) {
        settle(pending.card);
        pending = null;
      }
      if (now.did && !now.running) showDid(log, now.did);
      undoable(now.did, !now.running);
      if (!now.running) { finish(); return; }
      label.textContent = now.step;
      after += now.transcript.length;
    } catch {
      if (version !== generation) return;
      label.textContent = 'Reconnecting';
    }
    setTimeout(() => restore(owner, version, after), 600);
  };

  const ask = async (text) => {
    const version = ++generation;
    const startId = conversation ? undefined : crypto.randomUUID();
    if (startId) {
      conversation = startId;
      remember('', startId);
    }
    mine(text);
    replyNow();
    scroll(true);
    running = true;
    busy(true);
    label.textContent = 'Starting';
    try {
      const response = await post('ask', { conversation, startId, text, employee: employee || undefined, screen: screenNow() });
      if (!response.ok || !response.body) throw new Error('The assistant did not answer (' + response.status + ').');
      await lines(response, () => version === generation, (event) => {
        if (event.type !== 'conversation') { display(event); return; }
        if (event.id !== conversation) {
          log.replaceChildren();
          reply = null;
          mine(text);
          replyNow();
        }
        conversation = event.id;
        remember('', conversation);
      });
    } catch (error) {
      if (version !== generation) return;
      replyNow().appendChild(element('p', String(error && error.message || error), 'assistant-error'));
    }
    if (version === generation) finish();
  };
  /** One event after the other, as long as somebody wants them. */
  const lines = async (response, wanted, take) => {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (!wanted()) { await reader.cancel().catch(() => undefined); return; }
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        take(JSON.parse(buffer.slice(0, newline)));
        buffer = buffer.slice(newline + 1);
      }
    }
  };

  // ------------------------------------------------------------ many chats

  let chats = [];
  let tasks = [];
  /** What is on the screen of the open chat: how many entries, and how it is. */
  let shown = 0;
  let state = null;
  let watching = null;
  /** Said here, and not yet read back from the chat. */
  let sending = [];
  const nameNow = (id) => chats.find((one) => one.id === id)?.name;
  const draftOf = (id) => '-draft-' + (id || 'new');
  const keepDraft = (id, text) => remember(draftOf(id), text || null);

  /** The open chat, live for as long as something is done in it. */
  const follow = async (missing = 0) => {
    const owner = conversation;
    if (!owner || !kept() || document.hidden) return;
    const version = generation;
    watching?.abort();
    const mineOnly = watching = new AbortController();
    const wanted = () => version === generation && watching === mineOnly;
    let there = true;
    try {
      const response = await post('watch', { conversation: owner, after: shown }, mineOnly.signal);
      if (!wanted()) return;
      there = response.status !== 204;
      if (!response.ok) throw new Error('no answer');
      if (there) await lines(response, wanted, take);
    } catch {
      if (!wanted()) return;
      watching = null;
      label.textContent = 'Reconnecting';
      setTimeout(() => { if (version === generation && !watching) follow(); }, 1500);
      return;
    }
    if (!wanted()) return;
    watching = null;
    // Of another person or company, or not begun yet.
    // The next page can be faster than the word that begins a chat.
    if (!there && missing < 4) { setTimeout(() => { if (version === generation && !watching) follow(missing + 1); }, 500); return; }
    if (!there && !sending.length) { conversation = null; remember('-chat', null); clear(); showTalk(); }
    poll();
  };
  const take = (event) => {
    if (event.type === 'again') {
      log.replaceChildren();
      pending = null; reply = null; streamed = ''; shown = 0;
    } else if (event.type === 'entry') {
      shown += 1;
      const { entry } = event;
      if (entry.type === 'said') {
        const at = sending.findIndex((one) => one.text === entry.text);
        if (at >= 0) sending.splice(at, 1)[0].node.remove();
      }
      // The words that were coming in are in this answer now.
      if (entry.type === 'said' && reply && !streamed) { reply.remove(); reply = null; }
      display(entry);
      sending.forEach(({ node }) => log.appendChild(node));
    } else if (event.type === 'state') {
      state = event;
      if (pending && pending.own.planId !== event.pending?.planId) settle(pending.card);
      log.querySelectorAll('[data-assistant-plan]:not([data-assistant-settled])').forEach((card) => {
        if (card.dataset.assistantPlan !== event.pending?.planId) settle(card);
      });
      if (event.did && event.rests) showDid(log, event.did);
      undoable(event.did, event.rests);
      if (event.step === null && reply) { reply.remove(); reply = null; }
      showTalk();
    } else display(event);
  };

  /** Name, how it stands and whether it takes a word: of the open chat. */
  const showTalk = () => {
    if (!KEPT) return;
    root.toggleAttribute('data-assistant-one', !kept());
    if (!kept()) return;
    const listed = chats.find((one) => one.id === conversation);
    const now = state || listed;
    part('name').textContent = !conversation ? 'New chat' : listed?.name || state?.name || 'New chat';
    part('rename').hidden = !conversation;
    const says = now && ['working', 'needsYou'].includes(now.group);
    running = Boolean(says);
    if (says) label.textContent = now.step || now.says;
    busy(Boolean(says), Boolean(now?.step));
    const over = Boolean(now && now.leadId && now.group === 'done');
    form.hidden = over;
    const ended = part('over');
    ended.hidden = !over;
    if (over) {
      ended.replaceChildren('This chat has done its part. Go on in the chat ');
      ended.append(button(nameNow(now.leadId) || 'that opened it', 'assistant-link', () => openChat(now.leadId)), '.');
    }
    part('empty').hidden = Boolean(conversation) || sending.length > 0;
    part('rows').querySelectorAll('[aria-current]').forEach((one) => one.removeAttribute('aria-current'));
    part('rows').querySelector('[data-chat="' + (conversation || '') + '"] .assistant-chat')?.setAttribute('aria-current', 'true');
  };

  /** Another chat on the screen. The draft of the one before stays with it. */
  const openChat = (id, focus = true) => {
    if (employee) {
      employee = '';
      employeeSelect.value = '';
      remember('-employee', null);
    }
    // Where it is in the place of the talk, the talk comes back.
    if (root.dataset.show === 'chats' || root.clientWidth < 720) pane(null);
    if (id !== conversation || !id) {
      clear();
      conversation = id;
      remember('-chat', id);
      input.value = read(draftOf(id)) || '';
      naming(false);
    }
    showTalk();
    if (focus) input.focus();
    follow();
  };

  const tell = async (text) => {
    const version = generation;
    const began = conversation;
    const id = began || crypto.randomUUID();
    if (!began) { conversation = id; remember('-chat', id); }
    const mineNow = { text, node: mine(text) };
    mineNow.node.classList.add('assistant-sending');
    sending.push(mineNow);
    keepDraft(began, null);
    showTalk();
    scroll(true);
    try {
      const { id: at } = await wants('say', { ...(began ? { conversation: began } : { startId: id }), text, screen: screenNow() });
      if (version !== generation) return;
      if (at !== conversation) { clear(); conversation = at; remember('-chat', at); }
      follow();
      poll();
    } catch (error) {
      const words = String(error && error.message || error);
      const here = version === generation;
      // Nothing that was typed is lost: it goes back where it came from.
      const back = here ? [text, input.value].filter(Boolean).join('\n') : [text, read(draftOf(began))].filter(Boolean).join('\n');
      keepDraft(began, back);
      if (!here) return;
      sending = sending.filter((one) => one !== mineNow);
      mineNow.node.remove();
      if (!began) { conversation = null; remember('-chat', null); }
      input.value = back;
      const said = log.appendChild(element('p', words, 'assistant-error'));
      said.setAttribute('role', 'alert');
      showTalk();
      scroll(true);
    }
  };

  // The list. Rows stay where they are while they are looked at: only what
  // changed is changed, and the keyboard keeps its place.
  const GROUPS = [['needsYou', 'Needs you'], ['working', 'Working'], ['resting', 'Resting'], ['done', 'Done']];
  const SHORT = 8;
  const opened = new Set();
  const ago = (at) => {
    const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (minutes < 1) return 'now';
    if (minutes < 60) return minutes + ' min';
    if (minutes < 60 * 24) return Math.round(minutes / 60) + ' h';
    return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  };
  // A pressed button is off until its answer is there, and the browser takes the
  // keyboard from a button that is off. So its place is kept until then.
  let held = null;
  const switchOff = (one) => {
    if (document.activeElement === one) held = one.dataset.key;
    one.disabled = true;
  };
  const switchOn = (one) => {
    one.disabled = false;
    if (held === one.dataset.key && document.activeElement === document.body) one.focus();
    held = null;
  };
  const keepFocus = (within, change) => {
    const at = document.activeElement;
    const lost = at === document.body && held && within.querySelector('[data-key="' + CSS.escape(held) + '"]');
    const place = within.contains(at) ? at.closest('[data-key]')?.dataset.key : lost ? held : null;
    if (place) held = null;
    const top = within.scrollTop;
    change();
    within.scrollTop = top;
    if (!place || within.contains(document.activeElement)) return;
    const back = within.querySelector('[data-key="' + CSS.escape(place) + '"]');
    // At the top a task cannot go up any more: its row keeps the keyboard.
    (back?.disabled ? back.closest('li')?.querySelector('[data-key]:not(:disabled)') : back)?.focus();
  };
  const keyed = (node, name) => { node.dataset.key = name; return node; };
  let listed = '';
  const showList = () => {
    const find = part('find').value.trim().toLowerCase();
    part('find').hidden = chats.length <= SHORT;
    const now = JSON.stringify([chats.map(({ id, name, says, group, lastAt, leadId }) => [id, name, says, group, ago(lastAt), leadId]), find, [...opened]]);
    if (now === listed) { showTalk(); return; }
    listed = now;
    const rows = part('rows');
    keepFocus(rows, () => {
      rows.replaceChildren();
      const wanted = chats.filter(({ name }) => !find || name.toLowerCase().includes(find));
      for (const [group, title] of GROUPS) {
        const all = wanted.filter((one) => one.group === group);
        if (!all.length) continue;
        const section = rows.appendChild(element('section'));
        section.setAttribute('data-assistant-group', group);
        const id = 'assistant-group-' + group;
        const head = section.appendChild(element('h3', title));
        head.id = id;
        head.appendChild(element('span', String(all.length)));
        const list = section.appendChild(element('ul'));
        list.setAttribute('aria-labelledby', id);
        // What needs somebody, or runs, is never folded away.
        const folded = !find && !opened.has(group) && (group === 'resting' || group === 'done');
        for (const one of folded ? all.slice(0, SHORT) : all) {
          const row = list.appendChild(element('li'));
          row.setAttribute('data-chat', one.id);
          const open = keyed(row.appendChild(button(null, 'assistant-chat', () => openChat(one.id))), one.id);
          open.appendChild(element('span', one.name, 'assistant-chat-name'));
          const by = one.leadId && nameNow(one.leadId);
          open.appendChild(element('span', one.says + ' · ' + ago(one.lastAt) + (by ? ' · opened by ' + by : ''), 'assistant-muted'));
          if (group === 'needsYou' || group === 'working') {
            const end = keyed(row.appendChild(button('Stop', null, () => { switchOff(end); halt(one.id); })), 'stop-' + one.id);
            end.setAttribute('aria-label', 'Stop ' + one.name);
            end.disabled = one.now === 'stopping';
          }
        }
        if (folded && all.length > SHORT)
          keyed(section.appendChild(button('Show all ' + all.length, 'assistant-link', () => { opened.add(group); showList(); })), 'all-' + group);
      }
      if (!rows.children.length)
        rows.appendChild(element('p', find ? 'No chat has this in its name.' : 'No chats yet. What you write begins the first one.', 'assistant-muted'));
      if (chats.length >= 200) rows.appendChild(element('p', 'Only the newest 200 are shown.', 'assistant-muted'));
    });
    const needs = chats.filter(({ group }) => group === 'needsYou').length;
    const works = chats.filter(({ group }) => group === 'working').length;
    part('stop-all').hidden = needs + works === 0;
    for (const badge of [toggle.querySelector('[data-assistant-badge]'), part('needs')]) {
      badge.hidden = needs === 0;
      badge.textContent = needs === 0 ? '' : String(needs);
      badge.setAttribute('aria-label', needs === 1 ? '1 chat needs you' : needs + ' chats need you');
    }
    showTalk();
  };
  const halt = async (id) => {
    await post('stop', { conversation: id }).catch(() => undefined);
    poll();
    if (id === conversation && !watching) follow();
  };

  // The tasks that the person and all their chats share.
  let tasked = '';
  const complain = (words) => {
    const box = part('task-error');
    box.hidden = !words;
    box.textContent = words || '';
  };
  const changeTask = async (what) => {
    complain('');
    try {
      ({ tasks } = await wants('task', what));
      showTasks();
      return true;
    } catch (error) {
      complain(String(error && error.message || error));
      poll();
      return false;
    }
  };
  const showTasks = () => {
    const now = JSON.stringify([tasks, tasks.map(({ runId }) => runId && nameNow(runId))]);
    const open = tasks.filter(({ state: at }) => at === 'open' || at === 'taken');
    const count = part('task-count');
    count.hidden = open.length === 0;
    count.textContent = open.length || '';
    if (now === tasked) return;
    tasked = now;
    const box = part('task-rows');
    const titled = (id) => tasks.find((one) => one.taskId === id)?.title || 'another task';
    const row = (task, at) => {
      const over = task.state === 'done' || task.state === 'dropped';
      const item = element('li');
      item.setAttribute('data-task', task.taskId);
      item.setAttribute('data-state', task.state);
      const tick = keyed(element('input'), 'tick-' + task.taskId);
      tick.type = 'checkbox';
      tick.checked = task.state === 'done';
      tick.setAttribute('aria-label', task.title);
      tick.addEventListener('change', () => { switchOff(tick); changeTask({ do: over ? 'reopen' : 'done', task: task.taskId }).then((done) => { if (!done) { tasked = ''; showTasks(); } }); });
      item.appendChild(tick);
      const words = item.appendChild(element('div'));
      words.appendChild(element('span', task.title, 'assistant-task-name'));
      if (task.note) words.appendChild(element('p', task.note, 'assistant-muted'));
      if (task.state === 'taken') {
        const who = words.appendChild(element('p', null, 'assistant-muted'));
        who.append('With ', button(nameNow(task.runId) || 'a chat', 'assistant-link', () => openChat(task.runId)));
      }
      if (task.state === 'dropped') words.appendChild(element('p', 'Dropped', 'assistant-muted'));
      if (!over && task.waitsFor.length)
        words.appendChild(element('p', (task.stuck ? 'Stuck, because something before it was dropped: ' : 'Waits for: ') + task.waitsFor.map(titled).join(', '), task.stuck ? 'assistant-error' : 'assistant-muted'));
      const does = item.appendChild(element('div', null, 'assistant-task-does'));
      const act = (text, name, what, off) => {
        const one = keyed(does.appendChild(button(text, null, () => { switchOff(one); changeTask({ ...what, task: task.taskId }).then((done) => { if (done) held = null; else switchOn(one); }); })), name + task.taskId);
        one.setAttribute('aria-label', (name === 'up-' ? 'Move up: ' : name === 'down-' ? 'Move down: ' : text + ': ') + task.title);
        one.disabled = Boolean(off);
      };
      if (over) act('Reopen', 'reopen-', { do: 'reopen' });
      else {
        const next = open[at + 1];
        const after = next && tasks[tasks.indexOf(next) + 1];
        act('↑', 'up-', { do: 'move', before: open[at - 1]?.taskId }, at === 0);
        act('↓', 'down-', { do: 'move', before: after ? after.taskId : null }, !next);
        act('Drop', 'drop-', { do: 'drop' });
      }
      return item;
    };
    keepFocus(box, () => {
      const older = box.querySelector('details')?.open;
      box.replaceChildren();
      const list = box.appendChild(element('ol'));
      open.forEach((task, at) => list.appendChild(row(task, at)));
      if (!open.length) list.replaceWith(element('p', 'Nothing is open. You and your chats can add tasks here.', 'assistant-muted'));
      const over = tasks.filter((task) => !open.includes(task)).reverse();
      if (!over.length) return;
      const past = box.appendChild(element('details'));
      past.open = Boolean(older);
      past.appendChild(element('summary', 'Over (' + over.length + ')'));
      const done = past.appendChild(element('ul'));
      over.slice(0, 50).forEach((task) => done.appendChild(row(task, 0)));
    });
  };

  let polling = null;
  let polls = 0;
  /** What the list shows; then again after a while. */
  const poll = async () => {
    if (!KEPT) return;
    clearTimeout(polling);
    polling = null;
    const round = ++polls;
    if (document.hidden) return;
    let went = true;
    try {
      const answer = await wants('chats', { tasks: !root.hidden, follows: root.hidden ? undefined : conversation });
      if (round !== polls) return;
      chats = answer.chats;
      if (answer.tasks) { tasks = answer.tasks; showTasks(); }
      showList();
      const own = chats.find((one) => one.id === conversation);
      // Something happened in the open chat while nobody was looking.
      if (own && kept() && !watching && state && !root.hidden && (own.now === 'working' || own.now === 'stopping' || own.lastAt > state.lastAt)) follow();
    } catch { went = false; }
    if (round !== polls) return;
    const alive = chats.some(({ group }) => group === 'needsYou' || group === 'working');
    if (!root.hidden || alive) polling = setTimeout(poll, !went ? 5000 : root.hidden ? 15000 : 2500);
  };

  /** Beside the talk where there is room, else in its place. */
  const pane = (name, focus) => {
    if (!KEPT) return;
    const was = root.dataset.show;
    if (name) root.dataset.show = name; else delete root.dataset.show;
    remember('-show', name === 'tasks' ? name : null);
    part('show-chats').setAttribute('aria-expanded', String(name === 'chats'));
    part('show-tasks').setAttribute('aria-expanded', String(name === 'tasks'));
    if (!focus) return;
    if (name === 'chats') (part('rows').querySelector('[aria-current], button') || part('find')).focus();
    else if (name === 'tasks') part('task-form').elements.title.focus();
    else (was ? part('show-' + was) : input).focus();
  };
  const naming = (on) => {
    part('name-form').hidden = !on;
    part('named').hidden = on;
    if (on) {
      const field = part('name-form').elements.name;
      field.value = nameNow(conversation) || state?.name || '';
      field.select();
    }
  };

  // -------------------------------------------------------------- the panel

  const setOpen = (open, focus = false) => {
    root.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    remember('-open', open ? '1' : '0');
    if (focus) (open ? input : toggle).focus();
    if (KEPT) {
      poll();
      if (open) { if (!watching) follow(); } else { watching?.abort(); watching = null; }
    }
  };
  const load = () => {
    conversation = read(slot());
    if (kept()) { input.value = read(draftOf(conversation)) || ''; showTalk(); }
    else if (conversation) restore(conversation, generation);
    setOpen(read('-open') === '1');
  };
  toggle.addEventListener('click', () => setOpen(root.hidden, true));
  part('close').addEventListener('click', () => setOpen(false, true));

  // AI-EMPLOYEE-S1: ask an AI employee instead of the assistant acting as you.
  // The list comes from the endpoint; choosing one starts a new conversation.
  const employeeSelect = part('employee');
  post('employees', {}).then((r) => (r.ok ? r.json() : { employees: [] })).then((answer) => {
    for (const option of answer.employees || []) {
      employeeSelect.append(element('option', option.name + ' (AI employee)'));
      employeeSelect.lastChild.value = option.id;
    }
    employeeSelect.hidden = !(answer.employees && answer.employees.length);
    const there = [...employeeSelect.options].some((o) => o.value === employee);
    employeeSelect.value = there ? employee : '';
    if (!there) { employee = ''; clear(); load(); }
  }).catch(() => undefined);
  employeeSelect.addEventListener('change', () => {
    employee = employeeSelect.value;
    remember('-employee', employee || null);
    if (employee || !KEPT) fresh.click();
    else openChat(read('-chat'));
    showTalk();
  });

  load();
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    clear();
    preferred = Number(read('-width')) || 420;
    size();
    load();
  });
  document.addEventListener('visibilitychange', () => {
    if (!KEPT) return;
    // A browser allows few open connections: a page nobody sees holds none.
    if (document.hidden) { watching?.abort(); watching = null; clearTimeout(polling); return; }
    poll();
    if (!root.hidden) follow();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || (running && !pending && !kept())) return;
    if (text.length > 4000) {
      log.appendChild(element('p', 'This is too long: at most 4,000 letters at once.', 'assistant-error'));
      scroll(true);
      return;
    }
    input.value = '';
    // Only a whole, plain yes approves the plan on screen. Anything else
    // ("okay, don't ship it", "yes but 5") declines it and is what the person
    // says next.
    if (pending && affirmative.test(text)) { if (kept()) keepDraft(conversation, null); decide(true, text); return; }
    if (kept()) { tell(text); return; }
    if (pending) { queued = text; decide(false); return; }
    if (!running) ask(text);
  });
  // A file is kept by the server and said in the chat by its name.
  const file = part('file');
  file?.addEventListener('change', async () => {
    const [one] = file.files;
    if (!one) return;
    const send = form.querySelector('button[type="submit"]');
    file.disabled = send.disabled = true;
    try {
      const response = await fetch('/?' + new URLSearchParams({ assistant: 'file', page: location.search }), {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-northstar-assistant': '1', 'x-file-name': encodeURIComponent(one.name) },
        body: one,
      });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(answer.text || 'The file could not be read. Try again.');
      input.value = (input.value.trim() ? input.value.trim() : 'Bring in this file.') + '\nFile: ' + answer.name;
      if (kept()) keepDraft(conversation, input.value);
      input.focus();
    } catch (error) {
      log.appendChild(element('p', String(error && error.message || error), 'assistant-error'));
      scroll(true);
    }
    file.value = '';
    file.disabled = send.disabled = false;
  });
  input.addEventListener('input', () => { if (kept()) keepDraft(conversation, input.value); });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  stop.addEventListener('click', () => {
    if (kept()) { label.textContent = 'Stopping'; halt(conversation); }
    else if (running) post('stop', { conversation });
  });
  fresh.addEventListener('click', () => {
    if (kept()) { openChat(null); return; }
    clear();
    conversation = null;
    remember('', null);
  });
  if (!KEPT) return;

  part('show-chats').addEventListener('click', () => pane(root.dataset.show === 'chats' ? null : 'chats', true));
  part('show-tasks').addEventListener('click', () => pane(root.dataset.show === 'tasks' ? null : 'tasks', true));
  if (read('-show') === 'tasks') pane('tasks');
  part('stop-all').addEventListener('click', async () => {
    part('stop-all').disabled = true;
    await post('stopAll', {}).catch(() => undefined);
    part('stop-all').disabled = false;
    poll();
    if (!watching) follow();
  });
  const wide = part('wide');
  const widen = (on) => {
    root.classList.toggle('assistant-panel--wide', on);
    wide.setAttribute('aria-pressed', String(on));
    remember('-wide', on ? '1' : null);
  };
  wide.addEventListener('click', () => widen(!root.classList.contains('assistant-panel--wide')));
  widen(read('-wide') === '1');
  part('find').addEventListener('input', showList);
  // Up and down go from chat to chat.
  part('chats').addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const all = [...part('rows').querySelectorAll('.assistant-chat')];
    const at = all.indexOf(document.activeElement?.closest('li')?.querySelector('.assistant-chat'));
    const next = all[at + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (!part('name-form').hidden) { event.preventDefault(); naming(false); part('rename').focus(); }
    else if (root.dataset.show) { event.preventDefault(); pane(null, true); }
  });
  part('rename').addEventListener('click', () => naming(true));
  part('name-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = conversation;
    const name = event.target.elements.name.value.trim();
    if (!name) return;
    try {
      await wants('rename', { conversation: id, name });
      const one = chats.find((chat) => chat.id === id);
      if (one) one.name = name;
      if (state && id === conversation) state = { ...state, name };
      naming(false);
      showList();
      part('rename').focus();
    } catch (error) {
      event.target.elements.name.setCustomValidity(String(error && error.message || error));
      event.target.reportValidity();
    }
  });
  part('name-form').elements.name.addEventListener('input', (event) => event.target.setCustomValidity(''));
  part('name-cancel').addEventListener('click', () => { naming(false); part('rename').focus(); });
  part('task-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const field = event.target.elements.title;
    const title = field.value.trim();
    if (!title) return;
    field.value = '';
    if (!(await changeTask({ do: 'add', title }))) field.value = field.value || title;
  });
})();`;

export const ASSISTANT_PANEL_CSP_HASH = `sha256-${createHash('sha256').update(ASSISTANT_PANEL_SCRIPT).digest('base64')}`;

// The panel in the Ledger look (LOOK-1 follow-up): the same tokens, type
// and buttons as the pages beside it, light and dark; a full-height sheet at
// phone width. Markup and behaviour are AGENT-3's, unchanged.
const PANEL_STYLES = `
.assistant-toggle{display:inline-flex;align-items:center;gap:6px;height:32px;min-height:32px;padding:0 12px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:500 13px/1 var(--f-ui);cursor:pointer}
.assistant-toggle:hover{background:var(--sunk)}
.assistant-toggle[aria-expanded=true]{border-color:var(--accent);color:var(--accent-text)}
.assistant-toggle--inline{margin-left:auto}
.assistant-toggle--inline+.shell-account{margin-left:0}
.assistant-toggle--floating{position:fixed;right:16px;bottom:16px;z-index:40;height:44px;min-height:44px;border-color:var(--accent);background:var(--accent);color:var(--paper);box-shadow:var(--shadow-dlg)}
.assistant-panel{position:fixed;top:0;right:0;bottom:0;z-index:70;width:min(420px,100vw);display:flex;flex-direction:column;border-left:1px solid var(--rule);background:var(--sheet);color:var(--ink);box-shadow:var(--shadow-dlg);font:400 13px/1.45 var(--f-ui)}
.assistant-panel[hidden]{display:none}
.assistant-panel .visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.assistant-panel header{display:flex;align-items:center;gap:8px;min-height:48px;padding:8px 16px;border-bottom:1px solid var(--rule)}
.assistant-panel header h2{flex:1;margin:0;color:var(--ink);font-size:14px;font-weight:600}
.assistant-panel button{display:inline-flex;align-items:center;justify-content:center;height:30px;min-height:30px;padding:0 10px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:500 12px/1 var(--f-ui);cursor:pointer}
.assistant-panel button:hover{background:var(--sunk)}
.assistant-log{flex:1;display:flex;flex-direction:column;gap:12px;overflow:auto;padding:14px 16px;background:var(--paper)}
.assistant-me{align-self:flex-end;max-width:85%;padding:8px 12px;border-radius:var(--r-md);background:var(--accent-soft);color:var(--ink);white-space:pre-wrap}
.assistant-reply{max-width:100%;color:var(--ink-2)}
.assistant-reply p{margin:0 0 6px}
.assistant-reply ul{margin:0 0 6px;padding-left:18px}
.assistant-reply table{width:100%;margin:6px 0;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.assistant-reply th{padding:5px 6px;border-bottom:1px solid var(--rule);color:var(--muted);font-size:11px;font-weight:500;text-align:left}
.assistant-reply td{padding:5px 6px;border-bottom:1px solid var(--rule);color:var(--ink);text-align:left}
.assistant-heading{margin:0 0 6px;color:var(--ink);font-weight:600}
.assistant-muted{color:var(--muted);font-size:12px}
.assistant-error{color:var(--status-blocked-ink)}
.assistant-links{display:flex;flex-wrap:wrap;gap:6px 10px}
.assistant-links a,.assistant-plan a{color:var(--accent-text);font-family:var(--f-mono);font-size:12px;text-decoration:none}
.assistant-plan li a{font-family:inherit}
.assistant-links a:hover,.assistant-plan a:hover{text-decoration:underline}
.assistant-diff{margin:0 0 8px;padding:8px 10px;border-radius:var(--r-md);background:var(--sunk);color:var(--ink);font:400 12px/1.5 var(--f-mono);white-space:pre-wrap}
.assistant-did{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:6px 0 0;padding:8px 10px;border-radius:var(--r-md);background:var(--status-success-ground);color:var(--status-success-ink)}
.assistant-plan{margin:6px 0 0;padding:10px 12px;border:1px solid var(--rule-2);border-radius:var(--r-md);background:var(--sheet)}
.assistant-plan ol,.assistant-plan ul{margin:0 0 8px;padding-left:18px}
.assistant-plan table.review-pairs,.assistant-plan table.review-pairs :is(tbody,tr){display:block}
.assistant-plan table.review-pairs thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.assistant-plan table.review-pairs tr{padding:6px 0;border-bottom:1px solid var(--rule)}
.assistant-plan table.review-pairs td{display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);gap:10px;padding:2px 0;border:0}
.assistant-plan table.review-pairs td::before{content:attr(data-column-label);color:var(--muted)}
.assistant-plan button{margin:4px 8px 0 0}
.assistant-plan button:first-of-type{border-color:var(--accent);background:var(--accent);color:var(--paper)}
.assistant-status{display:flex;align-items:center;gap:8px;padding:8px 16px;border-top:1px solid var(--rule);background:var(--status-inprogress-ground);color:var(--status-inprogress-ink);font-size:12px}
.assistant-status[hidden]{display:none}
.assistant-notice{margin:0;padding:8px 16px;border-top:1px solid var(--rule)}
.assistant-status [data-assistant-elapsed]{margin-left:auto;font-family:var(--f-mono)}
.assistant-panel form{display:flex;align-items:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--rule);background:var(--sheet)}
.assistant-panel textarea{flex:1;min-height:44px;padding:8px 10px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit;resize:vertical}
.assistant-panel form button[type=submit]{height:36px;border-color:var(--accent);background:var(--accent);color:var(--paper)}

.assistant-panel{container:assistant / inline-size}
.assistant-body{position:relative;flex:1;display:flex;min-height:0}
.assistant-file{position:relative;flex:none;display:inline-flex;align-items:center;height:36px;padding:0 10px;border:1px solid var(--rule);cursor:pointer;font-size:13px}.assistant-file:focus-within{outline:2px solid var(--accent);outline-offset:2px}.assistant-panel .assistant-file input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.assistant-talk{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
.assistant-spend{margin:0;padding:0 16px 10px}
.assistant-badge,.assistant-count{min-width:18px;padding:3px 5px;border-radius:9px;background:var(--sunk);color:var(--ink-2);font:600 11px/1 var(--f-ui);text-align:center}
.assistant-badge{background:var(--status-attention-ground);color:var(--status-attention-ink)}
.assistant-panel :is(.assistant-badge,.assistant-count,.assistant-side,.assistant-side header,form,p,div,input,section)[hidden]{display:none}
.assistant-bar{display:flex;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--rule)}
.assistant-bar button{gap:6px}
.assistant-bar button[aria-expanded=true]{border-color:var(--accent);color:var(--accent-text)}
.assistant-bar [data-assistant-new]{margin-left:auto}
.assistant-named,.assistant-panel .assistant-naming{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 16px;border:0;border-bottom:1px solid var(--rule);background:var(--sheet)}
.assistant-named h3{flex:1;min-width:0;margin:0;overflow:hidden;color:var(--ink);font-size:13px;font-weight:600;text-overflow:ellipsis;white-space:nowrap}
.assistant-panel input:not([type=checkbox]){flex:1;min-width:0;height:30px;padding:0 8px;border:1px solid var(--rule-2);border-radius:var(--r-sm);background:var(--sheet);color:var(--ink);font:inherit}
.assistant-empty{margin:0;padding:14px 16px 0;background:var(--paper)}
.assistant-over{margin:0;padding:12px 16px;border-top:1px solid var(--rule)}
.assistant-sending{opacity:.6}
.assistant-between{padding:8px 12px;border-left:3px solid var(--rule-2);background:var(--sheet);color:var(--ink-2)}
.assistant-between p{margin:0 0 4px}
.assistant-panel button.assistant-link{display:inline;height:auto;min-height:0;padding:0;border:0;background:none;color:var(--accent-text);font:inherit;line-height:1.45;text-align:left;overflow-wrap:anywhere}
.assistant-panel :is(button.assistant-link,button.assistant-chat){box-shadow:none}
.assistant-panel [data-assistant-wide][aria-pressed=true]{border-color:var(--accent);color:var(--accent-text)}
.assistant-panel button.assistant-link:hover{text-decoration:underline}
.assistant-side{display:none;flex-direction:column;min-width:0;min-height:0;background:var(--sheet)}
.assistant-panel .assistant-side>header{min-height:44px}
.assistant-side header h3{flex:1;margin:0;color:var(--ink);font-size:13px;font-weight:600}
.assistant-panel[data-show=chats] .assistant-chats,.assistant-panel[data-show=tasks] .assistant-tasks{position:absolute;inset:0;z-index:2;display:flex}
.assistant-rows{flex:1;overflow:auto;padding:4px 8px 16px;overflow-wrap:anywhere}
.assistant-rows>p{padding:0 8px}
.assistant-panel .assistant-chats>input{flex:none;margin:8px 16px 4px}
.assistant-rows :is(ul,ol){margin:0;padding:0;list-style:none}
.assistant-rows section h3{display:flex;gap:6px;margin:12px 8px 4px;color:var(--muted);font-size:11px;font-weight:600}
.assistant-rows section h3 span{font-weight:400}
.assistant-rows section>.assistant-link{margin:4px 8px}
.assistant-rows section li{display:flex;align-items:center;gap:6px}
.assistant-panel button.assistant-chat{flex:1;min-width:0;height:auto;min-height:44px;flex-direction:column;align-items:stretch;justify-content:center;gap:3px;padding:6px 8px;border-color:transparent;text-align:left;line-height:1.35}
.assistant-panel button.assistant-chat[aria-current]{border-color:var(--rule-2);background:var(--accent-soft)}
.assistant-chat span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.assistant-chat .assistant-muted{font-size:11px;font-weight:400}
[data-assistant-group=needsYou] .assistant-chat .assistant-muted{color:var(--status-attention-ink)}
[data-assistant-group=working] .assistant-chat .assistant-muted{color:var(--status-inprogress-ink)}
.assistant-tasks form{padding:8px 16px}
.assistant-tasks>.assistant-error{margin:0;padding:4px 16px}
.assistant-tasks li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;padding:8px;border-bottom:1px solid var(--rule)}
.assistant-tasks li p{margin:2px 0 0}
.assistant-tasks li input{width:18px;height:18px;margin:0;accent-color:var(--accent)}
.assistant-task-does{grid-column:2;display:flex;gap:6px;margin-top:4px}
.assistant-tasks li[data-state=done] .assistant-task-name,.assistant-tasks li[data-state=dropped] .assistant-task-name{color:var(--muted);text-decoration:line-through}
.assistant-tasks details{margin-top:12px}
.assistant-panel summary{padding:4px 8px;color:var(--muted);cursor:pointer}
.assistant-between summary{padding:0}
/* A talk with an AI employee is one conversation: no list, no tasks. */
.assistant-panel[data-assistant-one] :is(.assistant-bar [aria-controls],.assistant-named,.assistant-naming,.assistant-side,.assistant-empty,.assistant-over){display:none}
@container assistant (min-width:720px){
  .assistant-panel:not([data-assistant-one]) .assistant-chats{position:static;display:flex;flex:0 0 clamp(220px,24%,300px);border-right:1px solid var(--rule)}
  .assistant-panel[data-show=tasks]:not([data-assistant-one]) .assistant-tasks{position:static;flex:0 0 clamp(230px,26%,340px);border-left:1px solid var(--rule)}
  .assistant-bar [data-assistant-show-chats]{display:none}
}
.assistant-resize{display:none}
.assistant-panel textarea{min-width:0}
.assistant-log{overflow-wrap:anywhere}
@media (min-width:960px){
  body:has(.assistant-panel:not([hidden])){--dock-width:clamp(320px,var(--assistant-width,420px),50vw)}
  .ledger-viewport{container:ledger / inline-size;margin-right:var(--dock-width,0px)}
  .ledger-viewport:has(.shell-account[open]){position:relative;z-index:71}
  .ledger-viewport .topbar{margin-right:calc(-1 * var(--dock-width,0px));position:sticky;top:0;z-index:58}
  body:has(.assistant-panel:not([hidden])) .topbar{height:48px;flex-wrap:nowrap}
  body:has(.assistant-panel:not([hidden])) .shell-search{order:0;flex:0 1 340px}
  body.standalone:has(.assistant-panel:not([hidden])){padding-right:var(--dock-width)}
  .assistant-panel{width:var(--dock-width);box-shadow:none}
  .ledger-viewport~.assistant-panel{top:48px}
  .assistant-resize{display:block;position:absolute;left:-5px;top:0;bottom:0;width:10px;cursor:col-resize;touch-action:none;user-select:none}
  .assistant-resize::after{content:"";position:absolute;inset:0 auto 0 4px;width:1px;background:var(--rule)}
  .assistant-resize:is(:hover,:focus)::after{width:3px;background:var(--accent)}
}
@media (min-width:801px){.assistant-panel .assistant-tasks form button[type=submit]{height:30px}.assistant-panel.assistant-panel--wide{width:100vw;border-left:0}.assistant-panel--wide .assistant-resize{display:none}.assistant-panel--wide .assistant-log>*{width:100%;max-width:820px;margin-inline:auto}.assistant-panel--wide .assistant-log>.assistant-me{width:auto;max-width:640px;margin-right:max(0px,calc(50% - 410px))}}
@media (max-width:800px){.assistant-panel [data-assistant-wide]{display:none}.assistant-panel button.assistant-link{height:auto;min-height:0;padding:0}.assistant-panel input:not([type=checkbox]){height:44px;font-size:16px}.assistant-panel textarea{font-size:16px}.assistant-panel{width:100%;border-left:0}.assistant-panel button,.assistant-panel form button[type=submit]{height:44px;min-height:44px;padding:0 14px}.assistant-toggle--inline{height:36px}}
`;

/** The panel's styles, served from a content-hash route (`style-src 'self'`). */
export const ASSISTANT_PANEL_STYLESHEET_HREF = registerStaticAsset(
  'assistant-panel',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(PANEL_STYLES, 'utf8'),
  true,
);

const TOGGLE = (placement: 'inline' | 'floating', kept: boolean) =>
  `<button type="button" class="assistant-toggle assistant-toggle--${placement}" data-assistant-toggle aria-expanded="false" aria-controls="assistant-panel">Assistant${kept ? '<span class="assistant-badge" data-assistant-badge hidden></span>' : ''}</button>`;

/** Where the shell's top bar puts its account menu: the toggle sits before it. */
const SHELL_ACCOUNT = '<details class="shell-account">';

const CHATS_MARKUP = {
  bar: `<div class="assistant-bar"><button type="button" data-assistant-show-chats aria-expanded="false" aria-controls="assistant-chats">Chats<span class="assistant-badge" data-assistant-needs hidden></span></button><button type="button" data-assistant-show-tasks aria-expanded="false" aria-controls="assistant-tasks">Tasks<span class="assistant-count" data-assistant-task-count hidden></span></button><button type="button" data-assistant-new>New chat</button></div>`,
  list: `<nav id="assistant-chats" class="assistant-side assistant-chats" data-assistant-chats aria-label="Chats"><header><h3>Chats</h3><button type="button" data-assistant-stop-all hidden>Stop all</button></header><input type="search" data-assistant-find aria-label="Find a chat" placeholder="Find a chat" hidden><div class="assistant-rows" data-assistant-rows><p class="assistant-muted">Loading</p></div></nav>`,
  name: `<div class="assistant-named" data-assistant-named><h3 data-assistant-name>New chat</h3><button type="button" data-assistant-rename hidden>Rename</button></div><form class="assistant-naming" data-assistant-name-form hidden><label class="visually-hidden" for="assistant-name">Name of this chat</label><input id="assistant-name" name="name" maxlength="120" autocomplete="off"><button type="submit">Save</button><button type="button" data-assistant-name-cancel>Cancel</button></form><p class="assistant-empty assistant-muted" data-assistant-empty hidden>Write what you want done. It goes on when you close this, or open another chat beside it.</p>`,
  over: `<p class="assistant-over assistant-muted" data-assistant-over hidden></p>`,
  tasks: `<section id="assistant-tasks" class="assistant-side assistant-tasks" data-assistant-tasks aria-label="Tasks"><header><h3>Tasks</h3></header><form data-assistant-task-form><label class="visually-hidden" for="assistant-task">New task</label><input id="assistant-task" name="title" maxlength="200" autocomplete="off" placeholder="Add a task"><button type="submit">Add</button></form><p class="assistant-error" data-assistant-task-error role="alert" hidden></p><div class="assistant-rows" data-assistant-task-rows></div></section>`,
};

/** `kept`: many chats with their list and tasks; else one conversation. */
const PANEL_MARKUP = (kept: boolean, files: boolean) =>
  `<aside id="assistant-panel" class="assistant-panel" data-assistant-panel${kept ? ' data-assistant-kept' : ''} aria-label="Assistant" hidden><div class="assistant-resize" role="separator" tabindex="0" aria-label="Resize assistant" aria-orientation="vertical" aria-controls="assistant-panel" aria-valuemin="320" aria-valuenow="420"></div><header><h2>Assistant</h2><select data-assistant-employee aria-label="Who does the work" hidden><option value="">Assistant (as you)</option></select>${kept ? '<button type="button" data-assistant-wide aria-pressed="false">Full width</button>' : '<button type="button" data-assistant-new>New conversation</button>'}<button type="button" data-assistant-close aria-label="Close the assistant">Close</button></header>${kept ? CHATS_MARKUP.bar : ''}<div class="assistant-body">${kept ? CHATS_MARKUP.list : ''}<div class="assistant-talk">${kept ? CHATS_MARKUP.name : ''}<div class="assistant-log" data-assistant-log aria-live="polite" tabindex="0" aria-label="This chat"></div><div class="assistant-status" data-assistant-status role="status" hidden><span data-assistant-step>Working</span><span data-assistant-elapsed>0 s</span><button type="button" data-assistant-stop hidden>Stop</button></div>${kept ? CHATS_MARKUP.over : ''}<form data-assistant-form><label class="visually-hidden" for="assistant-input">Ask the assistant</label><textarea id="assistant-input" name="text" rows="2" placeholder="Ask or tell the assistant…"></textarea>${files ? '<label class="assistant-file">Attach a file <input type="file" data-assistant-file accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>' : ''}<button type="submit">Send</button></form><p class="assistant-muted assistant-spend" data-assistant-spend hidden></p></div>${kept ? CHATS_MARKUP.tasks : ''}</div></aside>`;

/**
 * Mount on full pages, including the shell returning a form for correction.
 */
export function withAssistantPanel<
  T extends { statusCode: number; html: string; download?: unknown },
>(
  result: T,
  {
    notice,
    kept = false,
    files = false,
  }: Pick<AssistantMount, 'notice' | 'kept' | 'files'> = {},
): T {
  if (
    (result.statusCode !== 200 &&
      !(
        result.statusCode === 422 &&
        result.html.includes(SHELL_ACCOUNT) &&
        /<(?:form|dialog)\b[^>]*\bdata-(?:document-editor|composition-task)\b/u.test(
          result.html,
        )
      )) ||
    result.download !== undefined ||
    !result.html.includes('</body>') ||
    result.html.includes('data-assistant-panel')
  )
    return result;
  // In the shell the toggle is a top-bar button, so it never floats over a
  // page's own controls (a sticky Save bar); a page without the shell gets a
  // floating one.
  const inShell = result.html.includes(SHELL_ACCOUNT);
  const html = inShell
    ? result.html
        .replace(
          '<div class="app-shell"',
          '<div class="ledger-viewport"><div class="app-shell"',
        )
        .replace(SHELL_ACCOUNT, `${TOGGLE('inline', kept)}${SHELL_ACCOUNT}`)
    : result.html;
  const index = html.lastIndexOf('</body>');
  const markup = PANEL_MARKUP(kept, files);
  const panel = notice
    ? markup.replace(
        '<form data-assistant-form>',
        `<p class="assistant-muted assistant-notice" data-assistant-notice>${escapeHtml(notice)}</p><form data-assistant-form>`,
      )
    : markup;
  return {
    ...result,
    html: `${html.slice(0, index)}${inShell && html.includes('<div class="ledger-viewport">') ? '</div>' : ''}<link rel="stylesheet" href="${ASSISTANT_PANEL_STYLESHEET_HREF}">${inShell ? '' : TOGGLE('floating', kept)}${panel}<script data-assistant-script>${ASSISTANT_PANEL_SCRIPT}</script>${html.slice(index)}`,
  };
}
