const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const XLSX = require('xlsx');
const prisma = require('../prisma');
const { TPO_STAFF_ROLES, authenticate, requireRoles, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { wrap, sendSheet, findScoped } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

const uploadMemory = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const resumeDir = path.join(__dirname, '..', '..', 'media', 'resumes');
fs.mkdirSync(resumeDir, { recursive: true });
const resumeUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, resumeDir),
    filename: (req, file, cb) => cb(null, `resume_${req.params.id}_${Date.now()}${path.extname(file.originalname || '.pdf')}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const serialize = (s) => ({
  ...s,
  fullName: `${s.firstName} ${s.lastName}`.trim(),
  collegeName: s.college?.name || null,
  collegeCode: s.college?.code || null,
  departmentName: s.department?.name || null,
  departmentCode: s.department?.code || null,
  applicationCount: s._count?.applications ?? undefined,
  offerCount: s._count?.offers ?? undefined,
});

function buildStudentWhere(req) {
  const collegeId = resolveTenantCollegeId(req);
  const q = req.query;
  const where = { isArchived: q.archived === 'true' };
  if (collegeId) where.collegeId = collegeId;
  if (q.department_id) where.departmentId = String(q.department_id);
  if (q.graduation_year) where.graduationYear = Number(q.graduation_year);
  if (q.student_status) where.studentStatus = String(q.student_status);
  if (q.placement_eligibility === 'true') where.placementEligibility = true;
  if (q.placement_eligibility === 'false') where.placementEligibility = false;
  if (q.min_cgpa) where.cgpa = { gte: Number(q.min_cgpa) };
  if (q.max_backlogs !== undefined && q.max_backlogs !== '') where.activeBacklogs = { lte: Number(q.max_backlogs) };
  if (q.in_process === 'true') {
    where.studentStatus = { not: 'PLACED' };
    where.applications = { some: { overallStatus: { in: ['REGISTERED', 'IN_PROGRESS'] } } };
  }
  const search = String(q.search || '').trim();
  if (search) {
    where.OR = [
      { firstName: { contains: search } },
      { lastName: { contains: search } },
      { studentId: { contains: search } },
      { prnNumber: { contains: search } },
      { email: { contains: search } },
      { skills: { contains: search } },
    ];
  }
  return where;
}

router.get('/template', (_req, res) => {
  sendSheet(res, [{
    student_id: 'ABC2026999', prn_number: 'PRN2026999', first_name: 'Aarav', last_name: 'Kulkarni',
    email: 'aarav.k@student.edu', phone: '9876543210', department_code: 'CSE', course: 'B.Tech',
    academic_batch: '2022-2026', graduation_year: 2026, tenth_percentage: 91.5, twelfth_percentage: 89.0,
    cgpa: 8.65, active_backlogs: 0, total_backlogs: 0, skills: 'JavaScript, Node.js, SQL',
  }], 'student_import_template', 'xlsx');
});

router.get('/export', wrap(async (req, res) => {
  const students = await prisma.student.findMany({
    where: buildStudentWhere(req),
    include: { college: true, department: true },
    orderBy: [{ graduationYear: 'asc' }, { studentId: 'asc' }],
  });
  const rows = students.map((s) => ({
    'Student ID': s.studentId, PRN: s.prnNumber, 'Full Name': `${s.firstName} ${s.lastName}`.trim(),
    Email: s.email, Phone: s.phone, College: s.college?.code || '', Department: s.department?.name || '',
    Course: s.course, 'Graduation Year': s.graduationYear, '10th %': s.tenthPercentage, '12th %': s.twelfthPercentage,
    CGPA: s.cgpa, 'Active Backlogs': s.activeBacklogs, Eligible: s.placementEligibility ? 'Yes' : 'No',
    Status: s.studentStatus, Skills: s.skills,
  }));
  sendSheet(res, rows, 'students_export', req.query.format || 'xlsx');
}));

router.post('/import/preview', requireRoles(...TPO_STAFF_ROLES), uploadMemory.single('file'), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req, req.body.collegeId) || req.user.collegeId;
  if (!collegeId) return res.status(400).json({ error: 'Select a specific college before importing students.' });
  if (!req.file) return res.status(400).json({ error: 'Please upload an Excel or CSV file.' });

  const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
  const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  const departments = await prisma.department.findMany({ where: { collegeId } });
  const existing = await prisma.student.findMany({ where: { collegeId }, select: { studentId: true } });
  const existingIds = new Set(existing.map((s) => s.studentId.toUpperCase()));
  const seen = new Set();

  const validRows = [], duplicateRows = [], invalidRows = [];
  rawRows.forEach((r, i) => {
    const row = i + 2;
    const studentId = String(r.student_id || r.studentId || r['Student ID'] || '').trim();
    const firstName = String(r.first_name || r.firstName || r['First Name'] || '').trim();
    const email = String(r.email || r.Email || '').trim().toLowerCase();
    const deptKey = String(r.department_code || r.department || r.Department || '').trim();
    const dept = departments.find((d) => d.code.toUpperCase() === deptKey.toUpperCase() || d.name.toLowerCase() === deptKey.toLowerCase()) || departments[0];
    const cgpa = Number(r.cgpa ?? r.CGPA ?? 0);
    const gradYear = Number(r.graduation_year || r.graduationYear || 2026);

    if (!studentId || !firstName || !email.includes('@') || !dept || Number.isNaN(cgpa) || cgpa < 0 || cgpa > 10) {
      return invalidRows.push({ row, studentId, email, reason: 'Invalid student_id, first_name, email, department, or CGPA (0-10).' });
    }
    if (existingIds.has(studentId.toUpperCase()) || seen.has(studentId.toUpperCase())) {
      return duplicateRows.push({ row, studentId, firstName, email, reason: 'Duplicate Student ID' });
    }
    seen.add(studentId.toUpperCase());
    validRows.push({
      collegeId, departmentId: dept.id, departmentName: dept.name, studentId,
      prnNumber: String(r.prn_number || r.PRN || studentId).trim(), firstName,
      lastName: String(r.last_name || r.lastName || '').trim(), email,
      phone: String(r.phone || '').trim(), course: String(r.course || 'B.Tech').trim(),
      academicBatch: String(r.academic_batch || `${gradYear - 4}-${gradYear}`).trim(),
      graduationYear: gradYear, tenthPercentage: Number(r.tenth_percentage || 0),
      twelfthPercentage: Number(r.twelfth_percentage || 0), cgpa,
      activeBacklogs: Number(r.active_backlogs || 0), totalBacklogs: Number(r.total_backlogs || 0),
      skills: String(r.skills || '').trim(),
    });
  });

  res.json({
    totalRows: rawRows.length, validCount: validRows.length, duplicateCount: duplicateRows.length,
    invalidCount: invalidRows.length, validRows, duplicateRows, invalidRows,
  });
}));

router.post('/import/confirm', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req, req.body.collegeId) || req.user.collegeId;
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!collegeId || rows.length === 0) return res.status(400).json({ error: 'No validated rows provided.' });

  let createdCount = 0;
  for (const r of rows) {
    const exists = await prisma.student.findUnique({ where: { collegeId_studentId: { collegeId, studentId: r.studentId } } });
    if (exists) continue;
    await prisma.student.create({
      data: {
        collegeId, departmentId: r.departmentId, studentId: r.studentId, prnNumber: r.prnNumber || r.studentId,
        firstName: r.firstName, lastName: r.lastName || '', email: r.email, phone: r.phone || '',
        course: r.course || 'B.Tech', academicBatch: r.academicBatch || '2022-2026',
        graduationYear: Number(r.graduationYear) || 2026, tenthPercentage: Number(r.tenthPercentage) || 0,
        twelfthPercentage: Number(r.twelfthPercentage) || 0, cgpa: Number(r.cgpa) || 0,
        activeBacklogs: Number(r.activeBacklogs) || 0, totalBacklogs: Number(r.totalBacklogs) || 0,
        skills: r.skills || '', placementEligibility: true, studentStatus: 'ACTIVE',
      },
    });
    createdCount += 1;
  }

  await logAudit({ collegeId, userId: req.user.id, action: 'BULK_IMPORT_STUDENTS', entityType: 'Student', details: `Imported ${createdCount} students` });
  res.status(201).json({ createdCount, message: `Imported ${createdCount} student record(s).` });
}));

router.get('/', wrap(async (req, res) => {
  const where = buildStudentWhere(req);
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 25)));
  const [total, items] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      include: { college: { select: { id: true, name: true, code: true } }, department: { select: { id: true, name: true, code: true } }, _count: { select: { applications: true, offers: true } } },
      orderBy: { studentId: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  res.json({ total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), results: items.map(serialize) });
}));

router.post('/', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req, req.body.collegeId) || req.user.collegeId;
  const b = req.body;
  if (!collegeId || !b.departmentId || !b.studentId || !b.firstName || !b.email) {
    return res.status(400).json({ error: 'College, Department, Student ID, First Name, and Email are required.' });
  }
  const created = await prisma.student.create({
    data: {
      collegeId, departmentId: b.departmentId, studentId: b.studentId.trim(),
      prnNumber: (b.prnNumber || b.studentId).trim(), firstName: b.firstName.trim(), lastName: (b.lastName || '').trim(),
      email: b.email.trim().toLowerCase(), phone: (b.phone || '').trim(), course: b.course || 'B.Tech',
      academicBatch: b.academicBatch || '2022-2026', graduationYear: Number(b.graduationYear || 2026),
      tenthPercentage: Number(b.tenthPercentage || 0), twelfthPercentage: Number(b.twelfthPercentage || 0),
      cgpa: Number(b.cgpa || 0), activeBacklogs: Number(b.activeBacklogs || 0), totalBacklogs: Number(b.totalBacklogs || 0),
      skills: b.skills || '', projects: b.projects || '', certifications: b.certifications || '',
      placementEligibility: b.placementEligibility !== false, studentStatus: b.studentStatus || 'ACTIVE',
    },
    include: { college: true, department: true },
  });
  await logAudit({ collegeId, userId: req.user.id, action: 'CREATE_STUDENT', entityType: 'Student', entityId: created.id, details: `Added ${created.studentId}` });
  res.status(201).json(serialize(created));
}));

router.get('/:id', wrap(async (req, res) => {
  const stu = await findScoped(prisma.student, req.params.id, req.user, res, {
    college: true, department: true,
    applications: {
      orderBy: { appliedAt: 'desc' },
      include: {
        company: true, currentRound: true,
        drive: { include: { rounds: { orderBy: { roundNumber: 'asc' } } } },
        roundResults: { include: { driveRound: true, evaluatedBy: { select: { firstName: true, lastName: true } } }, orderBy: { driveRound: { roundNumber: 'asc' } } },
      },
    },
    offers: { orderBy: { offerDate: 'desc' }, include: { company: true } },
  });
  if (!stu) return;

  res.json({
    ...serialize(stu),
    applications: stu.applications.map((a) => ({
      id: a.id, companyId: a.companyId, companyName: a.company.name, driveId: a.driveId, driveTitle: a.drive.driveTitle,
      jobRole: a.drive.jobRole, package: a.drive.package, appliedAt: a.appliedAt,
      currentRoundName: a.currentRound?.roundName || null, overallStatus: a.overallStatus,
      roundResults: a.roundResults.map((rr) => ({
        id: rr.id, roundNumber: rr.driveRound.roundNumber, roundName: rr.driveRound.roundName, roundType: rr.driveRound.roundType,
        maxMarks: rr.driveRound.maxMarks, resultStatus: rr.resultStatus, marksObtained: rr.marksObtained, remarks: rr.remarks,
        evaluatedBy: rr.evaluatedBy ? `${rr.evaluatedBy.firstName} ${rr.evaluatedBy.lastName}`.trim() : null,
      })),
    })),
    offers: stu.offers.map((o) => ({ ...o, companyName: o.company.name })),
  });
}));

router.patch('/:id', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const existing = await findScoped(prisma.student, req.params.id, req.user, res);
  if (!existing) return;
  const b = req.body;
  const updated = await prisma.student.update({
    where: { id: existing.id },
    data: {
      firstName: b.firstName ?? existing.firstName, lastName: b.lastName ?? existing.lastName,
      email: b.email ? b.email.trim().toLowerCase() : existing.email, phone: b.phone ?? existing.phone,
      cgpa: b.cgpa !== undefined ? Number(b.cgpa) : existing.cgpa,
      activeBacklogs: b.activeBacklogs !== undefined ? Number(b.activeBacklogs) : existing.activeBacklogs,
      studentStatus: b.studentStatus ?? existing.studentStatus,
      placementEligibility: typeof b.placementEligibility === 'boolean' ? b.placementEligibility : existing.placementEligibility,
      skills: b.skills ?? existing.skills,
    },
    include: { college: true, department: true },
  });
  res.json(serialize(updated));
}));

router.delete('/:id', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const existing = await findScoped(prisma.student, req.params.id, req.user, res);
  if (!existing) return;
  await prisma.student.update({ where: { id: existing.id }, data: { isArchived: true, studentStatus: 'ARCHIVED' } });
  res.json({ message: 'Student archived cleanly.' });
}));

router.post('/:id/resume', requireRoles(...TPO_STAFF_ROLES), resumeUpload.single('resume'), wrap(async (req, res) => {
  const existing = await findScoped(prisma.student, req.params.id, req.user, res);
  if (!existing || !req.file) return !existing ? null : res.status(400).json({ error: 'No file uploaded.' });
  const resumePath = `/media/resumes/${req.file.filename}`;
  await prisma.student.update({ where: { id: existing.id }, data: { resumePath } });
  res.json({ resumePath, message: 'Resume uploaded.' });
}));

module.exports = router;
