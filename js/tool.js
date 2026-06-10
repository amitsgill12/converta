/* ============================================
   TOOL.JS — Converta
   All logic for the hypothesis generator tool
   ============================================ */

// ── CONSTANTS ──────────────────────────────────────────────────────────────

const PERIOD_LABELS = {
  mom: { label: 'MoM', suffix: 'vs prev. month',   delta: 'MoM Δ' },
  qoq: { label: 'QoQ', suffix: 'vs prev. quarter', delta: 'QoQ Δ' },
  yoy: { label: 'YoY', suffix: 'vs prev. year',    delta: 'YoY Δ' },
};

const METRIC_FIELDS = [
  { id: 'revenueAbs',    label: 'Revenue',     ph: 'e.g. £420k' },
  { id: 'revenueDelta',  label: () => `Revenue ${PERIOD_LABELS[currentPeriod].delta}`,  ph: 'e.g. -8%' },
  { id: 'sessionsAbs',   label: 'Sessions',    ph: 'e.g. 180k' },
  { id: 'sessionsDelta', label: () => `Sessions ${PERIOD_LABELS[currentPeriod].delta}`, ph: 'e.g. +3%' },
  { id: 'cvr',           label: 'CVR',         ph: 'e.g. 1.4%' },
  { id: 'cvrDelta',      label: () => `CVR ${PERIOD_LABELS[currentPeriod].delta}`,      ph: 'e.g. -0.3pp' },
  { id: 'aov',           label: 'AOV',         ph: 'e.g. £185' },
  { id: 'aovDelta',      label: () => `AOV ${PERIOD_LABELS[currentPeriod].delta}`,      ph: 'e.g. -5%' },
  { id: 'bounceRate',    label: 'Bounce Rate', ph: 'e.g. 52%' },
  { id: 'bounceDelta',   label: () => `Bounce ${PERIOD_LABELS[currentPeriod].delta}`,   ph: 'e.g. +4pp' },
];

const STATUSES      = ['backlog', 'intest', 'complete', 'killed'];
const STATUS_LABELS = { backlog: 'Backlog', intest: 'In Test', complete: 'Complete', killed: 'Killed' };


// ── STATE ──────────────────────────────────────────────────────────────────

let currentResults  = null;
let currentPeriod   = 'mom';
let dataConfidence  = 'high';
let activeDetailHyp = null;


// ── INIT ───────────────────────────────────────────────────────────────────

window.addEventListener('DOMContentLoaded', () => {
  const saved = localStorage.getItem('cro_api_key');
  if (saved) {
    document.getElementById('apiKey').value = saved;
    document.getElementById('apiKeyStatus').className = 'api-key-status saved';
  }
  renderMetricGrid();
  renderHistory();
  renderBacklog();
});


// ── VIEW SWITCHING ─────────────────────────────────────────────────────────

function showView(name, btn) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  btn.classList.add('active');
  if (name === 'backlog') renderBacklog();
}

function switchLeftTab(name, el) {
  document.querySelectorAll('.left-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.left-tab-panel').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('ltab-' + name).classList.add('active');
  if (name === 'history') renderHistory();
}


// ── PERIOD TOGGLE ──────────────────────────────────────────────────────────

function setPeriod(p, btn) {
  currentPeriod = p;
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderMetricGrid();
}

function renderMetricGrid() {
  document.getElementById('metricGrid').innerHTML = METRIC_FIELDS.map(f => {
    const label = typeof f.label === 'function' ? f.label() : f.label;
    return `<div class="metric-item">
      <label>${esc(label)}</label>
      <input type="text" id="${f.id}" placeholder="${f.ph}">
    </div>`;
  }).join('');
}


// ── SETTINGS ───────────────────────────────────────────────────────────────

function saveApiKey(val) {
  localStorage.setItem('cro_api_key', val);
  document.getElementById('apiKeyStatus').className = val
    ? 'api-key-status saved'
    : 'api-key-status';
}

