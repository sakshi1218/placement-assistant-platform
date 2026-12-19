const express = require('express');
const prisma = require('../prisma');
const { TPO_STAFF_ROLES, authenticate, requireRoles, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { wrap, findScoped } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

router.get('/', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const where = { ...(collegeId ? { collegeId } : {}) };
  if (req.query.acceptance_status) where.acceptanceStatus = String(req.query.acceptance_status);

  const offers = await prisma.offer.findMany({
    where, orderBy: { offerDate: 'desc' },
    include: { student: { include: { department: true } }, company: true, college: { select: { code: true } } },
  });
  const search = String(req.query.search || '').trim().toLowerCase();
  const list = search ? offers.filter((o) => `${o.student.firstName} ${o.student.lastName} ${o.company.name} ${o.designation}`.toLowerCase().includes(search)) : offers;

  res.json({
    total: list.length,
    results: list.map((o) => ({
      id: o.id, studentId: o.studentId, studentCode: o.student.studentId,
      studentName: `${o.student.firstName} ${o.student.lastName}`.trim(),
      departmentName: o.student.department.name, companyName: o.company.name,
      designation: o.designation, ctc: o.ctc, jobLocation: o.jobLocation,
      offerDate: o.offerDate, acceptanceStatus: o.acceptanceStatus,
    })),
  });
}));

router.post('/', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const b = req.body;
  const student = await findScoped(prisma.student, b.studentId || '', req.user, res);
  if (!student) return;
  if (!b.companyId || !b.designation || b.ctc === undefined) {
    return res.status(400).json({ error: 'Student, Company, Designation, and CTC are required.' });
  }

  const created = await prisma.offer.create({
    data: {
      collegeId: student.collegeId, studentId: student.id, companyId: b.companyId,
      applicationId: b.applicationId || null, designation: b.designation.trim(), ctc: Number(b.ctc),
      jobLocation: (b.jobLocation || '').trim(), acceptanceStatus: b.acceptanceStatus || 'RECEIVED',
    },
    include: { company: true },
  });

  if (['ACCEPTED', 'JOINED'].includes(created.acceptanceStatus)) {
    await prisma.student.update({ where: { id: student.id }, data: { studentStatus: 'PLACED' } });
  }
  await logAudit({ collegeId: student.collegeId, userId: req.user.id, action: 'CREATE_OFFER', entityType: 'Offer', entityId: created.id, details: `${created.company.name} (${created.ctc} LPA) for ${student.studentId}` });
  res.status(201).json(created);
}));

router.patch('/:id', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const existing = await findScoped(prisma.offer, req.params.id, req.user, res);
  if (!existing) return;
  const nextStatus = req.body.acceptanceStatus || existing.acceptanceStatus;
  const updated = await prisma.offer.update({ where: { id: existing.id }, data: { acceptanceStatus: nextStatus } });
  if (['ACCEPTED', 'JOINED'].includes(nextStatus)) {
    await prisma.student.update({ where: { id: existing.studentId }, data: { studentStatus: 'PLACED' } });
  }
  res.json(updated);
}));

module.exports = router;
