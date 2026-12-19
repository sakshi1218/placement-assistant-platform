// Students, Bulk Import & Departments

let studentPage = 1;
const studentFilters = { search: '', department_id: '', graduation_year: '', student_status: '', in_process: '' };

function renderStudents(params = {}) {
  ['department_id', 'graduation_year', 'student_status', 'in_process'].forEach((k) => {
    if (params[k] !== undefined) { studentFilters[k] = params[k]; studentPage = 1; }
  });

  loadPage('Loading student directory...', async (main) => {
    const qs = new URLSearchParams({ page: String(studentPage), limit: '20' });
    Object.entries(studentFilters).forEach(([k, v]) => v && qs.set(k, v));

    const [res, deptsRes] = await Promise.all([apiFetch(`/api/students?${qs}`), apiFetch('/api/colleges/departments')]);
    window.AppState.departments = deptsRes.results || [];

    const rows = (res.results || []).map((s) => `
      <tr>
        <td><button class="link-btn" onclick="navigateTo('student-detail', { studentId: '${s.id}' })">${escapeHtml(s.fullName)}</button><div style="font-size:11px;color:var(--muted);">${escapeHtml(s.email)}</div></td>
        <td><strong>${escapeHtml(s.studentId)}</strong><div style="font-size:11px;color:var(--muted);">${escapeHtml(s.prnNumber)}</div></td>
        <td><span class="badge badge-slate">${escapeHtml(s.departmentCode)}</span> ${escapeHtml(s.departmentName)}</td>
        <td>${s.graduationYear}</td>
        <td><strong>${s.cgpa.toFixed(2)}</strong></td>
        <td>${s.activeBacklogs}</td>
        <td>${s.applicationCount} / ${s.offerCount}</td>
        <td>${statusBadge(s.studentStatus)}</td>
        <td><div class="row-gap"><button class="btn btn-outline btn-sm" onclick="openEditStudentModal('${s.id}')">Edit</button><button class="btn btn-outline btn-sm" onclick="archiveStudent('${s.id}', '${escapeHtml(s.studentId)}')">Archive</button></div></td>
      </tr>`).join('');

    main.innerHTML = `
      ${pageHeader(`Student Management (${res.total})`, 'TPO-controlled student records, academics, and company history',
        `<button class="btn btn-outline" onclick="downloadFile('/api/students/export?format=xlsx&${qs}', 'students.xlsx')">Export Excel</button>
         <button class="btn btn-outline" onclick="downloadFile('/api/students/export?format=csv&${qs}', 'students.csv')">Export CSV</button>
         <button class="btn btn-outline" onclick="navigateTo('bulk-import')">Bulk Import</button>
         <button class="btn btn-primary" onclick="openCreateStudentModal()">+ Add Student</button>`)}

      <div class="filter-bar">
        <input type="text" id="sf-search" placeholder="Search name, ID, PRN, skills..." value="${escapeHtml(studentFilters.search)}" />
        <select id="sf-dept"><option value="">All Departments</option>${window.AppState.departments.map((d) => `<option value="${d.id}" ${studentFilters.department_id === d.id ? 'selected' : ''}>${escapeHtml(d.name)} (${escapeHtml(d.code)})</option>`).join('')}</select>
        <select id="sf-year"><option value="">All Years</option>${[2025, 2026, 2027, 2028].map((y) => `<option value="${y}" ${String(studentFilters.graduation_year) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}</select>
        <select id="sf-status"><option value="">All Statuses</option><option value="ACTIVE" ${studentFilters.student_status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option><option value="PLACED" ${studentFilters.student_status === 'PLACED' ? 'selected' : ''}>PLACED</option></select>
        <button class="btn btn-navy btn-sm" id="sf-apply">Filter</button>
        <button class="btn btn-outline btn-sm" id="sf-clear">Clear</button>
      </div>

      ${tableCard('', ['Student Name', 'ID / PRN', 'Department', 'Year', 'CGPA', 'Backlogs', 'Apps / Offers', 'Status', 'Actions'], rows, 'No students found.')}
      <div class="row-gap" style="justify-content:space-between;">
        <small style="color:var(--muted);">Page ${res.page} of ${res.totalPages} (${res.total} total)</small>
        <div class="row-gap">
          <button class="btn btn-outline btn-sm" ${res.page <= 1 ? 'disabled' : ''} id="sf-prev">Prev</button>
          <button class="btn btn-outline btn-sm" ${res.page >= res.totalPages ? 'disabled' : ''} id="sf-next">Next</button>
        </div>
      </div>`;

    document.getElementById('sf-apply').onclick = () => {
      studentFilters.search = val('sf-search').trim();
      studentFilters.department_id = val('sf-dept');
      studentFilters.graduation_year = val('sf-year');
      studentFilters.student_status = val('sf-status');
      studentFilters.in_process = '';
      studentPage = 1;
      renderStudents();
    };
    document.getElementById('sf-clear').onclick = () => { Object.keys(studentFilters).forEach((k) => { studentFilters[k] = ''; }); studentPage = 1; renderStudents(); };
    document.getElementById('sf-prev').onclick = () => { if (studentPage > 1) { studentPage -= 1; renderStudents(); } };
    document.getElementById('sf-next').onclick = () => { if (studentPage < res.totalPages) { studentPage += 1; renderStudents(); } };
  });
}

window.openCreateStudentModal = async () => {
  const depts = window.AppState.departments.length ? window.AppState.departments : (await apiFetch('/api/colleges/departments')).results;
  openModal('Add New Student',
    `<div class="grid-2">
      <div class="form-group"><label>Student ID *</label><input type="text" id="cs-id" placeholder="ABCIT2026999" /></div>
      <div class="form-group"><label>PRN Number</label><input type="text" id="cs-prn" /></div>
      <div class="form-group"><label>First Name *</label><input type="text" id="cs-fn" /></div>
      <div class="form-group"><label>Last Name</label><input type="text" id="cs-ln" /></div>
      <div class="form-group"><label>Email *</label><input type="email" id="cs-email" /></div>
      <div class="form-group"><label>Phone</label><input type="text" id="cs-phone" /></div>
      <div class="form-group"><label>Department *</label><select id="cs-dept">${depts.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.code)})</option>`).join('')}</select></div>
      <div class="form-group"><label>Passing Year</label><input type="number" id="cs-year" value="2026" /></div>
      <div class="form-group"><label>CGPA</label><input type="number" step="0.01" id="cs-cgpa" value="7.5" /></div>
      <div class="form-group"><label>Active Backlogs</label><input type="number" id="cs-backlogs" value="0" /></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="cs-save">Save Student</button>`);
  document.getElementById('cs-save').onclick = async () => {
    try {
      await apiFetch('/api/students', { method: 'POST', body: JSON.stringify({ studentId: val('cs-id'), prnNumber: val('cs-prn'), firstName: val('cs-fn'), lastName: val('cs-ln'), email: val('cs-email'), phone: val('cs-phone'), departmentId: val('cs-dept'), graduationYear: val('cs-year'), cgpa: val('cs-cgpa'), activeBacklogs: val('cs-backlogs') }) });
      closeModal(); showToast('Student added.', 'success'); renderStudents();
    } catch (err) { showToast(err.message, 'error'); }
  };
};

