// MadeGood Budget Tracker

const TOTAL_BUDGET = 500_000;
const OCTOBER_BUDGET = 27_000;   // Kendall, Slack 2026-10-22 ($41.5k with rollover pulled out)
const HOLIDAY_BUDGET = 114_500;  // Jillian, Slack 2026-10-22 ("the number we're actually spending against")
// R3 campaign buckets/allocations (Kendall Eaton, Slack 2026-12-14, confirmed with Jilli Greenspan)
const ALWAYS_ON_BUDGET          = 510_000;
const SPRING_TRAVEL_BUDGET      = 55_000;
const DESSERT_BITES_BUDGET      = 110_000;
const BACK_TO_SCHOOL_BUDGET     = 215_000;
const TRENDSPOTTING_TALENT_BUDGET = 50_000;
const LILY_UGC_TALENT_BUDGET    = 60_000;
const CATS = {
  a8_paid:       'A8 Paid Influencers',
  madegood_paid: 'MadeGood Paid Influencers',
  shipping:      'Shipping & PR Mailers',
};
const PAID_CATS = ['a8_paid', 'madegood_paid'];   // only these go through Lumanu

const LUMANU_STATUSES = {
  not_sent:       'Not Sent',
  needs_approval: 'Needs Approval',
  approved:       'Approved',
  pending:        'Pending',
  issued:         'Issued',
  canceled:       'Canceled',
};

const API = `${SUPABASE_URL}/rest/v1/madegood_budget_entries`;
const SB  = { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' };

let rows        = [];
let catFilter   = null;
let search      = '';
let sortCol     = 'date';
let sortDir     = 'desc';
let view        = 'table';
let calY        = new Date().getFullYear();
let calM        = new Date().getMonth();
let deleteId    = null;
let editId      = null;
let pending     = [];   // DocuSign / invoice inbox items awaiting review (status = 'pending')
let selected    = new Set();   // ids checked off for Lumanu CSV export
let dupContext  = null;   // {mode, dupRow, payload|entry, isEdit, editId} while the possible-duplicate modal is open
// Once the Assign+add click already warned about a duplicate for this inbox
// entry's handle, don't ask again on Save Changes unless the handle in the
// form was actually changed to something else (Emmett, 2026-10-14 — wanted
// the check at the point of clicking Assign, not buried after filling out
// the whole form).
let dupResolvedId     = null;
let dupResolvedHandle = null;

// ── Boot ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  bindAll();
  load().then(syncLumanuStatus);
  setInterval(syncLumanuStatus, 60_000);
});

// ── Data ─────────────────────────────────────────────────────────────────────
async function load() {
  const r = await fetch(`${API}?order=date.desc,created_at.desc`, { headers: SB });
  const all = r.ok ? await r.json() : [];
  pending = all.filter(x => x.status === 'pending');   // inbox
  rows    = all.filter(x => x.status !== 'pending');   // everything else (totals/table/calendar)
  render();
}

async function insert(entry) {
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { ...SB, 'Prefer': 'return=minimal' },
      body: JSON.stringify(entry),
    });
    return r.ok;
  } catch { return false; }
}

async function remove(id) {
  try {
    const r = await fetch(`${API}?id=eq.${id}`, { method: 'DELETE', headers: SB });
    return r.ok;
  } catch { return false; }
}

async function update(id, data) {
  try {
    const r = await fetch(`${API}?id=eq.${id}`, {
      method: 'PATCH',
      headers: { ...SB, 'Prefer': 'return=minimal' },
      body: JSON.stringify(data),
    });
    return r.ok;
  } catch { return false; }
}

// ── Render ────────────────────────────────────────────────────────────────────
function render() {
  renderSummary();
  renderInbox();
  if (view === 'calendar')     renderCal();
  else if (view === 'invoice') renderInvoice();
  else if (view === 'sent')    renderSent();
  else                         renderTable();
}