function setConfidence(level, btn) {
  dataConfidence = level;
  document.querySelectorAll('.conf-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function updateWeights() {
  const i = +document.getElementById('wImpact').value;
  const c = +document.getElementById('wConfidence').value;
  const e = +document.getElementById('wEase').value;
  const t = i + c + e;
  document.getElementById('wImpactVal').textContent     = i + '%';
  document.getElementById('wConfidenceVal').textContent = c + '%';
  document.getElementById('wEaseVal').textContent       = e + '%';
  const el = document.getElementById('iceWeightTotal');
  el.textContent  = 'Total: ' + t + '%';
  el.className    = 'ice-weight-total' + (Math.abs(t - 100) > 5 ? ' warn' : '');
}

function getWeights() {
  return {
    impact:     +document.getElementById('wImpact').value,
    confidence: +document.getElementById('wConfidence').value,
    ease:       +document.getElementById('wEase').value,
  };
}


// ── DATA COLLECTION ────────────────────────────────────────────────────────

function v(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

function collectData() {
  const d = {};
  [
    'siteName','vertical','primaryGoal','period',
    'trafficMix','mobileShare','mobileCvr','desktopCvr','newReturn',
    'pdpToAtb','basketToCheckout','checkoutToPurchase','funnelNotes',
    'homepageObs','plpObs','pdpObs','basketObs','otherInsights',
  ].forEach(id => { d[id] = v(id); });
  METRIC_FIELDS.forEach(f => { d[f.id] = v(f.id); });
  return d;
}

function buildPrompt(data) {
  const pl = PERIOD_LABELS[currentPeriod];
  const w  = getWeights();
  const lines = [];

  if (data.siteName)    lines.push(`Site/Brand: ${data.siteName}`);
  if (data.vertical)    lines.push(`Vertical: ${data.vertical}`);
  if (data.primaryGoal) lines.push(`Primary Goal: ${data.primaryGoal}`);
  if (data.period)      lines.push(`Period: ${data.period} (${pl.suffix})`);
  lines.push(`Comparison: ${pl.label} | Data confidence: ${dataConfidence} | ICE weights: I${w.impact}% C${w.confidence}% E${w.ease}%`);

  const platform = v('platform');
  if (platform) lines.push(`Platform: ${platform}`);
  lines.push(`Hypotheses requested: ${v('numHyps') || '5'}`);

  lines.push('\n--- METRICS ---');
  METRIC_FIELDS.forEach(f => {
    const lbl = typeof f.label === 'function' ? f.label() : f.label;
    const val = data[f.id];
    if (val) lines.push(`${lbl}: ${val}`);
  });

  lines.push('\n--- TRAFFIC ---');
  [
    ['Channels',        data.trafficMix],
    ['Mobile share',    data.mobileShare],
    ['Mobile CVR',      data.mobileCvr],
    ['Desktop CVR',     data.desktopCvr],
    ['New vs Returning',data.newReturn],
  ].forEach(([k, vv]) => { if (vv) lines.push(`${k}: ${vv}`); });

  lines.push('\n--- FUNNEL ---');
  [
    ['PDP→ATB',           data.pdpToAtb],
    ['Basket→Checkout',   data.basketToCheckout],
    ['Checkout→Purchase', data.checkoutToPurchase],
    ['Notes',             data.funnelNotes],
  ].forEach(([k, vv]) => { if (vv) lines.push(`${k}: ${vv}`); });

  lines.push('\n--- PAGES ---');
  [
    ['Homepage',           data.homepageObs],
    ['PLP',                data.plpObs],
    ['PDP',                data.pdpObs],
    ['Basket/Checkout',    data.basketObs],
    ['Prior tests/context',data.otherInsights],
  ].forEach(([k, vv]) => { if (vv) lines.push(`${k}: ${vv}`); });

  return lines.join('\n');
}


// ── SYSTEM PROMPT ──────────────────────────────────────────────────────────

function buildSystemPrompt() {
  const w   = getWeights();
  const t   = w.impact + w.confidence + w.ease;
  const wi  = (w.impact / t).toFixed(2);
  const wc  = (w.confidence / t).toFixed(2);
  const we  = (w.ease / t).toFixed(2);
  const n   = v('numHyps') || '5';
  const p   = v('platform') || 'a standard A/B testing platform';

  const confidenceGuidance = {
    high:   'Allow Confidence scores of 7-10 where the data aligns.',
    medium: 'Cap Confidence at 8 unless multiple independent signals agree.',
    low:    'Confidence scores should generally be 4-6; flag which assumptions are weakest.',
  }[dataConfidence];

  const periodGuidance = {
    mom: 'MoM — may reflect seasonality, trading events or campaigns rather than structural site issues. Call this out where relevant.',
    qoq: 'QoQ — flag seasonal patterns where applicable.',
    yoy: 'YoY — most reliable baseline for identifying structural CRO problems.',
  }[currentPeriod];

  return `You are a senior CRO strategist with 10+ years of ecommerce optimisation experience. You think like a data analyst, not a UX generalist.

Generate exactly ${n} A/B test hypotheses prioritised by weighted ICE score.

ICE WEIGHTING: (impact × ${wi}) + (confidence × ${wc}) + (ease × ${we}) = total (1 decimal place)
- Impact (1-10): revenue/CVR potential relative to traffic volume and funnel position.
- Confidence (1-10): strength of data support. Data confidence level = ${dataConfidence}. ${confidenceGuidance}
- Ease (1-10): dev complexity on ${p}. Copy/CTA changes = 8-9. Layout changes = 5-7. New features = 2-4.
- Comparison period: ${periodGuidance}

Return ONLY valid JSON with no markdown fences:
{
  "diagnosis": "2-3 sentence root cause summary for a CRO analyst, referencing specific numbers from the data",
  "hypotheses": [
    {
      "rank": 1,
      "page": "Homepage | PLP | PDP | Basket | Checkout | Search | Account",
      "title": "8 words max",
      "hypothesis": "If we [change X] on [page], then [metric] will [direction] because [behavioural rationale grounded in the data]",
      "rationale": "2-3 sentences referencing specific data points. Explain WHY the current experience is failing, not just what to do.",
      "implementation": ["Step 1 written for ${p}", "Step 2", "Step 3", "Step 4"],
      "metrics": {
        "primary": "Primary metric + direction",
        "secondary": ["metric1", "metric2", "metric3"],
        "guardrail": "Guardrail metric"
      },
      "ice": {
        "impact": 7,
        "confidence": 8,
        "ease": 6,
        "total": 7.0,
        "impact_reason": "One sentence",
        "confidence_reason": "One sentence referencing data quality",
        "ease_reason": "One sentence for ${p}"
      }
    }
  ]
}

Rules:
- Reference at least one specific number from the input in every rationale
- If a significant mobile/desktop CVR gap exists, include at least one mobile-specific hypothesis
- Do not recommend anything contradicted by prior test results in the input
- For luxury/premium brands, include brand perception as a guardrail metric
- Hypotheses must be directly testable as an A/B split
- Order by weighted ICE total, descending`;
}


// ── GENERATE ───────────────────────────────────────────────────────────────

async function generate() {
  const apiKey = localStorage.getItem('cro_api_key');
  if (!apiKey) { showError('Enter your Anthropic API key first.'); return; }

  const data    = collectData();
  const hasData = Object.values(data).some(x => x.length > 0);
  if (!hasData) { showError('Enter some performance data before generating.'); return; }

  const btn = document.getElementById('generateBtn');
  btn.classList.add('loading');
  btn.disabled = true;
  clearError();
  document.getElementById('emptyState').style.display  = 'none';
  document.getElementById('resultsArea').style.display = 'none';

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model:      'claude-sonnet-4-5',
        max_tokens: 4000,
        system:     buildSystemPrompt(),
        messages:   [{ role: 'user', content: `Data:\n\n${buildPrompt(data)}\n\nGenerate hypotheses.` }],
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `API error ${res.status}`);
    }

    const result = await res.json();
    const parsed = JSON.parse(result.content[0].text.replace(/```json|```/gi, '').trim());
    const label  = data.siteName || data.period || 'Session ' + new Date().toLocaleDateString('en-GB');

    currentResults = { data, parsed, ts: Date.now(), label, period: currentPeriod };
    saveToHistory(currentResults);
    renderResults(currentResults);

  } catch (err) {
    showError('Error: ' + err.message);
    document.getElementById('emptyState').style.display = 'flex';
  } finally {
    btn.classList.remove('loading');
    btn.disabled = false;
  }
}


