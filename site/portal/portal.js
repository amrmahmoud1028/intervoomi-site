// Intervoomi customer portal. Everything goes through one address (the portal API). Nothing from the server is ever
// written into the page as HTML: all text is set with textContent.
(function () {
  'use strict';
  var LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  var API = LOCAL ? '/webhook/iv-portal' : 'https://go.intervoomi.com/webhook/iv-portal';
  var KEY = 'iv_portal_session';
  var main = document.getElementById('portal');
  var who = document.getElementById('pt-who');
  var tabs = document.getElementById('pt-tabs');
  var S = { token: null, tab: 'home', me: null, counts: {}, home: null, inbox: null, apps: null, openMail: null, mail: {},
            drafts: {}, answers: {}, confirm: null, busy: null, flash: null, cardChecked: false, cardNote: null, login: { step: 'email', email: '', note: '', bad: false } };

  function save(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { return; } }
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }

  // ---------- small helpers ----------
  function el(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    for (k in attrs || {}) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (k === 'value') n.value = attrs[k];
      else if (k === 'disabled') n.disabled = true;
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function safeUrl(u) { return /^https:\/\//i.test(String(u || '')) || (LOCAL && /^http:\/\//i.test(String(u || ''))) ? u : null; }
  function link(href, text, cls) {
    var u = safeUrl(href);
    return u ? el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', class: cls || '', text: text }) : null;
  }
  function when(iso) {
    var d = new Date(iso), n = new Date();
    if (isNaN(d)) return '';
    return d.toDateString() === n.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  function whenFull(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function showValue(v) {
    if (v === 'RESUME') return 'Your tailored resume (PDF)';
    if (Array.isArray(v)) return v.join(', ');
    return v == null || v === '' ? '(left blank)' : String(v);
  }

  function api(action, data) {
    var body = { action: action }, k;
    for (k in data || {}) body[k] = data[k];
    if (S.token) body.token = S.token;
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 25000);
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(timer);
        if (j && j.error === 'signed_out') { signedOut('Your sign-in ended. Sign in again to continue.'); }
        return j || { ok: false, error: 'server' };
      }, function () { clearTimeout(timer); return { ok: false, error: 'network' }; });
  }
  function problem(r) {
    var map = { network: 'We could not reach Intervoomi. Check your connection and try again.',
      server: 'Something went wrong on our side. Try again in a minute.',
      empty: 'Write something first.', too_long: 'That is too long. Shorten it and try again.',
      daily_limit: 'You have sent a lot of replies today. Try again tomorrow, or write to hello@intervoomi.com.',
      test_account: 'This is a test account, so replies are not sent.',
      not_an_option: 'Pick one of the choices.', already: 'This one was already decided.',
      not_found: 'We could not find that. It may have been handled already.',
      no_card: 'There is no card saved on your account yet. Save a card at the bottom of the Home page, then unlock it.',
      card_setup: 'We could not open the card page. Try again in a minute, or write to hello@intervoomi.com.' };
    return map[r && r.error] || 'That did not work. Try again in a minute.';
  }
  function flash(text, bad) { S.flash = text ? { text: text, bad: !!bad } : null; }

  // ---------- sign-in ----------
  function signedOut(note) {
    S.token = null; save(null);
    S.me = null; S.home = null; S.inbox = null; S.apps = null; S.mail = {}; S.openMail = null; S.drafts = {}; S.answers = {};
    S.login = { step: 'email', email: '', note: note || '', bad: false };
    render();
  }
  function viewLogin() {
    var L = S.login, box;
    if (L.step === 'email') {
      var email = el('input', { class: 'pt-input', type: 'email', id: 'pt-email', autocomplete: 'email', inputmode: 'email', required: 'required', value: L.email, placeholder: 'you@example.com' });
      box = el('form', { class: 'pt-card pt-narrow', novalidate: 'novalidate', onsubmit: function (e) {
        e.preventDefault();
        var v = email.value.trim();
        if (!/^\S+@\S+\.\S+$/.test(v)) { L.note = 'Type the email address you signed up with.'; L.bad = true; L.email = v; render(); return; }
        L.email = v; S.busy = 'login'; render();
        api('login_start', { email: v }).then(function (r) {
          S.busy = null;
          if (r.ok) { L.step = 'code'; L.note = ''; L.bad = false; } else { L.note = problem(r); L.bad = true; }
          render();
        });
      } }, [
        el('h2', { text: 'Sign in' }),
        el('p', { text: 'We email a 6-digit code to the address you signed up with. There is no password.' }),
        el('label', { class: 'pt-field', for: 'pt-email' }, ['Your email', email]),
        L.note ? el('p', { class: 'pt-flash' + (L.bad ? ' pt-bad' : ''), role: 'alert', text: L.note }) : null,
        el('div', { class: 'pt-row' }, [el('button', { class: 'pt-btn pt-primary', type: 'submit', disabled: S.busy === 'login', text: S.busy === 'login' ? 'Sending…' : 'Email me a code' })]),
        el('p', { class: 'pt-muted' }, ['Not a customer yet? ', el('a', { href: '/early-access', text: 'Get early access' }), '.'])
      ]);
    } else {
      var code = el('input', { class: 'pt-input pt-code', type: 'text', id: 'pt-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]*', placeholder: '000000' });
      box = el('form', { class: 'pt-card pt-narrow', novalidate: 'novalidate', onsubmit: function (e) {
        e.preventDefault();
        var v = code.value.replace(/\D/g, '');
        if (v.length !== 6) { L.note = 'The code has 6 digits.'; L.bad = true; render(); return; }
        S.busy = 'login'; render();
        api('login_verify', { email: L.email, code: v }).then(function (r) {
          S.busy = null;
          if (r.ok && r.token) { S.token = r.token; save(r.token); S.login = { step: 'email', email: '', note: '', bad: false }; S.tab = 'home'; render(); loadHome(); }
          else { L.note = r.error === 'bad_code' ? 'That code did not work. Check it, or ask for a new one.' : problem(r); L.bad = true; render(); }
        });
      } }, [
        el('h2', { text: 'Check your email' }),
        el('p', {}, ['If ', el('strong', { text: L.email }), ' belongs to an Intervoomi account, a 6-digit code is on its way from hello@intervoomi.com. It can take a minute, and it works for 10 minutes.']),
        el('label', { class: 'pt-field', for: 'pt-code' }, ['6-digit code', code]),
        L.note ? el('p', { class: 'pt-flash' + (L.bad ? ' pt-bad' : ''), role: 'alert', text: L.note }) : null,
        el('div', { class: 'pt-row' }, [
          el('button', { class: 'pt-btn pt-primary', type: 'submit', disabled: S.busy === 'login', text: S.busy === 'login' ? 'Checking…' : 'Sign in' }),
          el('button', { class: 'pt-link', type: 'button', text: 'Use a different email or get a new code', onclick: function () { L.step = 'email'; L.note = ''; L.bad = false; render(); } })
        ])
      ]);
    }
    return [el('h1', { class: 'pt-h1' }, ['Your ', el('span', { text: 'portal.' })]), box];
  }

  // ---------- data ----------
  function loadHome(quiet) {
    return api('home').then(function (r) {
      if (!r.ok) { if (!quiet && r.error !== 'signed_out') { flash(problem(r), true); render(); } return; }
      S.home = r; S.me = r.me; S.counts = r.counts || {};
      if (r.me && r.me.card_pending && !S.cardChecked) { S.cardChecked = true; finishCard(false); }
      if (!quiet || (S.tab === 'home' && !typing())) render(); else renderHead();
    });
  }
  function loadInbox() {
    return api('inbox').then(function (r) {
      if (!r.ok) { if (r.error !== 'signed_out') { flash(problem(r), true); render(); } return; }
      S.inbox = r; render();
    });
  }
  function loadApps() {
    return api('applications').then(function (r) {
      if (!r.ok) { if (r.error !== 'signed_out') { flash(problem(r), true); render(); } return; }
      S.apps = r; render();
    });
  }
  // ---------- payment card (entered on Stripe's page, never here) ----------
  function cardName(c) {
    var b = String((c && c.brand) || 'card');
    if (c && !c.brand && !c.last4) return 'A card is saved';
    return b.charAt(0).toUpperCase() + b.slice(1) + (c && c.last4 ? ' ending ' + c.last4 : '');
  }
  function okCardUrl(u) {
    return /^https:\/\/checkout\.stripe\.com\//.test(String(u || '')) || (LOCAL && /^http:\/\/(127\.0\.0\.1|localhost)[:\/]/.test(String(u || '')));
  }
  function startCard() {
    S.busy = 'card'; S.cardNote = null; render();
    api('card_start').then(function (r) {
      if (r.ok && okCardUrl(r.url)) { location.href = r.url; return; }
      S.busy = null;
      S.cardNote = r.ok ? problem({ error: 'card_setup' }) : problem(r);   // shown beside the button, where the person is looking
      render();
    });
  }
  function finishCard(loud) {
    S.cardChecked = true;
    return api('card_finish').then(function (r) {
      if (r.ok && r.saved) flash('Card saved: ' + cardName(r.card) + '. It is charged only when a company invites you to interview.');
      else if (loud && r.ok && r.pending) flash('Stripe has not confirmed the card yet. Give it a minute, then reload this page.', true);
      else if (loud && !r.ok && r.error !== 'signed_out') flash(problem(r), true);
      return loadHome();
    });
  }
  function cardCard(me) {
    var has = !!(me && me.card);
    return el('section', { class: 'pt-card' }, [
      el('h2', { text: 'Payment card' }),
      el('p', {}, [el('strong', { text: has ? cardName(me.card) : 'No card saved yet' })]),
      el('p', { class: 'pt-muted', text: (me && me.billing_exempt ? 'This account is not charged for interviews. ' : 'Charged $20 only when a company invites you to interview. ') +
        'You enter the card on Stripe\'s secure page and come straight back here. Intervoomi never sees the full card number.' }),
      S.cardNote ? el('p', { class: 'pt-flash pt-bad', role: 'alert', text: S.cardNote }) : null,
      el('div', { class: 'pt-row' }, [el('button', { class: 'pt-btn' + (has ? '' : ' pt-blue'), type: 'button', disabled: S.busy === 'card',
        text: S.busy === 'card' ? 'Opening Stripe…' : (has ? 'Change card' : 'Save a card'), onclick: startCard })])
    ]);
  }
  function typing() {
    var a = document.activeElement;
    return !!a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT');
  }
  function go(tab) {
    S.tab = tab; S.confirm = null; flash(null); render();
    if (tab === 'home') loadHome();
    if (tab === 'inbox') { loadInbox(); loadHome(true); }
    if (tab === 'apps') loadApps();
    window.scrollTo(0, 0);
  }

  // ---------- pieces shared by Home cards ----------
  function answersBlock(answers) {
    var rows = (answers || []).filter(function (a) { return a && a.label; });
    if (!rows.length) return null;
    return el('details', { class: 'pt-more' }, [
      el('summary', { text: 'See the answers (' + rows.length + ')' }),
      el('table', { class: 'pt-answers' }, [el('tbody', {}, rows.map(function (a) {
        return el('tr', {}, [el('td', { text: a.label }), el('td', { class: 'pt-body', text: showValue(a.value) })]);
      }))])
    ]);
  }
  function linksRow(items) {
    var kids = items.filter(Boolean);
    return kids.length ? el('div', { class: 'pt-row pt-muted' }, kids) : null;
  }
  // A button that asks once more before doing something that cannot be undone.
  function confirmable(key, label, cls, question, yesLabel, run) {
    if (S.confirm === key) {
      return el('div', { class: 'pt-confirm' }, [
        el('p', { text: question }),
        el('div', { class: 'pt-row' }, [
          el('button', { class: 'pt-btn pt-primary', type: 'button', disabled: S.busy === key, text: S.busy === key ? 'Working…' : yesLabel, onclick: function () { S.busy = key; render(); run(); } }),
          el('button', { class: 'pt-btn', type: 'button', text: 'Cancel', onclick: function () { S.confirm = null; render(); } })
        ])
      ]);
    }
    return el('button', { class: 'pt-btn ' + (cls || ''), type: 'button', text: label, onclick: function () { S.confirm = key; render(); } });
  }
  function act(action, data, doneText) {
    api(action, data).then(function (r) {
      S.busy = null; S.confirm = null;
      flash(r.ok ? (typeof doneText === 'function' ? doneText(r) : doneText) : problem(r), !r.ok);
      if (S.tab === 'inbox') { loadInbox(); loadHome(true); } else loadHome();
    });
  }

  // ---------- Home ----------
  var WHY = {
    captcha_after_submit: 'We filled it in and pressed Submit, but the employer\'s site then asked for a CAPTCHA puzzle. Only a person can do that, so nothing has been sent yet.',
    captcha_on_form: 'It is filled in, but the form has a CAPTCHA that only a person can do, so nothing has been sent yet.',
    form_problem: 'We filled it in and pressed Submit, but the form showed a problem, so nothing has been sent yet.',
    could_not_fill: 'We could not fill in every required answer on this form, so nothing has been sent yet.',
    no_submit_button: 'We filled it in but could not find the Submit button, so nothing has been sent yet.',
    apply_yourself: 'It is filled in and checked on our side. This employer only accepts applications sent from your own device, so the last step is yours. Nothing has been sent yet.'
  };
  function jobLine(company, title) { return (company || 'An employer') + (title ? ' · ' + title : ''); }

  function questionItem(q) {
    var key = 'q-' + q.id, kids = [el('h3', { text: jobLine(q.company, q.job_title) })];
    if (q.kind === 'finish_yourself') {
      kids.push(el('p', { text: 'This employer asks applicants not to use AI to write their answers, so this application is yours to finish.' }));
      kids.push(linksRow([link(q.job_url, 'Open the job posting')]));
      kids.push(el('div', { class: 'pt-row' }, [
        confirmable(key + '-applied', 'I applied myself', '', 'Mark this job as applied by you?', 'Yes, I applied', function () { act('question_job', { id: q.id, do: 'applied' }, 'Marked as applied.'); }),
        confirmable(key + '-skip', 'Skip this job', '', 'Skip this job? We will not apply to it.', 'Yes, skip it', function () { act('question_job', { id: q.id, do: 'skip' }, 'Skipped. We will not apply to that job.'); })
      ]));
      return el('div', { class: 'pt-item' }, kids);
    }
    kids.push(el('p', {}, [el('strong', { text: q.question })]));
    if (q.reason) kids.push(el('p', { class: 'pt-muted', text: 'Why we are asking: ' + q.reason }));
    var options = Array.isArray(q.options) ? q.options : [];
    if (options.length) {
      kids.push(el('div', { class: 'pt-row', role: 'group', 'aria-label': 'Choices' }, options.map(function (o) {
        return el('button', { class: 'pt-btn pt-choice', type: 'button', 'aria-pressed': S.answers[q.id] === o ? 'true' : 'false', text: String(o),
          onclick: function () { S.answers[q.id] = o; render(); } });
      })));
    } else {
      var id = 'pt-answer-' + q.id;
      kids.push(el('label', { class: 'pt-field', for: id }, ['Your answer',
        el('textarea', { class: 'pt-text', id: id, rows: '3', value: S.answers[q.id] || '', oninput: function (e) { S.answers[q.id] = e.target.value; } })]));
    }
    kids.push(el('div', { class: 'pt-row' }, [
      el('button', { class: 'pt-btn pt-primary', type: 'button', disabled: S.busy === key, text: S.busy === key ? 'Saving…' : 'Save answer', onclick: function () {
        var a = String(S.answers[q.id] || '').trim();
        if (!a) { flash(options.length ? 'Pick one of the choices first.' : 'Write your answer first.', true); render(); return; }
        S.busy = key; render();
        api('answer', { id: q.id, answer: a }).then(function (r) {
          S.busy = null; delete S.answers[q.id];
          flash(r.ok ? 'Saved. We will use this answer from now on, and that application is moving again.' : problem(r), !r.ok);
          loadHome();
        });
      } }),
      confirmable(key + '-skip', 'Skip this job', '', 'Skip this job? We will not apply to it.', 'Yes, skip it', function () { act('question_job', { id: q.id, do: 'skip' }, 'Skipped. We will not apply to that job.'); })
    ]));
    return el('div', { class: 'pt-item' }, kids);
  }
  function approvalItem(a) {
    var key = 'a-' + a.match_id;
    return el('div', { class: 'pt-item' }, [
      el('h3', { text: jobLine(a.company, a.job_title) }),
      el('p', { text: 'Filled in and ready. Nothing has been sent yet.' }),
      linksRow([link(a.shot_link, 'Screenshot of the filled form'), link(a.resume_link, 'Tailored resume (PDF)'), link(a.job_url, 'Job posting')]),
      answersBlock(a.answers),
      el('div', { class: 'pt-row' }, [
        confirmable(key + '-submit', 'Submit application', 'pt-primary', 'Submit this application? We fill the form in again and send it within about 10 minutes.', 'Yes, submit it',
          function () { act('decide', { id: a.match_id, do: 'submit' }, 'Approved. We will submit it within about 10 minutes.'); }),
        confirmable(key + '-skip', 'Skip this job', '', 'Skip this job? We will not apply to it.', 'Yes, skip it',
          function () { act('decide', { id: a.match_id, do: 'skip' }, 'Skipped. We will not apply to that job.'); })
      ])
    ]);
  }
  function finishItem(f) {
    var key = 'f-' + f.match_id;
    return el('div', { class: 'pt-item' }, [
      el('h3', { text: jobLine(f.company, f.job_title) }),
      el('p', { text: WHY[f.reason] || 'This application needs one step from you. Nothing has been sent yet.' }),
      f.reason === 'form_problem' && f.detail ? el('p', { class: 'pt-muted', text: f.detail }) : null,
      el('div', { class: 'pt-row' }, [
        link(f.live_url, 'Finish it now', 'pt-btn pt-blue'),
        link(f.form_url, 'Open the form', 'pt-btn' + (f.live_url ? '' : ' pt-blue'))
      ]),
      el('p', { class: 'pt-muted', text: (f.live_url ? '"Finish it now" opens the form in our browser, filled in, for you to check and submit. ' : '') +
        'With the Intervoomi Fill extension for Chrome, "Open the form" fills it in for you. Without it, upload the resume and copy in the answers below.' }),
      linksRow([link(f.resume_link, 'Tailored resume (PDF)'), link(f.shot_link, 'Screenshot of the filled form')]),
      answersBlock(f.answers),
      el('div', { class: 'pt-row' }, [
        confirmable(key + '-done', 'I submitted it myself', '', 'Mark this application as submitted by you?', 'Yes, I submitted it',
          function () { act('decide', { id: f.match_id, do: 'done' }, 'Marked as applied. We will watch your inbox for their reply.'); }),
        confirmable(key + '-skip', 'Skip this job', '', 'Skip this job? We will not apply to it.', 'Yes, skip it',
          function () { act('decide', { id: f.match_id, do: 'skip' }, 'Skipped. We will not apply to that job.'); })
      ])
    ]);
  }
  // A locked interview invitation: unlock it for $20, or decline it. Shown on Home and in the Inbox.
  function lockedButtons(l) {
    var key = 'l-' + l.id, short = String(l.price || '$20').split(' ')[0];
    if (l.state === 'unlocking') return null;
    return el('div', { class: 'pt-row' }, [
      confirmable(key + '-unlock', 'Unlock for ' + short, 'pt-blue', 'Charge ' + (l.price || '$20') + ' to your saved card and show you the invitation?', 'Yes, unlock it',
        function () { act('locked', { id: l.id, do: 'unlock' }, function (r) {
          return r.result === 'unlocked' ? 'Unlocked. The invitation is in your inbox now.'
            : 'Unlocking. We are charging your card now. The invitation will show up in your inbox within about 5 minutes, and we will email your receipt.';
        }); }),
      confirmable(key + '-decline', 'Decline offer', '', 'We will politely decline for you and you will not be charged. You will not find out which company it was.', 'Decline it',
        function () { act('locked', { id: l.id, do: 'decline' }, 'Declined. We let the company know you are not moving forward. No charge.'); })
    ]);
  }
  function lockedText(l) {
    return l.state === 'unlocking' ? 'We are charging your card now. The invitation will show up in your inbox within about 5 minutes.'
      : l.state === 'failed' ? (l.why === 'no_card' ? 'There was no card saved when this invitation arrived, so it is locked. Save a card, then unlock it.' : 'Your card did not go through, so this invitation is still locked.') + ' Received ' + when(l.locked_at) + '.'
      : 'Interview invitation, received ' + when(l.locked_at) + '. Hidden until you unlock it.';
  }
  function lockedCard(list) {
    var open = list.filter(function (l) { return l.state !== 'unlocking'; }).length;
    return el('section', { class: 'pt-card pt-orange', role: 'status' }, [
      el('h2', { text: open ? plural(open, 'interview invitation is', 'interview invitations are') + ' waiting' : 'Unlocking your invitation' }),
      open ? el('p', { text: 'A company invited you to interview after you reached your budget, so we locked the invitation instead of charging you. Invitations often expire within a few days.' }) : null
    ].concat(list.map(function (l) {
      return el('div', { class: 'pt-item' }, [el('p', {}, [el('strong', { text: lockedText(l) })]), lockedButtons(l)]);
    })));
  }
  function viewHome() {
    var H = S.home, out = [];
    if (!H) return [el('p', { class: 'pt-muted', text: 'Loading…' })];
    out.push(el('h1', { class: 'pt-h1' }, ['Hi ', el('span', { text: (H.me && H.me.first_name ? H.me.first_name : 'there') + '.' })]));
    var tiles = el('div', { class: 'pt-tiles' }, [
      el('div', { class: 'pt-tile' }, [el('b', { text: String((H.counts && H.counts.applications) || 0) }), 'Applications sent']),
      el('div', { class: 'pt-tile' }, [el('b', { text: String((H.counts && H.counts.unread) || 0) }), 'Unread emails from employers'])
    ]);
    var HOLD = { no_card: 'New applications are on hold until you save a card. Use the Payment card section at the bottom of this page.',
      unpaid: 'New applications are on hold because a payment did not go through. Unlock the waiting invitation below, or change your card first.',
      budget: 'You reached your interview budget for this period, so we stopped sending new applications. Invitations from applications already sent can still arrive.' };
    if (H.me && H.me.applying_status === 'paused') out.push(el('p', { class: 'pt-flash pt-bad', role: 'status', text: HOLD[H.me.hold_reason] || 'Applying is paused. We are not sending new applications right now.' }));
    out.push(tiles);
    if ((H.locked || []).length) out.push(lockedCard(H.locked));
    var qs = H.questions || [], as = H.approvals || [], fs = H.finish || [];
    if (qs.length) out.push(el('section', { class: 'pt-card pt-yellow' }, [
      el('h2', { text: plural(qs.length, 'question', 'questions') + ' for you' }),
      el('p', { text: 'These applications are on hold until you answer. We save your answer, so we will not ask the same thing again.' })
    ].concat(qs.map(questionItem))));
    if (as.length) out.push(el('section', { class: 'pt-card' }, [
      el('h2', { text: plural(as.length, 'application', 'applications') + ' waiting for your OK' }),
      H.me && H.me.approvals_remaining != null ? el('p', { class: 'pt-muted', text: 'You have ' + plural(H.me.approvals_remaining, 'approval', 'approvals') + ' left. After that we submit automatically.' }) : null
    ].concat(as.map(approvalItem))));
    if (fs.length) out.push(el('section', { class: 'pt-card pt-purple' }, [
      el('h2', { text: plural(fs.length, 'application is', 'applications are') + ' ready for you to submit' })
    ].concat(fs.map(finishItem))));
    if (!qs.length && !as.length && !fs.length && !(H.locked || []).length) {
      out.push(el('section', { class: 'pt-card' }, [
        el('h2', { text: 'Nothing needs you right now' }),
        el('p', { text: 'When an employer writes, a form needs an answer, or an application needs your OK, it shows up here and we email you at ' + (H.me ? H.me.personal_email : 'your personal address') + '.' })
      ]));
    }
    out.push(cardCard(H.me));
    return out;
  }

  // ---------- Inbox ----------
  var KIND = { interview_invite: ['Interview', 'pt-chip-interview'], interview_happened: ['Interview', 'pt-chip-interview'], question: ['Question', 'pt-chip-question'],
    assessment: ['Test', 'pt-chip-test'], rejection: ['Not this time', 'pt-chip-no'], confirmation: ['Received', 'pt-chip-received'], other: ['Email', 'pt-chip-email'] };
  var SENT = { queued: 'Sending… (it goes out within a minute)', sending: 'Sending…', sent: 'Sent', failed: 'Not sent. Try again, or write to hello@intervoomi.com.' };
  function openMail(id) {
    if (S.openMail === id) { S.openMail = null; render(); return; }
    S.openMail = id; render();
    refreshMail(id);
  }
  function refreshMail(id) {
    return api('email', { id: id }).then(function (r) {
      if (!r.ok) { if (r.error !== 'signed_out') { flash(problem(r), true); S.openMail = null; render(); } return; }
      S.mail[id] = r;
      (S.inbox && S.inbox.emails || []).forEach(function (m) { if (m.id === id && m.unread) { m.unread = false; S.counts.unread = Math.max(0, (S.counts.unread || 1) - 1); } });
      if (S.openMail === id && !typing()) render(); else renderHead();
    });
  }
  function mailOpen(m) {
    var d = S.mail[m.id];
    if (!d) return el('div', { class: 'pt-open' }, [el('p', { class: 'pt-muted', text: 'Opening…' })]);
    var e = d.email, key = 'r-' + m.id, id = 'pt-reply-' + m.id;
    var kids = [
      el('div', { class: 'pt-muted' }, [el('strong', { text: 'From: ' }), (e.from_name ? e.from_name + ' ' : '') + '<' + e.from_address + '> · ' + whenFull(e.received_at)]),
      el('div', {}, [el('strong', { text: e.subject })]),
      el('div', { class: 'pt-body', text: e.body || '(This email has no text. It may be a picture or an attachment. Write to hello@intervoomi.com and we will send it to you.)' }),
      e.cut_short ? el('p', { class: 'pt-muted', text: 'This is a long email and the end is cut off here.' }) : null
    ];
    (d.replies || []).forEach(function (r) {
      kids.push(el('div', { class: 'pt-mine' }, [
        el('div', { class: 'pt-muted' }, [el('strong', { text: 'You replied' }), ' · ' + whenFull(r.created_at) + ' · ' + (SENT[r.status] || r.status)]),
        el('div', { class: 'pt-body', text: r.body })
      ]));
    });
    if (d.can_reply) {
      kids.push(el('label', { class: 'pt-field', for: id }, ['Reply to ' + e.reply_address + ' from ' + (S.inbox ? S.inbox.mailbox : 'your Intervoomi address'),
        el('textarea', { class: 'pt-text', id: id, rows: '5', placeholder: 'Write your reply', value: S.drafts[m.id] || '', oninput: function (ev) { S.drafts[m.id] = ev.target.value; } })]));
      if (/no-?reply|do-?not-?reply|notifications?@/i.test(e.reply_address)) kids.push(el('p', { class: 'pt-muted', text: 'This looks like an address that may not read replies. If the email names a person or a link to use instead, use that.' }));
      kids.push(el('div', { class: 'pt-row' }, [
        el('button', { class: 'pt-btn pt-primary', type: 'button', disabled: S.busy === key, text: S.busy === key ? 'Sending…' : 'Send reply', onclick: function () {
          var body = String(S.drafts[m.id] || '').trim();
          if (!body) { flash('Write something first.', true); render(); return; }
          S.busy = key; render();
          api('reply', { id: m.id, body: body }).then(function (r) {
            S.busy = null;
            if (r.ok) {
              delete S.drafts[m.id]; d.replies = (d.replies || []).concat([r.reply]); m.replies = (m.replies || 0) + 1;
              flash('Your reply is on its way to ' + e.reply_address + '. Their answer will show up here.');
              setTimeout(function () { refreshMail(m.id); }, 35000);
              setTimeout(function () { refreshMail(m.id); }, 90000);
            } else { flash(problem(r), true); }
            render();
          });
        } })
      ]));
    } else {
      kids.push(el('p', { class: 'pt-muted', text: 'Replies are turned off for this test account.' }));
    }
    return el('div', { class: 'pt-open' }, kids);
  }
  function mailItem(m) {
    var kind = KIND[m.category] || KIND.other, open = S.openMail === m.id;
    return el('div', { class: 'pt-mail' + (m.unread ? ' pt-unread' : '') }, [
      el('button', { class: 'pt-mailrow', type: 'button', 'aria-expanded': open ? 'true' : 'false', onclick: function () { openMail(m.id); } }, [
        el('span', { class: 'pt-badge ' + kind[1], text: kind[0] }),
        el('span', { class: 'pt-from' }, [el('span', { text: m.from_name || m.from_address }), el('span', { class: 'pt-muted', text: m.subject + (m.replies ? ' · you replied' : '') })]),
        el('span', { class: 'pt-muted', text: when(m.received_at) })
      ]),
      open ? mailOpen(m) : null
    ]);
  }
  function viewInbox() {
    var I = S.inbox, out = [el('h1', { class: 'pt-h1' }, ['Your ', el('span', { text: 'inbox.' })])];
    if (!I) { out.push(el('p', { class: 'pt-muted', text: 'Loading…' })); return out; }
    out.push(el('section', { class: 'pt-card pt-yellow' }, [
      el('h2', { text: 'Your job-hunt address' }),
      el('p', {}, [el('strong', { text: I.mailbox })]),
      el('p', { text: 'This goes on every application. Employers write to it, and you read and reply right here. There is no separate mail app or password. We email ' + I.personal_email + ' whenever something needs you.' })
    ]));
    var locked = I.locked || [], mails = I.emails || [];
    var list = [el('div', { class: 'pt-row' }, [el('h2', { text: 'Emails from employers' }),
      el('button', { class: 'pt-link', type: 'button', text: 'Check for new email', onclick: function () { loadInbox(); loadHome(true); } })])];
    locked.forEach(function (l) {
      list.push(el('div', { class: 'pt-mail' }, [el('div', { class: 'pt-mailrow pt-still' }, [
        el('span', { class: 'pt-badge ' + (l.state === 'unlocking' ? 'pt-chip-unlocking' : 'pt-chip-locked'), text: l.state === 'unlocking' ? 'Unlocking' : 'Locked' }),
        el('span', { class: 'pt-from' }, [el('span', { text: l.state === 'unlocking' ? 'Almost there' : 'Hidden until you unlock it' }), el('span', { class: 'pt-muted pt-wrap', text: lockedText(l) })]),
        el('span', { class: 'pt-muted', text: when(l.locked_at) })
      ]), lockedButtons(l)]));
    });
    mails.forEach(function (m) { list.push(mailItem(m)); });
    if (!locked.length && !mails.length) list.push(el('p', { text: 'No emails yet. When an employer replies to one of your applications, it shows up here and we email you.' }));
    out.push(el('section', { class: 'pt-card' }, list));
    return out;
  }

  // ---------- Applications ----------
  var STATUS = { applied: 'Applied', interview: 'Interview', not_selected: 'Not selected' };
  function viewApps() {
    var A = S.apps, out = [el('h1', { class: 'pt-h1' }, ['Your ', el('span', { text: 'applications.' })])];
    if (!A) { out.push(el('p', { class: 'pt-muted', text: 'Loading…' })); return out; }
    var rows = A.applications || [];
    var card = [el('h2', { text: plural(rows.length, 'application', 'applications') + ' sent' })];
    if (A.in_progress > 0) card.push(el('p', { class: 'pt-muted', text: plural(A.in_progress, 'more is', 'more are') + ' being prepared.' }));
    if (!rows.length) card.push(el('p', { text: 'Nothing here yet. Each application shows up here as soon as it is sent.' }));
    else card.push(el('table', { class: 'pt-table' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: 'Company' }), el('th', { text: 'Role' }), el('th', { text: 'Applied' }), el('th', { text: 'Status' })])]),
      el('tbody', {}, rows.map(function (r) {
        return el('tr', {}, [
          el('td', {}, [el('strong', { text: r.company })]),
          el('td', {}, [link(r.job_url, r.role) || r.role]),
          el('td', { text: when(r.applied_at) }),
          el('td', {}, [el('span', { class: 'pt-badge ' + (r.status === 'interview' ? 'pt-chip-interview' : r.status === 'not_selected' ? 'pt-chip-no' : 'pt-chip-received'), text: STATUS[r.status] || r.status })])
        ]);
      }))
    ]));
    out.push(el('section', { class: 'pt-card' }, card));
    return out;
  }

  // ---------- frame ----------
  function renderHead() {
    who.textContent = ''; tabs.textContent = '';
    if (!S.token) return;
    var others = S.me && Array.isArray(S.me.accounts) ? S.me.accounts.filter(function (a) { return a.id !== S.me.id; }) : [];
    if (S.me) who.appendChild(el('span', { text: 'Signed in as ' + S.me.personal_email + (others.length ? ' (' + S.me.mailbox + ')' : '') }));
    others.forEach(function (a) {
      who.appendChild(el('button', { class: 'pt-link', type: 'button', text: 'Switch to ' + a.mailbox + (a.test_account ? ' (test)' : ''), onclick: function () {
        api('switch', { id: a.id }).then(function (r) {
          if (!r.ok) { flash(problem(r), true); render(); return; }
          S.home = null; S.inbox = null; S.apps = null; S.mail = {}; S.openMail = null; S.drafts = {}; S.answers = {}; S.confirm = null; flash(null);
          go('home');
        });
      } }));
    });
    who.appendChild(el('button', { class: 'pt-link', type: 'button', text: 'Sign out', onclick: function () { api('logout').then(function () { signedOut(''); }); } }));
    var needs = S.home ? (S.home.questions || []).length + (S.home.approvals || []).length + (S.home.finish || []).length + ((S.home.counts && S.home.counts.locked) || 0) : 0;
    [['home', 'Home', needs], ['inbox', 'Inbox', S.counts.unread || 0], ['apps', 'Applications', 0]].forEach(function (t) {
      tabs.appendChild(el('button', { class: 'pt-tab', type: 'button', 'aria-current': S.tab === t[0] ? 'page' : null, onclick: function () { go(t[0]); } },
        [t[1], t[2] ? el('span', { class: 'pt-count', text: String(t[2]), 'aria-label': t[2] + ' waiting' }) : null]));
    });
  }
  function render() {
    renderHead();
    var kids = !S.token ? viewLogin() : S.tab === 'inbox' ? viewInbox() : S.tab === 'apps' ? viewApps() : viewHome();
    main.textContent = '';
    if (S.flash && S.token) main.appendChild(el('p', { class: 'pt-flash' + (S.flash.bad ? ' pt-bad' : ''), role: S.flash.bad ? 'alert' : 'status', text: S.flash.text }));
    kids.forEach(function (k) { if (k) main.appendChild(k); });
    if (!S.token) { var f = document.getElementById(S.login.step === 'email' ? 'pt-email' : 'pt-code'); if (f) f.focus(); }
  }

  var cardReturn = null;
  try {
    cardReturn = new URLSearchParams(location.search).get('card');
    if (cardReturn) history.replaceState(null, '', location.pathname);
  } catch (e) { cardReturn = null; }
  S.token = saved();
  render();
  if (S.token && cardReturn === 'done') finishCard(true);
  else if (S.token) { if (cardReturn === 'cancel') flash('No card was saved.', true); loadHome(); }
  setInterval(function () { if (S.token && !document.hidden) loadHome(true); }, 60000);
})();
