// App Bootstrap: Strictly 2 Views (1. TPO View & 2. Administration View)

const TPO_NAV_SECTIONS = [
  {
    section: 'TPO OVERVIEW',
    items: [
      { id: 'dashboard', label: 'TPO Dashboard', icon: '◫' },
    ],
  },
  {
    section: 'STUDENT MANAGEMENT',
    items: [
      { id: 'students', label: 'All Students', icon: '👥' },
      { id: 'bulk-import', label: 'Bulk Import', icon: '⇪' },
    ],
  },
  {
    section: 'RECRUITMENT',
    items: [
      { id: 'companies', label: 'Companies', icon: '🏢' },
      { id: 'drives', label: 'Placement Drives', icon: '💼' },
      { id: 'applications', label: 'Applications', icon: '📄' },
      { id: 'notifications', label: 'Bulk Mail Alerts', icon: '✉' },
    ],
  },
  {
    section: 'SELECTION PROCESS',
    items: [
      { id: 'interviews', label: 'Interview Tracking', icon: '✓' },
      { id: 'offers', label: 'Offers & Selections', icon: '★' },
    ],
  },
];

const ADMIN_NAV_SECTIONS = [
  {
    section: 'ADMINISTRATION',
    items: [
      { id: 'admin-dashboard', label: 'Admin Dashboard', icon: '◫' },
      { id: 'colleges', label: 'Colleges', icon: '🏫' },
      { id: 'departments', label: 'Departments', icon: '🏛' },
      { id: 'users', label: 'TPO & Admin Users', icon: '🔑' },
    ],
  },
  {
    section: 'OVERSIGHT & REPORTING',
    items: [
      { id: 'analytics', label: 'Placement Analytics', icon: '◔' },
      { id: 'reports', label: 'Placement Reports', icon: '▤' },
      { id: 'settings', label: 'Audit Logs & Settings', icon: '⚙' },
    ],
  },
];

const ADMIN_ONLY_ROUTES = ['admin-dashboard', 'colleges', 'users', 'settings'];

let currentRoute = 'dashboard';
let currentParams = {};

window.navigateTo = function (route, params = {}) {
  const role = window.AppState.user?.role;
  let target = route;

  // Enforce clean view boundaries between TPO View and Administration View
  if (role === 'TPO' && ADMIN_ONLY_ROUTES.includes(target)) {
    target = 'dashboard';
  }
  if (role === 'ADMINISTRATION' && target === 'dashboard') {
    target = 'admin-dashboard';
  }

  currentRoute = target;
  currentParams = params;
  window.location.hash = `#${target}`;
  renderSidebarActive();
  closeMobileSidebar();

  switch (target) {
    case 'admin-dashboard': return renderAdminDashboard();
    case 'colleges': return renderCollegesAdmin();
    case 'dashboard': return renderDashboard();
    case 'analytics': return renderAnalytics();
    case 'students': return renderStudents(params);
    case 'student-detail': return renderStudentDetail(params);
    case 'bulk-import': return renderBulkImport();
    case 'departments': return renderDepartments();
    case 'companies': return renderCompanies();
    case 'drives': return renderDrives(params);
    case 'drive-detail': return renderDriveDetail(params);
    case 'applications': return renderApplications();
    case 'notifications': return renderNotifications(params);
    case 'interviews': return renderInterviews();
    case 'offers': return renderOffers();
    case 'reports': return renderReports();
    case 'users': return renderUsers();
    case 'settings': return renderSettings();
    default: return role === 'ADMINISTRATION' ? renderAdminDashboard() : renderDashboard();
  }
};

function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  const sections = isAdminView() ? ADMIN_NAV_SECTIONS : TPO_NAV_SECTIONS;

  nav.innerHTML = sections
    .map(
      (sec) => `
      <div class="nav-section-label">${escapeHtml(sec.section)}</div>
      ${sec.items
        .map(
          (it) => `
        <button class="nav-item" data-route="${it.id}" onclick="navigateTo('${it.id}')">
          <span class="nav-icon">${it.icon}</span>
          <span class="nav-label">${escapeHtml(it.label)}</span>
        </button>`
        )
        .join('')}
    `
    )
    .join('');

  renderSidebarActive();
}

