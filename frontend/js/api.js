window.AppState = {
  user: null,
  colleges: [],
  departments: [],
  selectedCollegeId: localStorage.getItem('ph_college_id') || 'ALL',
  navParams: {},
};

const getTokens = () => ({ access: localStorage.getItem('ph_access') || '', refresh: localStorage.getItem('ph_refresh') || '' });
const setTokens = (access, refresh, user) => {
  if (access) localStorage.setItem('ph_access', access);
  if (refresh) localStorage.setItem('ph_refresh', refresh);
  if (user) { localStorage.setItem('ph_user', JSON.stringify(user)); window.AppState.user = user; }
};
const clearSession = () => { localStorage.removeItem('ph_access'); localStorage.removeItem('ph_refresh'); localStorage.removeItem('ph_user'); window.AppState.user = null; };

const isTpoView = () => window.AppState.user?.role === 'TPO';
const isAdminView = () => window.AppState.user?.role === 'ADMINISTRATION';
const isCentralAdminUser = () => Boolean(isAdminView() && !window.AppState.user?.collegeId);
const isTpoStaff = () => ['TPO', 'ADMINISTRATION'].includes(window.AppState.user?.role);

const val = (id) => document.getElementById(id)?.value ?? '';
const escapeHtml = (v) => (v == null ? '' : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const formatDate = (iso) => (!iso || Number.isNaN(new Date(iso).getTime()) ? '—' : new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }));
const statusBadge = (s) => `<span class="badge badge-${escapeHtml(String(s || 'PENDING').toLowerCase())}">${escapeHtml(String(s || 'PENDING').replace(/_/g, ' '))}</span>`;

// Shared UI Builders (keeps view code small and readable)
const pageHeader = (title, sub, actions = '') => `
  <div class="page-header">
    <div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
    ${actions ? `<div class="header-actions">${actions}</div>` : ''}
  </div>`;

const kpiGrid = (items) => `
  <div class="kpi-grid">${items.map((k) => `
    <div class="kpi-card" ${k.onClick ? `onclick="${k.onClick}"` : ''}>
      <div class="kpi-label">${escapeHtml(k.label)}</div>
      <div class="kpi-value" ${k.color ? `style="color:${k.color};"` : ''}>${escapeHtml(k.value)}</div>
      ${k.hint ? `<div class="kpi-hint">${escapeHtml(k.hint)}</div>` : ''}
    </div>`).join('')}</div>`;

const tableCard = (title, headers, rowsHtml, emptyMsg = 'No records found.', rightHtml = '') => `
  <div class="card">
    ${title ? `<div class="card-header"><h3>${title}</h3>${rightHtml}</div>` : ''}
    <div class="table-wrap"><table>
      <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rowsHtml || `<tr><td colspan="${headers.length}" class="empty-box">${escapeHtml(emptyMsg)}</td></tr>`}</tbody>
    </table></div>
  </div>`;

function showToast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toast-root')?.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function openModal(title, bodyHtml, footerHtml = '') {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-card"><div class="modal-head"><h3>${escapeHtml(title)}</h3><button type="button" class="icon-btn" onclick="closeModal()">✕</button></div><div class="modal-body">${bodyHtml}</div>${footerHtml ? `<div class="modal-foot">${footerHtml}</div>` : ''}</div>`;
  root.classList.remove('hidden');
  root.onclick = (e) => { if (e.target === root) closeModal(); };
}
function closeModal() { const r = document.getElementById('modal-root'); r.classList.add('hidden'); r.innerHTML = ''; }

async function loadPage(loadingMsg, fn) {
  const main = document.getElementById('main-content');
  main.innerHTML = `<div class="loading-box">${escapeHtml(loadingMsg)}</div>`;
  try { await fn(main); } catch (err) { main.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`; }
}

async function apiFetch(url, options = {}) {
  const { access } = getTokens();
  const headers = { ...(options.headers || {}) };
  if (access) headers.Authorization = `Bearer ${access}`;
  if (isCentralAdminUser() && window.AppState.selectedCollegeId) headers['x-college-id'] = window.AppState.selectedCollegeId;
  if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/refresh')) {
    const ok = await tryRefreshToken();
    if (ok) {
      headers.Authorization = `Bearer ${getTokens().access}`;
      return parseResp(await fetch(url, { ...options, headers }));
    }
    clearSession();
    window.showLoginScreen?.();
    throw new Error('Session expired. Please sign in again.');
  }
  return parseResp(res);
}

async function parseResp(res) {
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const body = isJson ? await res.json() : await res.text();
  if (!res.ok) throw new Error(body?.error || body?.detail || body || `Request failed (${res.status})`);
  return body;
}

async function tryRefreshToken() {
  const { refresh } = getTokens();
  if (!refresh) return false;
  try {
    const res = await fetch('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh }) });
    if (!res.ok) return false;
    const d = await res.json();
    setTokens(d.access, d.refresh, d.user);
    return true;
  } catch { return false; }
}

async function downloadFile(url, filename) {
  try {
    const headers = { Authorization: `Bearer ${getTokens().access}` };
    if (isCentralAdminUser() && window.AppState.selectedCollegeId) headers['x-college-id'] = window.AppState.selectedCollegeId;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error('Download failed.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob());
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (err) { showToast(err.message, 'error'); }
}
