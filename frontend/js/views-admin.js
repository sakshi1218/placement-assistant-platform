// Administration View Pages: Command Center, Colleges, TPO & Admin Users, Analytics, Reports, Audit Logs

function renderAdminDashboard() {
  loadPage('Loading Administration Command Center...', async (main) => {
    const data = await apiFetch('/api/analytics/admin-dashboard');
    const s = data.summary;
    const colRows = data.collegeBreakdown.map((c) => `
      <tr class="clickable-row" onclick="navigateTo('departments')">
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td><span class="badge badge-navy">${escapeHtml(c.code)}</span></td>
        <td>${escapeHtml(c.city || '—')}</td>
        <td class="text-right">${c.departmentsCount}</td>
        <td class="text-right">${c.tpoCount}</td>
        <td class="text-right">${c.studentsCount}</td>
        <td class="text-right"><span class="badge badge-placed">${c.placedCount}</span></td>
        <td class="text-right"><strong>${c.placementRate}%</strong></td>
        <td class="text-right">${c.drivesCount}</td>
        <td class="text-right">${c.offersCount}</td>
      </tr>`).join('');

    main.innerHTML = `
      ${pageHeader('Administration Command Center', 'Institution governance, TPO oversight, package benchmarks, and compliance logs',
        `<button class="btn btn-outline" onclick="navigateTo('reports')">Export Reports</button>
         <button class="btn btn-primary" onclick="navigateTo('users')">Manage TPO &amp; Admin Users</button>`)}
      ${kpiGrid([
        { label: 'Registered Colleges', value: s.totalColleges, hint: `${s.totalDepartments} departments`, onClick: "navigateTo('colleges')" },
        { label: 'Active TPOs', value: s.totalTpoUsers, hint: `${s.totalAdminUsers} admin account(s)`, onClick: "navigateTo('users')" },
        { label: 'Students Placed', value: `${s.placedStudents} / ${s.totalStudents}`, color: '#166534', hint: `${s.totalDrives} drives`, onClick: "navigateTo('analytics')" },
        { label: 'Offers & Avg CTC', value: `${s.totalOffers} offers`, color: '#1d4ed8', hint: `Avg ${s.avgCtc} LPA • High ${s.highestCtc} LPA`, onClick: "navigateTo('reports')" },
      ])}
      ${tableCard('College-Wise Placement Governance', ['College', 'Code', 'City', 'Depts', 'TPOs', 'Students', 'Placed', 'Rate', 'Drives', 'Offers'], colRows, 'No colleges found.', '<button class="btn btn-outline btn-sm" onclick="navigateTo(\'colleges\')">Manage Colleges</button>')}
      <div class="grid-2">
        ${tableCard('Recent Governance Audit Trail', ['Action', 'College', 'Actor', 'Date'], data.recentAuditLogs.map((l) => `<tr><td><strong>${escapeHtml(l.action)}</strong><div style="font-size:11px;color:var(--muted);">${escapeHtml(l.details)}</div></td><td>${escapeHtml(l.collegeCode)}</td><td>${escapeHtml(l.actor)}</td><td>${formatDate(l.createdAt)}</td></tr>`).join(''))}
        ${tableCard('TPO Bulk Mail Oversight', ['Subject', 'College', 'Sent', 'Date'], data.recentCampaigns.map((c) => `<tr><td><strong>${escapeHtml(c.subject)}</strong></td><td>${escapeHtml(c.collegeCode)}</td><td>${c.recipientCount}</td><td>${formatDate(c.createdAt)}</td></tr>`).join(''))}
      </div>`;
  });
}

function renderCollegesAdmin() {
  loadPage('Loading colleges...', async (main) => {
    const colleges = (await apiFetch('/api/colleges')).results || [];
    const rows = colleges.map((c) => `<tr><td><strong>${escapeHtml(c.name)}</strong></td><td><span class="badge badge-navy">${escapeHtml(c.code)}</span></td><td>${escapeHtml(c.city || '—')}</td><td>${escapeHtml(c.email || '—')}</td><td class="text-right">${c._count.departments}</td><td class="text-right">${c._count.students}</td><td class="text-right">${c._count.drives}</td></tr>`).join('');
    main.innerHTML = `${pageHeader(`Colleges (${colleges.length})`, 'Manage registered campuses and tenant boundaries', isCentralAdminUser() ? `<button class="btn btn-primary" onclick="openCreateCollegeModal()">+ Register College</button>` : '')}${tableCard('', ['College', 'Code', 'City', 'Email', 'Depts', 'Students', 'Drives'], rows)}`;
  });
}

