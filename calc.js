/*CALC-START*/
var CHD_CONFIG = {
  residential: {
    label: 'Residential', floor: 5000, feePct: [0.07, 0.13],
    scopes: {
      simple:   { label: 'Simple: reuse an existing structure, no exterior changes',              rate: [120, 180] },
      moderate: { label: 'Moderate: reuse parts of an existing structure and some new',           rate: [180, 260] },
      full:     { label: 'Advanced: all new with little or no reuse of existing structure',       rate: [260, 350] }
    },
    subtypes: {
      sf_remodel:     { label: 'Single family: remodel (no new foundation, no exterior changes)', cont: [0.10, 0.15] },
      sf_addition:    { label: 'Single family: addition',                       cont: [0.05, 0.10] },
      sf_new:         { label: 'Single family: new build',                      cont: [0.05, 0.10] },
      adu_attached:   { label: 'ADU: attached',                                 cont: [0.05, 0.10] },
      adu_detached:   { label: 'ADU: detached',                                 cont: [0.05, 0.10] },
      acc_garage:     { label: 'Accessory structure: garage',                   cont: [0.05, 0.10] },
      acc_shed:       { label: 'Accessory structure: shed',                     cont: [0.05, 0.10] },
      acc_other:      { label: 'Accessory structure: other',                    cont: [0.05, 0.10] },
      townhome:       { label: 'Attached single family: townhome',              cont: [0.05, 0.10] },
      rowhome:        { label: 'Attached single family: row home',              cont: [0.05, 0.10] },
      tandem:         { label: 'Attached single family: tandem',                cont: [0.05, 0.10] },
      mf_apartments:  { label: 'Multi-family: apartments',                      cont: [0.05, 0.10] },
      mf_condos:      { label: 'Multi-family: condos',                          cont: [0.05, 0.10] },
      mf_multi:       { label: 'Multi-family: multiple tenants in one structure', cont: [0.05, 0.10] }
    }
  },
  commercial: {
    label: 'Commercial', floor: 15000, feePct: [0.07, 0.10],
    subtypes: {
      cosmetic:  { label: 'Cosmetic changes only',                              rate: [50, 100], cont: [0.10, 0.15], taper: false },
      buildout:  { label: 'Demo of existing tenant space and new buildout',     rate: [100, 165], cont: [0.10, 0.15], taper: false },
      core:      { label: 'New core and shell with tenant finish',              rate: [300, 400], cont: [0.05, 0.10], taper: true }
    }
  },
  aviation: {
    label: 'Aviation', floor: 30000,
    subtypes: {
      kiosk:  { label: 'Airport kiosk',                                         rate: [800, 1200],  feePct: [0.10, 0.20], cont: [0.10, 0.15] },
      retail: { label: 'Airport retail',                                        rate: [800, 1200],  feePct: [0.07, 0.15], cont: [0.10, 0.15] },
      qsr:    { label: 'Airport quick-service restaurant or grab-and-go',       rate: [1500, 1900], feePct: [0.07, 0.15], cont: [0.10, 0.15] },
      fnb:    { label: 'Airport food and beverage with full commercial kitchen', rate: [1500, 2500], feePct: [0.07, 0.15], cont: [0.10, 0.15] }
    }
  }
};

// Placeholder: larger core-and-shell buildings cost less per SF. Taper starts above 10,000 SF and
// is capped at 25% off. Confirm the curve with Sam before publishing.
function chdSizeFactor(sf) {
  if (sf <= 10000) return 1;
  return Math.max(0.75, 1 - (sf - 10000) / 100000);
}

function chdResolve(type, subKey, scopeKey) {
  var c = CHD_CONFIG[type];
  if (!c) return null;
  if (type === 'residential') {
    var sub = c.subtypes[subKey], sc = c.scopes[scopeKey];
    if (!sub || !sc) return null;
    return { rate: sc.rate, feePct: c.feePct, floor: c.floor, cont: sub.cont, taper: false };
  }
  var s = c.subtypes[subKey];
  if (!s || !s.rate) return null;   // null-rate options are not priced yet
  return { rate: s.rate, feePct: s.feePct || c.feePct, floor: c.floor, cont: s.cont, taper: !!s.taper };
}

function chdRound500(n) { return Math.round(n / 500) * 500; }

