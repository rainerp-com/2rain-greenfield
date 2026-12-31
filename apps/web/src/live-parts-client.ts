import { createHash } from 'node:crypto';

/**
 * CHAT-BLOCK-1: the one script of the parts that are live: a talk, what runs
 * and where it stands, tasks to tick off (`live-parts.ts`), and of the place at
 * the side that holds such parts (`side-place.ts`). It knows a door, by the name
 * the page gives it, and the forms of `source-forms.ts`; no engine.
 *
 * It holds no truth of its own: it shows what the talk has written down, in
 * that order, and only the words that are just coming in come to it directly.
 *
 * Static text, pinned by hash in the page's CSP. Whatever anybody wrote is put
 * in with `textContent` alone (a small Markdown subset: paragraphs, bold,
 * bullets and pipe tables), so no words of a talk, a file or a record become
 * markup; and a link goes to a page of our own or is no link.
 */

/**
 * The only typed answers that approve a question on screen: a whole, plain yes,
 * with trailing punctuation at most. "Okay, don't ship it" is not one.
 */
export const PLAIN_YES =
  /^(?:y|yes|yeah|yep|ok|okay|sure|go|go ahead|do it|confirm|approve|yes,? please|yes,? do it)[.!\s]*$/iu;

/** Where the person is, as an address. The one place that says it. A page of the
 * company's own says itself what it is: the record beside it, or the page and
 * its company; its address can be longer than any a door takes. */
export const WHERE_THE_PERSON_IS = String.raw`const where = () => {
    const own = document.querySelector('[data-page-tells]');
    if (!own) return location.search;
    const beside = document.querySelector('[data-own-panel]:not([hidden])') && new URLSearchParams(location.search).get('show');
    return beside ? '?' + beside : own.dataset.pageTells;
  };`;

