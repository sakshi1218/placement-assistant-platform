const express = require('express');
const prisma = require('../prisma');
const { ADMIN_ROLES, authenticate, requireRoles, resolveTenantCollegeId } = require('../middleware/auth');
const { wrap, sendSheet } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// Administration Command Center Overview
router.get('/admin-dashboard', requireRoles(...ADMIN_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const [colleges, users, offers, campaigns, auditLogs] = await Promise.all([
    prisma.college.findMany({
      where: { isArchived: false, ...(collegeId ? { id: collegeId } : {}) },
      orderBy: { name: 'asc' },
      include: {
        departments: { where: { isArchived: false } },
        students: { where: { isArchived: false }, select: { id: true, studentStatus: true } },
        drives: { where: { isArchived: false }, select: { id: true } },
        offers: { select: { id: true } },
        users: { select: { role: true, isActive: true } },
      },
    }),
    prisma.user.findMany({ where: collegeId ? { collegeId } : {}, select: { role: true, isActive: true } }),
    prisma.offer.findMany({ where: collegeId ? { collegeId } : {}, select: { ctc: true } }),
    prisma.emailCampaign.findMany({
      where: collegeId ? { collegeId } : {}, orderBy: { createdAt: 'desc' }, take: 6,
      include: { sentBy: { select: { firstName: true, lastName: true } }, college: { select: { code: true } } },
    }),
    prisma.auditLog.findMany({
      where: collegeId ? { collegeId } : {}, orderBy: { createdAt: 'desc' }, take: 10,
      include: { user: { select: { firstName: true, lastName: true, role: true } }, college: { select: { code: true } } },
    }),
  ]);

  const collegeBreakdown = colleges.map((c) => {
    const placed = c.students.filter((s) => s.studentStatus === 'PLACED').length;
    return {
      collegeId: c.id, name: c.name, code: c.code, city: c.city,
      departmentsCount: c.departments.length,
      tpoCount: c.users.filter((u) => u.role === 'TPO' && u.isActive).length,
      studentsCount: c.students.length, placedCount: placed,
      placementRate: c.students.length ? Math.round((placed / c.students.length) * 100) : 0,
      drivesCount: c.drives.length, offersCount: c.offers.length,
    };
  });

  const ctcs = offers.map((o) => Number(o.ctc)).filter((n) => n > 0);
  res.json({
    summary: {
      totalColleges: colleges.length,
      totalDepartments: colleges.reduce((s, c) => s + c.departments.length, 0),
      totalTpoUsers: users.filter((u) => u.role === 'TPO' && u.isActive).length,
      totalAdminUsers: users.filter((u) => u.role === 'ADMINISTRATION' && u.isActive).length,
      totalStudents: collegeBreakdown.reduce((s, c) => s + c.studentsCount, 0),
      placedStudents: collegeBreakdown.reduce((s, c) => s + c.placedCount, 0),
      totalDrives: collegeBreakdown.reduce((s, c) => s + c.drivesCount, 0),
      totalOffers: offers.length,
      avgCtc: ctcs.length ? Number((ctcs.reduce((a, b) => a + b, 0) / ctcs.length).toFixed(2)) : 0,
      highestCtc: ctcs.length ? Math.max(...ctcs) : 0,
    },
    collegeBreakdown,
    recentCampaigns: campaigns.map((c) => ({
      id: c.id, subject: c.subject, recipientCount: c.recipientCount, deliveryMode: c.deliveryMode,
      collegeCode: c.college?.code || 'ALL', sentBy: `${c.sentBy.firstName} ${c.sentBy.lastName}`.trim(), createdAt: c.createdAt,
    })),
    recentAuditLogs: auditLogs.map((l) => ({
      id: l.id, action: l.action, details: l.details, collegeCode: l.college?.code || 'CENTRAL',
      actor: l.user ? `${l.user.firstName} ${l.user.lastName}`.trim() : 'System',
      actorRole: l.user?.role || 'SYSTEM', createdAt: l.createdAt,
    })),
  });
}));

