const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/user.model');
const emailService = require('../services/email.service');
const { getClientUrl } = require('../utils/getClientUrl');
const {
  normalizeEmailAddress,
  gmailCanonical,
  findUserByEmail
} = require('../utils/emailAddress');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

/** Keep user-typed Gmail dots; only lowercase/trim via express-validator. */
const emailValidator = body('email')
  .isEmail()
  .normalizeEmail({
    gmail_remove_dots: false,
    gmail_remove_subaddress: false,
    gmail_convert_googlemaildotcom: true
  });

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }
  return process.env.JWT_SECRET;
};

const hashToken = token =>
  crypto.createHash('sha256').update(token).digest('hex');

async function issueAndSendVerification(user) {
  const verificationToken = crypto.randomBytes(32).toString('hex');
  user.emailVerificationToken = hashToken(verificationToken);
  user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (!user.emailCanonical) {
    user.emailCanonical = gmailCanonical(user.email);
  }
  await user.save();

  const emailResult = await emailService.sendEmailVerification(
    user.email,
    user.firstName,
    verificationToken,
    getClientUrl()
  );

  if (!emailResult.success) {
    console.error(
      `Verification email failed for ${user.email}:`,
      emailResult.error
    );
  } else {
    console.log(
      `Verification email queued for registered user to=${user.email}`
    );
  }

  return emailResult;
}

function verificationUserPayload(user) {
  return {
    id: user._id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    isVerified: Boolean(user.isVerified)
  };
}

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Register new user
router.post(
  '/register',
  [
    emailValidator,
    body('password').isLength({ min: 6 }),
    body('firstName').optional().trim(),
    body('lastName').optional().trim(),
    body('role')
      .optional()
      .isIn(['applicant', 'employer'])
      .withMessage('Role must be applicant or employer'),
    validate
  ],
  async (req, res) => {
    try {
      const {
        password,
        role,
        firstName,
        lastName,
        phone,
        address,
        gender,
        dob
      } = req.body;

      const email = normalizeEmailAddress(req.body.email);

      const allowedRole =
        role === 'employer' ? 'employer' : 'applicant';

      // Existing account (including Gmail aliases)
      const existingUser = await findUserByEmail(User, email);
      if (existingUser) {
        if (existingUser.isVerified) {
          return res.status(400).json({ message: 'User already exists' });
        }

        // Unverified re-register → resend to the stored inbox
        const emailResult = await issueAndSendVerification(existingUser);
        return res.status(200).json({
          message: emailResult.success
            ? 'Account already registered but unverified. We sent a new verification email — check inbox and spam.'
            : 'Account already registered but unverified. We could not send email — use Resend verification on the login page.',
          requiresVerification: true,
          emailSent: Boolean(emailResult.success),
          emailError: emailResult.success ? undefined : emailResult.error,
          resent: true,
          user: verificationUserPayload(existingUser)
        });
      }

      const user = new User({
        email,
        emailCanonical: gmailCanonical(email),
        password,
        role: allowedRole,
        firstName,
        lastName,
        phoneNumber: phone,
        address: { street: address },
        gender,
        dob: dob ? new Date(dob) : undefined,
        isVerified: false
      });

      await user.save();

      const emailResult = await issueAndSendVerification(user);

      res.status(201).json({
        message: emailResult.success
          ? 'Registration successful! Please check your email to verify your account.'
          : 'Registration successful, but we could not send the verification email. Use Resend verification from the login page.',
        requiresVerification: true,
        emailSent: Boolean(emailResult.success),
        emailError: emailResult.success ? undefined : emailResult.error,
        user: verificationUserPayload(user)
      });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error registering user', error: error.message });
    }
  }
);

// Verify email
router.get('/verify-email/:token', async (req, res) => {
  try {
    const { token } = req.params;
    if (!token || token.length < 16) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification token'
      });
    }

    // Prefer opaque hashed tokens; keep JWT fallback for older emails
    let user = await User.findOne({
      emailVerificationToken: hashToken(token)
    });

    if (
      user &&
      user.emailVerificationExpires &&
      new Date(user.emailVerificationExpires) < new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Verification token has expired',
        expired: true,
        email: user.email
      });
    }

    if (!user) {
      // Legacy JWT verification links
      try {
        const decoded = jwt.verify(token, getJwtSecret());
        user = await findUserByEmail(User, decoded.email);
        if (
          user &&
          user.emailVerificationToken &&
          user.emailVerificationToken !== token
        ) {
          user = null;
        }
      } catch {
        user = null;
      }
    }

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token',
        expired: true
      });
    }

    if (user.isVerified) {
      return res.json({
        success: true,
        message: 'Email already verified',
        alreadyVerified: true,
        user: {
          id: user._id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          isVerified: true
        }
      });
    }

    if (
      user.emailVerificationExpires &&
      user.emailVerificationExpires < new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Verification token has expired',
        expired: true,
        email: user.email
      });
    }

    user.isVerified = true;
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();

    // Welcome email after successful verification (non-blocking for response)
    try {
      await emailService.sendWelcome(user.email, user.firstName, getClientUrl());
    } catch (welcomeErr) {
      console.error('Welcome email failed after verify:', welcomeErr.message);
    }

    res.json({
      success: true,
      message: 'Email verified successfully! You can now log in.',
      user: {
        id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isVerified: true
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error verifying email',
      error: error.message
    });
  }
});