function chdEstimate(type, subKey, scopeKey, sf) {
  var r = chdResolve(type, subKey, scopeKey);
  if (!r || !(sf > 0)) return null;
  var f = r.taper ? chdSizeFactor(sf) : 1;
  var costLo = Math.round(sf * r.rate[0] * f);
  var costHi = Math.round(sf * r.rate[1] * f);
  var feeLo = chdRound500(Math.max(r.floor, r.feePct[0] * costLo));
  var feeHi = chdRound500(Math.max(r.floor, r.feePct[1] * costHi));
  var contLo = chdRound500(r.cont[0] * costLo);
  var contHi = chdRound500(r.cont[1] * costHi);
  return {
    costLo: costLo, costHi: costHi,
    feeLo: feeLo, feeHi: feeHi,
    contLo: contLo, contHi: contHi,
    totalLo: costLo + feeLo + contLo,
    totalHi: costHi + feeHi + contHi
  };
}

// How many SF a construction budget supports at this scope (ignores size taper; approximate).
function chdSfForBudget(type, subKey, scopeKey, budget) {
  var r = chdResolve(type, subKey, scopeKey);
  if (!r || !(budget > 0)) return null;
  return { sfLo: Math.floor(budget / r.rate[1]), sfHi: Math.floor(budget / r.rate[0]) };
}
/*CALC-END*/

