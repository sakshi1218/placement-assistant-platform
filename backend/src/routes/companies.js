const express = require('express');
const prisma = require('../prisma');
const { TPO_STAFF_ROLES, authenticate, requireRoles, resolveTenantCollegeId, logAudit } = require('../middleware/auth');
const { wrap } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

router.get('/', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const where = { isArchived: false };
  if (req.query.industry) where.industry = String(req.query.industry);
  const search = String(req.query.search || '').trim();
  if (search) where.OR = [{ name: { contains: search } }, { industry: { contains: search } }, { location: { contains: search } }];

  const companies = await prisma.company.findMany({
    where, orderBy: { name: 'asc' },
    include: {
      drives: { where: { isArchived: false, ...(collegeId ? { collegeId } : {}) }, select: { id: true } },
      applications: { where: collegeId ? { collegeId } : {}, select: { overallStatus: true } },
      offers: { where: collegeId ? { collegeId } : {}, select: { id: true } },
    },
  });

  res.json({
    results: companies.map((c) => ({
      id: c.id, name: c.name, industry: c.industry, website: c.website, location: c.location,
      hrName: c.hrName, hrEmail: c.hrEmail, hrPhone: c.hrPhone,
      drivesCount: c.drives.length, applicationsCount: c.applications.length,
      selectedCount: c.applications.filter((a) => ['SELECTED', 'OFFER_RECEIVED', 'OFFER_ACCEPTED'].includes(a.overallStatus)).length,
      offersCount: c.offers.length,
    })),
  });
}));

router.post('/', requireRoles(...TPO_STAFF_ROLES), wrap(async (req, res) => {
  const b = req.body;
  if (!b.name) return res.status(400).json({ error: 'Company name is required.' });
  const created = await prisma.company.create({
    data: { name: b.name.trim(), industry: b.industry || 'IT & Software', website: b.website || '', location: b.location || '', hrName: b.hrName || '', hrEmail: b.hrEmail || '', hrPhone: b.hrPhone || '' },
  });
  await logAudit({ collegeId: req.user.collegeId, userId: req.user.id, action: 'CREATE_COMPANY', entityType: 'Company', entityId: created.id, details: `Added ${created.name}` });
  res.status(201).json(created);
}));

router.get('/:id', wrap(async (req, res) => {
  const collegeId = resolveTenantCollegeId(req);
  const company = await prisma.company.findUnique({
    where: { id: req.params.id },
    include: {
      drives: { where: { isArchived: false, ...(collegeId ? { collegeId } : {}) }, orderBy: { driveDate: 'desc' } },
      applications: { where: collegeId ? { collegeId } : {}, select: { overallStatus: true } },
      offers: { where: collegeId ? { collegeId } : {}, select: { id: true } },
    },
  });
  if (!company) return res.status(404).json({ error: 'Company not found.' });
  res.json({
    ...company,
    stats: {
      totalRegistered: company.applications.length,
      selected: company.applications.filter((a) => ['SELECTED', 'OFFER_RECEIVED', 'OFFER_ACCEPTED'].includes(a.overallStatus)).length,
      rejected: company.applications.filter((a) => a.overallStatus === 'REJECTED').length,
      offers: company.offers.length,
    },
  });
}));

module.exports = router;
