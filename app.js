(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k]; else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  var PARTS = ['Altsaxophon 1', 'Altsaxophon 2', 'Tenorsaxophon 1', 'Tenorsaxophon 2', 'Baritonsaxophon', 'Trompete 1', 'Trompete 2', 'Trompete 3', 'Trompete 4', 'Posaune 1', 'Posaune 2', 'Posaune 3', 'Posaune 4', 'Klavier', 'Gitarre', 'Bass', 'Schlagzeug', 'Percussion', 'Gesang', 'Sonstiges'];
  var state = { pieces: [], votes: {} };
  var toastTimer = null;

  function toast(msg, err) {
    var t = $('toast');
    t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2500);
  }
  function api(method, url, body) {
    return fetch(url, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) { var e = new Error(d.error || 'Fehler ' + r.status); e.status = r.status; e.legacy = !!d.legacy; throw e; }
          return d;
        });
      });
  }
  /* Das Passwort verlässt den Browser nie: Es wird hier mit PBKDF2 umgerechnet, nur das Ergebnis geht an den Server. */
  function pwh(pw) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(String(pw).normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('fsg-bigband-voting-v1'), iterations: 150000 }, k, 256); })
      .then(function (buf) {
        var u = new Uint8Array(buf), s = '';
        for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      });
  }
  function showErr(id, msg) { var e = $(id); e.textContent = msg; e.hidden = !msg; }

  /* ---- Anmelden / Registrieren ---- */
  PARTS.forEach(function (p) { $('r-part').appendChild(h('option', { value: p, text: p })); $('l-cpart').appendChild(h('option', { value: p, text: p })); });
  $('r-part').insertBefore(h('option', { value: '', text: 'Bitte wählen …' }), $('r-part').firstChild);
  $('r-part').value = '';

  function tab(which) {
    $('tab-login').setAttribute('aria-selected', which === 'login');
    $('tab-reg').setAttribute('aria-selected', which === 'reg');
    $('login-form').hidden = which !== 'login';
    $('reg-form').hidden = which !== 'reg';
  }
  $('tab-login').addEventListener('click', function () { tab('login'); });
  $('tab-reg').addEventListener('click', function () { tab('reg'); });

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('l-err', '');
    var claim = $('l-claim').hidden ? null : { code: $('l-ccode').value.trim(), part: $('l-cpart').value, abi: Number($('l-cabi').value) };
    pwh($('l-pw').value)
      .then(function (hh) { return api('POST', '/api/login', { name: $('l-name').value, password: hh, claim: claim }); })
      .then(function (d) { $('l-pw').value = ''; enter(d.me); })
      .catch(function (er) {
        if (er.legacy) $('l-claim').hidden = false;
        showErr('l-err', er.message);
      });
  });
  $('reg-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('r-err', '');
    pwh($('r-pw').value).then(function (hh) { return api('POST', '/api/register', { code: $('r-code').value.trim(), name: $('r-name').value, part: $('r-part').value, abi: Number($('r-abi').value), password: hh, consent: $('r-consent').checked }); })
      .then(function (d) { $('r-pw').value = ''; enter(d.me); })
      .catch(function (er) { showErr('r-err', er.message); });
  });
  $('btn-logout').addEventListener('click', function () {
    api('POST', '/api/logout').then(function () { location.reload(); });
  });

  /* ---- Stückliste ---- */
  function fillAbi(cur) { $('a-abi').value = String(cur); }
  PARTS.forEach(function (p) { $('a-part').appendChild(h('option', { value: p, text: p })); });
  $('name-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('n-err', '');
    api('POST', '/api/change-name', { name: $('a-name').value.trim() })
      .then(function (d) { applyMe(d.me); toast('Nutzername geändert'); })
      .catch(function (er) { showErr('n-err', er.message); });
  });
  $('part-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('p-err', '');
    api('POST', '/api/change-part', { part: $('a-part').value })
      .then(function (d) { applyMe(d.me); toast('Stimme geändert'); })
      .catch(function (er) { showErr('p-err', er.message); });
  });
  $('abi-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('a-err', '');
    api('POST', '/api/change-abi', { abi: Number($('a-abi').value) })
      .then(function (d) { applyMe(d.me); toast('Abi-Jahrgang geändert'); })
      .catch(function (er) { showErr('a-err', er.message); });
  });
  function applyMe(me) {
    $('expired-note').hidden = Date.now() < Date.UTC(me.abi, 7, 1);
    fillAbi(me.abi);
    $('a-name').value = me.name;
    $('a-part').value = me.part;
    $('who').hidden = $('btn-logout').hidden = false;
    $('who').textContent = me.name + ' · ' + me.part + ' · Abi ' + me.abi;
    $('chpw-forced').hidden = !me.mustChange;
    $('main-app').hidden = !!me.mustChange;
  }
  $('chpw-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('c-err', '');
    Promise.all([pwh($('c-old').value), pwh($('c-new').value)]).then(function (x) { return api('POST', '/api/change-password', { oldPassword: x[0], newPassword: x[1] }); })
      .then(function () { toast('Passwort geändert'); $('c-old').value = $('c-new').value = ''; location.reload(); })
      .catch(function (er) { showErr('c-err', er.message); });
  });
  $('btn-chpw').addEventListener('click', function () {
    $('chpw-forced').hidden = false; $('main-app').hidden = true; window.scrollTo(0, 0);
  });
  $('c-cancel').addEventListener('click', function () { location.reload(); });
  function enter(me) {
    $('auth').hidden = true; $('app').hidden = false;
    state.meJson = '';
    applyMe(me);
    load();
  }
  function load() {
    showErr('load-err', '');
    api('GET', '/api/pieces').then(function (d) {
      state.pieces = d.pieces; state.votes = d.votes || {}; setProposals(d.proposalsOpen);
      render(); loadSurveys();
    }).catch(function (er) {
      if (er.status === 401) { location.reload(); return; }
      showErr('load-err', er.message);
    });
  }
  function progress() {
    var n = state.pieces.filter(function (p) { return state.votes[p.id]; }).length;
    $('progress').textContent = n + ' von ' + state.pieces.length + ' Stücken bewertet';
    var tens = state.pieces.filter(function (p) { return state.votes[p.id] === 10; }).length;
    var w = $('ten-warn');
    w.hidden = !(tens >= 3 && tens * 4 > n);
    if (!w.hidden) w.textContent = 'Du hast ' + tens + ' von ' + n + ' Stücken mit 10 bewertet. Das ist ziemlich oft. Überlege bitte, ob nicht manche eher eine 8 oder 9 sind.';
  }
  function player(card, id, label) {
    var old = card.querySelector('.player');
    if (old) old.remove();
    var box = h('div', { class: 'player' }, [
      h('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0', title: label, allow: 'encrypted-media; picture-in-picture', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' }),
      h('p', { text: 'Das Video wird von YouTube geladen (youtube-nocookie.com).' })
    ]);
    card.querySelector('.listen').after(box);
  }
  function setVote(p, score, li) {
    var prev = state.votes[p.id] || null;
    if (score) state.votes[p.id] = score; else delete state.votes[p.id];
    paintScores(li, p);
    progress();
    api('PUT', '/api/vote', { pieceId: p.id, score: score }).then(function () { toast('Gespeichert'); })
      .catch(function (er) {
        if (prev) state.votes[p.id] = prev; else delete state.votes[p.id];
        paintScores(li, p); progress();
        toast('Nicht gespeichert: ' + er.message, true);
      });
  }
  function halfBtn(get, set) {
    var b = h('button', { type: 'button', class: 'half', text: '+ 0,5', 'aria-pressed': 'false', title: 'Halber Punkt mehr, um feiner zu unterscheiden' });
    b.addEventListener('click', function () { var v = get(); if (v && v < 10 || v % 1) set(v % 1 ? v - 0.5 : v + 0.5); });
    return b;
  }
  function paintHalf(b, v) { b.setAttribute('aria-pressed', String(!!(v % 1))); b.disabled = !v || v >= 10; }
  function paintScores(li, p) {
    var v = state.votes[p.id] || 0;
    li.classList.toggle('done', !!v);
    Array.prototype.forEach.call(li.querySelectorAll('.score'), function (b) { b.setAttribute('aria-pressed', String(Number(b.textContent) === Math.floor(v))); });
    paintHalf(li.querySelector('.half'), v);
    li.querySelector('.clear').hidden = !v;
  }
  function sortedPieces() {
    var mode = $('sort-by').value;
    var list = state.pieces.map(function (p, i) { return { p: p, i: i }; });
    var de = function (a, b) { return a.p.title.localeCompare(b.p.title, 'de'); };
    var mine = function (x) { return state.votes[x.p.id] || 0; };
    list.sort(function (a, b) {
      if (mode === 'az') return de(a, b);
      if (mode === 'za') return -de(a, b);
      if (mode === 'band-high' || mode === 'band-low') {
        var ra = a.p.rank || 0, rb = b.p.rank || 0;
        if (!ra || !rb) return (ra ? 0 : 1) - (rb ? 0 : 1) || de(a, b);
        return (mode === 'band-high' ? ra - rb : rb - ra) || de(a, b);
      }
      if (mode === 'high') return (mine(b) - mine(a)) || de(a, b);
      if (mode === 'low') return ((mine(a) || 99) - (mine(b) || 99)) || de(a, b);
      if (mode === 'open') return ((mine(a) ? 1 : 0) - (mine(b) ? 1 : 0)) || de(a, b);
      return a.i - b.i;
    });
    return list.map(function (x) { return x.p; });
  }
  function render() {
    var only = $('only-open').checked;
    var root = $('pieces');
    root.textContent = '';
    sortedPieces().forEach(function (p) {
      if (only && state.votes[p.id]) return;
      var li = h('li', { class: 'piece' });
      li.appendChild(h('h3', { text: p.title }));
      if (p.arranger) li.appendChild(h('div', { class: 'arr', text: 'Arrangement: ' + p.arranger }));
      var listen = h('div', { class: 'listen' });
      if (p.arrangement) {
        var b1 = h('button', { type: 'button', class: 'btn', text: 'Arrangement anhören' + (p.arrangement.incomplete ? ' (unvollständig)' : '') });
        b1.addEventListener('click', function () { player(li, p.arrangement.youtubeId, 'Arrangement ' + p.title); });
        listen.appendChild(b1);
      }
      if (p.recording) {
        var b2 = h('button', { type: 'button', class: 'btn', text: 'BigBand-Aufnahme anhören' + (p.recording.incomplete ? ' (unvollständig)' : '') });
        b2.addEventListener('click', function () { player(li, p.recording.youtubeId, 'Aufnahme ' + p.title); });
        listen.appendChild(b2);
      }
      if (!p.arrangement && !p.recording) listen.appendChild(h('span', { class: 'none', text: 'Zu diesem Stück gibt es noch kein Video.' }));
      li.appendChild(listen);
      var scores = h('div', { class: 'scores', role: 'group', 'aria-label': 'Bewertung von 1 bis 10 für ' + p.title });
      for (var n = 1; n <= 10; n++) {
        (function (n) {
          var b = h('button', { type: 'button', class: 'score', text: String(n), 'aria-pressed': 'false' });
          b.addEventListener('click', function () { setVote(p, n, li); });
          scores.appendChild(b);
        })(n);
      }
      li.appendChild(scores);
      li.appendChild(halfBtn(function () { return state.votes[p.id] || 0; }, function (x) { setVote(p, x, li); }));
      li.appendChild(h('div', { class: 'scale' }, [h('span', { text: 'gar nicht gern' }), h('span', { text: 'sehr gern' })]));
      var clear = h('button', { type: 'button', class: 'clear', text: 'Nicht bewerten (Bewertung entfernen)' });
      clear.addEventListener('click', function () { setVote(p, null, li); });
      li.appendChild(clear);
      paintScores(li, p);
      root.appendChild(li);
    });
    $('empty').hidden = state.pieces.length > 0;
    progress();
  }
  $('only-open').addEventListener('change', render);


  /* ---- Stücke vorschlagen ---- */
  function setProposals(open) { state.proposalsOpen = !!open; $('btn-propose').hidden = !state.proposalsOpen; }
  $('btn-propose').addEventListener('click', function () {
    $('pieces-view').hidden = true; $('survey-view').hidden = true; $('propose-view').hidden = false;
    showErr('p-err', ''); window.scrollTo(0, 0); $('p-title').focus();
  });
  function closePropose() { $('propose-view').hidden = true; showView(currentView); window.scrollTo(0, 0); }
  $('p-cancel').addEventListener('click', closePropose);
  $('propose-form').addEventListener('submit', function (e) {
    e.preventDefault();
    showErr('p-err', '');
    var btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    api('POST', '/api/propose', {
      title: $('p-title').value, arranger: $('p-arr').value, buyUrl: $('p-buy').value, level: Number($('p-level').value),
      pubUrl: $('p-pub').value, pubIncomplete: $('p-pub-inc').checked, altUrl: $('p-alt').value, message: $('p-msg').value
    }).then(function () {
      e.target.reset(); btn.disabled = false; toast('Danke! Dein Vorschlag ist beim Bandleiter angekommen.'); closePropose();
    }).catch(function (er) { btn.disabled = false; showErr('p-err', er.message); });
  });

  /* ---- Umfragen ---- */
  var surveys = [], currentView = 'pieces';
  function loadSurveys() {
    return api('GET', '/api/surveys').then(function (d) { surveys = d.surveys || []; renderNav(); }).catch(function () { /* Umfragen sind optional */ });
  }
  function renderNav() {
    var nav = $('nav');
    nav.textContent = '';
    nav.hidden = !surveys.length;
    if (!surveys.length) { showView('pieces'); return; }
    function tabBtn(id, label, dot) {
      var b = h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(currentView === id), text: label });
      if (dot) b.appendChild(h('span', { class: 'dot', text: dot }));
      b.addEventListener('click', function () { showView(id); });
      nav.appendChild(b);
    }
    tabBtn('pieces', 'Stücke bewerten');
    surveys.forEach(function (sv) {
      var done = sv.anonymous ? (sv.answered ? '✓' : '') : (sv.answered ? sv.answered + '/' + sv.questions : '');
      tabBtn(sv.id, sv.title, done);
    });
  }
  function showView(id) {
    currentView = id;
    $('pieces-view').hidden = id !== 'pieces';
    $('survey-view').hidden = id === 'pieces';
    $('propose-view').hidden = true;
    Array.prototype.forEach.call($('nav').children, function (b, i) { b.setAttribute('aria-selected', String(i === 0 ? id === 'pieces' : surveys[i - 1].id === id)); });
    if (id !== 'pieces') openSurvey(id);
  }
  function scoreRow(current, onPick, label) {
    var wrap = h('div', {});
    var scores = h('div', { class: 'scores', role: 'group', 'aria-label': label });
    var btns = [];
    for (var n = 1; n <= 10; n++) {
      (function (n) {
        var b = h('button', { type: 'button', class: 'score', text: String(n), 'aria-pressed': String(Math.floor(current()) === n) });
        b.addEventListener('click', function () { onPick(n); paint(); });
        btns.push(b); scores.appendChild(b);
      })(n);
    }
    var half = halfBtn(current, function (x) { onPick(x); paint(); });
    var clear = h('button', { type: 'button', class: 'clear', text: 'Nicht bewerten' });
    clear.addEventListener('click', function () { onPick(null); paint(); });
    function paint() {
      var v = current();
      btns.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.textContent) === Math.floor(v))); });
      paintHalf(half, v);
      clear.hidden = !v;
    }
    paint();
    wrap.appendChild(scores);
    wrap.appendChild(half);
    wrap.appendChild(h('div', { class: 'scale' }, [h('span', { text: 'gar nicht gern' }), h('span', { text: 'sehr gern' })]));
    wrap.appendChild(clear);
    return wrap;
  }
  function listenButtons(it, card) {
    var listen = h('div', { class: 'listen' });
    if (it.arrangement) {
      var b1 = h('button', { type: 'button', class: 'btn', text: 'Arrangement anhören' + (it.arrangement.incomplete ? ' (unvollständig)' : '') });
      b1.addEventListener('click', function () { player(card, it.arrangement.youtubeId, 'Arrangement ' + it.label); });
      listen.appendChild(b1);
    }
    if (it.recording) {
      var b2 = h('button', { type: 'button', class: 'btn', text: 'BigBand-Aufnahme anhören' + (it.recording.incomplete ? ' (unvollständig)' : '') });
      b2.addEventListener('click', function () { player(card, it.recording.youtubeId, 'Aufnahme ' + it.label); });
      listen.appendChild(b2);
    }
    return listen.childNodes.length ? listen : null;
  }
  var svSnap = '';
  function openSurvey(id) {
    var root = $('survey-view');
    root.textContent = '';
    root.appendChild(h('p', { class: 'hint', text: 'Lade Umfrage …' }));
    api('GET', '/api/survey?id=' + encodeURIComponent(id)).then(function (sv) { svSnap = JSON.stringify(sv); renderSurvey(sv); })
      .catch(function (er) { root.textContent = ''; root.appendChild(h('p', { class: 'error', text: er.message })); loadSurveys(); });
  }
  function renderSurvey(sv) {
    var root = $('survey-view');
    root.textContent = '';
    var head = h('div', { class: 'card sv-head' }, [h('h1', { text: sv.title })]);
    if (sv.description) head.appendChild(h('p', { text: sv.description }));
    head.appendChild(h('span', { class: 'badge' + (sv.anonymous ? ' anon' : ''), text: sv.anonymous ? 'Anonym' : 'Namentlich' }));
    head.appendChild(h('p', { class: 'small-hint', text: sv.anonymous
      ? 'Deine Antworten werden ohne deinen Nutzernamen gespeichert, auch der Bandleiter sieht nicht, wer was geantwortet hat. Du kannst nur einmal abschicken. Angezeigt wird höchstens die Aufteilung nach Instrumentengruppe, und nur, wenn jede beteiligte Gruppe mindestens drei Antworten hat.'
      : 'Der Bandleiter sieht deine Antworten mit Nutzername und Stimme. Deine Auswahl wird sofort gespeichert und lässt sich ändern, solange die Umfrage offen ist.' }));
    root.appendChild(head);
    if (sv.anonymous && sv.submitted) { root.appendChild(h('p', { class: 'sv-done', text: 'Danke, du hast bei dieser Umfrage schon abgestimmt.' })); return; }

    var named = !sv.anonymous;
    var answers = named ? JSON.parse(JSON.stringify(sv.answers || {})) : {};
    function save(q, value) {
      if (value === null || (Array.isArray(value) && !value.length) || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)) delete answers[q.id]; else answers[q.id] = value;
      if (!named) return;
      api('PUT', '/api/survey-answer', { surveyId: sv.id, questionId: q.id, value: answers[q.id] === undefined ? null : answers[q.id] })
        .then(function () { toast('Gespeichert'); }).catch(function (er) { toast('Nicht gespeichert: ' + er.message, true); });
    }
    sv.questions.forEach(function (q) {
      var card = h('div', { class: 'question' }, [h('h2', { text: q.text })]);
      if (q.type === 'rating') {
        card.appendChild(h('p', { class: 'small-hint', text: '1 = gar nicht gern, 10 = sehr gern. Was du nicht kennst, lässt du offen.' }));
        q.items.forEach(function (it) {
          var row = h('div', { class: 'item-row' }, [h('b', { text: it.label })]);
          if (it.arranger) row.appendChild(h('span', { class: 'arr', text: 'Arrangement: ' + it.arranger }));
          var lb = listenButtons(it, row);
          if (lb) row.appendChild(lb);
          row.appendChild(scoreRow(function () { return (answers[q.id] || {})[it.id] || 0; }, function (n) {
            var cur = Object.assign({}, answers[q.id] || {});
            if (n) cur[it.id] = n; else delete cur[it.id];
            save(q, cur);
          }, 'Bewertung für ' + it.label));
          card.appendChild(row);
        });
      } else {
        card.appendChild(h('p', { class: 'small-hint', text: q.type === 'single' ? 'Wähle eine Antwort.' : 'Du kannst mehrere auswählen.' }));
        q.items.forEach(function (it) {
          var inp = h('input', { type: q.type === 'single' ? 'radio' : 'checkbox', name: 'q-' + sv.id + '-' + q.id });
          var cur = answers[q.id];
          inp.checked = q.type === 'single' ? cur === it.id : Array.isArray(cur) && cur.indexOf(it.id) >= 0;
          inp.addEventListener('change', function () {
            if (q.type === 'single') save(q, it.id);
            else {
              var arr = (answers[q.id] || []).filter(function (x) { return x !== it.id; });
              if (inp.checked) arr.push(it.id);
              save(q, arr);
            }
          });
          var label = h('label', { class: 'opt' }, [inp, h('span', { text: it.label })]);
          var wrap = h('div', {}, [label]);
          var lb = listenButtons(it, wrap);
          if (lb) wrap.appendChild(lb);
          card.appendChild(wrap);
        });
        if (q.type === 'single') {
          var clr = h('button', { type: 'button', class: 'clear', text: 'Antwort entfernen' });
          clr.addEventListener('click', function () { save(q, null); Array.prototype.forEach.call(card.querySelectorAll('input'), function (i) { i.checked = false; }); });
          card.appendChild(clr);
        }
      }
      root.appendChild(card);
    });
    if (!named) {
      var send = h('button', { type: 'button', class: 'btn primary', text: 'Antworten abschicken' });
      var armed = false;
      var err = h('p', { class: 'error', role: 'alert' }); err.hidden = true;
      send.addEventListener('click', function () {
        if (!armed) { armed = true; send.textContent = 'Wirklich abschicken? Das geht nur einmal.'; return; }
        send.disabled = true;
        api('POST', '/api/survey-submit', { surveyId: sv.id, answers: answers })
          .then(function () { loadSurveys().then(function () { openSurvey(sv.id); }); })
          .catch(function (er) { err.textContent = er.message; err.hidden = false; send.disabled = false; armed = false; send.textContent = 'Antworten abschicken'; });
      });
      root.appendChild(send); root.appendChild(err);
    }
  }

  /* ---- Konto löschen ---- */
  $('btn-del').addEventListener('click', function () { $('del-form').hidden = false; $('btn-del').hidden = true; $('d-pw').focus(); });
  $('del-form').addEventListener('submit', function (e) {
    e.preventDefault(); showErr('d-err', '');
    pwh($('d-pw').value).then(function (hh) { return api('POST', '/api/delete-account', { password: hh }); })
      .then(function () { location.reload(); })
      .catch(function (er) { showErr('d-err', er.message); });
  });

  /* ---- Mit anderen Geräten abgleichen ----
     Wer die Seite wieder öffnet (alter Tab, Browser-Wiederherstellung, Zurückwechseln vom Handy zum Laptop),
     bekommt den aktuellen Stand vom Server, damit Änderungen von einem anderen Gerät sichtbar sind. */
  var lastRefresh = Date.now(), refreshing = false;
  function refresh(force) {
    if ($('app').hidden || refreshing || document.visibilityState === 'hidden') return;
    if (!force && Date.now() - lastRefresh < 2000) return;
    refreshing = true; lastRefresh = Date.now();
    api('GET', '/api/pieces').then(function (d) {
      var meJson = JSON.stringify(d.me);
      if (meJson !== state.meJson) { state.meJson = meJson; applyMe(d.me); }
      var changed = JSON.stringify([state.pieces, state.votes]) !== JSON.stringify([d.pieces, d.votes || {}]);
      state.pieces = d.pieces; state.votes = d.votes || {}; setProposals(d.proposalsOpen);
      if (changed) { render(); }
      return loadSurveys().then(function () {
        if (currentView === 'pieces' || !surveys.some(function (x) { return x.id === currentView; })) return;
        return api('GET', '/api/survey?id=' + encodeURIComponent(currentView)).then(function (sv) {
          var j = JSON.stringify(sv), old = svSnap ? JSON.parse(svSnap) : null;
          // Namentliche Umfrage: Antworten vom Server übernehmen. Anonym: nur, wenn inzwischen abgeschickt wurde.
          if (j !== svSnap && (!sv.anonymous || (old && !old.submitted && sv.submitted))) { svSnap = j; renderSurvey(sv); } else if (j !== svSnap) svSnap = j;
        });
      });
    }).catch(function (er) { if (er.status === 401) location.reload(); }).then(function () { refreshing = false; });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(true); });
  window.addEventListener('focus', function () { refresh(); });
  window.addEventListener('online', function () { refresh(true); });
  setInterval(function () { refresh(); }, 120000);

  /* ---- Start ---- */
  api('GET', '/api/pieces').then(function (d) {
    $('auth').hidden = true; $('app').hidden = false;
    state.meJson = JSON.stringify(d.me);
    applyMe(d.me);
    state.pieces = d.pieces; state.votes = d.votes || {}; setProposals(d.proposalsOpen);
    render(); loadSurveys();
  }).catch(function (er) {
    $('auth').hidden = false;
    if (er.status !== 401) showErr('l-err', er.message);
  });

  /* ---- Sortierung ---- */
  var sortSel = $('sort-by');
  try { var sm = localStorage.getItem('fsg_sort'); if (sm && sortSel.querySelector('option[value="' + sm + '"]')) sortSel.value = sm; } catch (e) {}
  sortSel.addEventListener('change', function () {
    try { localStorage.setItem('fsg_sort', sortSel.value); } catch (e) {}
    if (state.pieces.length) render();
  });
})();

