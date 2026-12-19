// Interview Round Tracking, Offers & Bulk Mail Alerts

function renderInterviews() {
  const state = { drive_id: '', round_id: '', department_id: '', result_status: '', search: '' };
  const draw = () => loadPage('Loading interview tracker...', async (main) => {
    const [drivesRes, deptsRes] = await Promise.all([apiFetch('/api/drives'), apiFetch('/api/colleges/departments')]);
    const drives = drivesRes.results || [];
    if (!state.drive_id && drives[0]) state.drive_id = drives[0].id;
    const rounds = drives.find((d) => d.id === state.drive_id)?.rounds || [];
    if (state.round_id && !rounds.some((r) => r.id === state.round_id)) state.round_id = '';

    const qs = new URLSearchParams();
    Object.entries(state).forEach(([k, v]) => v && qs.set(k, v));
    const track = await apiFetch(`/api/applications/round-tracking/list?${qs}`);

    const rows = track.results.map((r) => `
      <tr>
        <td><input type="checkbox" class="it-chk" data-round="${r.driveRoundId}" value="${r.applicationId}" /></td>
        <td><button class="link-btn" onclick="navigateTo('student-detail', { studentId: '${r.studentId}' })">${escapeHtml(r.studentName)}</button></td>
        <td>${escapeHtml(r.studentCode)}</td>
        <td><span class="badge badge-slate">${escapeHtml(r.departmentCode)}</span> ${r.graduationYear}</td>
        <td>${escapeHtml(r.companyName)}</td>
        <td>R${r.roundNumber} — ${escapeHtml(r.roundName)}</td>
        <td>${r.marksObtained ?? '—'}</td>
        <td>${statusBadge(r.resultStatus)}</td>
        <td><select class="select-compact" onchange="updateSingleTracker('${r.driveRoundId}', '${r.applicationId}', this.value)">${['PENDING', 'SELECTED', 'REJECTED', 'ABSENT', 'ON_HOLD'].map((st) => `<option value="${st}" ${r.resultStatus === st ? 'selected' : ''}>${st}</option>`).join('')}</select></td>
      </tr>`).join('');

    main.innerHTML = `
      ${pageHeader('Interview Round Tracking', 'Track selections, rejections, pending & absent candidates without overwriting history',
        state.round_id ? `<button class="btn btn-success btn-sm" onclick="bulkTrackerUpdate('SELECTED')">Bulk Select &amp; Advance</button><button class="btn btn-danger btn-sm" onclick="bulkTrackerUpdate('REJECTED')">Bulk Reject</button>` : '')}
      <div class="filter-bar">
        <select id="it-drive"><option value="">All Drives</option>${drives.map((d) => `<option value="${d.id}" ${state.drive_id === d.id ? 'selected' : ''}>${escapeHtml(d.companyName)} — ${escapeHtml(d.driveTitle)}</option>`).join('')}</select>
        <select id="it-round"><option value="">All Rounds</option>${rounds.map((r) => `<option value="${r.id}" ${state.round_id === r.id ? 'selected' : ''}>R${r.roundNumber}: ${escapeHtml(r.roundName)}</option>`).join('')}</select>
        <select id="it-dept"><option value="">All Depts</option>${deptsRes.results.map((d) => `<option value="${d.id}" ${state.department_id === d.id ? 'selected' : ''}>${escapeHtml(d.code)}</option>`).join('')}</select>
        <select id="it-status"><option value="">All Results</option>${['SELECTED', 'REJECTED', 'PENDING', 'ABSENT', 'ON_HOLD'].map((st) => `<option value="${st}" ${state.result_status === st ? 'selected' : ''}>${st}</option>`).join('')}</select>
        <input type="text" id="it-search" placeholder="Search student..." value="${escapeHtml(state.search)}" />
        <button class="btn btn-navy btn-sm" id="it-apply">Apply</button>
        <button class="btn btn-outline btn-sm" id="it-clear">Clear</button>
      </div>
      ${kpiGrid([
        { label: 'Total in View', value: track.summary.total },
        { label: 'Selected', value: track.summary.selected, color: '#166534' },
        { label: 'Rejected', value: track.summary.rejected, color: '#991b1b' },
        { label: 'Pending', value: track.summary.pending, color: '#92400e' },
        { label: 'Absent', value: track.summary.absent },
      ])}
      ${tableCard('', ['<input type="checkbox" id="it-all" />', 'Student', 'ID', 'Dept / Year', 'Company', 'Round', 'Marks', 'Result', 'Update'], rows)}`;

    document.getElementById('it-drive').onchange = (e) => { state.drive_id = e.target.value; state.round_id = ''; draw(); };
    document.getElementById('it-apply').onclick = () => { state.drive_id = val('it-drive'); state.round_id = val('it-round'); state.department_id = val('it-dept'); state.result_status = val('it-status'); state.search = val('it-search').trim(); draw(); };
    document.getElementById('it-clear').onclick = () => { Object.keys(state).forEach((k) => { state[k] = ''; }); draw(); };
    document.getElementById('it-all')?.addEventListener('change', (e) => document.querySelectorAll('.it-chk').forEach((c) => { c.checked = e.target.checked; }));
  });

  window.updateSingleTracker = async (roundId, applicationId, resultStatus) => {
    try { const r = await apiFetch('/api/applications/round-results/update', { method: 'POST', body: JSON.stringify({ roundId, advanceNextRound: true, updates: [{ applicationId, resultStatus }] }) }); showToast(r.message, 'success'); draw(); }
    catch (err) { showToast(err.message, 'error'); }
  };
  window.bulkTrackerUpdate = async (resultStatus) => {
    const chks = Array.from(document.querySelectorAll('.it-chk:checked'));
    if (!chks.length) return showToast('Select candidates first.', 'error');
    try { const r = await apiFetch('/api/applications/round-results/update', { method: 'POST', body: JSON.stringify({ roundId: state.round_id || chks[0].dataset.round, advanceNextRound: true, updates: chks.map((c) => ({ applicationId: c.value, resultStatus })) }) }); showToast(r.message, 'success'); draw(); }
    catch (err) { showToast(err.message, 'error'); }
  };
  draw();
}