(function () {
  var root = document.getElementById('chd-fee-calc');
  if (!root) return;
  var $ = function (id) { return document.getElementById(id); };
  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var state = { type: null, sub: null, scope: null };

  var SCOPE_TEXT = {
    residential: 'Pick the scope that best matches the work. This sets where in the residential range your estimate falls.',
    commercial: 'Pick the scope that best matches the work.',
    aviation: ''
  };

  function setPressed() {
    root.querySelectorAll('[data-type]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-type') === state.type));
    });
  }

  function fillSelect(sel, items, placeholder) {
    sel.innerHTML = '';
    var first = document.createElement('option');
    first.value = ''; first.textContent = placeholder; sel.appendChild(first);
    Object.keys(items).forEach(function (k) {
      var o = document.createElement('option');
      o.value = k; o.textContent = items[k].label;
      if (items[k].rate === null) { o.disabled = true; o.textContent += ' (not priced yet)'; }
      sel.appendChild(o);
    });
  }

  function onType(t) {
    state.type = t; state.sub = null; state.scope = null;
    setPressed();
    var c = CHD_CONFIG[t];
    $('sub-wrap').classList.remove('hidden');
    $('sub-hint').textContent = '';
    fillSelect($('sub'), c.subtypes, 'Choose one');
    // Residential: scope is a separate choice. Commercial and aviation scope is the subtype.
    if (t === 'residential') {
      $('scope-label').textContent = '3. Scope of work';
      fillSelect($('scope'), c.scopes, 'Choose one');
      $('scope-wrap').classList.remove('hidden');
      $('scope-hint').textContent = SCOPE_TEXT.residential;
    } else {
      $('scope-wrap').classList.add('hidden');
      $('scope').innerHTML = '';
    }
    $('size-wrap').classList.add('hidden');
    $('budget-wrap').classList.add('hidden');
    $('results-panel').classList.add('hidden');
  }

  function refresh() {
    var sf = Number($('size-num').value);
    var need = state.type && state.sub && (state.type !== 'residential' || state.scope);
    if (!need) { $('size-wrap').classList.add('hidden'); $('budget-wrap').classList.add('hidden'); $('results-panel').classList.add('hidden'); return; }
    $('size-wrap').classList.remove('hidden');
    $('budget-wrap').classList.remove('hidden');

    var est = chdEstimate(state.type, state.sub, state.scope, sf);
    if (!est) { $('results-panel').classList.add('hidden'); return; }
    $('results-panel').classList.remove('hidden');

    var rows = [
      ['Construction cost', money.format(est.costLo) + ' to ' + money.format(est.costHi), 'Based on ' + sf.toLocaleString() + ' SF'],
      ['Design fee', money.format(est.feeLo) + ' to ' + money.format(est.feeHi), 'Minimum fee applies to smaller projects'],
      ['Construction contingency', money.format(est.contLo) + ' to ' + money.format(est.contHi), 'Held for unforeseen conditions'],
      ['Planning total', money.format(est.totalLo) + ' to ' + money.format(est.totalHi), 'Cost + fee + contingency']
    ];
    $('results').innerHTML = rows.map(function (r, i) {
      var cls = i === 3 ? 'res total' : 'res';
      return '<div class="' + cls + '"><span class="name">' + r[0] + '</span><span class="amt">' + r[1] + '<small>' + r[2] + '</small></span></div>';
    }).join('');

    var budget = Number($('budget-num').value);
    var out = $('budget-out');
    var b = chdSfForBudget(state.type, state.sub, state.scope, budget);
    if (b) {
      out.classList.remove('hidden');
      out.textContent = 'A construction budget of ' + money.format(budget) + ' supports roughly ' +
        b.sfLo.toLocaleString() + ' to ' + b.sfHi.toLocaleString() + ' SF at this scope, before fee and contingency.';
    } else { out.classList.add('hidden'); out.textContent = ''; }

    $('email-btn').href = mailto(est, sf);
  }

  function mailto(est, sf) {
    var typeLabel = CHD_CONFIG[state.type].label;
    var subLabel = CHD_CONFIG[state.type].subtypes[state.sub].label;
    var scopeLabel = state.type === 'residential' ? CHD_CONFIG.residential.scopes[state.scope].label : '';
    var lines = [
      'Planning estimate request from the website fee calculator.',
      '',
      'Project type: ' + typeLabel,
      'Project: ' + subLabel,
      scopeLabel ? 'Scope: ' + scopeLabel : null,
      'Size: ' + sf.toLocaleString() + ' SF',
      '',
      'Construction cost: ' + money.format(est.costLo) + ' to ' + money.format(est.costHi),
      'Design fee: ' + money.format(est.feeLo) + ' to ' + money.format(est.feeHi),
      'Construction contingency: ' + money.format(est.contLo) + ' to ' + money.format(est.contHi),
      '',
      'This is a planning range only. It does not include:',
      '- Permit and plan review fees',
      '- Furniture, fixtures and equipment (FF&E)',
      '- Landlord charges and work-letter fees',
      '- Airport-related charges, badging and airport review fees',
      '- Commercial kitchen designer fees',
      '- Change orders and owner-requested changes after design begins',
      '- Survey, geotechnical, or other owner-provided information describing the site or existing conditions',
      '- As-built site measurements, scans, or modeling of existing structures, systems, or elements',
      '- Low voltage, security, networking, or other related systems design',
      '- Fire alarm, fire sprinkler, or other life safety system design',
      '- Entitlements, rezoning, or other regulatory or approval processes',
      '',
      'Other exclusions or assumptions may be added, modified, or removed in the final proposal and agreement. This estimate does not constitute a binding agreement. It is an educational tool. Consult your architect for more information.',
      '',
      'My name, project address and timeline:'
    ].filter(function (x) { return x !== null; });
    return 'mailto:Info@CanosaHills.com?subject=' + encodeURIComponent('Fee and cost estimate request') +
      '&body=' + encodeURIComponent(lines.join('\n'));
  }

  // Wiring
  root.querySelectorAll('[data-type]').forEach(function (b) {
    b.addEventListener('click', function () { onType(b.getAttribute('data-type')); });
  });
  // Size and budget are linked: budget = size x construction rate, where the rate is the
  // midpoint of the selected range. Placeholder choice; confirm with Sam.
  function midRate() {
    var r = chdResolve(state.type, state.sub, state.scope);
    return r ? (r.rate[0] + r.rate[1]) / 2 : null;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function setSize(v) { $('size-range').value = v; $('size-num').value = v; }
  function setBudget(v) { $('budget-range').value = v; $('budget-num').value = v; }

  function linkFromSize(sf) {
    var m = midRate();
    if (!m || !(sf > 0)) return;
    setBudget(Math.round(sf * m / 5000) * 5000);
  }
  function linkFromBudget(b) {
    var m = midRate();
    if (!m || !(b > 0)) return;
    setSize(clamp(Math.round(b / m / 50) * 50, 100, 200000));
  }

  $('sub').addEventListener('change', function () {
    state.sub = this.value || null;
    if (state.type !== 'residential') {
      state.scope = state.sub; // commercial and aviation: the subtype is the rate choice
    }
    linkFromSize(Number($('size-num').value));
    refresh();
  });
  $('scope').addEventListener('change', function () {
    state.scope = this.value || null;
    linkFromSize(Number($('size-num').value));
    refresh();
  });

  $('size-range').addEventListener('input', function () {
    var v = Number(this.value);
    $('size-num').value = v;
    linkFromSize(v);
    refresh();
  });
  $('size-num').addEventListener('input', function () {
    var v = Number(this.value);
    if (!(v > 0)) return;
    if (v >= Number($('size-range').min) && v <= Number($('size-range').max)) $('size-range').value = v;
    linkFromSize(v);
    refresh();
  });
  $('budget-range').addEventListener('input', function () {
    var v = Number(this.value);
    $('budget-num').value = v;
    linkFromBudget(v);
    refresh();
  });
  $('budget-num').addEventListener('input', function () {
    var v = Number(this.value);
    if (!(v > 0)) return;
    if (v >= Number($('budget-range').min) && v <= Number($('budget-range').max)) $('budget-range').value = v;
    linkFromBudget(v);
    refresh();
  });
})();