function renderInbox() {
  const sec  = document.getElementById('inbox-section');
  const list = document.getElementById('inbox-list');
  if (!sec || !list) return;
  if (!pending.length) { sec.classList.add('hidden'); return; }
  sec.classList.remove('hidden');
  setText('inbox-count', `(${pending.length})`);

  // Describe what's actually pending, rather than a static blurb that always
  // mentioned DocuSign even when everything waiting was an invoice (Emmett
  // caught this 2026-09-22 — the generic wording still read as wrong/confusing
  // when the one pending item was clearly tagged "Invoice" right below it).
  const invoiceCount  = pending.filter(e => e.source === 'invoice_email').length;
  const docusignCount = pending.length - invoiceCount;
  const whatsPending = invoiceCount && docusignCount
    ? 'Executed DocuSign contracts and submitted invoices'
    : invoiceCount
      ? (invoiceCount === 1 ? 'A submitted invoice' : 'Submitted invoices')
      : (docusignCount === 1 ? 'An executed DocuSign contract' : 'Executed DocuSign contracts');
  setHTML('inbox-desc', `${whatsPending} waiting to be logged${invoiceCount && docusignCount ? ' (each row is tagged which)' : ''}. Click <strong>Assign + add</strong> to set the campaign &amp; amount and post it to the budget.`);

  list.innerHTML = pending.map(e => {
    const who  = e.creator_handle ? '@' + esc(e.creator_handle.replace(/^@/, ''))
                                  : (e.description ? esc(e.description) : 'Contract');
    const raw  = (e.notes || '').trim();
    const isInvoice = e.source === 'invoice_email';
    const link = /^https?:\/\//.test(raw)
      ? `<a href="${esc(raw)}" target="_blank" style="color:#d29922">${isInvoice ? 'View invoice' : 'View contract'}</a>`
      : esc(raw);
    const kind = isInvoice
      ? '<span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:#d29922;background:#2d2107;border-radius:4px;padding:2px 6px">Invoice</span>'
      : '';
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #2a2a2a">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        ${kind}
        <span style="font-weight:600">${who}</span>
        <span style="color:#8b949e;font-size:12px">${fmtDate(e.date)}</span>
        ${link ? `<span style="font-size:12px">${link}</span>` : ''}
      </div>
      <div style="white-space:nowrap">
        <button class="btn-inbox-go" data-id="${e.id}" style="background:#d29922;color:#000;border:none;border-radius:6px;padding:6px 12px;font-weight:600;cursor:pointer">Assign + add →</button>
        <button class="btn-inbox-x" data-id="${e.id}" style="background:none;border:none;color:#8b949e;cursor:pointer;font-size:14px;margin-left:4px">✕</button>
      </div>
    </div>`;
  }).join('');
  list.querySelectorAll('.btn-inbox-go').forEach(b =>
    b.addEventListener('click', () => {
      const entry = pending.find(r => String(r.id) === b.dataset.id);
      if (!entry) return;
      // Duplicate check right at the Assign+add click (Emmett's call,
      // 2026-10-14 — not buried after filling out the whole edit form), using
      // whatever handle the inbox item already carries (e.g. extracted from
      // the invoice). The form's own Save Changes still re-checks too, in
      // case the handle was blank/unknown here and gets typed in by hand.
      const handle = (entry.creator_handle || '').trim().replace(/^@/, '');
      const dupRow = handle && rows.find(r => (r.creator_handle || '').toLowerCase() === handle.toLowerCase());
      if (dupRow) {
        openDupModal(dupRow, entry, true, entry.id, { mode: 'pre' });
      } else {
        openEditModal(entry);   // reuse the form to set campaign + amount
      }
    })
  );
  list.querySelectorAll('.btn-inbox-x').forEach(b =>
    b.addEventListener('click', () => openDelete(b.dataset.id))
  );
}

function renderSummary() {
  const tAct = sum(rows);

  setText('total-spent',     fmt(tAct));
  setText('total-remaining', fmt(TOTAL_BUDGET - tAct) + ' remaining');

  const aPct = Math.min(tAct / TOTAL_BUDGET * 100, 100);
  setStyle('progress-actual', 'width', aPct + '%');

  for (const cat of Object.keys(CATS)) {
    const ca = sum(rows.filter(r => r.category === cat));
    setText(`cat-${cat}-actual`, fmt(ca));
    const pct = ca > 0 ? 100 : 0;
    setStyle(`cat-${cat}-bar`, 'width', pct + '%');
  }

  // BTS tally
  const bts = rows.filter(r =>
    (r.description || '').toLowerCase().includes('bts') ||
    (r.creator_handle || '').toLowerCase().includes('bts')
  );
  const btsAct = bts.filter(r => r.entry_type === 'actual');
  setText('bts-count', bts.length + ' entries');
  setText('bts-amt', btsAct.length > 0 ? '· ' + fmt(sum(btsAct)) + ' actual' : '');

  // Pumpkin Spice tally
  const ps = rows.filter(r =>
    (r.description || '').toLowerCase().includes('pumpkin spice') ||
    (r.creator_handle || '').toLowerCase().includes('pumpkin spice')
  );
  const psAct = ps.filter(r => r.entry_type === 'actual');
  setText('ps-count', ps.length + ' entries');
  setText('ps-amt', psAct.length > 0 ? '· ' + fmt(sum(psAct)) + ' actual' : '');

  // Whitelisting tally
  const wl = rows.filter(r =>
    (r.description || '').toLowerCase().includes('whitelisting') ||
    (r.creator_handle || '').toLowerCase().includes('whitelisting')
  );
  const wlAct = wl.filter(r => r.entry_type === 'actual');
  setText('wl-count', wl.length + ' entries');
  setText('wl-amt', wlAct.length > 0 ? '· ' + fmt(sum(wlAct)) + ' actual' : '');

  // October campaign tally (Kendall, 2026-10-22 — $27k budget)
  const oct = rows.filter(r =>
    (r.description || '').toLowerCase().includes('october') ||
    (r.creator_handle || '').toLowerCase().includes('october')
  );
  const octAct = oct.filter(r => r.entry_type === 'actual');
  setText('oct-count', oct.length + ' entries');
  setText('oct-amt', '· ' + fmt(sum(octAct)) + ' of ' + fmt(OCTOBER_BUDGET) + ' actual');

  // Holiday campaign tally (Jillian, 2026-10-22 — $114.5k budget)
  const hol = rows.filter(r =>
    (r.description || '').toLowerCase().includes('holiday') ||
    (r.creator_handle || '').toLowerCase().includes('holiday')
  );
  const holAct = hol.filter(r => r.entry_type === 'actual');
  setText('hol-count', hol.length + ' entries');
  setText('hol-amt', '· ' + fmt(sum(holAct)) + ' of ' + fmt(HOLIDAY_BUDGET) + ' actual');

  // R3 campaign buckets (Kendall Eaton, Slack 2026-12-14) — same pattern as
  // October/Holiday above: match by substring in description or creator
  // handle, show actual spend against the allocated bucket.
  const r3Buckets = [
    { match: ['always-on', 'always on'], budget: ALWAYS_ON_BUDGET,          countId: 'ao-count',   amtId: 'ao-amt'   },
    { match: ['spring travel'],           budget: SPRING_TRAVEL_BUDGET,      countId: 'st-count',   amtId: 'st-amt'   },
    { match: ['dessert bites'],           budget: DESSERT_BITES_BUDGET,      countId: 'db-count',   amtId: 'db-amt'   },
    { match: ['back to school'],          budget: BACK_TO_SCHOOL_BUDGET,     countId: 'b2s-count',  amtId: 'b2s-amt'  },
    { match: ['trendspotting'],           budget: TRENDSPOTTING_TALENT_BUDGET, countId: 'tt-count', amtId: 'tt-amt'   },
    { match: ['lily ugc'],                budget: LILY_UGC_TALENT_BUDGET,    countId: 'lily-count', amtId: 'lily-amt' },
  ];
  for (const b of r3Buckets) {
    const matched = rows.filter(r => {
      const desc = (r.description || '').toLowerCase();
      const handle = (r.creator_handle || '').toLowerCase();
      return b.match.some(m => desc.includes(m) || handle.includes(m));
    });
    const matchedAct = matched.filter(r => r.entry_type === 'actual');
    setText(b.countId, matched.length + ' entries');
    setText(b.amtId, '· ' + fmt(sum(matchedAct)) + ' of ' + fmt(b.budget) + ' actual');
  }
}

// ── Table view ────────────────────────────────────────────────────────────────
function filtered() {
  let data = [...rows];
  if (catFilter) data = data.filter(r => r.category === catFilter);
  if (search) {
    const q = search.toLowerCase();
    data = data.filter(r =>
      (r.creator_handle || '').toLowerCase().includes(q) ||
      (r.description    || '').toLowerCase().includes(q) ||
      (r.notes          || '').toLowerCase().includes(q)
    );
  }
  data.sort((a, b) => {
    let av = a[sortCol], bv = b[sortCol];
    if (sortCol === 'amount') { av = +av; bv = +bv; }
    if (av < bv) return sortDir === 'asc' ? -1 : 1;
    if (av > bv) return sortDir === 'asc' ?  1 : -1;
    return 0;
  });
  return data;
}

function renderTable() {
  // Update sort arrows in headers
  document.querySelectorAll('th.sh').forEach(th => {
    const col = th.dataset.col;
    const isSorted = col === sortCol;
    th.classList.toggle('sorted', isSorted);
    th.textContent = {
      date:     'Date',
      category: 'Category',
      amount:   'Amount',
    }[col] + (isSorted ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ' ↕');
  });

  const data = filtered();
  const tbody = document.getElementById('entries-tbody');

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="11" class="empty-cell">No entries match your filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(e => {
    const h = e.creator_handle ? `<span class="handle-text">@${e.creator_handle.replace(/^@/, '')}</span>` : '';
    const d = e.description    ? `<span>${esc(e.description)}</span>` : '';
    // planned_amount is only ever set on historical rows from before Planned
    // was removed as an entry type (2026-09-22) — still shown here if present.
    let varianceHtml = '';
    if (e.planned_amount != null) {
      const delta = +e.amount - +e.planned_amount;
      if (delta !== 0) {
        const cls = delta < 0 ? 'under' : 'over';
        const label = delta < 0
          ? `↓ ${fmt(Math.abs(delta))} vs plan`
          : `↑ ${fmt(delta)} vs plan`;
        varianceHtml = `<div class="row-variance ${cls}">${label}</div>`;
      }
    }
    const invoiced = !!e.ready_to_invoice;
    const isPaid = PAID_CATS.includes(e.category);
    const isSendable = (e.source === 'invoice_email' || e.invoice_path) && !e.lumanu_payable_id;
    const lumanuCell = isPaid
      ? `<span class="badge-lumanu ${e.lumanu_status || 'not_sent'}">${LUMANU_STATUSES[e.lumanu_status] || 'Not Sent'}</span>`
      : '<span style="color:#444">—</span>';
    const checkCell = isSendable
      ? `<input type="checkbox" class="row-check" data-id="${e.id}" ${selected.has(String(e.id)) ? 'checked' : ''}>`
      : '';
    const invoiceBtn = e.invoice_path
      ? `<button class="btn-view-invoice" data-id="${e.id}" title="View attached invoice">📄 View</button>`
      : `<button class="btn-attach-invoice" data-id="${e.id}" title="Attach invoice PDF">📎 Add</button>`;
    const contractBtn = e.contract_link
      ? `<a href="${esc(e.contract_link)}" target="_blank" class="btn-view-contract" title="View contract">📄 View ↗</a>`
      : `<button class="btn-add-contract" data-id="${e.id}" title="Add a link to the signed contract">+ Add Link</button>`;
    return `<tr>
      <td>${checkCell}</td>
      <td style="white-space:nowrap;color:#8b949e">${fmtDate(e.date)}</td>
      <td><span class="badge-cat ${e.category}">${CATS[e.category] || e.category}</span></td>
      <td>${h}${d}</td>
      <td class="amount-actual" style="white-space:nowrap">${fmt(+e.amount)}${varianceHtml}</td>
      <td>${lumanuCell}</td>
      <td class="note-text">${esc(e.notes || '')}</td>
      <td><button class="btn-invoice${invoiced ? ' invoiced' : ''}" data-id="${e.id}" data-state="${invoiced}">${invoiced ? '✓ Ready' : 'Mark ready'}</button></td>
      <td style="white-space:nowrap">${invoiceBtn}</td>
      <td style="white-space:nowrap">${contractBtn}</td>
      <td style="white-space:nowrap"><button class="btn-edit" data-id="${e.id}" title="Edit">✏</button> <button class="btn-del" data-id="${e.id}">✕</button></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('.btn-del').forEach(b =>
    b.addEventListener('click', () => openDelete(b.dataset.id))
  );
  tbody.querySelectorAll('.btn-edit').forEach(b =>
    b.addEventListener('click', () => {
      const entry = rows.find(r => String(r.id) === b.dataset.id);
      if (entry) openEditModal(entry);
    })
  );
  tbody.querySelectorAll('.btn-invoice').forEach(b =>
    b.addEventListener('click', async () => {
      const newState = b.dataset.state === 'true' ? false : true;
      b.disabled = true;
      await update(b.dataset.id, { ready_to_invoice: newState });
      const row = rows.find(r => String(r.id) === b.dataset.id);
      if (row) row.ready_to_invoice = newState;
      b.dataset.state = newState;
      b.textContent   = newState ? '✓ Ready' : 'Mark ready';
      b.classList.toggle('invoiced', newState);
      b.disabled = false;
    })
  );
  tbody.querySelectorAll('.row-check').forEach(cb =>
    cb.addEventListener('change', () => {
      if (cb.checked) selected.add(cb.dataset.id); else selected.delete(cb.dataset.id);
      updateExportBar();
    })
  );
  tbody.querySelectorAll('.btn-attach-invoice').forEach(b =>
    b.addEventListener('click', () => attachInvoice(b.dataset.id))
  );
  tbody.querySelectorAll('.btn-view-invoice').forEach(b =>
    b.addEventListener('click', () => viewInvoice(b.dataset.id))
  );
  tbody.querySelectorAll('.btn-add-contract').forEach(b =>
    b.addEventListener('click', () => addContractLink(b.dataset.id))
  );
}

// ── Contract link (compliance ask: every line item traceable to its signed
// contract, same reasoning as the invoice link — see conversation 2026-09-21) ──
async function addContractLink(entryId) {
  const url = prompt('Paste the link to the signed contract (DocuSign or any URL):');
  if (!url) return;
  const ok = await update(entryId, { contract_link: url });
  if (!ok) { alert('Couldn\'t save the contract link — please try again.'); return; }
  const row = rows.find(r => String(r.id) === entryId);
  if (row) row.contract_link = url;
  render();
}

// ── Lumanu send (direct API, via the budget-tracker-lumanu-bridge service) ────
const BRIDGE_API = 'https://budget-tracker-lumanu-bridge.onrender.com';

function updateExportBar() {
  const bar = document.getElementById('lumanu-export-bar');
  if (!bar) return;
  bar.classList.toggle('hidden', selected.size === 0);
  setText('lumanu-export-count', `${selected.size} selected`);
}

async function sendSelectedToLumanu() {
  const chosenIds = [...selected];
  if (!chosenIds.length) return;

  const missingBilling = rows.filter(r => chosenIds.includes(String(r.id)) && !(r.billing_id || '').trim());
  if (missingBilling.length) {
    alert(`${missingBilling.length} selected entr${missingBilling.length === 1 ? 'y is' : 'ies are'} missing a Billing ID — fill that in first (edit the entry) before sending.`);
    return;
  }

  const pw = prompt('Enter the password to send to Lumanu:');
  if (!pw) return;

  const btn = document.getElementById('btn-export-lumanu');
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const r = await fetch(`${BRIDGE_API}/api/lumanu/send/madegood`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': pw },
      body: JSON.stringify({ entry_ids: chosenIds }),
    });
    if (r.status === 401) { alert('Wrong password.'); return; }
    const { results } = await r.json();
    const okCount = results.filter(x => x.ok).length;
    const failed  = results.filter(x => !x.ok);
    let msg = `${okCount} of ${results.length} sent to Lumanu successfully.`;
    if (failed.length) msg += `\n\nFailed:\n` + failed.map(f => `• ${f.error}`).join('\n');
    alert(msg);
    selected.clear();
    await load();
  } catch (e) {
    alert('Error sending to Lumanu — please try again. ' + (e.message || ''));
  } finally {
    btn.disabled = false; btn.textContent = '⬇ Send to Lumanu';
  }
}