function renderOffers() {
  loadPage('Loading offers...', async (main) => {
    const res = await apiFetch('/api/offers');
    const rows = (res.results || []).map((o) => `
      <tr>
        <td><button class="link-btn" onclick="navigateTo('student-detail', { studentId: '${o.studentId}' })">${escapeHtml(o.studentName)}</button><div style="font-size:11px;color:var(--muted);">${escapeHtml(o.studentCode)}</div></td>
        <td>${escapeHtml(o.departmentName)}</td>
        <td><strong>${escapeHtml(o.companyName)}</strong></td>
        <td>${escapeHtml(o.designation)}</td>
        <td><strong>${o.ctc} LPA</strong></td>
        <td>${escapeHtml(o.jobLocation || '—')}</td>
        <td>${formatDate(o.offerDate)}</td>
        <td>${statusBadge(o.acceptanceStatus)}</td>
        <td><select class="select-compact" onchange="updateOfferStatus('${o.id}', this.value)">${['RECEIVED', 'ACCEPTED', 'DECLINED', 'JOINED'].map((st) => `<option value="${st}" ${o.acceptanceStatus === st ? 'selected' : ''}>${st}</option>`).join('')}</select></td>
      </tr>`).join('');
    main.innerHTML = `${pageHeader(`Offers & Selections (${res.total})`, 'Supports multiple offers per student with CTC tracking', `<button class="btn btn-primary" onclick="openAddOfferModal()">+ Record Offer</button>`)}${tableCard('', ['Student', 'Dept', 'Company', 'Designation', 'CTC', 'Location', 'Date', 'Status', 'Update'], rows)}`;
  });
}

window.updateOfferStatus = async (id, acceptanceStatus) => {
  try { await apiFetch(`/api/offers/${id}`, { method: 'PATCH', body: JSON.stringify({ acceptanceStatus }) }); showToast('Offer updated.', 'success'); renderOffers(); }
  catch (err) { showToast(err.message, 'error'); }
};