// ── RENDER RESULTS ─────────────────────────────────────────────────────────

function renderResults({ parsed, label, period }) {
  const { diagnosis, hypotheses } = parsed;
  const area = document.getElementById('resultsArea');
  const pl   = PERIOD_LABELS[period || 'yoy'];

  document.getElementById('emptyState').style.display = 'none';
  document.getElementById('exportBtn').style.display  = '';

  let html = `
    <div class="results-header">
      <div class="results-meta">
        <h2>${esc(label)}</h2>
        <p>${hypotheses.length} hypotheses · ${pl.label} · ${new Date().toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' })}</p>
      </div>
      <div class="results-actions">
        <button class="btn-sm" onclick="exportPDF()">↓ PDF</button>
        <button class="btn-sm" onclick="expandAll()">Expand all</button>
      </div>
    </div>`;

  if (diagnosis) {
    html += `<div class="diagnosis-card"><h3>Diagnosis</h3><p>${esc(diagnosis)}</p></div>`;
  }

  html += `<div class="hypotheses-list">`;

  hypotheses.forEach((h, i) => {
    const impW = Math.round((h.ice.impact     / 10) * 100);
    const conW = Math.round((h.ice.confidence / 10) * 100);
    const easW = Math.round((h.ice.ease       / 10) * 100);
    const impl = Array.isArray(h.implementation) ? h.implementation : [h.implementation];
    const sec  = Array.isArray(h.metrics?.secondary) ? h.metrics.secondary : [];

    html += `
    <div class="hyp-card" id="hyp-${i}" style="animation-delay:${(i * 0.07).toFixed(2)}s">
      <div class="hyp-card-header" onclick="toggleCard(${i})">
        <div class="hyp-rank rank-${Math.min(h.rank, 5)}">${h.rank}</div>
        <div class="hyp-header-content">
          <div class="hyp-page-tag">${esc(h.page || '')}</div>
          <div class="hyp-title">${esc(h.title)}</div>
        </div>
        <div class="hyp-ice-strip">
          <div class="ice-total">${h.ice.total}</div>
          <div class="ice-total-label">ICE</div>
          <div class="ice-bars">
            ${['I','C','E'].map((l, idx) => `
              <div class="ice-bar-wrap">
                <div class="ice-bar-track">
                  <div class="ice-bar-fill" style="width:${[impW,conW,easW][idx]}%"></div>
                </div>
                <div class="ice-bar-label">${l}</div>
              </div>`).join('')}
          </div>
        </div>
        <svg class="chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <polyline points="5,8 10,13 15,8"/>
        </svg>
      </div>
      <div class="hyp-card-body">
        <div class="hyp-section">
          <div class="hyp-section-title">Hypothesis</div>
          <div class="hyp-hypothesis-statement">${esc(h.hypothesis)}</div>
        </div>
        <div class="hyp-section">
          <div class="hyp-section-title">Rationale</div>
          <div class="hyp-section-body">${esc(h.rationale)}</div>
        </div>
        <div class="hyp-section">
          <div class="hyp-section-title">ICE Breakdown</div>
          <div class="ice-breakdown">
            <div class="ice-box"><div class="ice-box-label">Impact</div><div class="ice-box-score">${h.ice.impact}</div><div class="ice-box-desc">${esc(h.ice.impact_reason || '')}</div></div>
            <div class="ice-box"><div class="ice-box-label">Confidence</div><div class="ice-box-score">${h.ice.confidence}</div><div class="ice-box-desc">${esc(h.ice.confidence_reason || '')}</div></div>
            <div class="ice-box"><div class="ice-box-label">Ease</div><div class="ice-box-score">${h.ice.ease}</div><div class="ice-box-desc">${esc(h.ice.ease_reason || '')}</div></div>
          </div>
        </div>
        <div class="hyp-section">
          <div class="hyp-section-title">Metrics</div>
          <div class="metrics-list">
            <span class="metric-pill" style="border-color:var(--violet-border);color:var(--violet-3)">★ ${esc(h.metrics?.primary || '')}</span>
            ${sec.map(m => `<span class="metric-pill">${esc(m)}</span>`).join('')}
            ${h.metrics?.guardrail ? `<span class="metric-pill" style="border-color:rgba(245,158,11,0.25);color:var(--amber)">⚠ ${esc(h.metrics.guardrail)}</span>` : ''}
          </div>
        </div>
        <div class="hyp-section">
          <div class="hyp-section-title">Implementation</div>
          <ol class="impl-steps">${impl.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
        </div>
        <div class="hyp-card-actions">
          <button class="btn-card-action" onclick="addToBacklog(${i})">+ Backlog</button>
          <button class="btn-card-action amber" onclick="openJiraModal(${i})">Jira brief</button>
        </div>
      </div>
    </div>`;
  });

  html += `</div>`;
  area.innerHTML      = html;
  area.style.display  = 'block';
}