// ── Retroactive invoice attachment ──────────────────────────────────────────
function attachInvoice(entryId) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/pdf';
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.type !== 'application/pdf') { alert('Please choose a PDF file.'); return; }

    const pw = prompt('Enter the password to attach this invoice:');
    if (!pw) return;

    try {
      const form = new FormData();
      form.append('file', file);
      const r = await fetch(`${BRIDGE_API}/api/invoice/upload/madegood?entry_id=${entryId}`, {
        method: 'POST',
        headers: { 'X-Bridge-Secret': pw },
        body: form,
      });
      if (r.status === 401) { alert('Wrong password.'); return; }
      if (!r.ok) { alert('Upload failed — please try again.'); return; }
      await load();
    } catch (e) {
      alert('Error uploading invoice — please try again. ' + (e.message || ''));
    }
  });
  input.click();
}

// Silently pulls real status straight from Lumanu for anything stuck at
// "Needs Approval" — catches cases where a webhook retry already gave up
// before our side started answering it correctly (e.g. the 2026-09-15 to
// 2026-10-14 header-name bug). No password: read-only status mirror, safe
// to run automatically. Runs on page load and every 60s afterward; the
// button in the Sent view just lets Emmett force an immediate check too.
let lumanuSyncing = false;
async function syncLumanuStatus() {
  if (lumanuSyncing) return;
  lumanuSyncing = true;
  const btn = document.getElementById('btn-refresh-lumanu');
  if (btn) btn.textContent = 'Checking…';
  try {
    const r = await fetch(`${BRIDGE_API}/api/lumanu/reconcile/madegood`, { method: 'POST' });
    if (!r.ok) return;
    const { updated } = await r.json();
    if (updated.length) await load();
  } catch {
    // Silent — this is a background convenience, not a user-initiated action.
  } finally {
    lumanuSyncing = false;
    if (btn) btn.textContent = '🔄 Refresh Lumanu Status';
  }
}

