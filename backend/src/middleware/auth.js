const jwt = require('jsonwebtoken');
const prisma = require('../prisma');

const TPO_STAFF_ROLES = ['TPO', 'ADMINISTRATION'];
const ADMIN_ROLES = ['ADMINISTRATION'];
const ALL_AUTHORIZED_ROLES = ['TPO', 'ADMINISTRATION'];

function getJwtSecret() {
  return process.env.JWT_SECRET || 'placement-assistant-node-jwt-secret-2026';
}

function getRefreshSecret() {
  return process.env.JWT_REFRESH_SECRET || 'placement-assistant-refresh-secret-2026';
}

function signTokens(user) {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    collegeId: user.collegeId || null,
  };
  const access = jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
  const refresh = jwt.sign({ sub: user.id, type: 'refresh' }, getRefreshSecret(), { expiresIn: '7d' });
  return { access, refresh };
}

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    let token = '';
    if (header.startsWith('Bearer ')) {
      token = header.slice(7).trim();
    } else if (req.query.token) {
      token = String(req.query.token).trim();
    }

    if (!token) {
      return res.status(401).json({ error: 'Authentication credentials were not provided.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        college: true,
        department: true,
      },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'User account is inactive or no longer exists.' });
    }

    if (!ALL_AUTHORIZED_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Access restricted to TPO and Administration views only.' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

/**
 * Returns active tenant collegeId:
 * - Central Administration (ADMINISTRATION with collegeId = null) can switch colleges via x-college-id or ?college_id=
 * - College-bound TPO or College Administration is strictly isolated to their own collegeId.
 */
function isCentralAdmin(user) {
  return Boolean(user && user.role === 'ADMINISTRATION' && !user.collegeId);
}

function canAccessCollege(user, targetCollegeId) {
  if (!user) return false;
  if (isCentralAdmin(user)) return true;
  return Boolean(user.collegeId && targetCollegeId && String(user.collegeId) === String(targetCollegeId));
}

function resolveTenantCollegeId(req, explicitCollegeId = null) {
  if (!req.user) return null;
  if (isCentralAdmin(req.user)) {
    const requested =
      explicitCollegeId ||
      req.headers['x-college-id'] ||
      req.query.college_id ||
      (req.body && req.body.collegeId) ||
      null;
    if (!requested || requested === 'ALL' || requested === 'null') return null;
    return String(requested);
  }
  return req.user.collegeId || null;
}

async function logAudit({ collegeId = null, userId = null, action, entityType, entityId = '', details = '' }) {
  try {
    await prisma.auditLog.create({
      data: {
        collegeId,
        userId,
        action,
        entityType,
        entityId: String(entityId || ''),
        details: typeof details === 'string' ? details : JSON.stringify(details),
      },
    });
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

module.exports = {
  TPO_STAFF_ROLES,
  ADMIN_ROLES,
  ALL_AUTHORIZED_ROLES,
  getJwtSecret,
  getRefreshSecret,
  signTokens,
  authenticate,
  requireRoles,
  isCentralAdmin,
  canAccessCollege,
  resolveTenantCollegeId,
  logAudit,
};
