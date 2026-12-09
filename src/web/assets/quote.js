// Ship Guy partner portal quote form. Talks only to this portal (/quote/api/...); the portal calls the pricing service.
(function () {
  var root = document.getElementById('qf');
  if (!root) return;
  var q = root.getAttribute('data-q') || '';
  var base = root.getAttribute('data-api') || '/quote/api', pub = root.hasAttribute('data-public');
  var api = function (p) { return base + p + (q ? (p.indexOf('?') >= 0 ? '&' : '?') + q : ''); };
  var form = document.getElementById('qf-form');
  var panels = [].slice.call(root.querySelectorAll('.qf-panel'));
  var steps = [].slice.call(root.querySelectorAll('.qf-steps li'));
  var err = document.getElementById('qf-err');
  var cur = 0;
  function $(id) { return document.getElementById(id); }
  function show(i) {
    panels.forEach(function (p, x) { p.classList.toggle('on', x === i); });
    steps.forEach(function (s, x) { s.classList.toggle('on', x === i); s.classList.toggle('done', x < i); });
    cur = i; err.textContent = '';
    var f = panels[i].querySelector('input:not([type=radio]):not([type=checkbox]),select'); if (f && !f.disabled) f.focus();
  }
  function bad(el, on) { var w = el.closest('.qf-field') || el.closest('.qf-consent'); if (w) w.classList.toggle('bad', on); }
  function valid(i) {
    var ok = true;
    panels[i].querySelectorAll('[required]').forEach(function (el) {
      var good = el.type === 'checkbox' ? el.checked : el.hasAttribute('data-zip') ? /^\d{5}$/.test(el.value) : !!el.value.trim();
      if (el.type === 'tel' && good) good = el.value.replace(/\D/g, '').length >= 10;
      if (el.type === 'email' && el.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value)) good = false;
      bad(el, !good); if (!good) ok = false;
    });
    var em = panels[i].querySelector('input[type=email]');
    if (em && em.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value)) { bad(em, true); ok = false; }
    if (!ok) err.textContent = 'Please fill in the highlighted fields.';
    return ok;
  }
  root.querySelectorAll('[data-next]').forEach(function (b) { b.addEventListener('click', function () { if (valid(cur)) show(cur + 1); }); });
  root.querySelectorAll('[data-back]').forEach(function (b) { b.addEventListener('click', function () { show(cur - 1); }); });
  form.querySelectorAll('input,select').forEach(function (el) { el.addEventListener('input', function () { bad(el, false); }); el.addEventListener('change', function () { bad(el, false); }); });
  form.querySelectorAll('[data-zip]').forEach(function (z) { z.addEventListener('input', function () { var v = z.value.replace(/\D/g, '').slice(0, 5); if (v !== z.value) z.value = v; }); });

  function getJSON(url) { return fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || 'HTTP ' + r.status); return j; }); }); }

  // Which pickup question to ask.
  getJSON(api('/config')).then(function (c) {
    if (!c) return;
    var tf = $('qf-tf');
    if (c.pickupTimeframes && c.pickupTimeframes.length) {
      tf.innerHTML = '';
      c.pickupTimeframes.forEach(function (t) { var o = document.createElement('option'); o.value = t.value; o.textContent = t.label; if (t.isDefault) o.selected = true; tf.appendChild(o); });
    } else if (c.pickupWindow || c.pickupTimeframes) {
      $('qf-tf-field').hidden = true; $('qf-date-field').hidden = false; $('qf-date').required = true;
      if (c.pickupWindow && c.pickupWindow.earliestDate) $('qf-date').min = c.pickupWindow.earliestDate;
    }
  }).catch(function () {});

  // Year -> make -> model.
  var yearSel = $('qf-year'), makeSel = $('qf-make'), modelSel = $('qf-model');
  function fill(sel, items, label, ph, type) {
    sel.innerHTML = ''; var o = document.createElement('option'); o.value = ''; o.textContent = ph; sel.appendChild(o);
    items.forEach(function (it) { var op = document.createElement('option'); op.value = label(it); op.textContent = label(it); if (type) op.setAttribute('data-type', type(it) || ''); sel.appendChild(op); });
    sel.disabled = !items.length;
  }
  getJSON(api('/vehicles/years')).then(function (ys) { fill(yearSel, ys, function (y) { return String(y); }, 'Year'); })
    .catch(function () { var now = new Date().getFullYear() + 1, ys = []; for (var y = now; y >= 1985; y--) ys.push(y); fill(yearSel, ys, String, 'Year'); });
  yearSel.addEventListener('change', function () {
    fill(makeSel, [], String, 'Loading…'); fill(modelSel, [], String, 'Pick a make first');
    if (!yearSel.value) return;
    getJSON(api('/vehicles/makes?year=' + encodeURIComponent(yearSel.value))).then(function (ms) { fill(makeSel, ms, function (m) { return m.name || m; }, 'Make'); })
      .catch(function () { fill(makeSel, [], String, 'Could not load makes'); });
  });
  makeSel.addEventListener('change', function () {
    fill(modelSel, [], String, 'Loading…');
    if (!makeSel.value) return;
    getJSON(api('/vehicles/models?year=' + encodeURIComponent(yearSel.value) + '&make=' + encodeURIComponent(makeSel.value)))
      .then(function (ms) { fill(modelSel, ms, function (m) { return m.name || m; }, 'Model', function (m) { return m.type; }); })
      .catch(function () { fill(modelSel, [], String, 'Could not load models'); });
  });

  var result = $('qf-result'), loading = $('qf-loading'), quote = $('qf-quote');
  function money(n) { return '$' + Number(n).toLocaleString('en-US'); }
  function done(s, data) {
    loading.hidden = true; quote.hidden = false;
    $('qf-route-t').textContent = data.origin_zip + ' → ' + data.destination_zip + ' · ' + data.year + ' ' + data.make + ' ' + data.model + ' · ' + (data.transport === 'enclosed' ? 'Enclosed' : 'Open');
    var price = $('qf-price'), note = $('qf-note'), eb = $('qf-eyebrow');
    price.classList.remove('soft');
    if (s.state === 'priced') { eb.textContent = 'Shipping price'; price.textContent = money(s.price); note.textContent = 'All-in price. Use the booking page to lock in the pickup for your customer.'; }
    else if (s.state === 'manual') { eb.textContent = 'Custom quote'; price.textContent = 'A specialist will call'; price.classList.add('soft'); note.textContent = 'This vehicle needs a custom price. A Ship Guy agent will call you shortly.'; }
    else if (s.state === 'failed') { eb.textContent = 'Almost there'; price.textContent = 'Call for price'; price.classList.add('soft'); note.textContent = 'We could not price this online. A Ship Guy agent will call you to price it.'; }
    else { eb.textContent = 'Quote ready'; price.textContent = 'See booking page'; price.classList.add('soft'); note.textContent = 'The price is taking longer than usual. Open the booking page to see it.'; }
    if (pub) {
      if (s.state === 'priced') eb.textContent = 'Your price';
      note.textContent = root.getAttribute('data-public-note') || '';
      if (s.state !== 'priced') { eb.textContent = 'Your quote'; price.textContent = 'Custom quote'; price.classList.add('soft'); }
      ['qf-book', 'qf-copy'].forEach(function (id) { $(id).hidden = true; });
      return;
    }
    var link = s.bookingLink;
    ['qf-book', 'qf-copy'].forEach(function (id) { $(id).hidden = !link; });
    if (link) {
      $('qf-book').href = link;
      $('qf-copy').onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { $('qf-copy').textContent = 'Copied!'; }, function () { window.prompt('Copy the booking link:', link); }); };
    }
  }
  function poll(id, data, started) {
    if (Date.now() - started > 25000) return done({ state: 'timeout', bookingLink: null }, data);
    setTimeout(function () {
      getJSON(api('/status/' + id)).then(function (s) {
        if (s.state === 'pending') { if (s.bookingLink) $('qf-loading-t').textContent = 'Getting your best price…'; return poll(id, data, started); }
        done(s, data);
      }).catch(function () { poll(id, data, started); });
    }, 1000);
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!valid(cur)) return;
    var data = {}; new FormData(form).forEach(function (v, k) { data[k] = v; });
    var mo = modelSel.options[modelSel.selectedIndex]; data.vehicle_type = mo ? mo.getAttribute('data-type') || '' : '';
    var go = root.querySelector('.qf-go'); go.disabled = true;
    fetch(api('/save'), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || 'Something went wrong.'); return j; }); })
      .then(function (j) {
        form.hidden = true; root.querySelector('.qf-steps').hidden = true; result.hidden = false; loading.hidden = false; quote.hidden = true;
        poll(j.quote_id, data, Date.now());
      })
      .catch(function (x) { err.textContent = x.message; })
      .then(function () { go.disabled = false; });
  });
  $('qf-again').addEventListener('click', function () {
    form.reset(); form.hidden = false; root.querySelector('.qf-steps').hidden = false; result.hidden = true;
    fill(makeSel, [], String, 'Pick a year first'); fill(modelSel, [], String, 'Pick a make first'); $('qf-copy').textContent = 'Copy booking link'; show(0);
  });
})();
