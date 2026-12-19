const express = require('express');
const prisma = require('../prisma');
const { TPO_STAFF_ROLES, authenticate, requireRoles, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { evaluateEligibility } = require('../utils/eligibility');
const { wrap, findScoped } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

function countRound(results) {
  const s = { total: results.length, selected: 0, rejected: 0, pending: 0, absent: 0 };
  results.forEach((r) => {
    if (r.resultStatus === 'SELECTED') s.selected += 1;
    else if (r.resultStatus === 'REJECTED') s.rejected += 1;
    else if (r.resultStatus === 'ABSENT') s.absent += 1;
    else s.pending += 1;
  });
  return s;
}

router.get('/', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const where = { isArchived: false, ...(collegeId ? { collegeId } : {}) };
  if (req.query.company_id) where.companyId = String(req.query.company_id);
  if (req.query.graduation_year) where.graduationYear = Number(req.query.graduation_year);
  if (req.query.status) where.status = String(req.query.status);

  const drives = await prisma.placementDrive.findMany({
    where,
    orderBy: { driveDate: 'desc' },
    include: {
      company: { select: { name: true, industry: true } },
      eligibleDepartments: { include: { department: { select: { id: true, name: true, code: true } } } },
      rounds: { orderBy: { roundNumber: 'asc' }, include: { results: { select: { resultStatus: true } } } },
      _count: { select: { applications: true } },
    },
  });

  res.json({
    results: drives.map((d) => ({
      id: d.id, collegeId: d.collegeId, companyId: d.companyId, companyName: d.company.name,
      driveTitle: d.driveTitle, jobRole: d.jobRole, package: d.package, vacancies: d.vacancies,
      minCgpa: d.minCgpa, maxActiveBacklogs: d.maxActiveBacklogs, graduationYear: d.graduationYear,
      driveDate: d.driveDate, status: d.status,
      eligibleDepartments: d.eligibleDepartments.map((ed) => ed.department),
      registeredCount: d._count.applications, roundsCount: d.rounds.length,
      rounds: d.rounds.map((r) => ({ id: r.id, roundNumber: r.roundNumber, roundName: r.roundName, roundType: r.roundType, ...countRound(r.results) })),
    })),
  });
}));

router.post('/', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req, req.body.collegeId) || req.user.collegeId;
  const b = req.body;
  if (!collegeId || !b.companyId || !b.driveTitle || !b.jobRole) {
    return res.status(400).json({ error: 'College, Company, Drive Title, and Job Role are required.' });
  }
  const rounds = Array.isArray(b.rounds) && b.rounds.length ? b.rounds : [
    { roundNumber: 1, roundName: 'Aptitude Test', roundType: 'APTITUDE', maxMarks: 100, passingMarks: 50 },
    { roundNumber: 2, roundName: 'Technical Interview', roundType: 'TECHNICAL', maxMarks: 100, passingMarks: 60 },
    { roundNumber: 3, roundName: 'HR Interview', roundType: 'HR', maxMarks: 50, passingMarks: 30 },
  ];

  const created = await prisma.placementDrive.create({
    data: {
      collegeId, companyId: b.companyId, driveTitle: b.driveTitle.trim(), jobRole: b.jobRole.trim(),
      package: b.package || '6.5 LPA', minCtc: Number(b.minCtc || 6.5), maxCtc: Number(b.maxCtc || 8.0),
      vacancies: Number(b.vacancies || 10), minCgpa: Number(b.minCgpa || 6.5),
      maxActiveBacklogs: Number(b.maxActiveBacklogs || 0), graduationYear: Number(b.graduationYear || 2026),
      registrationDeadline: new Date(b.registrationDeadline || Date.now() + 7 * 86400000),
      driveDate: new Date(b.driveDate || Date.now() + 10 * 86400000), status: b.status || 'REGISTRATION_OPEN',
      eligibleDepartments: { create: (b.departmentIds || []).map((departmentId) => ({ departmentId })) },
      rounds: { create: rounds.map((r, idx) => ({ roundNumber: Number(r.roundNumber || idx + 1), roundName: String(r.roundName).trim(), roundType: r.roundType || 'TECHNICAL', maxMarks: Number(r.maxMarks || 100), passingMarks: Number(r.passingMarks || 50) })) },
    },
    include: { company: true, rounds: true },
  });
  await logAudit({ collegeId, userId: req.user.id, action: 'CREATE_DRIVE', entityType: 'PlacementDrive', entityId: created.id, details: `Created ${created.driveTitle}` });
  res.status(201).json(created);
}));

