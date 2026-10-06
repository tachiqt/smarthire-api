const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

/**
 * @param {{ allowQueryToken?: boolean }} [options]
 * allowQueryToken: only for document file downloads (img/a cannot send Authorization).
 * Default false — Bearer header only for normal API sessions.
 */
const createAuth = (options = {}) => {
  const { allowQueryToken = false } = options;

  return async (req, res, next) => {
    try {
      let token = req.header('Authorization')?.replace(/^Bearer\s+/i, '');
      if (
        !token &&
        allowQueryToken &&
        typeof req.query.access_token === 'string'
      ) {
        token = req.query.access_token;
      }

      if (!token) {
        return res.status(401).json({ message: 'Authentication required' });
      }

      if (!process.env.JWT_SECRET) {
        console.error('JWT_SECRET is not configured');
        return res
          .status(500)
          .json({ message: 'Server authentication misconfigured' });
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      // Do not require isActive:true in the query — Firestore ODM may omit schema
      // defaults, so Google-created users can have isActive undefined.
      const user = await User.findOne({ _id: decoded.userId });

      if (!user || user.isActive === false) {
        return res.status(401).json({ message: 'User not found or inactive' });
      }

      req.user = user;
      req.token = token;
      next();
    } catch (error) {
      res.status(401).json({ message: 'Invalid token' });
    }
  };
};

const auth = createAuth({ allowQueryToken: false });

/** Document/PDF file routes used via <a>/<iframe> (no Authorization header). */
const authDocumentFile = createAuth({ allowQueryToken: true });

const authorize = (...roles) => {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      return res.status(403).json({
        message: 'You do not have permission to perform this action'
      });
    }
    next();
  };
};

module.exports = { auth, authDocumentFile, authorize, createAuth };