window.openEditStudentModal = async (id) => {
  const s = await apiFetch(`/api/students/${id}`);
  openModal(`Edit Student — ${s.studentId}`,
    `<div class="grid-2">
      <div class="form-group"><label>First Name</label><input type="text" id="es-fn" value="${escapeHtml(s.firstName)}" /></div>
      <div class="form-group"><label>Last Name</label><input type="text" id="es-ln" value="${escapeHtml(s.lastName)}" /></div>
      <div class="form-group"><label>Email</label><input type="email" id="es-email" value="${escapeHtml(s.email)}" /></div>
      <div class="form-group"><label>CGPA</label><input type="number" step="0.01" id="es-cgpa" value="${s.cgpa}" /></div>
      <div class="form-group"><label>Backlogs</label><input type="number" id="es-backlogs" value="${s.activeBacklogs}" /></div>
      <div class="form-group"><label>Status</label><select id="es-status">${['ACTIVE', 'PLACED', 'OPTED_OUT'].map((st) => `<option value="${st}" ${s.studentStatus === st ? 'selected' : ''}>${st}</option>`).join('')}</select></div>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="es-save">Update</button>`);
  document.getElementById('es-save').onclick = async () => {
    try {
      await apiFetch(`/api/students/${id}`, { method: 'PATCH', body: JSON.stringify({ firstName: val('es-fn'), lastName: val('es-ln'), email: val('es-email'), cgpa: val('es-cgpa'), activeBacklogs: val('es-backlogs'), studentStatus: val('es-status') }) });
      closeModal(); showToast('Student updated.', 'success');
      window.location.hash.includes('student-detail') ? renderStudentDetail({ studentId: id }) : renderStudents();
    } catch (err) { showToast(err.message, 'error'); }
  };
};

window.archiveStudent = async (id, code) => {
  if (!confirm(`Archive student ${code}?`)) return;
  try { await apiFetch(`/api/students/${id}`, { method: 'DELETE' }); showToast('Archived.', 'success'); renderStudents(); }
  catch (err) { showToast(err.message, 'error'); }
};