async function viewInvoice(entryId) {
  const pw = prompt('Enter the password to view this invoice:');
  if (!pw) return;
  try {
    const r = await fetch(`${BRIDGE_API}/api/invoice/url/madegood/${entryId}`, {
      headers: { 'X-Bridge-Secret': pw },
    });
    if (r.status === 401) { alert('Wrong password.'); return; }
    if (!r.ok) { alert('Could not load invoice.'); return; }
    const { url } = await r.json();
    window.open(url, '_blank');
  } catch (e) {
    alert('Error loading invoice. ' + (e.message || ''));
  }
}

// ── Calendar ──────────────────────────────────────────────────────────────────
function renderCal() {
  const MONTHS = ['January','February','March','April','May','June',
                  'July','August','September','October','November','December'];
  setText('cal-title', `${MONTHS[calM]} ${calY}`);

  const todayStr   = new Date().toISOString().split('T')[0];
  const firstDow   = new Date(calY, calM, 1).getDay();
  const daysInMo   = new Date(calY, calM + 1, 0).getDate();

  // Group entries by YYYY-MM-DD
  const byDay = {};
  rows.forEach(e => {
    const dt = new Date(e.date + 'T12:00:00');
    if (dt.getFullYear() === calY && dt.getMonth() === calM) {
      (byDay[e.date] = byDay[e.date] || []).push(e);
    }
  });

  let html = '';
  for (let i = 0; i < firstDow; i++) html += `<div class="cal-day faded"></div>`;

  for (let d = 1; d <= daysInMo; d++) {
    const ds  = `${calY}-${pad(calM + 1)}-${pad(d)}`;
    const es  = byDay[ds] || [];
    const cls = [
      'cal-day',
      ds === todayStr ? 'is-today' : '',
      es.length       ? 'clickable' : '',
    ].filter(Boolean).join(' ');

    // One pill per category that has entries, colored by category.
    const catPills = Object.keys(CATS).map(cat => {
      const catEs = es.filter(e => e.category === cat);
      if (!catEs.length) return '';
      return `<div class="cal-dot ${cat}">${fmt(sum(catEs))}</div>`;
    }).join('');

    html += `<div class="${cls}" data-date="${ds}">
      <div class="cal-day-num">${d}</div>
      ${catPills}
    </div>`;
  }

  document.getElementById('cal-days').innerHTML = html;
  document.getElementById('cal-detail').classList.add('hidden');

  document.querySelectorAll('.cal-day.clickable').forEach(cell => {
    cell.addEventListener('click', () => {
      const ds = cell.dataset.date;
      showCalDetail(ds, byDay[ds] || []);
    });
  });
}