function renderSidebarActive() {
  const effective =
    currentRoute === 'drive-detail'
      ? 'drives'
      : currentRoute === 'student-detail'
        ? 'students'
        : currentRoute;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === effective);
  });
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('mobile-open');
  document.getElementById('sidebar-overlay').classList.add('hidden');
}

window.showLoginScreen = function () {
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
};

async function initAuthenticatedShell(user) {
  window.AppState.user = user;
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  const initials = `${(user.firstName || 'T')[0]}${(user.lastName || 'P')[0]}`.toUpperCase();
  const viewLabel = user.role === 'ADMINISTRATION' ? 'ADMINISTRATION VIEW' : 'TPO VIEW';

  document.getElementById('sidebar-user-avatar').textContent = initials;
  document.getElementById('sidebar-user-name').textContent = user.fullName || user.email;
  document.getElementById('sidebar-user-role').textContent = viewLabel;
  document.getElementById('topbar-role-badge').textContent = viewLabel;

  const switcherWrap = document.getElementById('college-switcher-wrap');
  const switcher = document.getElementById('college-switcher');

  if (isCentralAdminUser()) {
    try {
      const colRes = await apiFetch('/api/colleges');
      window.AppState.colleges = colRes.results || [];
      switcher.innerHTML = `
        <option value="ALL">All Colleges (Platform View)</option>
        ${window.AppState.colleges.map((c) => `<option value="${c.id}" ${window.AppState.selectedCollegeId === c.id ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`).join('')}
      `;
      switcherWrap.classList.remove('hidden');
      const activeCol = window.AppState.colleges.find((c) => c.id === window.AppState.selectedCollegeId);
      document.getElementById('topbar-college-name').textContent = activeCol ? activeCol.name : 'All Colleges — Administration';
    } catch {
      switcherWrap.classList.add('hidden');
    }
  } else {
    switcherWrap.classList.add('hidden');
    document.getElementById('topbar-college-name').textContent = user.collegeName || 'TPO Workspace';
  }

  renderSidebar();
  const defaultRoute = user.role === 'ADMINISTRATION' ? 'admin-dashboard' : 'dashboard';
  const initialHash = window.location.hash.replace('#', '');
  const safeInitial =
    !initialHash || initialHash === 'drive-detail' || initialHash === 'student-detail'
      ? defaultRoute
      : initialHash;
  navigateTo(safeInitial);
}

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('.demo-chip').forEach((chip) => {
    chip.onclick = () => {
      document.getElementById('login-email').value = chip.dataset.email;
      document.getElementById('login-password').value = chip.dataset.pass;
    };
  });

  document.getElementById('login-form').onsubmit = async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('login-error');
    errBox.classList.add('hidden');
    const btn = document.getElementById('login-submit');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('login-email').value,
          password: document.getElementById('login-password').value,
        }),
      });
      setTokens(res.access, res.refresh, res.user);
      window.location.hash = '';
      await initAuthenticatedShell(res.user);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In to Portal';
    }
  };

  document.getElementById('logout-btn').onclick = async () => {
    try { await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }); } catch {}
    clearSession();
    window.location.hash = '';
    showLoginScreen();
  };

  document.getElementById('sidebar-collapse-btn').onclick = () => {
    document.getElementById('sidebar').classList.toggle('collapsed');
  };
  document.getElementById('mobile-menu-btn').onclick = () => {
    document.getElementById('sidebar').classList.add('mobile-open');
    document.getElementById('sidebar-overlay').classList.remove('hidden');
  };
  document.getElementById('sidebar-overlay').onclick = closeMobileSidebar;

  document.getElementById('college-switcher').onchange = (e) => {
    window.AppState.selectedCollegeId = e.target.value;
    localStorage.setItem('ph_college_id', e.target.value);
    const activeCol = window.AppState.colleges.find((c) => c.id === e.target.value);
    document.getElementById('topbar-college-name').textContent = activeCol ? activeCol.name : 'All Colleges — Administration';
    navigateTo(currentRoute, currentParams);
  };

  const { access } = getTokens();
  if (access) {
    try {
      const me = await apiFetch('/api/auth/me');
      await initAuthenticatedShell(me.user);
    } catch {
      clearSession();
      showLoginScreen();
    }
  } else {
    showLoginScreen();
  }
});