window.openAddOfferModal = async (preStudentId = '') => {
  const [stuRes, compRes] = await Promise.all([apiFetch('/api/students?limit=200'), apiFetch('/api/companies')]);
  openModal('Record Placement Offer',
    `<div class="grid-2">
      <div class="form-group"><label>Student *</label><select id="no-stu">${stuRes.results.map((s) => `<option value="${s.id}" ${s.id === preStudentId ? 'selected' : ''}>${escapeHtml(s.fullName)} (${escapeHtml(s.studentId)})</option>`).join('')}</select></div>
      <div class="form-group"><label>Company *</label><select id="no-comp">${compRes.results.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Designation *</label><input type="text" id="no-desig" value="Software Engineer" /></div>
      <div class="form-group"><label>CTC (LPA) *</label><input type="number" step="0.1" id="no-ctc" value="7.5" /></div>
      <div class="form-group"><label>Location</label><input type="text" id="no-loc" value="Pune" /></div>
      <div class="form-group"><label>Status</label><select id="no-status"><option value="RECEIVED">RECEIVED</option><option value="ACCEPTED" selected>ACCEPTED</option></select></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="no-save">Save Offer</button>`);
  document.getElementById('no-save').onclick = async () => {
    try { await apiFetch('/api/offers', { method: 'POST', body: JSON.stringify({ studentId: val('no-stu'), companyId: val('no-comp'), designation: val('no-desig'), ctc: val('no-ctc'), jobLocation: val('no-loc'), acceptanceStatus: val('no-status') }) }); closeModal(); showToast('Offer recorded.', 'success'); preStudentId ? renderStudentDetail({ studentId: preStudentId }) : renderOffers(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};

function renderNotifications(params = {}) {
  loadPage('Loading bulk mail composer...', async (main) => {
    const [statusInfo, drivesRes, deptsRes, campRes] = await Promise.all([
      apiFetch('/api/email-notifications/delivery_status'), apiFetch('/api/drives'),
      apiFetch('/api/colleges/departments'), apiFetch('/api/email-notifications'),
    ]);
    const drives = drivesRes.results || [];
    const state = {
      audienceMode: params.driveId ? 'ELIGIBLE_FOR_DRIVE' : 'CUSTOM_FILTER',
      driveId: params.driveId || drives[0]?.id || '', departmentId: '', graduationYear: '2026', minCgpa: '', placementStatus: 'UNPLACED',
      customCompanyName: '', customJobRole: '', customPackage: '', customDriveDate: '',
      subject: params.driveId ? 'Upcoming Drive: {company_name} — {job_role}' : 'Upcoming Campus Visit: {company_name}',
      message: 'Dear {student_name},\n\n{company_name} is visiting our campus for {job_role} (Package: {package}) on {drive_date}.\n\nRegards,\nTraining & Placement Office',
    };
    let recipients = [], selectedIds = new Set();

    const drawRecipients = () => {
      document.getElementById('bm-count').textContent = `${selectedIds.size} / ${recipients.length} selected`;
      document.getElementById('bm-recip-box').innerHTML = recipients.length === 0
        ? '<div class="empty-box">No matching students found.</div>'
        : `<table><thead><tr><th><input type="checkbox" id="bm-all" checked /></th><th>Student</th><th>Email</th><th>Dept</th><th>CGPA</th></tr></thead><tbody>${recipients.map((r) => `
            <tr><td><input type="checkbox" class="bm-chk" value="${r.id}" ${selectedIds.has(r.id) ? 'checked' : ''} /></td><td>${escapeHtml(r.fullName)}</td><td>${escapeHtml(r.email)}</td><td>${escapeHtml(r.departmentCode)}</td><td>${r.cgpa.toFixed(2)}</td></tr>`).join('')}</tbody></table>`;
      document.getElementById('bm-all')?.addEventListener('change', (e) => { selectedIds = e.target.checked ? new Set(recipients.map((r) => r.id)) : new Set(); drawRecipients(); });
      document.querySelectorAll('.bm-chk').forEach((c) => { c.onchange = (e) => { e.target.checked ? selectedIds.add(e.target.value) : selectedIds.delete(e.target.value); document.getElementById('bm-count').textContent = `${selectedIds.size} / ${recipients.length} selected`; }; });
    };

    const loadPreview = async () => {
      const res = await apiFetch('/api/email-notifications/preview_recipients', { method: 'POST', body: JSON.stringify(state) });
      recipients = res.recipients || [];
      selectedIds = new Set(recipients.map((r) => r.id));
      drawRecipients();
    };

    main.innerHTML = `
      ${pageHeader('Bulk Mail Alerts', 'Notify eligible or filtered students about upcoming company visits', `<span class="badge badge-info">Mode: ${escapeHtml(statusInfo.deliveryMode)}</span>`)}
      <div class="grid-2">
        <div class="card"><div class="card-header"><h3>1. Audience &amp; Message</h3></div><div class="card-body stack-md">
          <div class="form-group"><label>Mode</label><select id="bm-mode"><option value="CUSTOM_FILTER" ${state.audienceMode === 'CUSTOM_FILTER' ? 'selected' : ''}>Custom Filter (Upcoming Company)</option><option value="ELIGIBLE_FOR_DRIVE" ${state.audienceMode === 'ELIGIBLE_FOR_DRIVE' ? 'selected' : ''}>Eligible Students for Drive</option><option value="DRIVE_APPLICANTS">Drive Applicants</option></select></div>
          <div id="bm-drive-wrap" class="form-group ${state.audienceMode === 'CUSTOM_FILTER' ? 'hidden' : ''}"><label>Drive</label><select id="bm-drive">${drives.map((d) => `<option value="${d.id}" ${state.driveId === d.id ? 'selected' : ''}>${escapeHtml(d.companyName)} — ${escapeHtml(d.driveTitle)}</option>`).join('')}</select></div>
          <div id="bm-custom-wrap" class="grid-2 ${state.audienceMode !== 'CUSTOM_FILTER' ? 'hidden' : ''}">
            <div class="form-group"><label>Department</label><select id="bm-dept"><option value="">All</option>${deptsRes.results.map((d) => `<option value="${d.id}">${escapeHtml(d.code)}</option>`).join('')}</select></div>
            <div class="form-group"><label>Year</label><select id="bm-year"><option value="">All</option><option value="2026" selected>2026</option><option value="2027">2027</option></select></div>
            <div class="form-group"><label>Min CGPA</label><input type="number" step="0.1" id="bm-cgpa" /></div>
            <div class="form-group"><label>Status</label><select id="bm-pstatus"><option value="UNPLACED" selected>Unplaced</option><option value="">All</option></select></div>
            <div class="form-group"><label>Company Name</label><input type="text" id="bm-cname" placeholder="e.g. Razorpay" /></div>
            <div class="form-group"><label>Role / Package</label><input type="text" id="bm-crole" placeholder="SDE (14 LPA)" /></div>
          </div>
          <button class="btn btn-outline" id="bm-prev">Refresh Recipients</button>
          <div class="form-group"><label>Subject</label><input type="text" id="bm-sub" value="${escapeHtml(state.subject)}" /></div>
          <div class="form-group"><label>Message</label><textarea id="bm-msg" rows="5">${escapeHtml(state.message)}</textarea></div>
          <button class="btn btn-primary btn-full" id="bm-send">Send Bulk Email</button>
        </div></div>
        <div class="stack-md">
          <div class="card"><div class="card-header"><h3>2. Recipients</h3><span id="bm-count" class="badge badge-info">...</span></div><div id="bm-recip-box" class="table-wrap" style="max-height:320px;"></div></div>
          ${tableCard(`Recent Campaigns (${campRes.results.length})`, ['Subject', 'Sent', 'Mode', 'Date'], campRes.results.map((c) => `<tr><td><strong>${escapeHtml(c.subject)}</strong></td><td>${c.recipientCount}</td><td>${escapeHtml(c.deliveryMode)}</td><td>${formatDate(c.createdAt)}</td></tr>`).join(''))}
        </div>
      </div>`;

    const sync = () => {
      state.audienceMode = val('bm-mode'); state.driveId = val('bm-drive'); state.departmentId = val('bm-dept');
      state.graduationYear = val('bm-year'); state.minCgpa = val('bm-cgpa'); state.placementStatus = val('bm-pstatus');
      state.customCompanyName = val('bm-cname'); state.customJobRole = val('bm-crole');
      state.subject = val('bm-sub'); state.message = val('bm-msg');
      document.getElementById('bm-drive-wrap').classList.toggle('hidden', state.audienceMode === 'CUSTOM_FILTER');
      document.getElementById('bm-custom-wrap').classList.toggle('hidden', state.audienceMode !== 'CUSTOM_FILTER');
    };
    document.getElementById('bm-mode').onchange = () => { sync(); loadPreview(); };
    document.getElementById('bm-drive').onchange = () => { sync(); loadPreview(); };
    document.getElementById('bm-prev').onclick = () => { sync(); loadPreview(); };
    document.getElementById('bm-send').onclick = async () => {
      sync();
      if (!selectedIds.size) return showToast('Select at least one recipient.', 'error');
      try { const r = await apiFetch('/api/email-notifications/send_bulk', { method: 'POST', body: JSON.stringify({ ...state, selectedStudentIds: Array.from(selectedIds) }) }); showToast(r.message, 'success'); renderNotifications(params); }
      catch (err) { showToast(err.message, 'error'); }
    };
    loadPreview();
  });
}