function showCalDetail(ds, entries) {
  const detail = document.getElementById('cal-detail');
  setText('cal-detail-date', fmtDateLong(ds));

  document.getElementById('cal-detail-tbody').innerHTML = entries.map(e => {
    const h = e.creator_handle ? `<span class="handle-text">@${e.creator_handle.replace(/^@/, '')}</span>` : '';
    const d = e.description    ? `<span>${esc(e.description)}</span>` : '';
    let varianceHtml = '';
    if (e.planned_amount != null) {
      const delta = +e.amount - +e.planned_amount;
      if (delta !== 0) {
        const cls   = delta < 0 ? 'under' : 'over';
        const label = delta < 0 ? `↓ ${fmt(Math.abs(delta))} vs plan` : `↑ ${fmt(delta)} vs plan`;
        varianceHtml = `<div class="row-variance ${cls}">${label}</div>`;
      }
    }
    return `<tr>
      <td><span class="badge-cat ${e.category}">${CATS[e.category] || e.category}</span></td>
      <td>${h}${d}</td>
      <td class="amount-actual">${fmt(+e.amount)}${varianceHtml}</td>
      <td class="note-text">${esc(e.notes || '')}</td>
    </tr>`;
  }).join('');

  detail.classList.remove('hidden');
  detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── Bind events ───────────────────────────────────────────────────────────────
function bindAll() {

  // Add entry
  document.getElementById('btn-add-entry').addEventListener('click', openModal);
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('btn-cancel').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target.id === 'modal-overlay') closeModal();
  });
  document.getElementById('entry-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn    = document.getElementById('btn-submit');
    const isEdit = !!editId;
    btn.disabled = true; btn.textContent = 'Saving…';
    const cat  = document.getElementById('f-category').value;
    const paid = PAID_CATS.includes(cat);
    const payload = {
      date:           document.getElementById('f-date').value,
      entry_type:     'actual',   // Planned was removed as an entry type 2026-09-22
      category:       cat,
      creator_handle: paid ? (document.getElementById('f-handle').value.trim().replace(/^@/,'') || null) : null,
      description:    document.getElementById('f-description').value.trim() || null,
      amount:         parseFloat(document.getElementById('f-amount').value),
      notes:          document.getElementById('f-notes').value.trim() || null,
      billing_id:     paid ? (document.getElementById('f-billing-id').value.trim() || null) : null,
      due_date:       paid ? (document.getElementById('f-due-date').value || null) : null,
      po_number:      paid ? (document.getElementById('f-po').value.trim() || null) : null,
      lumanu_status:  paid ? document.getElementById('f-lumanu-status').value : 'not_sent',
      status:         'confirmed',   // saving always confirms (incl. completing an inbox item)
    };

    // Duplicate check (2026-10-14, Emmett — invoices coming through that
    // duplicate an already-manually-added entry for the same creator).
    // Scoped to ONLY completing a pending inbox item (Assign + add) — Emmett's
    // explicit call: manual "+ Add Entry" should never trigger this. The main
    // check now runs right at the Assign+add click (see renderInbox) before
    // this form even opens — this is a backstop for when the inbox entry's
    // handle was blank/unknown at that point and got typed in by hand here.
    // Skipped when it's the exact same handle the Assign+add click already
    // warned about and resolved, so Save Changes doesn't ask twice.
    const alreadyResolved = editId === dupResolvedId
      && (payload.creator_handle || '').toLowerCase() === dupResolvedHandle;
    const wasPending = isEdit && pending.some(p => String(p.id) === String(editId));
    if (wasPending && payload.creator_handle && !alreadyResolved) {
      const dupRow = rows.find(r =>
        String(r.id) !== String(editId) &&
        (r.creator_handle || '').toLowerCase() === payload.creator_handle.toLowerCase());
      if (dupRow) {
        btn.disabled = false; btn.textContent = isEdit ? 'Save Changes' : 'Add Entry';
        openDupModal(dupRow, payload, isEdit, editId);
        return;
      }
    }

    const ok = await performSave(payload, isEdit, editId);
    btn.disabled = false; btn.textContent = isEdit ? 'Save Changes' : 'Add Entry';
    if (!ok) { alert('Error saving — please try again.'); return; }
    closeModal();
    await load();
  });

  // Show/hide handle + Lumanu fields based on category
  document.getElementById('f-category').addEventListener('change', e => {
    const show = PAID_CATS.includes(e.target.value);
    document.getElementById('field-handle').classList.toggle('hidden', !show);
    document.getElementById('field-lumanu').classList.toggle('hidden', !show);
  });

  // Possible-duplicate modal buttons. In 'pre' mode (warned right at the
  // Assign+add click, before the edit form even opened) neither button saves
  // anything yet — they just resolve the warning and hand off to the normal
  // edit form so campaign/amount can still be reviewed before it's actually
  // saved. In 'post' mode (the form's own Save Changes re-check) both buttons
  // save immediately, same as before.
  document.getElementById('dup-keep-both').addEventListener('click', async () => {
    if (!dupContext) return;
    const { mode, payload, isEdit, editId: eid } = dupContext;
    if (mode === 'pre') {
      dupResolvedId = eid;
      dupResolvedHandle = (payload.creator_handle || '').toLowerCase();
      closeDupModal();
      openEditModal(payload);
      return;
    }
    const ok = await performSave(payload, isEdit, eid);
    closeDupModal();
    if (!ok) { alert('Error saving — please try again.'); return; }
    closeModal();
    await load();
  });
  document.getElementById('dup-merge').addEventListener('click', async () => {
    if (!dupContext) return;
    const { mode, payload, isEdit, editId: eid, dupRow } = dupContext;

    if (looksLikeContractOnly(dupRow)) {
      // Direction A: the OLD row already in the tracker is the contract
      // placeholder, and THIS new one is the real invoice — keep the
      // invoice, carry the placeholder's link forward onto it, drop the
      // placeholder. The whole point of Merge: don't lose that link the
      // way plain Replace would (Lauren, 2026-11-10).
      if (!payload.contract_link) {
        payload.contract_link = dupRow.contract_link || dupRow.notes || null;
      }
      await remove(dupRow.id);
      if (mode === 'pre') {
        dupResolvedId = eid;
        dupResolvedHandle = (payload.creator_handle || '').toLowerCase();
        closeDupModal();
        await load();   // refresh so the just-removed placeholder drops out of `rows`
        openEditModal(payload);
        return;
      }
      const ok = await performSave(payload, isEdit, eid);
      closeDupModal();
      if (!ok) { alert('Error saving — please try again.'); return; }
      closeModal();
      await load();
      return;
    }

    // Direction B (the more common order, per Lauren's 2026-11-10 follow-up):
    // the OLD row already in the tracker IS the real invoice, and THIS new
    // one being assigned is just the DocuSign contract placeholder arriving
    // after it — fold its link onto the existing invoice instead of ever
    // creating a second, redundant row, and discard the placeholder outright
    // (it never gets saved as its own entry, and the edit form never opens
    // for it).
    const link = payload.contract_link || payload.notes || null;
    const ok = await update(dupRow.id, { contract_link: link });
    if (isEdit && eid) await remove(eid);   // drop the now-redundant pending placeholder row
    closeDupModal();
    if (!ok) { alert('Error saving — please try again.'); return; }
    closeModal();
    await load();
  });
  document.getElementById('dup-replace').addEventListener('click', async () => {
    if (!dupContext) return;
    const { mode, payload, isEdit, editId: eid, dupRow } = dupContext;
    await remove(dupRow.id);
    if (mode === 'pre') {
      dupResolvedId = eid;
      dupResolvedHandle = (payload.creator_handle || '').toLowerCase();
      closeDupModal();
      await load();   // refresh so the just-removed duplicate drops out of `rows`
      openEditModal(payload);
      return;
    }
    const ok = await performSave(payload, isEdit, eid);
    closeDupModal();
    if (!ok) { alert('Error saving — please try again.'); return; }
    closeModal();
    await load();
  });
  document.getElementById('dup-overlay').addEventListener('click', e => {
    if (e.target.id === 'dup-overlay') closeDupModal();
  });

  // Send to Lumanu (direct API)
  document.getElementById('btn-export-lumanu').addEventListener('click', sendSelectedToLumanu);
  document.getElementById('btn-refresh-lumanu').addEventListener('click', syncLumanuStatus);
  document.getElementById('btn-clear-selection').addEventListener('click', () => {
    selected.clear();
    updateExportBar();
    renderTable();
  });

  // Delete
  document.getElementById('delete-cancel').addEventListener('click', closeDelete);
  document.getElementById('delete-overlay').addEventListener('click', e => {
    if (e.target.id === 'delete-overlay') closeDelete();
  });
  document.getElementById('delete-confirm').addEventListener('click', async () => {
    if (!deleteId) return;
    await remove(deleteId);
    closeDelete();
    await load();
  });

  // Category cards — click to filter
  document.querySelectorAll('.cat-card').forEach(card => {
    card.addEventListener('click', () => {
      const cat = card.dataset.cat;
      if (catFilter === cat) {
        catFilter = null;
        card.classList.remove('selected');
        document.getElementById('filter-banner').classList.add('hidden');
      } else {
        catFilter = cat;
        document.querySelectorAll('.cat-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        setText('filter-banner-label', CATS[cat]);
        document.getElementById('filter-banner').classList.remove('hidden');
        if (view !== 'table') switchView('table');
      }
      renderTable();
    });
  });

  // Clear filter banner
  document.getElementById('filter-clear').addEventListener('click', () => {
    catFilter = null;
    document.querySelectorAll('.cat-card').forEach(c => c.classList.remove('selected'));
    document.getElementById('filter-banner').classList.add('hidden');
    renderTable();
  });

  // Search
  document.getElementById('search-input').addEventListener('input', e => {
    search = e.target.value;
    renderTable();
  });

  // Sort — click column header
  document.querySelectorAll('th.sh').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (sortCol === col) {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        sortCol = col;
        sortDir = col === 'amount' ? 'desc' : 'asc';
      }
      renderTable();
    });
  });

  // View toggle
  document.getElementById('vt-table').addEventListener('click',    () => switchView('table'));
  document.getElementById('vt-calendar').addEventListener('click', () => switchView('calendar'));
  document.getElementById('vt-invoice').addEventListener('click',  () => switchView('invoice'));
  document.getElementById('vt-sent').addEventListener('click',     () => switchView('sent'));

  // Calendar nav
  document.getElementById('cal-prev').addEventListener('click', () => {
    if (--calM < 0) { calM = 11; calY--; }
    renderCal();
  });
  document.getElementById('cal-next').addEventListener('click', () => {
    if (++calM > 11) { calM = 0; calY++; }
    renderCal();
  });
  document.getElementById('cal-detail-close').addEventListener('click', () => {
    document.getElementById('cal-detail').classList.add('hidden');
  });
}