function toggleCard(i) { document.getElementById('hyp-' + i).classList.toggle('open'); }
function expandAll()   { document.querySelectorAll('.hyp-card').forEach(c => c.classList.add('open')); }


// ── JIRA BRIEF ─────────────────────────────────────────────────────────────

function buildJiraBrief(h) {
  const impl = Array.isArray(h.implementation) ? h.implementation : [h.implementation];
  const sec  = Array.isArray(h.metrics?.secondary) ? h.metrics.secondary : [];
  return [
    `SUMMARY\n${h.title}`,
    `\nTYPE: A/B Test\nPAGE: ${h.page}\nICE SCORE: ${h.ice.total} (Impact: ${h.ice.impact} | Confidence: ${h.ice.confidence} | Ease: ${h.ice.ease})`,
    `\nHYPOTHESIS\n${h.hypothesis}`,
    `\nRATIONALE\n${h.rationale}`,
    `\nACCEPTANCE CRITERIA\n- Primary metric: ${h.metrics?.primary || '—'}\n- Secondary: ${sec.join(', ') || '—'}\n- Guardrail: ${h.metrics?.guardrail || '—'}\n- MDE: TBD\n- Sample size: TBD\n- Duration estimate: TBD`,
    `\nIMPLEMENTATION\n${impl.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
    `\nTARGETING\n- URL: TBD\n- Audience: All users\n- Split: 50/50\n- Exclusions: TBD`,
    `\nLABELS: cro, a-b-test, ${(h.page || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  ].join('');
}

function openJiraModal(idx) {
  const h = currentResults?.parsed?.hypotheses?.[idx];
  if (!h) return;
  activeDetailHyp = h;
  document.getElementById('jiraModalBody').innerHTML =
    `<div class="jira-copy-area" id="jiraCopyText">${esc(buildJiraBrief(h))}</div>`;
  document.getElementById('jiraModal').classList.remove('hidden');
}

function copyJiraBrief() {
  const text = document.getElementById('jiraCopyText')?.innerText;
  if (text) navigator.clipboard.writeText(text).then(() => showToast('Brief copied to clipboard'));
}


// ── BACKLOG ────────────────────────────────────────────────────────────────

function getBacklog()       { try { return JSON.parse(localStorage.getItem('cro_backlog') || '[]'); } catch { return []; } }
function saveBacklogData(bl) { localStorage.setItem('cro_backlog', JSON.stringify(bl)); }

function addToBacklog(idx) {
  const h = currentResults?.parsed?.hypotheses?.[idx];
  if (!h) return;
  const bl = getBacklog();
  bl.push({
    id: Date.now() + '-' + idx,
    status: 'backlog',
    title: h.title, page: h.page,
    ice: h.ice, hypothesis: h.hypothesis,
    rationale: h.rationale, implementation: h.implementation,
    metrics: h.metrics, site: currentResults.label, ts: Date.now(),
  });
  saveBacklogData(bl);
  const btn = document.querySelector(`#hyp-${idx} .hyp-card-actions .btn-card-action`);
  if (btn) { const o = btn.textContent; btn.textContent = '✓ Added'; setTimeout(() => { btn.textContent = o; }, 1500); }
  showToast('Added to backlog');
}

function moveBacklogItem(id, s) {
  const bl   = getBacklog();
  const item = bl.find(i => i.id === id);
  if (item) { item.status = s; saveBacklogData(bl); renderBacklog(); }
}

function deleteBacklogItem(id) {
  saveBacklogData(getBacklog().filter(i => i.id !== id));
  renderBacklog();
}

function clearBacklog() {
  if (confirm('Clear all backlog items?')) {
    localStorage.removeItem('cro_backlog');
    renderBacklog();
  }
}

function renderBacklog() {
  const bl    = getBacklog();
  const board = document.getElementById('kanbanBoard');
  if (!board) return;

  board.innerHTML = STATUSES.map(status => {
    const items  = bl.filter(i => i.status === status);
    const others = STATUSES.filter(s => s !== status);

    const cards = items.length
      ? items.map(item => `
        <div class="kanban-card" onclick="openDetailModal('${item.id}')">
          <div class="kanban-card-page">${esc(item.page || '')}</div>
          <div class="kanban-card-title">${esc(item.title)}</div>
          <div class="kanban-card-meta">
            <span class="kanban-card-ice">ICE ${item.ice?.total || '—'}</span>
            <span class="kanban-card-site">${esc(item.site || '')}</span>
          </div>
          <div class="kanban-move-btns" onclick="event.stopPropagation()">
            ${others.map(s => `<button class="btn-move" onclick="moveBacklogItem('${item.id}','${s}')">${STATUS_LABELS[s]}</button>`).join('')}
            <button class="btn-move del" onclick="deleteBacklogItem('${item.id}')">Delete</button>
          </div>
        </div>`).join('')
      : `<div class="kanban-empty">No tests here</div>`;

    return `
      <div class="kanban-col col-${status}">
        <div class="kanban-col-header">
          <span class="kanban-col-title">${STATUS_LABELS[status]}</span>
          <span class="kanban-col-count">${items.length}</span>
        </div>
        <div class="kanban-col-body">${cards}</div>
      </div>`;
  }).join('');
}

function openDetailModal(id) {
  const item = getBacklog().find(i => i.id === id);
  if (!item) return;
  activeDetailHyp = item;
  const impl = Array.isArray(item.implementation) ? item.implementation : [item.implementation || ''];
  document.getElementById('detailModalTitle').textContent = item.title;
  document.getElementById('detailModalBody').innerHTML = `
    <div class="modal-section"><div class="modal-section-label">Hypothesis</div><div class="modal-field">${esc(item.hypothesis)}</div></div>
    <div class="modal-section"><div class="modal-section-label">Rationale</div><div class="modal-field">${esc(item.rationale)}</div></div>
    <div class="modal-section"><div class="modal-section-label">ICE</div><div class="modal-field">Total: ${item.ice?.total} · Impact: ${item.ice?.impact} · Confidence: ${item.ice?.confidence} · Ease: ${item.ice?.ease}</div></div>
    <div class="modal-section"><div class="modal-section-label">Primary Metric</div><div class="modal-field">${esc(item.metrics?.primary || '—')}</div></div>
    <div class="modal-section"><div class="modal-section-label">Implementation</div><div class="modal-field">${impl.map((s, i) => `${i + 1}. ${esc(s)}`).join('\n')}</div></div>`;
  document.getElementById('detailModal').classList.remove('hidden');
}

function copyDetailJira() {
  if (!activeDetailHyp) return;
  navigator.clipboard.writeText(buildJiraBrief(activeDetailHyp)).then(() => showToast('Brief copied'));
}


// ── HISTORY ────────────────────────────────────────────────────────────────

function getHistory()       { try { return JSON.parse(localStorage.getItem('cro_history') || '[]'); } catch { return []; } }
function saveToHistory(item) {
  const h = getHistory();
  h.unshift({ label: item.label, ts: item.ts, parsed: item.parsed, data: item.data, period: item.period });
  localStorage.setItem('cro_history', JSON.stringify(h.slice(0, 20)));
}

function renderHistory() {
  const list = document.getElementById('historyList');
  if (!list) return;
  const h = getHistory();
  if (!h.length) { list.innerHTML = '<div class="no-history">No saved sessions</div>'; return; }
  list.innerHTML = h.map((item, i) => `
    <div class="history-item">
      <span class="history-item-label">${esc(item.label)}</span>
      <span class="history-item-meta">${new Date(item.ts).toLocaleDateString('en-GB', { day:'numeric', month:'short' })}</span>
      <button class="history-item-del" onclick="loadHistory(${i})" title="Load">↗</button>
      <button class="history-item-del" onclick="deleteHistory(${i})" title="Delete">✕</button>
    </div>`).join('');
}

function loadHistory(i) {
  const item = getHistory()[i];
  if (!item) return;
  currentResults = { ...item };
  renderResults(item);
  switchLeftTab('input', document.querySelectorAll('.left-tab')[0]);
}

function deleteHistory(i) {
  const h = getHistory();
  h.splice(i, 1);
  localStorage.setItem('cro_history', JSON.stringify(h));
  renderHistory();
}


// ── MODALS ─────────────────────────────────────────────────────────────────

function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
});


