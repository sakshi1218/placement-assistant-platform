const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../prisma');
const { ADMIN_ROLES, TPO_STAFF_ROLES, authenticate, requireRoles, isCentralAdmin, canAccessCollege, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { wrap } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

router.get('/', wrap(async (req, res) => {
  const where = { isArchived: false };
  if (!isCentralAdmin(req.user)) {
    if (!req.user.collegeId) return res.json({ results: [] });
    where.id = req.user.collegeId;
  }
  const results = await prisma.college.findMany({
    where, orderBy: { name: 'asc' },
    include: { _count: { select: { students: true, departments: true, drives: true, users: true } } },
  });
  res.json({ results });
}));

router.post('/', requireRoles(...ADMIN_ROLES), wrap(async (req, res) => {
  if (!isCentralAdmin(req.user)) return res.status(403).json({ error: 'Only Central Administration can register colleges.' });
  const { name, code, city = '', state = '', website = '', email = '', phone = '' } = req.body;
  if (!name || !code) return res.status(400).json({ error: 'College name and code are required.' });
  const created = await prisma.college.create({ data: { name: name.trim(), code: code.trim().toUpperCase(), city, state, website, email, phone } });
  await logAudit({ collegeId: created.id, userId: req.user.id, action: 'CREATE_COLLEGE', entityType: 'College', entityId: created.id, details: `Registered ${created.name}` });
  res.status(201).json(created);
}));

router.get('/departments', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const results = await prisma.department.findMany({
    where: { isArchived: false, ...(collegeId ? { collegeId } : {}) },
    orderBy: [{ collegeId: 'asc' }, { name: 'asc' }],
    include: { college: { select: { id: true, name: true, code: true } }, _count: { select: { students: true } } },
  });
  res.json({ results });
}));

router.post('/departments', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req, req.body.collegeId) || req.user.collegeId;
  const { name, code, hodName = '' } = req.body;
  if (!collegeId || !name || !code) return res.status(400).json({ error: 'College, name, and code are required.' });
  const dept = await prisma.department.create({
    data: { collegeId, name: name.trim(), code: code.trim().toUpperCase(), hodName: hodName.trim() },
    include: { college: { select: { id: true, name: true, code: true } } },
  });
  res.status(201).json(dept);
}));

router.get('/audit-logs', requireRoles(...ADMIN_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const logs = await prisma.auditLog.findMany({
    where: collegeId ? { collegeId } : {}, orderBy: { createdAt: 'desc' }, take: 100,
    include: { college: { select: { name: true, code: true } }, user: { select: { firstName: true, lastName: true, role: true } } },
  });
  res.json({
    results: logs.map((l) => ({
      id: l.id, action: l.action, details: l.details, createdAt: l.createdAt,
      collegeName: l.college ? `${l.college.name} (${l.college.code})` : 'Central Administration',
      actorName: l.user ? `${l.user.firstName} ${l.user.lastName}`.trim() : 'System',
      actorRole: l.user?.role || 'SYSTEM',
    })),
  });
}));

router.get('/users', requireRoles(...ADMIN_ROLES), wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const users = await prisma.user.findMany({
    where: { role: { in: ['TPO', 'ADMINISTRATION'] }, ...(collegeId ? { collegeId } : {}) },
    orderBy: [{ role: 'asc' }, { firstName: 'asc' }],
    include: { college: { select: { id: true, name: true, code: true } } },
  });
  res.json({
    results: users.map((u) => ({
      id: u.id, email: u.email, fullName: `${u.firstName} ${u.lastName}`.trim(),
      role: u.role, collegeId: u.collegeId, collegeName: u.college?.name || 'All Colleges (Central)', isActive: u.isActive,
    })),
  });
}));

router.post('/users', requireRoles(...ADMIN_ROLES), wrap(async (req, res) => {
  const { email, password, firstName, lastName = '', role = 'TPO', phone = '' } = req.body;
  if (!['TPO', 'ADMINISTRATION'].includes(role) || !email || !password || !firstName) {
    return res.status(400).json({ error: 'Valid role (TPO or ADMINISTRATION), email, password, and first name are required.' });
  }
  const reqCol = req.body.collegeId === 'ALL' || !req.body.collegeId ? null : req.body.collegeId;
  const collegeId = isCentralAdmin(req.user) ? reqCol : req.user.collegeId;
  if (role === 'TPO' && !collegeId) return res.status(400).json({ error: 'Assign a college for TPO account.' });

  const created = await prisma.user.create({
    data: { email: email.trim().toLowerCase(), passwordHash: await bcrypt.hash(String(password), 10), firstName: firstName.trim(), lastName: lastName.trim(), role, collegeId, phone: phone.trim(), isActive: true },
    include: { college: true },
  });
  await logAudit({ collegeId, userId: req.user.id, action: 'CREATE_USER', entityType: 'User', entityId: created.id, details: `Created ${role} ${created.email}` });
  res.status(201).json({ id: created.id, email: created.email, role: created.role, collegeName: created.college?.name || 'All Colleges (Central)' });
}));

router.patch('/users/:id', requireRoles(...ADMIN_ROLES), wrap(async (req, res) => {
  const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Account not found.' });
  if (!canAccessCollege(req.user, existing.collegeId) && !isCentralAdmin(req.user)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: { isActive: typeof req.body.isActive === 'boolean' ? req.body.isActive : existing.isActive },
  });
  res.json(updated);
}));

module.exports = router;
