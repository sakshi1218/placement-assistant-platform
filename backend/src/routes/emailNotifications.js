const express = require('express');
const prisma = require('../prisma');
const { TPO_STAFF_ROLES, authenticate, requireRoles, canAccessCollege, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { evaluateEligibility } = require('../utils/eligibility');
const { getDeliveryConfig, formatTemplate, sendBulkEmails } = require('../utils/email');
const { wrap } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate, requireRoles(...TPO_STAFF_ROLES));

async function resolveRecipients(req, data) {
  const drive = data.driveId
    ? await prisma.placementDrive.findUnique({ where: { id: data.driveId }, include: { company: true, eligibleDepartments: true } })
    : null;
  if (drive && !canAccessCollege(req.user, drive.collegeId)) return { students: [], drive: null };

  const collegeId = drive ? drive.collegeId : resolveTenantCollegeId(req, data.collegeId);
  const mode = data.audienceMode || 'CUSTOM_FILTER';
  let students = [];

  if (mode === 'ELIGIBLE_FOR_DRIVE' && drive) {
    const all = await prisma.student.findMany({ where: { collegeId: drive.collegeId, isArchived: false }, include: { department: true }, orderBy: { studentId: 'asc' } });
    const regIds = data.excludeRegistered ? new Set((await prisma.application.findMany({ where: { driveId: drive.id }, select: { studentId: true } })).map((a) => a.studentId)) : new Set();
    students = all.filter((s) => evaluateEligibility(s, drive).isEligible && !regIds.has(s.id));
  } else if (mode === 'DRIVE_APPLICANTS' && drive) {
    const apps = await prisma.application.findMany({ where: { driveId: drive.id }, include: { student: { include: { department: true } } } });
    students = apps.map((a) => a.student);
  } else if (mode === 'MANUAL_SELECT') {
    const ids = data.studentIds || data.selectedStudentIds || [];
    if (ids.length) students = await prisma.student.findMany({ where: { id: { in: ids }, isArchived: false, ...(collegeId ? { collegeId } : {}) }, include: { department: true } });
  } else {
    const where = { isArchived: false, ...(collegeId ? { collegeId } : {}) };
    if (data.departmentId) where.departmentId = data.departmentId;
    if (data.graduationYear) where.graduationYear = Number(data.graduationYear);
    if (data.minCgpa) where.cgpa = { gte: Number(data.minCgpa) };
    if (data.placementStatus === 'PLACED') where.studentStatus = 'PLACED';
    else if (data.placementStatus === 'UNPLACED') where.studentStatus = { not: 'PLACED' };
    students = await prisma.student.findMany({ where, include: { department: true }, orderBy: { studentId: 'asc' } });
  }

  if (Array.isArray(data.selectedStudentIds) && data.selectedStudentIds.length && mode !== 'MANUAL_SELECT') {
    const picked = new Set(data.selectedStudentIds);
    students = students.filter((s) => picked.has(s.id));
  }
  return { students: students.filter((s) => Boolean(s.email)), drive };
}

router.get('/', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const list = await prisma.emailCampaign.findMany({
    where: collegeId ? { collegeId } : {}, orderBy: { createdAt: 'desc' }, take: 30,
    include: { sentBy: { select: { firstName: true, lastName: true } } },
  });
  res.json({ results: list.map((c) => ({ ...c, sentByName: `${c.sentBy.firstName} ${c.sentBy.lastName}`.trim() })) });
}));

router.get('/delivery_status', (_req, res) => {
  const cfg = getDeliveryConfig();
  res.json({ deliveryMode: cfg.deliveryMode, fromEmail: cfg.fromEmail });
});

router.post('/preview_recipients', wrap(async (req, res) => {
  const { students } = await resolveRecipients(req, req.body || {});
  res.json({
    count: students.length,
    deliveryMode: getDeliveryConfig().deliveryMode,
    recipients: students.map((s) => ({
      id: s.id, studentId: s.studentId, fullName: `${s.firstName} ${s.lastName}`.trim(),
      email: s.email, departmentCode: s.department.code, graduationYear: s.graduationYear, cgpa: s.cgpa,
    })),
  });
}));

router.post('/send_bulk', wrap(async (req, res) => {
  const subjectTpl = String(req.body.subject || '').trim();
  const messageTpl = String(req.body.message || '').trim();
  if (!subjectTpl || !messageTpl) return res.status(400).json({ error: 'Subject and message are required.' });

  const { students, drive } = await resolveRecipients(req, req.body || {});
  if (!students.length) return res.status(400).json({ error: 'No matching student recipients found.' });

  const companyName = drive?.company?.name || req.body.customCompanyName || 'Upcoming Recruiting Partner';
  const jobRole = drive?.jobRole || req.body.customJobRole || 'Campus Role';
  const pkg = drive?.package || req.body.customPackage || 'As per company norms';
  const driveDate = drive ? drive.driveDate.toISOString().slice(0, 10) : req.body.customDriveDate || 'To be announced';

  const messages = students.map((s) => {
    const ctx = {
      student_name: `${s.firstName} ${s.lastName}`.trim(), student_id: s.studentId,
      department: s.department?.name || '', year: s.graduationYear, cgpa: s.cgpa,
      company_name: companyName, job_role: jobRole, package: pkg, drive_date: driveDate,
    };
    return { to: s.email, subject: formatTemplate(subjectTpl, ctx), text: formatTemplate(messageTpl, ctx) };
  });

  const result = await sendBulkEmails(messages);
  const collegeId = resolveTenantCollegeId(req, req.body.collegeId) || drive?.collegeId || students[0].collegeId;
  const campaign = await prisma.emailCampaign.create({
    data: {
      collegeId, sentById: req.user.id, driveId: drive?.id || null, subject: subjectTpl, message: messageTpl,
      audienceMode: req.body.audienceMode || 'CUSTOM_FILTER', recipientCount: students.length,
      deliveryMode: result.deliveryMode, status: 'SENT',
    },
  });
  await logAudit({ collegeId, userId: req.user.id, action: 'SEND_BULK_EMAIL', entityType: 'EmailCampaign', entityId: campaign.id, details: `Sent "${subjectTpl}" to ${students.length} students` });
  res.status(201).json({ message: `Sent ${students.length} email(s) via ${result.deliveryMode}.`, recipientCount: students.length, deliveryMode: result.deliveryMode });
}));

module.exports = router;