// ── MISC ───────────────────────────────────────────────────────────────────

function clearResults() {
  document.getElementById('resultsArea').innerHTML    = '';
  document.getElementById('resultsArea').style.display = 'none';
  document.getElementById('emptyState').style.display  = 'flex';
  document.getElementById('exportBtn').style.display   = 'none';
  currentResults = null;
}

function showError(msg) {
  clearError();
  const area = document.getElementById('resultsArea');
  const b    = document.createElement('div');
  b.className = 'error-banner';
  b.id        = 'errorBanner';
  b.innerHTML = `<span>⚠</span><span>${esc(msg)}</span>`;
  area.prepend(b);
  area.style.display = 'block';
  document.getElementById('emptyState').style.display = 'none';
}

function clearError() { const b = document.getElementById('errorBanner'); if (b) b.remove(); }

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2200);
}

// HTML escape utility
function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}


// ── PDF EXPORT ─────────────────────────────────────────────────────────────

async function exportPDF() {
  if (!currentResults) return;
  const { jsPDF }  = window.jspdf;
  const doc        = new jsPDF({ unit: 'mm', format: 'a4' });
  const { parsed, label, period } = currentResults;
  const pl = PERIOD_LABELS[period || 'yoy'];
  const W = 210, M = 18, CW = W - M * 2;
  let y = M;

  const addPage = (needed = 20) => { if (y + needed > 280) { doc.addPage(); y = M; } };

  // Header strip
  doc.setFillColor(124, 58, 237);
  doc.rect(0, 0, W, 13, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
  doc.text('CONVERTA · CRO HYPOTHESIS GENERATOR', M, 8.5);
  doc.text(new Date().toLocaleDateString('en-GB', { day:'numeric', month:'long', year:'numeric' }), W - M, 8.5, { align: 'right' });

  y = 22;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(13, 13, 20);
  doc.text(label, M, y); y += 7;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(80, 80, 120);
  doc.text(`${pl.label} comparison · ${parsed.hypotheses.length} hypotheses · Converta by Amit Gill`, M, y); y += 8;

  if (parsed.diagnosis) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(80, 100, 120);
    const dl = doc.splitTextToSize(parsed.diagnosis, CW);
    doc.text(dl, M, y); y += dl.length * 5 + 6;
  }

  parsed.hypotheses.forEach((h, idx) => {
    addPage(36);
    doc.setFillColor(19, 19, 31);
    doc.roundedRect(M, y, CW, 13, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(248, 250, 252);
    doc.text(`${h.rank}. ${h.title}`, M + 4, y + 8.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(167, 139, 250);
    doc.text(`${h.page} · ICE ${h.ice.total}`, W - M - 4, y + 8.5, { align: 'right' });
    y += 17;

    addPage(12);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(100, 80, 180);
    const hl = doc.splitTextToSize(h.hypothesis, CW - 4);
    doc.text(hl, M + 2, y); y += hl.length * 5 + 4;

    addPage(12);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(124, 58, 237);
    doc.text('RATIONALE', M, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(60, 60, 100);
    const rl = doc.splitTextToSize(h.rationale, CW);
    doc.text(rl, M, y); y += rl.length * 5 + 4;

    addPage(10);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(124, 58, 237);
    doc.text(`ICE: I${h.ice.impact} / C${h.ice.confidence} / E${h.ice.ease} = ${h.ice.total}`, M, y); y += 6;

    addPage(10);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(124, 58, 237);
    doc.text('PRIMARY METRIC', M, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(60, 60, 100);
    doc.text(h.metrics?.primary || '', M, y); y += 5;

    addPage(12);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(124, 58, 237);
    doc.text('IMPLEMENTATION', M, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(60, 60, 100);
    const steps = Array.isArray(h.implementation) ? h.implementation : [h.implementation];
    steps.forEach((s, si) => {
      addPage(8);
      const sl = doc.splitTextToSize(`${si + 1}. ${s}`, CW - 4);
      doc.text(sl, M + 2, y); y += sl.length * 5;
    });

    y += 10;
    if (idx < parsed.hypotheses.length - 1) {
      doc.setDrawColor(200, 190, 230);
      doc.line(M, y - 5, W - M, y - 5);
    }
  });

  const total = doc.internal.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(150, 140, 180);
    doc.text(`Converta by Amit Gill · Page ${p} of ${total}`, W / 2, 292, { align: 'center' });
  }

  doc.save(`converta-hypotheses-${Date.now()}.pdf`);
}
