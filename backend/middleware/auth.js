/**
 * Authentication & Role-Based Access Control (RBAC) Middleware
 * MediForecast AI — Government Hospital Medicine Stock-Out Prediction System
 *
 * Roles:
 * - district_admin:      Full access across all district hospitals, approvals, users, scenarios.
 * - procurement_officer: District-wide supply, suppliers, PRs/deliveries, stockout forecasts.
 * - hospital_admin:      Own hospital inventory, consumption, PR creation, incoming transfer requests.
 * - pharmacist:          Own hospital inventory & batches, daily consumption logging, AI insights/simulations.
 */

const crypto = require('crypto');

const PASSWORD_SALT = 'mediforecast-gov-salt-2026';
const JWT_SECRET = process.env.JWT_SECRET || 'mediforecast-dev-secret-change-in-production-2026';

const ROLE_LABELS = {
  district_admin: 'District Administrator',
  hospital_admin: 'Hospital Administrator',
  pharmacist: 'Hospital Pharmacist',
  procurement_officer: 'Procurement Officer',
};

function hashPassword(password) {
  return crypto.createHash('sha256').update(`${PASSWORD_SALT}:${String(password)}`).digest('hex');
}

function verifyPassword(password, storedHash) {
  const computed = hashPassword(password);
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(String(storedHash || '')));
  } catch {
    return false;
  }
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input) {
  let str = String(input).replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

function signToken(payload, expiresInSeconds = 60 * 60 * 24) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
    const payload = JSON.parse(base64UrlDecode(body));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return {
    ...safe,
    roleLabel: safe.roleLabel || ROLE_LABELS[safe.role] || safe.role,
  };
}

function isDistrictWideRole(role) {
  return role === 'district_admin' || role === 'procurement_officer';
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
  req.user = payload;
  return next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Role '${ROLE_LABELS[req.user.role] || req.user.role}' is not authorized for this action.`,
        requiredRoles: allowedRoles,
      });
    }
    return next();
  };
}

function canAccessHospital(user, hospitalId) {
  if (!user) return false;
  if (isDistrictWideRole(user.role) || user.hospitalId === 'ALL') return true;
  return user.hospitalId === hospitalId;
}

function getScopedHospitalFilter(user, requestedHospitalId) {
  if (!user) return null;
  const reqId = (requestedHospitalId || '').trim();
  if (isDistrictWideRole(user.role) || user.hospitalId === 'ALL') {
    return reqId && reqId !== 'ALL' ? reqId : null; // null means all hospitals
  }
  // Hospital-scoped user can ONLY ever see their own hospital
  return user.hospitalId;
}

module.exports = {
  ROLE_LABELS,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  sanitizeUser,
  isDistrictWideRole,
  requireAuth,
  requireRole,
  canAccessHospital,
  getScopedHospitalFilter,
};
