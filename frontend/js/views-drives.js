// Companies, Placement Drives, Eligibility Checker & Applications

function renderCompanies() {
  let search = '', industry = '';
  const draw = () => loadPage('Loading companies...', async (main) => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (industry) qs.set('industry', industry);
    const list = (await apiFetch(`/api/companies?${qs}`)).results || [];
    const industries = Array.from(new Set(list.map((c) => c.industry)));

    const rows = list.map((c) => `
      <tr class="clickable-row" onclick="openCompanyDetailModal('${c.id}')">
        <td><button class="link-btn">${escapeHtml(c.name)}</button></td>
        <td>${escapeHtml(c.industry)}</td>
        <td>${escapeHtml(c.hrName || '—')}<div style="font-size:11px;color:var(--muted);">${escapeHtml(c.hrEmail || '')}</div></td>
        <td>${escapeHtml(c.location || '—')}</td>
        <td class="text-right">${c.drivesCount}</td>
        <td class="text-right">${c.applicationsCount}</td>
        <td class="text-right"><span class="badge badge-selected">${c.selectedCount}</span></td>
        <td class="text-right">${c.offersCount}</td>
      </tr>`).join('');

    main.innerHTML = `
      ${pageHeader(`Recruiting Companies (${list.length})`, 'Shared partner directory with college-specific drive stats', `<button class="btn btn-primary" onclick="openAddCompanyModal()">+ Add Company</button>`)}
      <div class="filter-bar">
        <input type="text" id="comp-search" placeholder="Search company, location..." value="${escapeHtml(search)}" />
        <select id="comp-ind"><option value="">All Industries</option>${industries.map((i) => `<option value="${escapeHtml(i)}" ${industry === i ? 'selected' : ''}>${escapeHtml(i)}</option>`).join('')}</select>
        <button class="btn btn-navy btn-sm" id="comp-go">Filter</button>
        <button class="btn btn-outline btn-sm" id="comp-clr">Clear</button>
      </div>
      ${tableCard('', ['Company', 'Industry', 'HR Contact', 'Location', 'Drives', 'Applied', 'Selected', 'Offers'], rows)}`;

    document.getElementById('comp-go').onclick = () => { search = val('comp-search').trim(); industry = val('comp-ind'); draw(); };
    document.getElementById('comp-clr').onclick = () => { search = ''; industry = ''; draw(); };
  });
  draw();
}