function switchView(v) {
  view = v;
  document.getElementById('vt-table').classList.toggle('active',    v === 'table');
  document.getElementById('vt-calendar').classList.toggle('active', v === 'calendar');
  document.getElementById('vt-invoice').classList.toggle('active',  v === 'invoice');
  document.getElementById('vt-sent').classList.toggle('active',     v === 'sent');
  document.getElementById('view-table').classList.toggle('hidden',    v !== 'table');
  document.getElementById('view-calendar').classList.toggle('hidden', v !== 'calendar');
  document.getElementById('view-invoice').classList.toggle('hidden',  v !== 'invoice');
  document.getElementById('view-sent').classList.toggle('hidden',     v !== 'sent');
  if (v === 'calendar') renderCal();
  else if (v === 'invoice') renderInvoice();
  else if (v === 'sent') renderSent();
  else renderTable();
}

function renderInvoice() {
  const data = rows.filter(r => r.ready_to_invoice);
  const total = sum(data);

  const summary = document.getElementById('invoice-summary');
  if (data.length > 0) {
    summary.innerHTML = `
      <div class="invoice-total">
        <span class="invoice-total-label">Total ready to invoice</span>
        <span class="invoice-total-amt">${fmt(total)}</span>
        <span class="invoice-total-count">${data.length} entr${data.length === 1 ? 'y' : 'ies'}</span>
      </div>`;
  } else {
    summary.innerHTML = '';
  }

  const tbody = document.getElementById('invoice-tbody');
  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">No entries marked ready to invoice.</td></tr>`;
    return;
  }

  const sorted = [...data].sort((a, b) => a.date < b.date ? 1 : -1);
  tbody.innerHTML = sorted.map(e => {
    const h = e.creator_handle ? `<span class="handle-text">@${e.creator_handle.replace(/^@/, '')}</span>` : '';
    const d = e.description    ? `<span>${esc(e.description)}</span>` : '';
    return `<tr>
      <td style="white-space:nowrap;color:#8b949e">${fmtDate(e.date)}</td>
      <td><span class="badge-cat ${e.category}">${CATS[e.category] || e.category}</span></td>
      <td>${h}${d}</td>
      <td class="amount-actual" style="white-space:nowrap">${fmt(+e.amount)}</td>
      <td class="note-text">${esc(e.notes || '')}</td>
      <td><button class="btn-unmark" data-id="${e.id}">Unmark</button></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('.btn-unmark').forEach(b =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      await update(b.dataset.id, { ready_to_invoice: false });
      const row = rows.find(r => String(r.id) === b.dataset.id);
      if (row) row.ready_to_invoice = false;
      renderInvoice();
    })
  );
}

function renderSent() {
  const data = rows.filter(r => r.lumanu_payable_id);
  const total = sum(data);

  const summary = document.getElementById('sent-summary');
  if (data.length > 0) {
    const counts = {};
    data.forEach(e => { counts[e.lumanu_status] = (counts[e.lumanu_status] || 0) + 1; });
    const breakdown = Object.entries(counts)
      .map(([status, n]) => `<span class="badge-lumanu ${status}">${n} ${LUMANU_STATUSES[status] || status}</span>`)
      .join(' ');
    summary.innerHTML = `
      <div class="invoice-total">
        <span class="invoice-total-label">Total sent to Lumanu</span>
        <span class="invoice-total-amt">${fmt(total)}</span>
        <span class="invoice-total-count">${data.length} entr${data.length === 1 ? 'y' : 'ies'}</span>
      </div>
      <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${breakdown}</div>`;
  } else {
    summary.innerHTML = '';
  }

  const tbody = document.getElementById('sent-tbody');
  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">No invoices sent to Lumanu yet.</td></tr>`;
    return;
  }

  const sorted = [...data].sort((a, b) => a.date < b.date ? 1 : -1);
  tbody.innerHTML = sorted.map(e => {
    const h = e.creator_handle ? `<span class="handle-text">@${e.creator_handle.replace(/^@/, '')}</span>` : '';
    const d = e.description    ? `<span>${esc(e.description)}</span>` : '';
    return `<tr>
      <td style="white-space:nowrap;color:#8b949e">${fmtDate(e.date)}</td>
      <td><span class="badge-cat ${e.category}">${CATS[e.category] || e.category}</span></td>
      <td>${h}${d}</td>
      <td class="amount-actual" style="white-space:nowrap">${fmt(+e.amount)}</td>
      <td>${esc(e.billing_id || '')}</td>
      <td><span class="badge-lumanu ${e.lumanu_status || 'not_sent'}">${LUMANU_STATUSES[e.lumanu_status] || 'Not Sent'}</span></td>
    </tr>`;
  }).join('');
}