function renderBulkImport() {
  let preview = null;
  const draw = () => {
    const main = document.getElementById('main-content');
    main.innerHTML = `
      ${pageHeader('Bulk Student Import (Excel / CSV)', 'Validate rows, detect duplicates cleanly, and confirm import', `<button class="btn btn-outline" onclick="downloadFile('/api/students/template', 'student_template.xlsx')">Download Template</button>`)}
      <div class="card"><div class="card-header"><h3>Upload Spreadsheet</h3></div><div class="card-body row-gap"><input type="file" id="imp-file" accept=".xlsx,.xls,.csv" style="max-width:320px;" /><button class="btn btn-primary" id="imp-go">Validate &amp; Preview</button></div></div>
      ${preview ? `
        ${kpiGrid([{ label: 'Total', value: preview.totalRows }, { label: 'Valid', value: preview.validCount, color: '#166534' }, { label: 'Duplicates', value: preview.duplicateCount, color: '#b45309' }, { label: 'Invalid', value: preview.invalidCount, color: '#991b1b' }])}
        ${tableCard('Preview Rows', ['Student ID', 'Name', 'Email', 'Department', 'CGPA', 'Status'],
          preview.validRows.map((r) => `<tr><td>${escapeHtml(r.studentId)}</td><td>${escapeHtml(r.firstName)} ${escapeHtml(r.lastName)}</td><td>${escapeHtml(r.email)}</td><td>${escapeHtml(r.departmentName)}</td><td>${r.cgpa}</td><td><span class="badge badge-selected">VALID</span></td></tr>`).join('') +
          preview.duplicateRows.map((r) => `<tr><td>${escapeHtml(r.studentId)}</td><td colspan="4">${escapeHtml(r.reason)}</td><td><span class="badge badge-pending">DUPLICATE</span></td></tr>`).join('') +
          preview.invalidRows.map((r) => `<tr><td>Row ${r.row}</td><td colspan="4">${escapeHtml(r.reason)}</td><td><span class="badge badge-rejected">INVALID</span></td></tr>`).join(''),
          'No rows.', `<button class="btn btn-success btn-sm" id="imp-confirm" ${preview.validCount ? '' : 'disabled'}>Confirm Import (${preview.validCount})</button>`)}` : ''}`;

    document.getElementById('imp-go').onclick = async () => {
      const f = document.getElementById('imp-file').files[0];
      if (!f) return showToast('Select a spreadsheet first.', 'error');
      const fd = new FormData(); fd.append('file', f);
      try { preview = await apiFetch('/api/students/import/preview', { method: 'POST', body: fd }); draw(); }
      catch (err) { showToast(err.message, 'error'); }
    };
    document.getElementById('imp-confirm')?.addEventListener('click', async () => {
      try { const r = await apiFetch('/api/students/import/confirm', { method: 'POST', body: JSON.stringify({ rows: preview.validRows }) }); showToast(r.message, 'success'); navigateTo('students'); }
      catch (err) { showToast(err.message, 'error'); }
    });
  };
  draw();
}

function renderDepartments() {
  loadPage('Loading departments...', async (main) => {
    const res = await apiFetch('/api/colleges/departments');
    const rows = (res.results || []).map((d) => `
      <tr class="clickable-row" onclick="navigateTo('students', { department_id: '${d.id}' })">
        <td><button class="link-btn">${escapeHtml(d.name)}</button></td>
        <td><span class="badge badge-slate">${escapeHtml(d.code)}</span></td>
        <td>${escapeHtml(d.college.name)}</td>
        <td>${escapeHtml(d.hodName || '—')}</td>
        <td class="text-right"><strong>${d._count.students}</strong></td>
      </tr>`).join('');
    main.innerHTML = `${pageHeader(`Departments (${res.results.length})`, 'Click any department to view enrolled students', `<button class="btn btn-primary" onclick="openAddDeptModal()">+ Add Department</button>`)}${tableCard('', ['Department', 'Code', 'College', 'HOD', 'Students'], rows)}`;
  });
}

window.openAddDeptModal = () => {
  openModal('Add Department',
    `<div class="stack-md"><div class="form-group"><label>Name *</label><input type="text" id="nd-name" /></div><div class="form-group"><label>Code *</label><input type="text" id="nd-code" /></div><div class="form-group"><label>HOD</label><input type="text" id="nd-hod" /></div></div>`,
    `<button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="nd-save">Save</button>`);
  document.getElementById('nd-save').onclick = async () => {
    try { await apiFetch('/api/colleges/departments', { method: 'POST', body: JSON.stringify({ name: val('nd-name'), code: val('nd-code'), hodName: val('nd-hod') }) }); closeModal(); showToast('Added.', 'success'); renderDepartments(); }
    catch (err) { showToast(err.message, 'error'); }
  };
};
