const roleCheck = (...allowedRoles) => {
  const normalizedAllowed = allowedRoles.map((r) => String(r).trim().toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    const userRole = String(req.user.role || '').trim().toLowerCase();
    if (!normalizedAllowed.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${normalizedAllowed.join(' or ')}`
      });
    }
    next();
  };
};

module.exports = roleCheck;