// ── Modal helpers ─────────────────────────────────────────────────────────────
function openModal() {
  editId = null;
  document.getElementById('modal-title').textContent = 'Add Entry';
  document.getElementById('btn-submit').textContent  = 'Add Entry';
  document.getElementById('entry-form').reset();
  document.getElementById('f-date').value = todayStr();
  document.getElementById('f-lumanu-status').value = 'not_sent';
  document.getElementById('field-handle').classList.remove('hidden');
  document.getElementById('field-lumanu').classList.remove('hidden');
  document.getElementById('modal-overlay').classList.remove('hidden');
}
function openEditModal(entry) {
  editId = entry.id;
  document.getElementById('modal-title').textContent = 'Edit Entry';
  document.getElementById('btn-submit').textContent  = 'Save Changes';
  document.getElementById('entry-form').reset();
  document.getElementById('f-date').value        = entry.date;
  document.getElementById('f-category').value    = entry.category || '';
  document.getElementById('f-handle').value      = entry.creator_handle || '';
  document.getElementById('f-description').value = entry.description || '';
  document.getElementById('f-amount').value      = entry.amount;
  document.getElementById('f-notes').value       = entry.notes || '';
  document.getElementById('f-billing-id').value  = entry.billing_id || '';
  document.getElementById('f-due-date').value    = entry.due_date || '';
  document.getElementById('f-po').value          = entry.po_number || '';
  document.getElementById('f-lumanu-status').value = entry.lumanu_status || 'not_sent';
  const showHandle = PAID_CATS.includes(entry.category);
  document.getElementById('field-handle').classList.toggle('hidden', !showHandle);
  document.getElementById('field-lumanu').classList.toggle('hidden', !showHandle);
  document.getElementById('modal-overlay').classList.remove('hidden');
}
function closeModal() {
  editId = null;
  dupResolvedId = null;
  dupResolvedHandle = null;
  document.getElementById('modal-overlay').classList.add('hidden');
}
function openDelete(id) {
  deleteId = id;
  document.getElementById('delete-overlay').classList.remove('hidden');
}
function closeDelete() {
  deleteId = null;
  document.getElementById('delete-overlay').classList.add('hidden');
}