router.get('/:id', wrap(async (req, res) => {
  const drive = await findScoped(prisma.placementDrive, req.params.id, req.user, res, {
    college: true, company: true,
    eligibleDepartments: { include: { department: true } },
    rounds: {
      orderBy: { roundNumber: 'asc' },
      include: { results: { include: { application: { include: { student: { include: { department: true } } } } } } },
    },
  });
  if (!drive) return;

  res.json({
    id: drive.id, collegeId: drive.collegeId, collegeName: drive.college.name,
    companyId: drive.companyId, companyName: drive.company.name, driveTitle: drive.driveTitle,
    jobRole: drive.jobRole, package: drive.package, minCgpa: drive.minCgpa,
    maxActiveBacklogs: drive.maxActiveBacklogs, graduationYear: drive.graduationYear, status: drive.status,
    eligibleDepartments: drive.eligibleDepartments.map((ed) => ed.department),
    rounds: drive.rounds.map((r) => ({
      id: r.id, roundNumber: r.roundNumber, roundName: r.roundName, roundType: r.roundType,
      ...countRound(r.results),
      results: r.results.map((rr) => ({
        id: rr.id, applicationId: rr.applicationId, studentId: rr.application.student.id,
        studentCode: rr.application.student.studentId, prnNumber: rr.application.student.prnNumber,
        studentName: `${rr.application.student.firstName} ${rr.application.student.lastName}`.trim(),
        departmentCode: rr.application.student.department.code, graduationYear: rr.application.student.graduationYear,
        cgpa: rr.application.student.cgpa, resultStatus: rr.resultStatus, marksObtained: rr.marksObtained, remarks: rr.remarks,
      })),
    })),
  });
}));

router.post('/:id/eligibility', wrap(async (req, res) => {
  const drive = await findScoped(prisma.placementDrive, req.params.id, req.user, res, { eligibleDepartments: true, company: true });
  if (!drive) return;

  const [students, apps] = await Promise.all([
    prisma.student.findMany({ where: { collegeId: drive.collegeId, isArchived: false }, include: { department: true }, orderBy: { cgpa: 'desc' } }),
    prisma.application.findMany({ where: { driveId: drive.id }, select: { studentId: true } }),
  ]);
  const regSet = new Set(apps.map((a) => a.studentId));
  const eligible = [], ineligible = [];

  for (const s of students) {
    const check = evaluateEligibility(s, drive);
    const row = {
      id: s.id, studentId: s.studentId, fullName: `${s.firstName} ${s.lastName}`.trim(),
      departmentCode: s.department.code, cgpa: s.cgpa, alreadyRegistered: regSet.has(s.id), reasons: check.reasons,
    };
    (check.isEligible ? eligible : ineligible).push(row);
  }

  res.json({
    driveId: drive.id, companyName: drive.company.name,
    criteria: { minCgpa: drive.minCgpa, maxActiveBacklogs: drive.maxActiveBacklogs, graduationYear: drive.graduationYear },
    eligibleCount: eligible.length, ineligibleCount: ineligible.length, eligible, ineligible,
  });
}));

router.post('/:id/rounds', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const drive = await findScoped(prisma.placementDrive, req.params.id, req.user, res, { rounds: { orderBy: { roundNumber: 'desc' } } });
  if (!drive) return;
  const nextNum = drive.rounds.length ? drive.rounds[0].roundNumber + 1 : 1;
  const created = await prisma.driveRound.create({
    data: {
      driveId: drive.id, roundNumber: Number(req.body.roundNumber || nextNum),
      roundName: String(req.body.roundName || `Round ${nextNum}`).trim(),
      roundType: req.body.roundType || 'TECHNICAL', maxMarks: Number(req.body.maxMarks || 100),
      passingMarks: Number(req.body.passingMarks || 50),
    },
  });
  res.status(201).json(created);
}));

module.exports = router;