// Resend verification email
router.post('/resend-verification', async (req, res) => {
  try {
    const email = normalizeEmailAddress(req.body?.email);
    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const user = await findUserByEmail(User, email);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: 'Email already verified' });
    }

    const emailResult = await issueAndSendVerification(user);

    if (!emailResult.success) {
      return res.status(500).json({
        success: false,
        emailSent: false,
        message: 'Failed to send verification email',
        error: emailResult.error
      });
    }

    res.json({
      success: true,
      emailSent: true,
      to: user.email,
      message:
        'Verification email sent. Please check your inbox and spam folder.'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error resending verification email',
      error: error.message
    });
  }
});

// Login user — POST only (GET returns helpful JSON for mistaken browser visits)
router.get('/login', (req, res) => {
  res.status(405).json({
    message: 'Use POST /api/auth/login with JSON body: { email, password }'
  });
});

router.post(
  '/login',
  [emailValidator, body('password').exists(), validate],
  async (req, res) => {
    try {
      const { password } = req.body;
      const email = normalizeEmailAddress(req.body.email);

      // Find user (Gmail dots / +tags tolerant)
      const user = await findUserByEmail(User, email);
      if (!user) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

      // Check password
      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

      // Check if email is verified
      if (!user.isVerified) {
        return res.status(403).json({
          message:
            'Please verify your email address before logging in. Check your inbox for the verification link.',
          requiresVerification: true,
          email: user.email
        });
      }

      // Update last login
      user.lastLogin = new Date();
      await user.save();

      // Generate JWT token
      const token = jwt.sign(
        { userId: user._id, role: user.role },
        getJwtSecret(),
        { expiresIn: '24h' }
      );

      res.json({
        message: 'Login successful',
        token,
        user: {
          id: user._id,
          email: user.email,
          role: user.role,
          firstName: user.firstName,
          lastName: user.lastName
        }
      });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error logging in', error: error.message });
    }
  }
);