window.openAddCompanyModal = () => {
  openModal('Add Recruiting Company',
    `<div class="grid-2">
      <div class="form-group"><label>Name *</label><input type="text" id="nc-name" /></div>
      <div class="form-group"><label>Industry</label><input type="text" id="nc-ind" value="IT & Software" /></div>
      <div class="form-group"><label>Location</label><input type="text" id="nc-loc" /></div>
      <div class="form-group"><label>HR Name</label><input type="text" id="nc-hr" /></div>
      <div class="form-group"><label>HR Email</label><input type="email" id="nc-hremail" /></div>
      <div class="form-group"><label>Website</label><input type="url" id="nc-web" /></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="nc-save">Add Company</button>`);
  document.getElementById('nc-save').onclick = async () => {
    try { await apiFetch('/api/companies', { method: 'POST', body: JSON.stringify({ name: val('nc-name'), industry: val('nc-ind'), location: val('nc-loc'), hrName: val('nc-hr'), hrEmail: val('nc-hremail'), website: val('nc-web') }) }); closeModal(); showToast('Company added.', 'success'); renderCompanies(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};

window.openCompanyDetailModal = async (id) => {
  const c = await apiFetch(`/api/companies/${id}`);
  openModal(`${c.name} — Recruitment Overview`,
    `${kpiGrid([{ label: 'Registered', value: c.stats.totalRegistered }, { label: 'Selected', value: c.stats.selected, color: '#166534' }, { label: 'Rejected', value: c.stats.rejected, color: '#991b1b' }, { label: 'Offers', value: c.stats.offers }])}
     ${c.drives.map((d) => `<div class="row-gap" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);"><span><strong>${escapeHtml(d.driveTitle)}</strong> (${escapeHtml(d.jobRole)})</span><button class="btn btn-outline btn-sm" onclick="closeModal();navigateTo('drive-detail',{driveId:'${d.id}'})">Open Drive</button></div>`).join('') || '<div class="empty-box">No drives conducted yet.</div>'}`);
};

function renderDrives(params = {}) {
  loadPage('Loading placement drives...', async (main) => {
    const drives = (await apiFetch('/api/drives')).results || [];
    const rows = drives.map((d) => `
      <tr>
        <td><button class="link-btn" onclick="navigateTo('drive-detail', { driveId: '${d.id}' })">${escapeHtml(d.companyName)}</button><div style="font-size:11px;color:var(--muted);">${escapeHtml(d.driveTitle)}</div></td>
        <td>${escapeHtml(d.jobRole)}</td>
        <td>${d.graduationYear}</td>
        <td>${d.minCgpa}</td>
        <td>${escapeHtml(d.package)}</td>
        <td class="text-right"><strong>${d.registeredCount}</strong></td>
        <td>${d.roundsCount}</td>
        <td>${statusBadge(d.status)}</td>
        <td><div class="row-gap">
          <button class="btn btn-navy btn-sm" onclick="navigateTo('drive-detail', { driveId: '${d.id}' })">Rounds</button>
          <button class="btn btn-outline btn-sm" onclick="openEligibilityModal('${d.id}')">Eligibility</button>
          <button class="btn btn-outline btn-sm" onclick="navigateTo('notifications', { driveId: '${d.id}' })">Notify</button>
        </div></td>
      </tr>`).join('');
    main.innerHTML = `${pageHeader(`Placement Drives (${drives.length})`, 'Manage drives, eligibility checks, custom rounds, and student notifications', `<button class="btn btn-primary" onclick="openCreateDriveModal()">+ Create Drive</button>`)}${tableCard('', ['Company & Drive', 'Role', 'Batch', 'Min CGPA', 'Package', 'Registered', 'Rounds', 'Status', 'Actions'], rows)}`;
    if (params.openNew) openCreateDriveModal();
  });
}

window.openCreateDriveModal = async () => {
  const [compRes, deptRes] = await Promise.all([apiFetch('/api/companies'), apiFetch('/api/colleges/departments')]);
  openModal('Create Placement Drive',
    `<div class="grid-2">
      <div class="form-group"><label>Company *</label><select id="ndv-comp">${compRes.results.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Drive Title *</label><input type="text" id="ndv-title" placeholder="Campus Hiring 2026" /></div>
      <div class="form-group"><label>Job Role *</label><input type="text" id="ndv-role" placeholder="Software Engineer" /></div>
      <div class="form-group"><label>Package</label><input type="text" id="ndv-pkg" value="7.5 LPA" /></div>
      <div class="form-group"><label>Passing Year</label><input type="number" id="ndv-year" value="2026" /></div>
      <div class="form-group"><label>Min CGPA</label><input type="number" step="0.1" id="ndv-cgpa" value="6.5" /></div>
      <div class="form-group" style="grid-column:span 2;"><label>Eligible Departments</label><div class="row-gap">${deptRes.results.map((d) => `<label><input type="checkbox" class="ndv-dept" value="${d.id}" checked /> ${escapeHtml(d.code)}</label>`).join('')}</div></div>
      <div class="form-group" style="grid-column:span 2;"><label>Rounds (comma-separated)</label><input type="text" id="ndv-rounds" value="Aptitude Test, Coding Assessment, Technical Interview, HR Interview" /></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="ndv-save">Create Drive</button>`);
  document.getElementById('ndv-save').onclick = async () => {
    const departmentIds = Array.from(document.querySelectorAll('.ndv-dept:checked')).map((c) => c.value);
    const rounds = val('ndv-rounds').split(',').map((s) => s.trim()).filter(Boolean).map((roundName, i) => ({ roundNumber: i + 1, roundName }));
    try {
      await apiFetch('/api/drives', { method: 'POST', body: JSON.stringify({ companyId: val('ndv-comp'), driveTitle: val('ndv-title'), jobRole: val('ndv-role'), package: val('ndv-pkg'), graduationYear: val('ndv-year'), minCgpa: val('ndv-cgpa'), departmentIds, rounds }) });
      closeModal(); showToast('Drive created.', 'success'); renderDrives();
    } catch (err) { showToast(err.message, 'error'); }
  };
};

window.openEligibilityModal = async (driveId) => {
  const data = await apiFetch(`/api/drives/${driveId}/eligibility`, { method: 'POST', body: '{}' });
  openModal(`Eligibility Checker — ${data.companyName}`,
    `<div class="alert alert-info">Batch <strong>${data.criteria.graduationYear}</strong> • Min CGPA <strong>${data.criteria.minCgpa}</strong> • Eligible: <strong>${data.eligibleCount}</strong> • Not Eligible: <strong>${data.ineligibleCount}</strong></div>
     <div class="row-gap" style="justify-content:space-between;margin:10px 0;"><strong>Eligible Students</strong><button class="btn btn-primary btn-sm" id="elig-reg">Register Selected</button></div>
     <div class="table-wrap" style="max-height:220px;"><table>
       <thead><tr><th><input type="checkbox" id="elig-all" /></th><th>Student</th><th>Dept</th><th>CGPA</th><th>Status</th></tr></thead>
       <tbody>${data.eligible.map((s) => `<tr><td>${s.alreadyRegistered ? '✓' : `<input type="checkbox" class="elig-chk" value="${s.id}" />`}</td><td>${escapeHtml(s.fullName)} (${escapeHtml(s.studentId)})</td><td>${escapeHtml(s.departmentCode)}</td><td>${s.cgpa.toFixed(2)}</td><td>${s.alreadyRegistered ? '<span class="badge badge-info">Registered</span>' : '<span class="badge badge-selected">Eligible</span>'}</td></tr>`).join('')}</tbody>
     </table></div>`);
  document.getElementById('elig-all').onchange = (e) => document.querySelectorAll('.elig-chk').forEach((c) => { c.checked = e.target.checked; });
  document.getElementById('elig-reg').onclick = async () => {
    const studentIds = Array.from(document.querySelectorAll('.elig-chk:checked')).map((c) => c.value);
    if (!studentIds.length) return showToast('Select unregistered eligible students.', 'error');
    try { const r = await apiFetch('/api/applications', { method: 'POST', body: JSON.stringify({ driveId, studentIds }) }); showToast(r.message, 'success'); closeModal(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};

function renderApplications() {
  let search = '', status = '';
  const draw = () => loadPage('Loading applications...', async (main) => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (status) qs.set('overall_status', status);
    const res = await apiFetch(`/api/applications?${qs}`);

    const rows = (res.results || []).slice(0, 100).map((a) => `
      <tr>
        <td><button class="link-btn" onclick="navigateTo('student-detail', { studentId: '${a.studentId}' })">${escapeHtml(a.studentName)}</button><div style="font-size:11px;color:var(--muted);">${escapeHtml(a.studentCode)}</div></td>
        <td>${escapeHtml(a.departmentCode)} • ${a.graduationYear}</td>
        <td><button class="link-btn" onclick="navigateTo('drive-detail', { driveId: '${a.driveId}' })">${escapeHtml(a.companyName)}</button><div style="font-size:11px;color:var(--muted);">${escapeHtml(a.jobRole)}</div></td>
        <td>${escapeHtml(a.currentRoundName)}</td>
        <td>${statusBadge(a.latestResultStatus)}</td>
        <td>${statusBadge(a.overallStatus)}</td>
      </tr>`).join('');

    main.innerHTML = `
      ${pageHeader(`Student Applications (${res.total})`, 'TPO-mapped applications with active round and status', `<button class="btn btn-primary" onclick="openMapApplicationModal()">+ Map Student to Drive</button>`)}
      <div class="filter-bar">
        <input type="text" id="app-search" placeholder="Search student or company..." value="${escapeHtml(search)}" />
        <select id="app-status"><option value="">All Statuses</option>${['REGISTERED', 'IN_PROGRESS', 'SELECTED', 'REJECTED', 'OFFER_RECEIVED', 'OFFER_ACCEPTED'].map((st) => `<option value="${st}" ${status === st ? 'selected' : ''}>${st}</option>`).join('')}</select>
        <button class="btn btn-navy btn-sm" id="app-go">Filter</button>
        <button class="btn btn-outline btn-sm" id="app-clr">Clear</button>
      </div>
      ${tableCard('', ['Student', 'Dept / Year', 'Company & Role', 'Current Round', 'Latest Result', 'Overall Status'], rows)}`;

    document.getElementById('app-go').onclick = () => { search = val('app-search').trim(); status = val('app-status'); draw(); };
    document.getElementById('app-clr').onclick = () => { search = ''; status = ''; draw(); };
  });
  draw();
}

window.openMapApplicationModal = async () => {
  const [driveRes, stuRes] = await Promise.all([apiFetch('/api/drives'), apiFetch('/api/students?limit=150')]);
  openModal('Register Student for Drive',
    `<div class="stack-md">
      <div class="form-group"><label>Drive *</label><select id="map-drive">${driveRes.results.map((d) => `<option value="${d.id}">${escapeHtml(d.companyName)} — ${escapeHtml(d.driveTitle)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Student *</label><select id="map-stu">${stuRes.results.map((s) => `<option value="${s.id}">${escapeHtml(s.fullName)} (${escapeHtml(s.studentId)})</option>`).join('')}</select></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="map-save">Register</button>`);
  document.getElementById('map-save').onclick = async () => {
    try { const r = await apiFetch('/api/applications', { method: 'POST', body: JSON.stringify({ driveId: val('map-drive'), studentId: val('map-stu') }) }); closeModal(); showToast(r.message, 'success'); renderApplications(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};
