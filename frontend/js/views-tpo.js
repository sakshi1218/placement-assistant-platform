// TPO Core Views: Department & Year Dashboard, Clickable Drive Rounds, Student History

const dashFilters = { department_id: '', graduation_year: '', company_id: '', search: '' };

function renderDashboard() {
  loadPage('Loading TPO dashboard...', async (main) => {
    const qs = new URLSearchParams();
    Object.entries(dashFilters).forEach(([k, v]) => v && qs.set(k, v));

    const [data, deptsRes, compRes] = await Promise.all([
      apiFetch(`/api/analytics/dashboard?${qs}`),
      apiFetch('/api/colleges/departments'),
      apiFetch('/api/companies'),
    ]);
    window.AppState.departments = deptsRes.results || [];
    const companies = compRes.results || [];
    const s = data.summary;

    const kpis = kpiGrid([
      { label: 'Total Departments', value: s.totalDepartments, hint: 'Academic departments' },
      { label: 'Total Students', value: s.totalStudents, hint: `${s.eligibleStudents} eligible`, onClick: "navigateTo('students')" },
      { label: 'Placed Students', value: s.placedStudents, color: '#166534', hint: 'View placed list', onClick: "navigateTo('students', { student_status: 'PLACED' })" },
      { label: 'Unplaced Students', value: s.unplacedStudents, color: '#b45309', hint: 'View unplaced', onClick: "navigateTo('students', { student_status: 'ACTIVE' })" },
      { label: 'In Recruitment Rounds', value: s.inProcessStudents, color: '#1d4ed8', hint: 'Interviewing now', onClick: "navigateTo('students', { in_process: 'true' })" },
      { label: 'Active Drives', value: s.activeDrives, hint: `${s.totalOffers} offers recorded`, onClick: "navigateTo('drives')" },
    ]);

    const deptRows = data.departmentYearRows.map((r) => `
      <tr class="clickable-row" onclick="navigateTo('students', { department_id: '${r.departmentId}', graduation_year: '${r.academicYear}' })">
        <td><strong>${escapeHtml(r.departmentName)}</strong> <span class="badge badge-slate">${escapeHtml(r.departmentCode)}</span></td>
        <td>Batch ${r.academicYear}</td>
        <td class="text-right"><strong>${r.totalStudents}</strong></td>
        <td class="text-right"><span class="badge badge-placed">${r.placed}</span></td>
        <td class="text-right"><span class="badge badge-pending">${r.unplaced}</span></td>
        <td class="text-right"><span class="badge badge-in_progress">${r.inProcess}</span></td>
      </tr>`).join('');

    const driveRows = data.companyDrives.map((d) => `
      <tr class="clickable-row" onclick="navigateTo('drive-detail', { driveId: '${d.driveId}' })">
        <td><button class="link-btn">${escapeHtml(d.companyName)}</button><div style="font-size:11px;color:var(--muted);">${escapeHtml(d.driveTitle)}</div></td>
        <td>${escapeHtml(d.jobRole)}</td>
        <td>${d.graduationYear}</td>
        <td><span class="badge badge-slate">${escapeHtml(d.departments)}</span></td>
        <td>${escapeHtml(d.package)}</td>
        <td class="text-right"><strong>${d.registeredStudents}</strong></td>
        <td class="text-right"><span class="badge badge-selected">${d.selectedCount}</span></td>
        <td class="text-right">${d.roundsCount}</td>
        <td>${statusBadge(d.status)}</td>
      </tr>`).join('');

    main.innerHTML = `
      ${pageHeader('TPO Placement Dashboard', 'Department-wise student counts, academic year tracking, and clickable company rounds',
        `<button class="btn btn-outline" onclick="navigateTo('notifications')">Bulk Mail Alerts</button>
         <button class="btn btn-primary" onclick="navigateTo('drives', { openNew: true })">+ New Placement Drive</button>`)}

      <div class="filter-bar">
        <input type="text" id="dash-search" placeholder="Search company, student, PRN..." value="${escapeHtml(dashFilters.search)}" />
        <select id="dash-dept"><option value="">All Departments</option>${window.AppState.departments.map((d) => `<option value="${d.id}" ${dashFilters.department_id === d.id ? 'selected' : ''}>${escapeHtml(d.name)} (${escapeHtml(d.code)})</option>`).join('')}</select>
        <select id="dash-year"><option value="">All Years</option>${[2025, 2026, 2027, 2028].map((y) => `<option value="${y}" ${String(dashFilters.graduation_year) === String(y) ? 'selected' : ''}>Batch ${y}</option>`).join('')}</select>
        <select id="dash-comp"><option value="">All Companies</option>${companies.map((c) => `<option value="${c.id}" ${dashFilters.company_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select>
        <button class="btn btn-navy btn-sm" id="dash-apply">Apply</button>
        <button class="btn btn-outline btn-sm" id="dash-clear">Clear</button>
      </div>

      ${kpis}
      ${tableCard('Department & Academic Year Student Overview', ['Department', 'Academic Year', 'Total', 'Placed', 'Unplaced', 'In Process'], deptRows, 'No department data matching filters.', '<span class="badge badge-slate">Click row to view students</span>')}
      ${tableCard('Company-Wise Placement Tracking', ['Company & Drive', 'Job Role', 'Year', 'Departments', 'Package', 'Registered', 'Selected', 'Rounds', 'Status'], driveRows, 'No drives found.', '<button class="btn btn-outline btn-sm" onclick="navigateTo(\'interviews\')">Round Tracker</button>')}
    `;

    document.getElementById('dash-apply').onclick = () => {
      dashFilters.search = val('dash-search').trim();
      dashFilters.department_id = val('dash-dept');
      dashFilters.graduation_year = val('dash-year');
      dashFilters.company_id = val('dash-comp');
      renderDashboard();
    };
    document.getElementById('dash-clear').onclick = () => {
      Object.keys(dashFilters).forEach((k) => { dashFilters[k] = ''; });
      renderDashboard();
    };
  });
}

function renderDriveDetail(params = {}) {
  if (!params.driveId) return navigateTo('drives');
  loadPage('Loading recruitment rounds...', async (main) => {
    const drive = await apiFetch(`/api/drives/${params.driveId}`);
    const rounds = drive.rounds || [];
    let activeRoundId = params.roundId || rounds[0]?.id || null;
    let statusFilter = '', search = '';

    const draw = () => {
      const round = rounds.find((r) => r.id === activeRoundId) || rounds[0];
      const rows = (round?.results || []).filter((r) =>
        (!statusFilter || r.resultStatus === statusFilter) &&
        (!search || `${r.studentName} ${r.studentCode} ${r.prnNumber}`.toLowerCase().includes(search.toLowerCase()))
      );

      main.innerHTML = `
        <div class="breadcrumb">
          <button class="link-btn" onclick="navigateTo('dashboard')">Dashboard</button> /
          <button class="link-btn" onclick="navigateTo('drives')">Placement Drives</button> /
          <span>${escapeHtml(drive.companyName)} — ${escapeHtml(drive.driveTitle)}</span>
        </div>
        ${pageHeader(`${escapeHtml(drive.companyName)} — ${escapeHtml(drive.driveTitle)}`,
          `${escapeHtml(drive.jobRole)} • ${escapeHtml(drive.package)} • Batch ${drive.graduationYear} • Min CGPA ${drive.minCgpa}`,
          `<button class="btn btn-outline" onclick="openEligibilityModal('${drive.id}')">Check Eligibility</button>
           ${isTpoView() ? `<button class="btn btn-outline" onclick="navigateTo('notifications', { driveId: '${drive.id}' })">Notify Eligible</button>` : ''}
           ${isTpoStaff() ? `<button class="btn btn-primary" onclick="openAddRoundModal('${drive.id}')">+ Add Round</button>` : ''}`)}

        <div class="card">
          <div class="card-header"><h3>Recruitment Rounds (${rounds.length}) — Click Any Round</h3>${statusBadge(drive.status)}</div>
          <div class="card-body">
            <div class="rounds-grid">
              ${rounds.map((r) => `
                <div class="round-card ${round && r.id === round.id ? 'active' : ''}" onclick="selectDriveRound('${r.id}')">
                  <div class="row-gap" style="justify-content:space-between;"><span class="badge badge-info">Round ${r.roundNumber}</span><small style="color:var(--muted);">${escapeHtml(r.roundType)}</small></div>
                  <div style="font-weight:700;margin-top:6px;">${escapeHtml(r.roundName)}</div>
                  <div class="round-pills">
                    <span class="badge badge-slate">Total: ${r.total}</span>
                    <span class="badge badge-selected">Sel: ${r.selected}</span>
                    <span class="badge badge-rejected">Rej: ${r.rejected}</span>
                    <span class="badge badge-pending">Pen: ${r.pending}</span>
                    ${r.absent ? `<span class="badge badge-absent">Abs: ${r.absent}</span>` : ''}
                  </div>
                </div>`).join('')}
            </div>

            ${round ? `
              <div class="filter-bar">
                <input type="text" id="rd-search" placeholder="Search student or PRN..." value="${escapeHtml(search)}" />
                <select id="rd-status"><option value="">All Results</option>${['SELECTED', 'REJECTED', 'PENDING', 'ABSENT', 'ON_HOLD'].map((st) => `<option value="${st}" ${statusFilter === st ? 'selected' : ''}>${st}</option>`).join('')}</select>
                ${isTpoStaff() ? `<button class="btn btn-success btn-sm" onclick="bulkRoundAction('SELECTED')">Bulk Select &amp; Advance</button><button class="btn btn-danger btn-sm" onclick="bulkRoundAction('REJECTED')">Bulk Reject</button>` : ''}
              </div>
              <div class="table-wrap"><table>
                <thead><tr><th><input type="checkbox" id="rd-all" /></th><th>Student</th><th>ID / PRN</th><th>Dept</th><th>CGPA</th><th>Marks</th><th>Result</th><th>Remarks</th><th>Update</th></tr></thead>
                <tbody>${rows.length ? rows.map((row) => `
                  <tr>
                    <td><input type="checkbox" class="rd-chk" value="${row.applicationId}" /></td>
                    <td><button class="link-btn" onclick="navigateTo('student-detail', { studentId: '${row.studentId}' })">${escapeHtml(row.studentName)}</button></td>
                    <td>${escapeHtml(row.studentCode)}</td>
                    <td><span class="badge badge-slate">${escapeHtml(row.departmentCode)}</span></td>
                    <td>${row.cgpa.toFixed(2)}</td>
                    <td>${row.marksObtained ?? '—'}</td>
                    <td>${statusBadge(row.resultStatus)}</td>
                    <td>${escapeHtml(row.remarks || '—')}</td>
                    <td><select class="select-compact" onchange="singleRoundUpdate('${round.id}', '${row.applicationId}', this.value)">${['PENDING', 'SELECTED', 'REJECTED', 'ABSENT', 'ON_HOLD'].map((st) => `<option value="${st}" ${row.resultStatus === st ? 'selected' : ''}>${st}</option>`).join('')}</select></td>
                  </tr>`).join('') : '<tr><td colspan="9" class="empty-box">No candidates matching filters.</td></tr>'}
                </tbody>
              </table></div>` : ''}
          </div>
        </div>`;

      document.getElementById('rd-search')?.addEventListener('input', (e) => { search = e.target.value; draw(); document.getElementById('rd-search').focus(); });
      document.getElementById('rd-status')?.addEventListener('change', (e) => { statusFilter = e.target.value; draw(); });
      document.getElementById('rd-all')?.addEventListener('change', (e) => document.querySelectorAll('.rd-chk').forEach((c) => { c.checked = e.target.checked; }));
    };

    window.selectDriveRound = (id) => { activeRoundId = id; draw(); };
    window.singleRoundUpdate = async (roundId, applicationId, resultStatus) => {
      try {
        const res = await apiFetch('/api/applications/round-results/update', { method: 'POST', body: JSON.stringify({ roundId, advanceNextRound: true, updates: [{ applicationId, resultStatus }] }) });
        showToast(res.message, 'success');
        renderDriveDetail({ driveId: drive.id, roundId });
      } catch (err) { showToast(err.message, 'error'); }
    };
    window.bulkRoundAction = async (resultStatus) => {
      const ids = Array.from(document.querySelectorAll('.rd-chk:checked')).map((c) => c.value);
      if (!ids.length) return showToast('Select candidates first.', 'error');
      const round = rounds.find((r) => r.id === activeRoundId);
      try {
        const res = await apiFetch('/api/applications/round-results/update', { method: 'POST', body: JSON.stringify({ roundId: round.id, advanceNextRound: true, updates: ids.map((applicationId) => ({ applicationId, resultStatus })) }) });
        showToast(res.message, 'success');
        renderDriveDetail({ driveId: drive.id, roundId: round.id });
      } catch (err) { showToast(err.message, 'error'); }
    };
    draw();
  });
}

window.openAddRoundModal = (driveId) => {
  openModal('Add Custom Interview Round',
    `<div class="stack-md">
      <div class="form-group"><label>Round Name</label><input type="text" id="nr-name" placeholder="Technical Interview 2" /></div>
      <div class="grid-3">
        <div class="form-group"><label>Type</label><select id="nr-type"><option>APTITUDE</option><option>CODING</option><option selected>TECHNICAL</option><option>HR</option><option>FINAL</option></select></div>
        <div class="form-group"><label>Max Marks</label><input type="number" id="nr-max" value="100" /></div>
        <div class="form-group"><label>Passing Marks</label><input type="number" id="nr-pass" value="60" /></div>
      </div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="nr-save">Create Round</button>`);
  document.getElementById('nr-save').onclick = async () => {
    try {
      await apiFetch(`/api/drives/${driveId}/rounds`, { method: 'POST', body: JSON.stringify({ roundName: val('nr-name'), roundType: val('nr-type'), maxMarks: val('nr-max'), passingMarks: val('nr-pass') }) });
      closeModal(); showToast('Custom round added.', 'success'); renderDriveDetail({ driveId });
    } catch (err) { showToast(err.message, 'error'); }
  };
};

function renderStudentDetail(params = {}) {
  if (!params.studentId) return navigateTo('students');
  loadPage('Loading student placement history...', async (main) => {
    const stu = await apiFetch(`/api/students/${params.studentId}`);
    let tab = 'applications';

    const draw = () => {
      const appCards = stu.applications.length === 0
        ? `<div class="card"><div class="empty-box">No company applications recorded.</div></div>`
        : stu.applications.map((app) => `
            <div class="card">
              <div class="card-header">
                <div><strong>${escapeHtml(app.companyName)}</strong> — ${escapeHtml(app.jobRole)} (${escapeHtml(app.package)})</div>
                <div class="row-gap">${statusBadge(app.overallStatus)}<button class="btn btn-outline btn-sm" onclick="navigateTo('drive-detail', { driveId: '${app.driveId}' })">Open Drive</button></div>
              </div>
              <div class="card-body"><div class="timeline">${app.roundResults.map((rr) => `
                <div class="timeline-item"><div class="timeline-dot"></div>
                  <div class="row-gap" style="justify-content:space-between;"><strong>R${rr.roundNumber}: ${escapeHtml(rr.roundName)}</strong><div class="row-gap">${rr.marksObtained != null ? `<span class="badge badge-slate">${rr.marksObtained}/${rr.maxMarks}</span>` : ''}${statusBadge(rr.resultStatus)}</div></div>
                  <small style="color:var(--muted);">Remarks: ${escapeHtml(rr.remarks || '—')}</small>
                </div>`).join('')}</div></div>
            </div>`).join('');

      const offerRows = stu.offers.map((o) => `<tr><td><strong>${escapeHtml(o.companyName)}</strong></td><td>${escapeHtml(o.designation)}</td><td><strong>${o.ctc} LPA</strong></td><td>${formatDate(o.offerDate)}</td><td>${statusBadge(o.acceptanceStatus)}</td></tr>`).join('');

      main.innerHTML = `
        <div class="breadcrumb"><button class="link-btn" onclick="navigateTo('students')">All Students</button> / <span>${escapeHtml(stu.fullName)}</span></div>
        ${pageHeader(`${escapeHtml(stu.fullName)} ${statusBadge(stu.studentStatus)}`,
          `${escapeHtml(stu.studentId)} • ${escapeHtml(stu.departmentName)} • Batch ${stu.graduationYear} • CGPA ${stu.cgpa.toFixed(2)}`,
          `<button class="btn btn-outline" onclick="openEditStudentModal('${stu.id}')">Edit Student</button><button class="btn btn-primary" onclick="openAddOfferModal('${stu.id}')">+ Record Offer</button>`)}
        <div class="tabs">
          <button class="tab-btn ${tab === 'applications' ? 'active' : ''}" onclick="setStuTab('applications')">Company History (${stu.applications.length})</button>
          <button class="tab-btn ${tab === 'offers' ? 'active' : ''}" onclick="setStuTab('offers')">Offers (${stu.offers.length})</button>
          <button class="tab-btn ${tab === 'academics' ? 'active' : ''}" onclick="setStuTab('academics')">Academic &amp; Resume</button>
        </div>
        ${tab === 'applications' ? appCards : tab === 'offers' ? tableCard('', ['Company', 'Designation', 'CTC', 'Date', 'Status'], offerRows, 'No offers yet.') : `
          <div class="card"><div class="card-body grid-2">
            <div><strong>Email:</strong> ${escapeHtml(stu.email)}</div><div><strong>Phone:</strong> ${escapeHtml(stu.phone || '—')}</div>
            <div><strong>10th / 12th %:</strong> ${stu.tenthPercentage}% / ${stu.twelfthPercentage}%</div><div><strong>CGPA / Backlogs:</strong> ${stu.cgpa.toFixed(2)} / ${stu.activeBacklogs}</div>
            <div style="grid-column:span 2;"><strong>Skills:</strong> ${escapeHtml(stu.skills || '—')}</div>
          </div></div>`}`;
    };
    window.setStuTab = (next) => { tab = next; draw(); };
    draw();
  });
}