// Google Sign-In / Sign-Up (find-or-create, returns same JWT shape as login)
router.post(
  '/google',
  [
    body('credential').notEmpty().withMessage('Google credential is required'),
    body('password').optional().isString(),
    validate
  ],
  async (req, res) => {
    try {
      const clientId = process.env.GOOGLE_CLIENT_ID;
      if (!clientId) {
        return res.status(503).json({
          message: 'Google Sign-In is not configured on the server'
        });
      }

      const { credential, password } = req.body;
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: clientId
      });
      const payload = ticket.getPayload();
      if (!payload?.email || !payload.sub) {
        return res.status(401).json({ message: 'Invalid Google credential' });
      }
      if (payload.email_verified === false) {
        return res.status(403).json({
          message: 'Google email is not verified'
        });
      }

      const email = String(payload.email).toLowerCase().trim();
      const googleId = payload.sub;
      const firstName =
        payload.given_name ||
        (payload.name ? String(payload.name).split(' ')[0] : '') ||
        '';
      const lastName =
        payload.family_name ||
        (payload.name
          ? String(payload.name).split(' ').slice(1).join(' ')
          : '') ||
        '';

      let user = await User.findOne({ googleId });
      let isNewUser = false;

      if (!user) {
        const existingByEmail = await findUserByEmail(User, email);
        if (existingByEmail) {
          if (existingByEmail.isActive === false) {
            return res.status(403).json({ message: 'Account is deactivated' });
          }

          // Admin accounts must be linked out-of-band — never auto-link via Google
          if (existingByEmail.role === 'admin') {
            return res.status(403).json({
              message:
                'Admin accounts cannot sign in with Google until an administrator links Google out-of-band. Use email and password.',
              code: 'GOOGLE_ADMIN_LINK_FORBIDDEN'
            });
          }

          // Existing password account: require password to link Google
          if (existingByEmail.password && !existingByEmail.googleId) {
            if (!password) {
              return res.status(409).json({
                message:
                  'An account with this email already exists. Enter your password to link Google Sign-In.',
                requiresLink: true,
                email: existingByEmail.email
              });
            }
            const passwordOk = await existingByEmail.comparePassword(password);
            if (!passwordOk) {
              return res.status(401).json({
                message: 'Incorrect password. Google account was not linked.',
                requiresLink: true,
                email: existingByEmail.email
              });
            }
            existingByEmail.googleId = googleId;
            if (!existingByEmail.firstName && firstName) {
              existingByEmail.firstName = firstName;
            }
            if (!existingByEmail.lastName && lastName) {
              existingByEmail.lastName = lastName;
            }
            existingByEmail.isVerified = true;
            existingByEmail.lastLogin = new Date();
            await existingByEmail.save();
            user = existingByEmail;
          } else if (existingByEmail.googleId) {
            user = existingByEmail;
          } else {
            // Passwordless / incomplete local row — attach Google
            existingByEmail.googleId = googleId;
            existingByEmail.authProvider = 'google';
            if (!existingByEmail.firstName && firstName) {
              existingByEmail.firstName = firstName;
            }
            if (!existingByEmail.lastName && lastName) {
              existingByEmail.lastName = lastName;
            }
            existingByEmail.isVerified = true;
            existingByEmail.lastLogin = new Date();
            await existingByEmail.save();
            user = existingByEmail;
          }
        } else {
          isNewUser = true;
          user = new User({
            email,
            emailCanonical: gmailCanonical(email),
            googleId,
            authProvider: 'google',
            role: 'applicant',
            firstName,
            lastName,
            isVerified: true,
            isActive: true,
            lastLogin: new Date()
          });
          await user.save();
          try {
            await emailService.sendWelcome(
              user.email,
              user.firstName,
              getClientUrl()
            );
          } catch (welcomeErr) {
            console.error(
              'Welcome email failed for Google signup:',
              welcomeErr.message
            );
          }
        }
      } else {
        if (user.isActive === false) {
          return res.status(403).json({ message: 'Account is deactivated' });
        }
        if (user.role === 'admin' && !user.googleId) {
          return res.status(403).json({
            message:
              'Admin accounts cannot sign in with Google until linked out-of-band.',
            code: 'GOOGLE_ADMIN_LINK_FORBIDDEN'
          });
        }
        if (!user.firstName && firstName) user.firstName = firstName;
        if (!user.lastName && lastName) user.lastName = lastName;
        if (!user.password) user.authProvider = 'google';
        if (user.isActive == null) user.isActive = true;
        user.isVerified = true;
        user.lastLogin = new Date();
        await user.save();
      }

      // Refuse Google session for admin if somehow googleId was never intentionally set
      // (admins with googleId already linked out-of-band may sign in)
      if (user.role === 'admin' && !user.googleId) {
        return res.status(403).json({
          message:
            'Admin accounts cannot sign in with Google until linked out-of-band.',
          code: 'GOOGLE_ADMIN_LINK_FORBIDDEN'
        });
      }

      const token = jwt.sign(
        { userId: user._id, role: user.role },
        getJwtSecret(),
        { expiresIn: '24h' }
      );

      res.json({
        message: isNewUser
          ? 'Account created with Google'
          : 'Login successful',
        isNewUser,
        token,
        user: {
          id: user._id,
          email: user.email,
          role: user.role,
          firstName: user.firstName,
          lastName: user.lastName
        }
      });
    } catch (error) {
      console.error('Google auth error:', error.message);
      res.status(401).json({
        message: 'Google authentication failed',
        error: error.message
      });
    }
  }
);

// Forgot password
router.post(
  '/forgot-password',
  [emailValidator, validate],
  async (req, res) => {
    try {
      const email = normalizeEmailAddress(req.body.email);

      const user = await findUserByEmail(User, email);
      // Always return a generic success message to avoid email enumeration
      if (!user) {
        return res.json({
          message:
            'If an account exists for that email, a password reset link has been sent.'
        });
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      user.passwordResetToken = hashToken(resetToken);
      user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
      await user.save();

      const emailResult = await emailService.sendPasswordReset(
        user.email,
        resetToken,
        getClientUrl()
      );

      if (!emailResult.success) {
        // Keep the reset token so a later retry can work once SMTP is fixed,
        // but always return the same generic response (no email enumeration).
        console.error(
          `Password reset email failed for ${user.email}:`,
          emailResult.error
        );
      }

      res.json({
        message:
          'If an account exists for that email, a password reset link has been sent.'
      });
    } catch (error) {
      res.status(500).json({
        message: 'Error processing forgot password request',
        error: error.message
      });
    }
  }
);

// Reset password
router.post(
  '/reset-password',
  [body('token').notEmpty(), body('password').isLength({ min: 6 }), validate],
  async (req, res) => {
    try {
      const { token, password } = req.body;
      const hashed = hashToken(token);

      const user = await User.findOne({
        passwordResetToken: hashed,
        passwordResetExpires: { $gt: new Date() }
      });

      if (!user) {
        return res
          .status(400)
          .json({ message: 'Invalid or expired reset token' });
      }

      user.password = password;
      user.passwordResetToken = undefined;
      user.passwordResetExpires = undefined;
      await user.save();

      res.json({
        message: 'Password reset successfully'
      });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error resetting password', error: error.message });
    }
  }
);

module.exports = router;