export const LIVE_PARTS_SCRIPT = String.raw`(() => {
  ${WHERE_THE_PERSON_IS}
  /**
   * Parts of one door that stand together: those of the place at the side, or
   * those of the page. A part that is not there is a spare one nobody sees, so
   * nothing below asks which of them a company put where.
   */
  const place = (root, holders, opener) => {
  const DOCK = opener !== null;
  // Whatever listens or waits here ends with the place: a page may exchange its
  // parts without being loaded again.
  const over = new AbortController();
  const on = (node, type, does) => node.addEventListener(type, does, { signal: over.signal });
  const wait = (does, after) => setTimeout(() => { if (!over.signal.aborted) does(); }, after);
  const door = root.dataset.liveDoor || 'none';
  /** Nobody sees it: the place it stands in is shut. */
  const shut = () => root.closest('[hidden]') !== null;
  // Many talks that are kept, side by side. Without it there is one talk, that
  // lives as long as the server remembers it.
  /** One talk, that of the page: of its record, or of the person. */
  const FIXED = root.hasAttribute('data-live-fixed');
  const KEPT = FIXED || root.hasAttribute('data-live-many');
  const ONE = root.dataset.liveCalled || 'talk';
  const MANY = root.dataset.liveCalledMany || 'talks';
  const element = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const spares = {};
  const spare = (name) => {
    const node = element(name === 'who' ? 'select' : name === 'find' ? 'input' : name.endsWith('form') ? 'form' : 'div');
    if (name.endsWith('form')) {
      const field = node.appendChild(element(name === 'form' ? 'textarea' : 'input'));
      field.name = name === 'name-form' ? 'name' : 'title';
      node.appendChild(element('button')).type = 'submit';
    }
    return node;
  };
  // A talk brings the list of the others along. Where that list stands here as
  // a part of its own, this one is not used.
  const listedHere = holders.some((one) => one.dataset.liveHolder === 'standing');
  // What stands inside another holder is that one's alone: the place at the side
  // holds whole parts of other doors too, above and below its own.
  const owns = (one, at) => [null, one].includes(at.closest('[data-live-holder]'));
  const alongside = [...root.querySelectorAll('[data-live-others]')].find((at) => owns(root, at));
  if (alongside) alongside.hidden = listedHere;
  const find = (one, what) => [...one.querySelectorAll(what)].find((at) => owns(one, at) && (!listedHere || !at.closest('[data-live-others]')));
  const part = (name) => {
    for (const one of holders) {
      const at = find(one, '[data-live-' + name + ']');
      if (at) return at;
    }
    return (spares[name] ??= spare(name));
  };
  /** The source of a part of this kind here, for the door. */
  const sourceOf = (...kinds) => {
    for (const kind of kinds)
      for (const one of holders) {
        const at = find(one, '[data-live-part=' + kind + ']');
        if (at) return at.dataset.liveSource;
      }
    return undefined;
  };
  /** Whether a company put this one here. */
  const has = (kind) => holders.some((one) => find(one, '[data-live-part=' + kind + ']'));
  const toggle = opener || element('button');
  const log = part('log');
  const form = part('form');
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
  const key = 'live-' + door + (DOCK ? '' : '-' + root.dataset.liveWith);
  const read = (suffix) => {
    try { return sessionStorage.getItem(key + suffix); } catch { return null; }
  };
  const remember = (suffix, value) => {
    try {
      if (value === null) sessionStorage.removeItem(key + suffix);
      else sessionStorage.setItem(key + suffix, value);
    } catch { /* Storage may be unavailable in this tab. */ }
  };
  let who = (DOCK && read('-who')) || '';
  /** Whether the talk on the screen is one of the kept chats. */
  const kept = () => KEPT && !who;
  /** Where the number of the talk on the screen is remembered. */
  const slot = () => (kept() ? '-chat' : '');
  let conversation = FIXED ? 'page' : read(slot());
  let running = false;
  let pending = null;
  let started = 0;
  let ticking = null;
  /** Goes up when another talk is on the screen: what comes late is dropped. */
  let generation = 0;

  const handle = root.querySelector('[role=separator]') || element('div');
  let preferred = Number(read('-width')) || 420;
  const size = () => {
    if (!DOCK) return preferred;
    const max = Math.max(320, Math.floor(document.documentElement.clientWidth / 2));
    const width = Math.round(Math.min(max, Math.max(320, preferred)));
    document.documentElement.style.setProperty('--side-width', width + 'px');
    handle.setAttribute('aria-valuemax', String(max));
    handle.setAttribute('aria-valuenow', String(width));
    return width;
  };
  const resize = (requested) => {
    preferred = requested;
    preferred = size();
    remember('-width', String(preferred));
  };
  on(handle, 'keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    resize(size() + (event.key === 'ArrowLeft' ? 16 : -16));
  });
  let drag = null;
  on(handle, 'pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    handle.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, width: size() };
  });
  on(handle, 'pointermove', (event) => {
    if (drag && handle.hasPointerCapture(event.pointerId)) resize(drag.width + drag.x - event.clientX);
  });
  on(handle, 'lostpointercapture', () => { drag = null; });
  on(window, 'resize', size);
  size();

  // A signed-in page's own token; the demo's pages have none.
  const csrf = document.querySelector('meta[name="erp-csrf"]')?.content;
  const post = (action, body, signal) => fetch('/?' + door + '=' + action, {
    method: 'POST',
    headers: { ...(csrf ? { 'x-erp-csrf': csrf } : {}), 'content-type': 'application/json', ['x-northstar-' + door]: '1' },
    body: JSON.stringify({ source: action === 'list' ? sourceOf('standing', 'ticks', 'talk') : action === 'tick' ? sourceOf('ticks') : action === 'stop' || action === 'stopAll' ? sourceOf('standing', 'talk') : sourceOf('talk'), screen: screenNow() || { surfaceId: null }, ...body, page: about() }),
    keepalive: action === 'ask' || action === 'say',
    signal,
  });
  /** What a door is told of the page: that of the screen, and where that is no
   * list and no record, the company the part itself stands in. */
  const about = () => new URLSearchParams(where()).has('surface') ? where() : root.dataset.livePage || where();
  const screenNow = () => {
    const params = new URLSearchParams(where());
    const called = document.querySelector('[data-page-called]')?.dataset.pageCalled;
    return params.get('surface') || called ? { surfaceId: params.get('surface'), recordId: params.get('record'), page: called } : null;
  };
  /** Signed out, a right that ended, or closed for this company: from then on
   * nothing is shown that was read before. */
  const closed = (status) => status === 401 || status === 403 || status === 404;
  let barred = false;
  const BARRED = 'Not shown to you.';
  const gone = () => {
    barred = true;
    // First what was read, whatever else may fail.
    clear();
    chats = [];
    tasks = [];
    listSays = [];
    taskSays = [];
    if (KEPT) { showList(); showTasks(); }
    showTalk();
  };
  /** Only a page of our own; words can name no other. A browser leaves out a tab
   * or a new line, so what stands behind one could be another site. */
  const page = (href) => (typeof href === 'string' && /^\/(?![\/\\])/.test(href) && !/[\x00-\x1f\x7f]/.test(href) ? href : null);
  /** The answer, or an error with the sentence that came with it. */
  const wants = async (action, body) => {
    const response = await post(action, body);
    const answer = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (closed(response.status)) gone(); else barred = false;
    if (!response.ok) throw new Error(answer.text || 'This did not work. Try again.');
    return answer;
  };
  const button = (text, cls, press) => {
    const node = element('button', text, cls);
    node.type = 'button';
    on(node, 'click', press);
    return node;
  };
  /** Stays at the end, unless the person has scrolled up to read. */
  let follows = true;
  on(log, 'scroll', () => {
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
        const heading = element('p', null, 'live-heading');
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
    card.setAttribute('data-live-settled', '');
    card.querySelectorAll('button').forEach((one) => { one.disabled = true; });
  };
  // Each card answers only for its own conversation, plan and digest.
  const decideCard = async (card, own, approve, typed) => {
    if (card.hasAttribute('data-live-settled') || card.hasAttribute('aria-busy')) return;
    card.setAttribute('aria-busy', 'true');
    card.querySelectorAll('button').forEach((one) => { one.disabled = true; });
    try {
      const response = await post('decide', { conversation: own.conversation, planId: own.planId, digest: own.digest, approve, typed });
      if (!response.ok) throw new Error('The decision was not acknowledged.');
      settle(card);
      if (kept() && own.conversation === conversation) follow();
    } catch {
      if (!card.hasAttribute('data-live-settled')) {
        card.querySelectorAll('button').forEach((one) => { one.disabled = false; });
        card.appendChild(element('p', 'Your decision could not be sent. Try again.', 'live-error'));
        // Words that wait for the answer to another card are not lost.
        if (pending?.card === card) queued = null;
      }
    } finally { card.removeAttribute('aria-busy'); }
  };
  const decide = (approve, typed) => pending ? decideCard(pending.card, pending.own, approve, typed) : undefined;
  const affirmative = new RegExp(${JSON.stringify(PLAIN_YES.source)}, 'iu');
  let queued = null;

  const planCard = (event) => {
    const card = element('section', null, 'live-plan');
    card.setAttribute('data-live-plan', event.planId);
    card.appendChild(element('p', 'This needs your yes before it runs:', 'live-heading'));
    if (event.company) card.appendChild(element('p', 'In ' + event.company + '.', 'live-muted'));
    (event.reasons || []).forEach((reason) => card.appendChild(element('p', reason, 'live-muted')));
    // The rest of a long list of reasons: said that it is there, and one press away.
    if (event.more && event.more.length) {
      const more = card.appendChild(element('details'));
      more.setAttribute('data-live-more', '');
      more.appendChild(element('summary', event.moreTitle || 'And ' + event.more.length + ' more'));
      event.more.forEach((reason) => more.appendChild(element('p', reason, 'live-muted')));
    }
    const list = card.appendChild(element('ol'));
    event.steps.forEach((step) => {
      const item = list.appendChild(element('li', step.text));
      if (step.target) {
        const on = item.appendChild(element('div', 'On: ', 'live-muted'));
        const name = on.appendChild(element(page(step.href) ? 'a' : 'span', step.target));
        if (page(step.href)) name.href = page(step.href);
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
      for (const one of step.facts || []) {
        const row = item.appendChild(element('div', null, 'live-words'));
        row.setAttribute('data-live-fact', one.label);
        row.appendChild(element('strong', one.label + ': '));
        row.appendChild(element('span', one.value));
      }
      for (const sentence of step.follows || []) item.appendChild(element('div', sentence, 'live-muted'));
      for (const input of step.inputs || []) {
        const row = item.appendChild(element('div', null, 'live-muted'));
        row.appendChild(element('strong', input.field));
        if (input.type === 'clear') row.appendChild(element('span', ' clears'));
        else {
          row.appendChild(element('span', ' (' + input.type + '): '));
          row.appendChild(element('code', input.value));
        }
      }
    });
    const own = { conversation, planId: event.planId, digest: event.digest };
    card.appendChild(button('Yes, do it', null, () => decideCard(card, own, true))).setAttribute('data-live-yes', '');
    card.appendChild(button('No', null, () => decideCard(card, own, false))).setAttribute('data-live-no', '');
    pending = { own, card };
    send.disabled = false;
    log.appendChild(card);
    scroll();
  };

  // "Did: ..." with Undo for the conversation's latest change. Shown after
  // an answer, including when the page replays it from history.
  const showDid = (container, change) => {
    if (log.querySelector('[data-live-did="' + change.changeId + '"]')) return;
    log.querySelectorAll('[data-live-undo]').forEach((one) => { one.disabled = true; });
    const did = container.appendChild(element('p', 'Did: ' + change.summary + '. ', 'live-did'));
    did.setAttribute('data-live-did', change.changeId);
    if (page(change.href)) {
      const open = did.appendChild(element('a', 'Open'));
      open.href = page(change.href);
      did.appendChild(document.createTextNode(' '));
    }
    if (!change.undoable) return;
    const owner = conversation;
    const undo = did.appendChild(button('Undo', null, async () => {
      undo.disabled = true;
      const answer = await post('undo', { conversation: owner, changeId: change.changeId });
      const result = await answer.json().catch(() => ({ text: 'Undo failed.' }));
      // A kept chat shows what came of it from what it has written down.
      if (answer.ok) changed();
      if (answer.ok && kept()) { if (owner === conversation) follow(); return; }
      did.appendChild(element('span', ' ' + result.text, result.outcome === 'undone' ? 'live-muted' : 'live-error'));
      if (result.outcome !== 'undone') undo.disabled = false;
    }));
    undo.setAttribute('data-live-undo', '');
    scroll();
  };
  /** Only the latest change can be taken back, and only while nothing runs. */
  const undoable = (did, on) => log.querySelectorAll('[data-live-did]').forEach((row) => {
    const undo = row.querySelector('[data-live-undo]');
    if (undo) undo.disabled = !on || row.dataset.liveDid !== did?.changeId;
  });

  /** Something was done here: a page that shows tiles or lists reads them again. */
  const changed = () => document.dispatchEvent(new Event('northstar-changed'));

  /** What the AI is saying now; it becomes the answer. */
  let reply = null;
  let streamed = '';
  const replyNow = () => {
    if (!reply) {
      reply = element('div', null, 'live-reply');
      reply.setAttribute('data-live-reply', '');
      streamed = '';
    }
    if (reply !== log.lastChild) log.appendChild(reply);
    return reply;
  };
  const mine = (text) => {
    const said = log.appendChild(element('div', text, 'live-me'));
    said.setAttribute('data-live-said', '');
    if (reply) log.appendChild(reply);
    return said;
  };
  /** What another person was asked, and what came of it. */
  const asked = (event) => {
    const box = log.appendChild(element('section', null, 'live-between'));
    box.setAttribute('data-live-asked', event.type);
    box.appendChild(element('p', (event.type === 'askEnd' ? 'Answer of ' : event.told ? 'Sent to ' : event.held ? 'Not sent, because your company wants a person to ask it: to ' : 'Asked ') + event.name, event.held ? 'live-error' : 'live-muted'));
    box.appendChild(element('div', event.text, 'live-words'));
    if (event.options && event.options.length) box.appendChild(element('div', 'To choose from: ' + event.options.join(', '), 'live-muted'));
    const said = event.answer;
    if (said) box.appendChild(element('div',
      said.how === 'answer' ? (said.value === null ? 'Done' : said.value)
        : said.how === 'notDone' ? 'Not done: ' + said.why
        : said.how === 'somebodyElse' ? 'Somebody else should do this: ' + said.why
        : said.how === 'gone' ? 'Is not here any more.'
        : 'Nobody answered in time.', 'live-words')).setAttribute('data-live-asked-answer', '');
    if (reply) log.appendChild(reply);
  };
  /** A message between two chats, with who wrote it. */
  const between = (event) => {
    const box = log.appendChild(element('section', null, 'live-between'));
    box.setAttribute('data-live-between', event.type);
    const head = box.appendChild(element('p', null, 'live-muted'));
    const other = nameNow(event.runId) || event.name || 'one without a name';
    head.append(event.type === 'heard' ? 'From the ' + ONE + ' ' : event.as === 'opened' ? 'Opened the ' + ONE + ' ' : 'To the ' + ONE + ' ');
    head.append(button(other, 'live-link', () => openChat(event.runId)));
    const words = element('div');
    render(words, event.text);
    if (event.text.length > 400) {
      const more = box.appendChild(element('details'));
      more.appendChild(element('summary', event.text.slice(0, 120).replace(/\s+/g, ' ') + '…'));
      more.appendChild(words);
    } else box.appendChild(words);
    if (reply) log.appendChild(reply);
  };
  /** By somebody else, with who and when. */
  const other = (event) => {
    const box = log.appendChild(element('section', null, 'live-other'));
    box.setAttribute('data-live-other', '');
    box.appendChild(element('p', [event.who, Date.parse(event.at) ? new Date(event.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''].filter(Boolean).join(' · '), 'live-muted'));
    box.appendChild(element('div', event.text, 'live-words'));
    return box;
  };
  const display = (event) => {
    if (event.type === 'other') { other(event); scroll(); return; }
    if (event.type === 'said') { mine(event.text); scroll(true); return; }
    if (event.type === 'confirmation') { log.appendChild(element('div', event.text, 'live-me')); return; }
    if (event.type === 'heard' || event.type === 'told') { between(event); scroll(); return; }
    if (event.type === 'asked' || event.type === 'askEnd') { asked(event); scroll(); return; }
    if (event.type === 'undo') {
      const did = log.querySelector('[data-live-did="' + event.changeId + '"]');
      if (did) did.appendChild(element('span', ' ' + event.text, event.outcome === 'undone' ? 'live-muted' : 'live-error'));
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
      const card = log.querySelector('[data-live-plan="' + event.planId + '"]');
      if (card) {
        settle(card);
        if (pending?.card === card) pending = null;
        card.appendChild(element('p', event.approved ? 'You said yes.' : 'Not done.', 'live-muted'));
      }
    } else if (event.type === 'answer') {
      const answer = replyNow();
      reply = null;
      render(answer, event.text);
      answer.setAttribute('data-live-stop-reason', event.stop);
      // Records the answer names; what this turn changed is on the Did row.
      const named = (event.links || []).filter((link) => !link.wrote);
      if (named.length) {
        const links = answer.appendChild(element('p', null, 'live-links'));
        named.forEach((link) => {
          const anchor = links.appendChild(element(page(link.href) ? 'a' : 'span', link.label));
          if (page(link.href)) anchor.href = page(link.href);
        });
      }
      if (event.draft) {
        const draft = answer.appendChild(element('section', null, 'live-plan'));
        draft.setAttribute('data-live-draft', '');
        draft.appendChild(element('pre', event.draft.diff, 'live-diff'));
        const open = draft.appendChild(element('a', 'Review it on the Customize screen'));
        open.href = '/?customize';
      }
      (event.changes || []).forEach((change) => showDid(answer, change));
      showSpend(event.spentUsd);
      scroll();
    } else if (event.type === 'error') {
      const answer = replyNow();
      reply = null;
      answer.appendChild(element('p', event.message, 'live-error'));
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
    firstRow = lastRow = null;
    older = false;
    told = undefined;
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
    log.querySelectorAll('[data-live-plan]:not([data-live-settled])').forEach(settle);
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
      if (closed(response.status)) { gone(); return; }
      if (response.status === 204 || response.status === 409) {
        // Navigation can overtake creation of a just-submitted conversation.
        if (response.status === 204 && missing < 4) {
          wait(() => restore(owner, version, after, missing + 1), 500);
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
      // At the first look it is what was done before this page was opened.
      if (after > 0 && now.transcript.some(({ changes }) => changes?.length)) changed();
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
    wait(() => restore(owner, version, after), 600);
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
      const response = await post('ask', { conversation, startId, text, who: who || undefined, screen: screenNow() });
      if (!response.ok || !response.body) { if (closed(response.status)) gone(); throw new Error('No answer came (' + response.status + ').'); }
      await lines(response, () => version === generation, (event) => {
        if (event.type !== 'conversation') { display(event); if (event.changes?.length) changed(); return; }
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
      replyNow().appendChild(element('p', String(error && error.message || error), 'live-error'));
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
  /** What the door says of the rows it gave: that there are more, or that some
   * are not this person's to see. */
  let listSays = [];
  let taskSays = [];
  /** What is on the screen of the open chat: how many entries, and how it is. */
  let shown = 0;
  /** At a door that gives a window of the talk: the first and the last row that
   * stand here, and whether there are older ones. */
  let firstRow = null;
  let lastRow = null;
  let older = false;
  let state = null;
  let watching = null;
  /** Said here, and not yet read back from the chat. */
  let sending = [];
  const nameNow = (id) => chats.find((one) => one.id === id)?.name;
  /** Of the talk of a page: with the record, or else the company, it is about. */
  const ABOUT = FIXED ? '-' + (root.dataset.livePage ?? root.dataset.liveCompany ?? (root.hasAttribute('data-live-mine') ? '' : screenNow()?.recordId) ?? '') : '';
  const draftOf = (id) => '-draft-' + (id || 'new') + ABOUT;
  const keepDraft = (id, text) => remember(draftOf(id), text || null);

  /** The open chat, live for as long as something is done in it. */
  const follow = async (missing = 0) => {
    const owner = conversation;
    if (!owner || !kept() || document.hidden || (FIXED && (shut() || !has('talk')))) return;
    const version = generation;
    watching?.abort();
    const mineOnly = watching = new AbortController();
    const wanted = () => version === generation && watching === mineOnly;
    let there = true;
    try {
      const response = await post('watch', { conversation: owner, after: FIXED ? lastRow : shown }, mineOnly.signal);
      if (!wanted()) return;
      there = response.status !== 204;
      if (response.ok) barred = false;
      if (closed(response.status)) { gone(); return; }
      if (!response.ok) throw new Error('no answer');
      if (there) await lines(response, wanted, take);
    } catch {
      if (!wanted()) return;
      watching = null;
      label.textContent = 'Reconnecting';
      wait(() => { if (version === generation && !watching) follow(); }, 1500);
      return;
    }
    if (!wanted()) return;
    watching = null;
    // Of another person or company, or not begun yet.
    // The next page can be faster than the word that begins a chat.
    if (!there && missing < 4) { wait(() => { if (version === generation && !watching) follow(missing + 1); }, 500); return; }
    if (!there && !sending.length) { if (!FIXED) { conversation = null; remember('-chat', null); } clear(); showTalk(); }
    if (FIXED) again(); else poll();
  };
  /** The door of such a talk holds nothing open: it is asked again. */
  let later = null;
  const again = () => {
    clearTimeout(later);
    later = document.hidden ? null : wait(() => { if (!watching) follow(); }, 5000);
  };
  const take = (event) => {
    if (event.type === 'again') {
      log.replaceChildren();
      pending = null; reply = null; streamed = ''; shown = 0; firstRow = lastRow = null; older = false;
    } else if (event.type === 'entry') {
      if (!shown) { firstRow = event.id; fromFirst = true; }
      shown += 1;
      if (event.id) lastRow = event.id;
      const { entry } = event;
      if (entry.type === 'said' || entry.type === 'other') {
        const at = sending.findIndex((one) => one.text === entry.text);
        if (at >= 0) sending.splice(at, 1)[0].node.remove();
      }
      // The words that were coming in are in this answer now.
      if (entry.type === 'said' && reply && !streamed) { reply.remove(); reply = null; }
      display(entry);
      sending.forEach(({ node }) => log.appendChild(node));
    } else if (event.type === 'state') {
      state = event;
      // Only the first reading knows it: what came since stands here already.
      if (fromFirst) older = Boolean(event.older);
      fromFirst = false;
      before(event.say || []);
      if (pending && pending.own.planId !== event.pending?.planId) settle(pending.card);
      log.querySelectorAll('[data-live-plan]:not([data-live-settled])').forEach((card) => {
        if (card.dataset.livePlan !== event.pending?.planId) settle(card);
      });
      // Not at the first reading: that tells what was done before.
      if (told !== undefined && told !== (event.did?.changeId ?? null)) changed();
      told = event.did?.changeId ?? null;
      if (event.did && event.rests) showDid(log, event.did);
      undoable(event.did, event.rests);
      if (event.step === null && reply) { reply.remove(); reply = null; }
      showTalk();
    } else display(event);
  };

  let fromFirst = false;
  /** The last thing done that this page knows of; undefined: not read yet. */
  let told;
  /** Above the first entry: what is not here, and the way to the older ones. */
  const before = (words) => {
    const now = JSON.stringify([older, words]);
    const there = log.querySelector('[data-live-before]');
    if (there?.dataset.liveBefore === now) return;
    there?.remove();
    if (!older && !words.length) return;
    const box = element('div', null, 'live-before');
    box.dataset.liveBefore = now;
    words.forEach((one) => box.appendChild(element('p', one, 'live-muted')));
    if (older) {
      box.appendChild(element('p', 'There are older ones.', 'live-muted'));
      box.appendChild(button('Show older', null, (event) => showOlder(event.currentTarget, words))).setAttribute('data-live-older', '');
    }
    log.prepend(box);
    scroll();
  };
  const showOlder = async (pressed, words) => {
    const version = generation;
    const from = firstRow;
    pressed.disabled = true;
    let answer = null;
    try { answer = await wants('older', { before: from }); } catch { /* The button stays. */ }
    if (version !== generation || from !== firstRow) return;
    if (!answer) { if (!barred) pressed.disabled = false; return; }
    // It was the first one no more: the talk is read again from its end.
    if (!answer.entries.length) { log.replaceChildren(); shown = 0; firstRow = lastRow = null; older = false; follow(); return; }
    const height = log.scrollHeight;
    const top = log.scrollTop;
    // They are not news: nobody has them read out.
    log.setAttribute('aria-live', 'off');
    follows = false;
    const first = log.querySelector('[data-live-before]').nextSibling;
    for (const { entry } of answer.entries) log.insertBefore(entry.type === 'other' ? other(entry) : mine(entry.text), first);
    firstRow = answer.entries[0].id;
    shown += answer.entries.length;
    older = answer.more;
    // Made anew, also when it says the same as before: the button that was
    // pressed is off.
    log.querySelector('[data-live-before]').remove();
    before(words);
    log.scrollTop = top + log.scrollHeight - height;
    (log.querySelector('[data-live-older]') || log).focus({ preventScroll: true });
    wait(() => log.setAttribute('aria-live', 'polite'), 500);
  };

  /** Name, how it stands and whether it takes a word: of the open chat. */
  const showTalk = () => {
    if (!KEPT) return;
    root.toggleAttribute('data-live-one', !kept());
    if (!kept()) return;
    if (FIXED) {
      const empty = part('empty');
      empty.dataset.liveSays ??= empty.textContent;
      empty.textContent = barred ? BARRED : empty.dataset.liveSays;
      empty.hidden = shown > 0 || sending.length > 0;
      return;
    }
    const listed = chats.find((one) => one.id === conversation);
    const now = state || listed;
    part('name').textContent = !conversation ? 'New ' + ONE : listed?.name || state?.name || 'New ' + ONE;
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
      ended.replaceChildren('This ' + ONE + ' has done its part. Go on in the ' + ONE + ' ');
      ended.append(button(nameNow(now.leadId) || 'that opened it', 'live-link', () => openChat(now.leadId)), '.');
    }
    part('empty').hidden = Boolean(conversation) || sending.length > 0;
    part('rows').querySelectorAll('[aria-current]').forEach((one) => one.removeAttribute('aria-current'));
    part('rows').querySelector('[data-chat="' + (conversation || '') + '"] .live-chat')?.setAttribute('aria-current', 'true');
  };

  /** Another chat on the screen. The draft of the one before stays with it. */
  /** Where a talk opens from a row: here, or in the place at the side. */
  const opens = () => has('talk') || (!DOCK && document.querySelector('[data-side-place][data-live-door="' + door + '"] .side-body [data-live-part=talk]') !== null);
  const openChat = (id, focus = true) => {
    // A page without the talk: the place at the side shows it, where there is one.
    if (!DOCK && !has('talk')) {
      document.dispatchEvent(new CustomEvent('live-open', { detail: { door, id } }));
      return;
    }
    if (who) {
      who = '';
      whoSelect.value = '';
      remember('-who', null);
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
    mineNow.node.classList.add('live-sending');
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
      const said = log.appendChild(element('p', words, 'live-error'));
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
    const now = JSON.stringify([listSays, chats.map(({ id, name, says, group, lastAt, leadId }) => [id, name, says, group, ago(lastAt), leadId]), find, [...opened], barred]);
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
        section.setAttribute('data-live-group', group);
        const id = 'live-group-' + group;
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
          // Without a talk of its own a row is only read.
          const open = keyed(row.appendChild(FIXED || !opens() ? element('div', null, 'live-row') : button(null, 'live-chat', () => openChat(one.id))), one.id);
          open.appendChild(element('span', one.name, 'live-chat-name'));
          const by = one.leadId && nameNow(one.leadId);
          open.appendChild(element('span', one.says + ' · ' + ago(one.lastAt) + (by ? ' · opened by ' + by : ''), 'live-muted'));
          if (group === 'needsYou' || group === 'working') {
            const end = keyed(row.appendChild(button('Stop', null, () => { switchOff(end); halt(one.id); })), 'stop-' + one.id);
            end.setAttribute('aria-label', 'Stop ' + one.name);
            end.disabled = one.now === 'stopping';
          }
        }
        if (folded && all.length > SHORT)
          keyed(section.appendChild(button('Show all ' + all.length, 'live-link', () => { opened.add(group); showList(); })), 'all-' + group);
      }
      if (!rows.children.length)
        rows.appendChild(element('p', barred ? BARRED : find ? 'None has this in its name.' : 'No ' + MANY + ' yet.' + (has('talk') ? ' What you write begins the first one.' : ''), 'live-muted'));
      listSays.forEach((one) => rows.appendChild(element('p', one, 'live-muted')));
    });
    const needs = chats.filter(({ group }) => group === 'needsYou').length;
    const works = chats.filter(({ group }) => group === 'working').length;
    part('stop-all').hidden = needs + works === 0;
    // On a page there is no button in the top bar, and so no number on it.
    for (const badge of [toggle.querySelector('[data-live-badge]'), part('needs')].filter(Boolean)) {
      badge.hidden = needs === 0;
      badge.textContent = needs === 0 ? '' : String(needs);
      badge.setAttribute('aria-label', needs === 1 ? '1 ' + ONE + ' needs you' : needs + ' ' + MANY + ' need you');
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
      ({ ticks: tasks, ticksSay: taskSays = [] } = await wants('tick', what));
      showTasks();
      return true;
    } catch (error) {
      complain(String(error && error.message || error));
      poll();
      return false;
    }
  };
  const showTasks = () => {
    const now = JSON.stringify([barred, taskSays, tasks, tasks.map(({ runId }) => runId && nameNow(runId))]);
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
      on(tick, 'change', () => { switchOff(tick); changeTask({ do: over ? 'reopen' : 'done', task: task.taskId }).then((done) => { if (!done) { tasked = ''; showTasks(); } }); });
      item.appendChild(tick);
      const words = item.appendChild(element('div'));
      words.appendChild(element('span', task.title, 'live-task-name'));
      if (task.note) words.appendChild(element('p', task.note, 'live-muted'));
      if (task.state === 'taken') {
        const who = words.appendChild(element('p', null, 'live-muted'));
        who.append('With ', button(nameNow(task.runId) || 'a ' + ONE, 'live-link', () => openChat(task.runId)));
      }
      if (task.state === 'dropped') words.appendChild(element('p', 'Dropped', 'live-muted'));
      if (!over && task.waitsFor.length)
        words.appendChild(element('p', (task.stuck ? 'Stuck, because something before it was dropped: ' : 'Waits for: ') + task.waitsFor.map(titled).join(', '), task.stuck ? 'live-error' : 'live-muted'));
      const does = item.appendChild(element('div', null, 'live-task-does'));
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
      if (!open.length) list.replaceWith(element('p', barred ? BARRED : 'Nothing is open.', 'live-muted'));
      taskSays.forEach((one) => box.appendChild(element('p', one, 'live-muted')));
      const over = tasks.filter((task) => !open.includes(task)).reverse();
      if (!over.length) return;
      const past = box.appendChild(element('details'));
      past.open = Boolean(older);
      past.appendChild(element('summary', 'Over (' + over.length + ')'));
      const done = past.appendChild(element('ul'));
      over.slice(0, 50).forEach((task) => done.appendChild(row(task, 0)));
    });
  };

  /** The talk that somebody looks at here, so that the door knows that they are
   * there: never one that is shut away, or on a page nobody sees. */
  const seen = () => (!document.hidden && !shut() && kept() && has('talk') && conversation) || undefined;
  let polling = null;
  let polls = 0;
  /** What the list shows; then again after a while. */
  const poll = async () => {
    if (!KEPT || (FIXED && !has('standing') && !has('ticks'))) return;
    clearTimeout(polling);
    polling = null;
    const round = ++polls;
    if (document.hidden) return;
    // Only the asking may fail: a fault in the showing is not a lost connection.
    let answer = null;
    try { answer = await wants('list', { ticks: !shut() && has('ticks'), ticksSource: sourceOf('ticks'), follows: seen() }); } catch { /* It asks again. */ }
    const went = answer !== null;
    if (went) {
      if (round !== polls) return;
      chats = answer.rows;
      listSays = answer.say || (chats.length >= 200 ? ['Only the newest 200 are shown.'] : []);
      if (answer.ticks) { tasks = answer.ticks; taskSays = answer.ticksSay || []; showTasks(); }
      showList();
      const own = chats.find((one) => one.id === conversation);
      // Something happened in the open chat while nobody was looking.
      if (own && kept() && !watching && state && !shut() && (own.now === 'working' || own.now === 'stopping' || own.lastAt > state.lastAt)) follow();
    }
    if (round !== polls) return;
    const alive = chats.some(({ group }) => group === 'needsYou' || group === 'working');
    if (!shut() || alive) polling = wait(poll, !went ? 5000 : shut() ? 15000 : 2500);
  };

  /** Beside the talk where there is room, else in its place. */
  const pane = (name, focus) => {
    if (!KEPT || (!DOCK && (!alongside || listedHere))) return;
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
    if (open) document.dispatchEvent(new Event('northstar-side-open'));
    if (focus) (!open ? toggle : has('talk') ? input : part('close')).focus();
    if (KEPT) {
      poll();
      if (open) { if (!watching) follow(); } else { watching?.abort(); watching = null; }
    }
  };
  /** Open or not is the place's own; a part of a page always is. */
  const wake = () => {
    if (DOCK) { setOpen(read('-open') === '1'); return; }
    if (KEPT) { poll(); if (!watching) follow(); }
  };
  if (!DOCK && root.closest('[data-side-place]')) on(document, 'northstar-side-open', wake);
  const load = () => {
    conversation = FIXED ? 'page' : read(slot());
    if (kept()) { input.value = read(draftOf(conversation)) || ''; showTalk(); }
    else if (conversation) restore(conversation, generation);
    wake();
  };
  on(toggle, 'click', () => setOpen(root.hidden, true));
  on(part('close'), 'click', () => setOpen(false, true));

  // With whom, where the door says that there are several. Choosing another one
  // starts a new talk.
  const whoSelect = part('who');
  const others = whoSelect.dataset.liveWho;
  if (others) post(others, {}).then((r) => (r.ok ? r.json() : {})).then((answer) => {
    for (const option of answer[others] || []) {
      whoSelect.append(element('option', option.name + (whoSelect.dataset.liveSuffix || '')));
      whoSelect.lastChild.value = option.id;
    }
    whoSelect.hidden = !(answer[others] && answer[others].length);
    const there = [...whoSelect.options].some((o) => o.value === who);
    whoSelect.value = there ? who : '';
    if (!there) { who = ''; clear(); load(); }
  }).catch(() => undefined);
  on(whoSelect, 'change', () => {
    who = whoSelect.value;
    remember('-who', who || null);
    if (who || !KEPT) fresh.click();
    else openChat(read('-chat'));
    showTalk();
  });

  load();
  on(window, 'pageshow', (event) => {
    if (!event.persisted) return;
    clear();
    preferred = Number(read('-width')) || 420;
    size();
    load();
  });
  on(document, 'visibilitychange', () => {
    if (!KEPT) return;
    // A browser allows few open connections: a page nobody sees holds none.
    if (document.hidden) { watching?.abort(); watching = null; clearTimeout(polling); return; }
    poll();
    if (!shut()) follow();
  });

  on(form, 'submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || (running && !pending && !kept())) return;
    if (text.length > 4000) {
      log.appendChild(element('p', 'This is too long: at most 4,000 letters at once.', 'live-error'));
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
  on(input, 'input', () => { if (kept()) keepDraft(conversation, input.value); });
  // A file is kept by the server and said in the talk by its name.
  const file = part('file');
  on(file, 'change', async () => {
    const [one] = file.files || [];
    if (!one) return;
    file.disabled = send.disabled = true;
    try {
      const response = await fetch('/?' + new URLSearchParams({ [door]: 'file', page: about() }), {
        method: 'POST',
        headers: { ...(csrf ? { 'x-erp-csrf': csrf } : {}), 'content-type': 'application/octet-stream', ['x-northstar-' + door]: '1', 'x-file-name': encodeURIComponent(one.name) },
        body: one,
      });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(answer.text || 'The file could not be read. Try again.');
      input.value = (input.value.trim() ? input.value.trim() : 'Bring in this file.') + '\nFile: ' + answer.name;
      if (kept()) keepDraft(conversation, input.value);
      input.focus();
    } catch (error) {
      log.appendChild(element('p', String(error && error.message || error), 'live-error'));
      scroll(true);
    }
    file.value = '';
    file.disabled = send.disabled = false;
  });
  on(input, 'keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  on(stop, 'click', () => {
    if (kept()) { label.textContent = 'Stopping'; halt(conversation); }
    else if (running) post('stop', { conversation });
  });
  on(fresh, 'click', () => {
    if (kept()) { openChat(null); return; }
    clear();
    conversation = null;
    remember('', null);
  });
  if (DOCK) on(document, 'live-open', ({ detail }) => {
    if (detail.door !== door || !KEPT) return;
    if (root.hidden) setOpen(true);
    openChat(detail.id);
  });
  const end = () => {
    over.abort();
    generation += 1;
    polls += 1;
    watching?.abort();
    watching = null;
    clearInterval(ticking);
    clearTimeout(polling);
    clearTimeout(later);
  };
  if (!KEPT) return end;

  on(part('show-chats'), 'click', () => pane(root.dataset.show === 'chats' ? null : 'chats', true));
  on(part('show-tasks'), 'click', () => pane(root.dataset.show === 'tasks' ? null : 'tasks', true));
  if (read('-show') === 'tasks') pane('tasks');
  on(part('stop-all'), 'click', async () => {
    part('stop-all').disabled = true;
    await post('stopAll', {}).catch(() => undefined);
    part('stop-all').disabled = false;
    poll();
    if (!watching) follow();
  });
  const wide = part('wide');
  const widen = (on) => {
    root.classList.toggle('side-place--wide', on);
    wide.setAttribute('aria-pressed', String(on));
    remember('-wide', on ? '1' : null);
  };
  on(wide, 'click', () => widen(!root.classList.contains('side-place--wide')));
  widen(read('-wide') === '1');
  on(part('find'), 'input', showList);
  // Up and down go from chat to chat.
  on(part('rows'), 'keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const all = [...part('rows').querySelectorAll('.live-chat')];
    const at = all.indexOf(document.activeElement?.closest('li')?.querySelector('.live-chat'));
    const next = all[at + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });
  on(root, 'keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (!part('name-form').hidden) { event.preventDefault(); naming(false); part('rename').focus(); }
    else if (root.dataset.show) { event.preventDefault(); pane(null, true); }
  });
  on(part('rename'), 'click', () => naming(true));
  on(part('name-form'), 'submit', async (event) => {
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
  on(part('name-form').elements.name, 'input', (event) => event.target.setCustomValidity(''));
  on(part('name-cancel'), 'click', () => { naming(false); part('rename').focus(); });
  on(part('task-form'), 'submit', async (event) => {
    event.preventDefault();
    const field = event.target.elements.title;
    const title = field.value.trim();
    if (!title) return;
    field.value = '';
    if (!(await changeTask({ do: 'add', title }))) field.value = field.value || title;
  });
  return end;
  };

  const side = document.querySelector('[data-side-place]');
  if (side) place(side, [side], document.querySelector('[data-side-toggle]'));
  /** What stands on the page itself, by its door and what belongs together.
   * Asked again when a page has exchanged its parts: what stayed goes on, what
   * is new begins, and what is gone asks no more. */
  let bound = new Map();
  const bind = () => {
    const doors = new Map();
    for (const one of document.querySelectorAll('[data-live-holder]')) {
      const key = (one.closest('[data-side-place]') ? 'side ' : '') + one.dataset.liveDoor + ' ' + one.dataset.liveWith;
      doors.set(key, [...(doors.get(key) || []), one]);
    }
    for (const [key, { holders, end }] of bound) {
      const now = doors.get(key) || [];
      if (now.length === holders.length && now.every((one, at) => one === holders[at])) continue;
      end();
      bound.delete(key);
      // One that stays begins anew beside the others: what it held is read again.
      for (const one of now) if (holders.includes(one)) one.querySelector('[data-live-log]')?.replaceChildren();
    }
    for (const [key, holders] of doors) if (!bound.has(key))
      bound.set(key, { holders, end: place(holders.find((one) => one.dataset.liveHolder === 'talk') || holders[0], holders, null) });
  };
  bind();
  document.addEventListener('northstar-parts-changed', bind);
})();`;

export const LIVE_PARTS_CSP_HASH = `sha256-${createHash('sha256').update(LIVE_PARTS_SCRIPT).digest('base64')}`;