// TPO Dashboard: Department & Year-Wise Overview + Company-Wise Placement Tracking
router.get('/dashboard', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const deptFilter = String(req.query.department_id || '');
  const yearFilter = req.query.graduation_year ? Number(req.query.graduation_year) : null;
  const companyFilter = String(req.query.company_id || '');
  const search = String(req.query.search || '').trim().toLowerCase();

  const studentWhere = {
    isArchived: false,
    ...(collegeId ? { collegeId } : {}),
    ...(deptFilter ? { departmentId: deptFilter } : {}),
    ...(yearFilter ? { graduationYear: yearFilter } : {}),
  };

  const [departments, students, drives, companiesCount, offersCount, recentLogs] = await Promise.all([
    prisma.department.findMany({ where: { isArchived: false, ...(collegeId ? { collegeId } : {}) } }),
    prisma.student.findMany({ where: studentWhere, include: { department: true, applications: { select: { overallStatus: true } } } }),
    prisma.placementDrive.findMany({
      where: {
        isArchived: false, ...(collegeId ? { collegeId } : {}),
        ...(yearFilter ? { graduationYear: yearFilter } : {}),
        ...(companyFilter ? { companyId: companyFilter } : {}),
        ...(deptFilter ? { eligibleDepartments: { some: { departmentId: deptFilter } } } : {}),
      },
      orderBy: { driveDate: 'desc' },
      include: {
        company: true, rounds: { select: { id: true } }, applications: { select: { overallStatus: true } },
        eligibleDepartments: { include: { department: { select: { code: true } } } },
      },
    }),
    prisma.company.count({ where: { isArchived: false } }),
    prisma.offer.count({ where: collegeId ? { collegeId } : {} }),
    prisma.auditLog.findMany({ where: collegeId ? { collegeId } : {}, orderBy: { createdAt: 'desc' }, take: 6, include: { user: { select: { firstName: true, lastName: true } } } }),
  ]);

  const filteredStudents = search
    ? students.filter((s) => `${s.firstName} ${s.lastName} ${s.studentId} ${s.prnNumber} ${s.department.name}`.toLowerCase().includes(search))
    : students;

  let placed = 0, inProcess = 0, unplaced = 0, eligible = 0;
  const deptYearMap = new Map();

  for (const s of filteredStudents) {
    if (s.placementEligibility) eligible += 1;
    const isPlaced = s.studentStatus === 'PLACED';
    const isActiveProc = !isPlaced && s.applications.some((a) => ['REGISTERED', 'IN_PROGRESS'].includes(a.overallStatus));
    if (isPlaced) placed += 1; else if (isActiveProc) inProcess += 1; else unplaced += 1;

    const key = `${s.departmentId}__${s.graduationYear}`;
    if (!deptYearMap.has(key)) {
      deptYearMap.set(key, { departmentId: s.departmentId, departmentName: s.department.name, departmentCode: s.department.code, academicYear: s.graduationYear, totalStudents: 0, placed: 0, unplaced: 0, inProcess: 0 });
    }
    const row = deptYearMap.get(key);
    row.totalStudents += 1;
    if (isPlaced) row.placed += 1; else if (isActiveProc) row.inProcess += 1; else row.unplaced += 1;
  }

  res.json({
    summary: {
      totalDepartments: departments.length, totalStudents: filteredStudents.length, eligibleStudents: eligible,
      placedStudents: placed, unplacedStudents: unplaced, inProcessStudents: inProcess, totalCompanies: companiesCount,
      activeDrives: drives.filter((d) => ['UPCOMING', 'REGISTRATION_OPEN', 'IN_PROGRESS'].includes(d.status)).length,
      totalOffers: offersCount,
    },
    departmentYearRows: Array.from(deptYearMap.values()).sort((a, b) => a.academicYear - b.academicYear || a.departmentName.localeCompare(b.departmentName)),
    companyDrives: drives
      .filter((d) => !search || `${d.company.name} ${d.jobRole} ${d.driveTitle}`.toLowerCase().includes(search))
      .map((d) => ({
        driveId: d.id, companyName: d.company.name, jobRole: d.jobRole, driveTitle: d.driveTitle,
        graduationYear: d.graduationYear, package: d.package, status: d.status,
        departments: d.eligibleDepartments.map((ed) => ed.department.code).join(', ') || 'All',
        registeredStudents: d.applications.length, roundsCount: d.rounds.length,
        selectedCount: d.applications.filter((a) => ['SELECTED', 'OFFER_RECEIVED', 'OFFER_ACCEPTED'].includes(a.overallStatus)).length,
      })),
    recentActivities: recentLogs.map((l) => ({
      action: l.action, details: l.details, createdAt: l.createdAt,
      actor: l.user ? `${l.user.firstName} ${l.user.lastName}`.trim() : 'System',
    })),
  });
}));