// ── Save + possible-duplicate check ─────────────────────────────────────────
// Pulled out of the submit handler so both the normal (no-duplicate) path
// and the duplicate modal's two buttons can call the same save logic.
async function performSave(payload, isEdit, id) {
  return isEdit ? await update(id, payload) : await insert(payload);
}

function dupCard(label, entry) {
  return `
    <div style="background:#0d1117;border:1px solid #30363d;border-radius:8px;padding:12px">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.4px;color:#8b949e;margin-bottom:8px">${label}</div>
      <div style="font-size:18px;font-weight:700;margin-bottom:6px">${fmt(+entry.amount)}</div>
      <div style="color:#8b949e;font-size:12px;margin-bottom:4px">${fmtDate(entry.date)}</div>
      <div style="font-size:13px">${esc(entry.description || '')}</div>
      ${entry.notes ? `<div style="color:#8b949e;font-size:12px;margin-top:6px">${esc(entry.notes)}</div>` : ''}
    </div>`;
}

// A DocuSign-webhook row never sets `source` or an amount — it's a
// placeholder logged purely so the signed contract doesn't get lost before
// the real invoice shows up later, and its only "link" lives in `notes`
// (the envelope URL — see budget-tracker-lumanu-bridge's docusign webhook),
// never in `contract_link`. Detecting it this way (rather than checking
// `source` alone) also catches a manually-added placeholder someone typed
// the DocuSign link into.
function looksLikeContractOnly(entry) {
  return !entry.invoice_number && !entry.due_date && !(+entry.amount > 0)
    && (entry.notes || '').includes('docusign.com');
}
// The other half of the pairing Merge handles: a row with real invoice data,
// not just a contract placeholder.
function looksLikeRealInvoice(entry) {
  return !!entry.invoice_number || !!entry.due_date || +entry.amount > 0;
}

function openDupModal(dupRow, payload, isEdit, editId, opts) {
  const mode = opts?.mode || 'post';   // 'pre' = Assign+add click, before the edit form opens; 'post' = Save Changes
  dupContext = { mode, dupRow, payload, isEdit, editId };
  document.getElementById('dup-handle').textContent = `@${payload.creator_handle}`;
  document.getElementById('dup-compare').innerHTML =
    dupCard('Already in tracker', dupRow) + dupCard('This new one', payload);
  // Merge only makes sense for the specific contract-placeholder + real-invoice
  // pairing (Lauren, 2026-11-10) — hidden for every other duplicate pair, where
  // Keep Both / Replace are still the right two options. Works in BOTH
  // directions: the invoice can already be in the tracker with a DocuSign
  // contract showing up after (the more common order — Lauren, 2026-11-10
  // follow-up), or the contract placeholder can already be sitting there
  // when the real invoice comes in later.
  const offerMerge = (looksLikeContractOnly(dupRow) && looksLikeRealInvoice(payload))
                   || (looksLikeRealInvoice(dupRow) && looksLikeContractOnly(payload));
  document.getElementById('dup-merge').classList.toggle('hidden', !offerMerge);
  document.getElementById('dup-overlay').classList.remove('hidden');
}
function closeDupModal() {
  dupContext = null;
  document.getElementById('dup-overlay').classList.add('hidden');
}

// ── Utilities ─────────────────────────────────────────────────────────────────
function sum(arr) { return arr.reduce((s, r) => s + Number(r.amount), 0); }
function fmt(n)   { return '$' + n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }); }
function pad(n)   { return String(n).padStart(2, '0'); }
function todayStr() { return new Date().toISOString().split('T')[0]; }

function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${+m}/${+d}/${y}`;
}
function fmtDateLong(s) {
  if (!s) return '';
  return new Date(s + 'T12:00:00').toLocaleDateString('en-US',
    { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function setHTML(id, val) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = val;
}
function setStyle(id, prop, val) {
  const el = document.getElementById(id);
  if (el) el.style[prop] = val;
}
function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
