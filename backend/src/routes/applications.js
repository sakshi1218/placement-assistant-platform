const express = require('express');
const prisma = require('../prisma');
const { TPO_STAFF_ROLES, authenticate, requireRoles, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { evaluateEligibility } = require('../utils/eligibility');
const { wrap, findScoped } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// Shared helper to update round results without overwriting previous rounds
async function applyRoundUpdates(round, updates, evaluatorId, advanceNextRound = true) {
  const ordered = round.drive.rounds;
  const idx = ordered.findIndex((r) => r.id === round.id);
  const nextRound = idx >= 0 && idx + 1 < ordered.length ? ordered[idx + 1] : null;
  const isFinal = idx === ordered.length - 1;

  let updatedCount = 0;
  let advancedCount = 0;

  for (const u of updates) {
    if (!u.applicationId || !['PENDING', 'SELECTED', 'REJECTED', 'ABSENT', 'ON_HOLD'].includes(u.resultStatus)) continue;
    const marks = u.marksObtained !== null && u.marksObtained !== undefined && u.marksObtained !== '' ? Number(u.marksObtained) : null;

    await prisma.roundResult.upsert({
      where: { applicationId_driveRoundId: { applicationId: u.applicationId, driveRoundId: round.id } },
      update: { resultStatus: u.resultStatus, marksObtained: marks, remarks: u.remarks || '', evaluatedById: evaluatorId, evaluatedAt: new Date() },
      create: { applicationId: u.applicationId, driveRoundId: round.id, resultStatus: u.resultStatus, marksObtained: marks, remarks: u.remarks || '', evaluatedById: evaluatorId, evaluatedAt: new Date() },
    });
    updatedCount += 1;

    if (u.resultStatus === 'REJECTED') {
      await prisma.application.update({ where: { id: u.applicationId }, data: { overallStatus: 'REJECTED', currentRoundId: round.id } });
    } else if (u.resultStatus === 'SELECTED' && nextRound && advanceNextRound) {
      await prisma.roundResult.upsert({
        where: { applicationId_driveRoundId: { applicationId: u.applicationId, driveRoundId: nextRound.id } },
        update: {},
        create: { applicationId: u.applicationId, driveRoundId: nextRound.id, resultStatus: 'PENDING', remarks: `Advanced from ${round.roundName}` },
      });
      await prisma.application.update({ where: { id: u.applicationId }, data: { overallStatus: 'IN_PROGRESS', currentRoundId: nextRound.id } });
      advancedCount += 1;
    } else if (u.resultStatus === 'SELECTED' && isFinal) {
      await prisma.application.update({ where: { id: u.applicationId }, data: { overallStatus: 'SELECTED', currentRoundId: round.id } });
    }
  }
  return { updatedCount, advancedCount, nextRoundName: nextRound?.roundName || null };
}

router.get('/', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const where = { ...(collegeId ? { collegeId } : {}) };
  if (req.query.drive_id) where.driveId = String(req.query.drive_id);
  if (req.query.overall_status) where.overallStatus = String(req.query.overall_status);

  const apps = await prisma.application.findMany({
    where,
    orderBy: { appliedAt: 'desc' },
    include: {
      student: { include: { department: true } },
      company: true, drive: true, currentRound: true,
      roundResults: { include: { driveRound: true }, orderBy: { driveRound: { roundNumber: 'asc' } } },
    },
  });

  const search = String(req.query.search || '').trim().toLowerCase();
  const filtered = search
    ? apps.filter((a) => `${a.student.firstName} ${a.student.lastName} ${a.student.studentId} ${a.company.name}`.toLowerCase().includes(search))
    : apps;

  res.json({
    total: filtered.length,
    results: filtered.map((a) => ({
      id: a.id, studentId: a.student.id, studentCode: a.student.studentId,
      studentName: `${a.student.firstName} ${a.student.lastName}`.trim(),
      departmentCode: a.student.department.code, graduationYear: a.student.graduationYear,
      companyName: a.company.name, driveId: a.driveId, jobRole: a.drive.jobRole,
      currentRoundName: a.currentRound?.roundName || 'Registered',
      latestResultStatus: a.roundResults.at(-1)?.resultStatus || 'PENDING',
      overallStatus: a.overallStatus,
    })),
  });
}));