// Charts API
router.get('/charts', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const [students, drives, offers, roundResults] = await Promise.all([
    prisma.student.findMany({ where: { isArchived: false, ...(collegeId ? { collegeId } : {}) }, include: { department: true } }),
    prisma.placementDrive.findMany({ where: { isArchived: false, ...(collegeId ? { collegeId } : {}) }, include: { company: true, applications: true } }),
    prisma.offer.findMany({ where: collegeId ? { collegeId } : {} }),
    prisma.roundResult.findMany({ where: { application: collegeId ? { collegeId } : {} }, include: { driveRound: true } }),
  ]);

  const deptMap = new Map();
  students.forEach((s) => {
    const e = deptMap.get(s.department.code) || { department: s.department.name, code: s.department.code, total: 0, placed: 0 };
    e.total += 1; if (s.studentStatus === 'PLACED') e.placed += 1;
    deptMap.set(s.department.code, e);
  });

  const compMap = new Map();
  drives.forEach((d) => {
    const e = compMap.get(d.company.name) || { company: d.company.name, registered: 0, selected: 0 };
    e.registered += d.applications.length;
    e.selected += d.applications.filter((a) => ['SELECTED', 'OFFER_RECEIVED', 'OFFER_ACCEPTED'].includes(a.overallStatus)).length;
    compMap.set(d.company.name, e);
  });

  const roundMap = new Map();
  roundResults.forEach((rr) => {
    const t = rr.driveRound.roundType;
    const e = roundMap.get(t) || { roundType: t, total: 0, selected: 0, rejected: 0, pending: 0 };
    e.total += 1;
    if (rr.resultStatus === 'SELECTED') e.selected += 1; else if (rr.resultStatus === 'REJECTED') e.rejected += 1; else e.pending += 1;
    roundMap.set(t, e);
  });

  const ctcBuckets = { '3-5 LPA': 0, '5-8 LPA': 0, '8-12 LPA': 0, '12+ LPA': 0 };
  offers.forEach((o) => {
    if (o.ctc < 5) ctcBuckets['3-5 LPA'] += 1;
    else if (o.ctc < 8) ctcBuckets['5-8 LPA'] += 1;
    else if (o.ctc < 12) ctcBuckets['8-12 LPA'] += 1;
    else ctcBuckets['12+ LPA'] += 1;
  });

  res.json({
    departmentPlacement: Array.from(deptMap.values()).map((d) => ({ ...d, percentage: d.total ? Math.round((d.placed / d.total) * 100) : 0 })),
    companySelections: Array.from(compMap.values()),
    roundConversion: Array.from(roundMap.values()),
    packageDistribution: Object.entries(ctcBuckets).map(([range, count]) => ({ range, count })),
  });
}));

// Reports API (JSON / CSV / XLSX)
router.get('/reports', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const type = String(req.query.type || 'student_master');
  let rows = [];

  if (['student_master', 'placed', 'unplaced'].includes(type)) {
    const where = { isArchived: false, ...(collegeId ? { collegeId } : {}) };
    if (type === 'placed') where.studentStatus = 'PLACED';
    if (type === 'unplaced') where.studentStatus = { not: 'PLACED' };
    const list = await prisma.student.findMany({ where, include: { department: true, _count: { select: { applications: true, offers: true } } } });
    rows = list.map((s) => ({ 'Student ID': s.studentId, PRN: s.prnNumber, Name: `${s.firstName} ${s.lastName}`.trim(), Department: s.department.name, Year: s.graduationYear, CGPA: s.cgpa, Status: s.studentStatus, Offers: s._count.offers }));
  } else if (type === 'company_wise') {
    const list = await prisma.placementDrive.findMany({ where: { isArchived: false, ...(collegeId ? { collegeId } : {}) }, include: { company: true, applications: true, rounds: true } });
    rows = list.map((d) => ({ Company: d.company.name, Drive: d.driveTitle, Role: d.jobRole, Year: d.graduationYear, Package: d.package, Rounds: d.rounds.length, Registered: d.applications.length, Selected: d.applications.filter((a) => ['SELECTED', 'OFFER_RECEIVED', 'OFFER_ACCEPTED'].includes(a.overallStatus)).length, Status: d.status }));
  } else if (type === 'salary_package') {
    const list = await prisma.offer.findMany({ where: collegeId ? { collegeId } : {}, include: { student: { include: { department: true } }, company: true }, orderBy: { ctc: 'desc' } });
    rows = list.map((o) => ({ 'Student ID': o.student.studentId, Name: `${o.student.firstName} ${o.student.lastName}`.trim(), Department: o.student.department.code, Company: o.company.name, Designation: o.designation, 'CTC (LPA)': o.ctc, Acceptance: o.acceptanceStatus }));
  } else if (type === 'multiple_offers') {
    const list = await prisma.student.findMany({ where: { isArchived: false, ...(collegeId ? { collegeId } : {}) }, include: { department: true, offers: { include: { company: true } } } });
    rows = list.filter((s) => s.offers.length > 1).map((s) => ({ 'Student ID': s.studentId, Name: `${s.firstName} ${s.lastName}`.trim(), Department: s.department.code, Offers: s.offers.length, Companies: s.offers.map((o) => `${o.company.name} (${o.ctc} LPA)`).join(' | ') }));
  } else if (type === 'round_wise') {
    const list = await prisma.roundResult.findMany({ where: { application: collegeId ? { collegeId } : {} }, include: { driveRound: true, application: { include: { student: { include: { department: true } }, company: true } } } });
    rows = list.map((rr) => ({ Company: rr.application.company.name, Round: `R${rr.driveRound.roundNumber} - ${rr.driveRound.roundName}`, 'Student ID': rr.application.student.studentId, Name: `${rr.application.student.firstName} ${rr.application.student.lastName}`.trim(), Result: rr.resultStatus, Marks: rr.marksObtained ?? '-' }));
  }

  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    return sendSheet(res, rows, `${type}_report`, req.query.format);
  }
  res.json({ type, count: rows.length, rows });
}));

module.exports = router;
