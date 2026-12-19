const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../prisma');
const {
  ALL_AUTHORIZED_ROLES,
  authenticate,
  signTokens,
  getRefreshSecret,
  logAudit,
} = require('../middleware/auth');

const router = express.Router();

function serializeUser(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: `${user.firstName} ${user.lastName}`.trim(),
    role: user.role,
    collegeId: user.collegeId,
    collegeName: user.college ? user.college.name : null,
    collegeCode: user.college ? user.college.code : null,
    departmentId: user.departmentId,
    departmentName: user.department ? user.department.name : null,
    phone: user.phone,
    isActive: user.isActive,
  };
}

router.post('/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { college: true, department: true },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid credentials or inactive account.' });
    }

    if (!ALL_AUTHORIZED_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Student accounts are disabled in this TPO-only system.' });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const tokens = signTokens(user);
    await logAudit({
      collegeId: user.collegeId,
      userId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      details: `${user.email} signed in (${user.role})`,
    });

    return res.json({
      ...tokens,
      user: serializeUser(user),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to authenticate user.' });
  }
});

router.post('/refresh', async (req, res) => {
  try {
    const refreshToken = String(req.body.refresh || '');
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required.' });
    }
    const decoded = jwt.verify(refreshToken, getRefreshSecret());
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: { college: true, department: true },
    });
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'User not found or inactive.' });
    }
    const tokens = signTokens(user);
    return res.json({ ...tokens, user: serializeUser(user) });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired refresh token.' });
  }
});

router.post('/logout', authenticate, async (req, res) => {
  await logAudit({
    collegeId: req.user.collegeId,
    userId: req.user.id,
    action: 'LOGOUT',
    entityType: 'User',
    entityId: req.user.id,
    details: `${req.user.email} signed out`,
  });
  return res.json({ message: 'Logged out successfully.' });
});

router.get('/me', authenticate, async (req, res) => {
  return res.json({ user: serializeUser(req.user) });
});

module.exports = router;