router.post('/', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const drive = await findScoped(prisma.placementDrive, req.body.driveId, req.user, res, {
    eligibleDepartments: true, rounds: { orderBy: { roundNumber: 'asc' } },
  });
  if (!drive) return;

  const studentIds = Array.isArray(req.body.studentIds) ? req.body.studentIds : req.body.studentId ? [req.body.studentId] : [];
  if (studentIds.length === 0) return res.status(400).json({ error: 'Select at least one student.' });

  const firstRound = drive.rounds[0] || null;
  const students = await prisma.student.findMany({ where: { id: { in: studentIds }, collegeId: drive.collegeId, isArchived: false } });
  let createdCount = 0;

  for (const stu of students) {
    const exists = await prisma.application.findUnique({ where: { studentId_driveId: { studentId: stu.id, driveId: drive.id } } });
    if (exists) continue;
    await prisma.application.create({
      data: {
        collegeId: drive.collegeId, studentId: stu.id, driveId: drive.id, companyId: drive.companyId,
        currentRoundId: firstRound?.id || null, overallStatus: firstRound ? 'IN_PROGRESS' : 'REGISTERED',
        isEligible: evaluateEligibility(stu, drive).isEligible,
        ...(firstRound ? { roundResults: { create: { driveRoundId: firstRound.id, resultStatus: 'PENDING', remarks: 'Registered for Round 1' } } } : {}),
      },
    });
    createdCount += 1;
  }

  await logAudit({ collegeId: drive.collegeId, userId: req.user.id, action: 'REGISTER_APPLICATIONS', entityType: 'PlacementDrive', entityId: drive.id, details: `Registered ${createdCount} student(s)` });
  res.status(201).json({ createdCount, message: `Registered ${createdCount} student(s).` });
}));

router.get('/round-tracking/list', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const where = {
    ...(req.query.round_id ? { driveRoundId: String(req.query.round_id) } : {}),
    application: { ...(collegeId ? { collegeId } : {}), ...(req.query.drive_id ? { driveId: String(req.query.drive_id) } : {}) },
  };
  const rows = await prisma.roundResult.findMany({
    where,
    orderBy: [{ driveRound: { roundNumber: 'asc' } }, { updatedAt: 'desc' }],
    include: { driveRound: true, application: { include: { company: true, drive: true, student: { include: { department: true } } } } },
  });

  const deptId = String(req.query.department_id || '');
  const resStatus = String(req.query.result_status || '');
  const search = String(req.query.search || '').trim().toLowerCase();

  const base = rows.filter((rr) => {
    const s = rr.application.student;
    if (deptId && s.departmentId !== deptId) return false;
    if (search && !`${s.firstName} ${s.lastName} ${s.studentId} ${rr.application.company.name}`.toLowerCase().includes(search)) return false;
    return true;
  });

  const summary = { total: base.length, selected: 0, rejected: 0, pending: 0, absent: 0, onHold: 0 };
  base.forEach((r) => {
    if (r.resultStatus === 'SELECTED') summary.selected += 1;
    else if (r.resultStatus === 'REJECTED') summary.rejected += 1;
    else if (r.resultStatus === 'ABSENT') summary.absent += 1;
    else if (r.resultStatus === 'ON_HOLD') summary.onHold += 1;
    else summary.pending += 1;
  });

  const final = resStatus ? base.filter((r) => r.resultStatus === resStatus) : base;
  res.json({
    summary,
    results: final.map((rr) => ({
      id: rr.id, applicationId: rr.applicationId, driveRoundId: rr.driveRoundId,
      roundNumber: rr.driveRound.roundNumber, roundName: rr.driveRound.roundName,
      driveId: rr.application.driveId, companyName: rr.application.company.name,
      studentId: rr.application.student.id, studentCode: rr.application.student.studentId,
      studentName: `${rr.application.student.firstName} ${rr.application.student.lastName}`.trim(),
      departmentCode: rr.application.student.department.code, graduationYear: rr.application.student.graduationYear,
      resultStatus: rr.resultStatus, marksObtained: rr.marksObtained, remarks: rr.remarks,
    })),
  });
}));

router.post('/round-results/update', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const { roundId, updates = [], advanceNextRound = true } = req.body;
  const round = await prisma.driveRound.findUnique({
    where: { id: roundId || '' },
    include: { drive: { include: { rounds: { orderBy: { roundNumber: 'asc' } } } } },
  });
  if (!round) return res.status(404).json({ error: 'Interview round not found.' });
  if (!await findScoped(prisma.placementDrive, round.driveId, req.user, res)) return;

  const result = await applyRoundUpdates(round, updates, req.user.id, advanceNextRound);
  await logAudit({ collegeId: round.drive.collegeId, userId: req.user.id, action: 'UPDATE_ROUND_RESULTS', entityType: 'DriveRound', entityId: round.id, details: `Updated ${result.updatedCount} result(s) in ${round.roundName}` });
  res.json({ ...result, message: `Updated ${result.updatedCount} result(s)${result.advancedCount ? ` and advanced ${result.advancedCount} to ${result.nextRoundName}` : ''}.` });
}));

module.exports = router;