window.openCreateCollegeModal = () => {
  openModal('Register New College',
    `<div class="grid-2">
      <div class="form-group"><label>College Name *</label><input type="text" id="ncol-name" /></div>
      <div class="form-group"><label>Code *</label><input type="text" id="ncol-code" /></div>
      <div class="form-group"><label>City</label><input type="text" id="ncol-city" /></div>
      <div class="form-group"><label>Placement Email</label><input type="email" id="ncol-email" /></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="ncol-save">Save</button>`);
  document.getElementById('ncol-save').onclick = async () => {
    try { await apiFetch('/api/colleges', { method: 'POST', body: JSON.stringify({ name: val('ncol-name'), code: val('ncol-code'), city: val('ncol-city'), email: val('ncol-email') }) }); closeModal(); showToast('College registered.', 'success'); renderCollegesAdmin(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};

function renderUsers() {
  loadPage('Loading user accounts...', async (main) => {
    const users = (await apiFetch('/api/colleges/users')).results || [];
    const rows = users.map((u) => `
      <tr>
        <td><strong>${escapeHtml(u.fullName)}</strong></td><td>${escapeHtml(u.email)}</td>
        <td><span class="badge ${u.role === 'ADMINISTRATION' ? 'badge-navy' : 'badge-info'}">${escapeHtml(u.role)}</span></td>
        <td>${escapeHtml(u.collegeName)}</td>
        <td>${u.isActive ? '<span class="badge badge-selected">Active</span>' : '<span class="badge badge-rejected">Inactive</span>'}</td>
        <td><button class="btn btn-outline btn-sm" onclick="toggleUserActive('${u.id}', ${!u.isActive})">${u.isActive ? 'Disable' : 'Enable'}</button></td>
      </tr>`).join('');
    main.innerHTML = `${pageHeader(`TPO & Administration Users (${users.length})`, 'Strictly 2 roles: TPO and ADMINISTRATION', `<button class="btn btn-primary" onclick="openCreateUserModal()">+ Add Account</button>`)}${tableCard('', ['Name', 'Email', 'View / Role', 'College', 'Status', 'Action'], rows)}`;
  });
}

window.toggleUserActive = async (id, isActive) => {
  try { await apiFetch(`/api/colleges/users/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }); showToast('Updated.', 'success'); renderUsers(); }
  catch (err) { showToast(err.message, 'error'); }
};

window.openCreateUserModal = async () => {
  const colleges = (await apiFetch('/api/colleges')).results || [];
  openModal('Add TPO / Administration Account',
    `<div class="grid-2">
      <div class="form-group"><label>First Name *</label><input type="text" id="nu-fn" /></div>
      <div class="form-group"><label>Last Name</label><input type="text" id="nu-ln" /></div>
      <div class="form-group"><label>Email *</label><input type="email" id="nu-email" /></div>
      <div class="form-group"><label>Password *</label><input type="password" id="nu-pass" value="Tpo@123" /></div>
      <div class="form-group"><label>Role *</label><select id="nu-role"><option value="TPO">TPO</option><option value="ADMINISTRATION">ADMINISTRATION</option></select></div>
      <div class="form-group"><label>College</label><select id="nu-college">${isCentralAdminUser() ? '<option value="ALL">All Colleges (Central)</option>' : ''}${colleges.map((c) => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`).join('')}</select></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="nu-save">Create Account</button>`);
  document.getElementById('nu-save').onclick = async () => {
    try { await apiFetch('/api/colleges/users', { method: 'POST', body: JSON.stringify({ firstName: val('nu-fn'), lastName: val('nu-ln'), email: val('nu-email'), password: val('nu-pass'), role: val('nu-role'), collegeId: val('nu-college') }) }); closeModal(); showToast('Account created.', 'success'); renderUsers(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};

function renderAnalytics() {
  loadPage('Loading analytics...', async (main) => {
    const d = await apiFetch('/api/analytics/charts');
    const maxPkg = Math.max(1, ...d.packageDistribution.map((p) => p.count));
    const maxCo = Math.max(1, ...d.companySelections.map((c) => c.registered));
    const bar = (lbl, right, pct, bg = 'var(--accent)') => `<div class="bar-row"><div class="bar-label"><span>${escapeHtml(lbl)}</span><span>${escapeHtml(right)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${bg};"></div></div></div>`;

    main.innerHTML = `
      ${pageHeader('Placement Analytics', 'Database-driven department placement rates, package distribution & conversions', `<button class="btn btn-outline" onclick="navigateTo('reports')">Export Reports</button>`)}
      <div class="grid-2">
        <div class="card"><div class="card-header"><h3>Department Placement Rate</h3></div><div class="card-body">${d.departmentPlacement.map((x) => bar(`${x.department} (${x.code})`, `${x.placed}/${x.total} (${x.percentage}%)`, x.percentage)).join('')}</div></div>
        <div class="card"><div class="card-header"><h3>Salary Package Distribution</h3></div><div class="card-body">${d.packageDistribution.map((p) => bar(p.range, `${p.count} offers`, Math.round((p.count / maxPkg) * 100), 'var(--navy)')).join('')}</div></div>
        <div class="card"><div class="card-header"><h3>Company Selections</h3></div><div class="card-body">${d.companySelections.map((c) => bar(c.company, `${c.selected}/${c.registered}`, Math.round((c.registered / maxCo) * 100))).join('')}</div></div>
        ${tableCard('Round Conversion Summary', ['Stage', 'Total', 'Selected', 'Rejected', 'Pending'], d.roundConversion.map((r) => `<tr><td><strong>${escapeHtml(r.roundType)}</strong></td><td class="text-right">${r.total}</td><td class="text-right">${r.selected}</td><td class="text-right">${r.rejected}</td><td class="text-right">${r.pending}</td></tr>`).join(''))}
      </div>`;
  });
}

function renderReports() {
  let type = 'student_master';
  const draw = () => loadPage('Generating report...', async (main) => {
    const data = await apiFetch(`/api/analytics/reports?type=${type}`);
    const rows = data.rows || [], cols = rows.length ? Object.keys(rows[0]) : [];
    main.innerHTML = `
      ${pageHeader(`Placement Reports (${data.count})`, 'Export live database reports to Excel, CSV, or PDF',
        `<button class="btn btn-outline no-print" onclick="downloadFile('/api/analytics/reports?type=${type}&format=xlsx', '${type}.xlsx')">Excel</button>
         <button class="btn btn-outline no-print" onclick="downloadFile('/api/analytics/reports?type=${type}&format=csv', '${type}.csv')">CSV</button>
         <button class="btn btn-navy no-print" onclick="window.print()">Print PDF</button>`)}
      <div class="filter-bar no-print"><select id="rep-type">
        <option value="student_master" ${type === 'student_master' ? 'selected' : ''}>Student Master</option>
        <option value="placed" ${type === 'placed' ? 'selected' : ''}>Placed Students</option>
        <option value="unplaced" ${type === 'unplaced' ? 'selected' : ''}>Unplaced Students</option>
        <option value="company_wise" ${type === 'company_wise' ? 'selected' : ''}>Company-Wise Recruitment</option>
        <option value="round_wise" ${type === 'round_wise' ? 'selected' : ''}>Round-Wise Results</option>
        <option value="salary_package" ${type === 'salary_package' ? 'selected' : ''}>Salary Packages</option>
        <option value="multiple_offers" ${type === 'multiple_offers' ? 'selected' : ''}>Multiple Offer Holders</option>
      </select></div>
      ${tableCard('', cols.map(escapeHtml), rows.map((r) => `<tr>${cols.map((c) => `<td>${escapeHtml(r[c])}</td>`).join('')}</tr>`).join(''))}`;
    document.getElementById('rep-type').onchange = (e) => { type = e.target.value; draw(); };
  });
  draw();
}

function renderSettings() {
  loadPage('Loading audit logs & settings...', async (main) => {
    const [logsRes, emailStatus] = await Promise.all([apiFetch('/api/colleges/audit-logs'), apiFetch('/api/email-notifications/delivery_status')]);
    const rows = logsRes.results.map((l) => `<tr><td><strong>${escapeHtml(l.action)}</strong></td><td>${escapeHtml(l.actorName)}</td><td><span class="badge badge-slate">${escapeHtml(l.actorRole)}</span></td><td>${escapeHtml(l.collegeName)}</td><td>${escapeHtml(l.details)}</td><td>${formatDate(l.createdAt)}</td></tr>`).join('');
    main.innerHTML = `
      ${pageHeader('Audit Logs & Settings', 'Email configuration and full governance audit trail')}
      <div class="card"><div class="card-header"><h3>Bulk Email Configuration</h3></div><div class="card-body"><strong>Mode:</strong> ${escapeHtml(emailStatus.deliveryMode)} • <strong>From:</strong> ${escapeHtml(emailStatus.fromEmail)}</div></div>
      ${tableCard(`Audit Trail (${logsRes.results.length})`, ['Action', 'Actor', 'Role', 'College', 'Details', 'Date'], rows)}`;
  });
}
