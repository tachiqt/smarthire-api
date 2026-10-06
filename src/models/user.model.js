const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true
    },
    /** Gmail-normalized key (dots/+tags stripped) for alias-safe lookups */
    emailCanonical: {
      type: String,
      trim: true,
      lowercase: true,
      index: true
    },
    password: {
      type: String,
      required: function () {
        return !this.googleId;
      }
    },
    googleId: {
      type: String,
      sparse: true,
      unique: true,
      trim: true
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local'
    },
    role: {
      type: String,
      enum: ['applicant', 'admin', 'employer'],
      required: true
    },
    firstName: String,
    lastName: String,
    phoneNumber: String,
    address: {
      street: String,
      city: String,
      province: String,
      zipCode: String
    },
    gender: String,
    dob: Date,
    summary: String,
    experience: { type: [Object], default: [] },
    education: { type: [Object], default: [] },
    certification: { type: [Object], default: [] },
    profilePicture: String,
    pdsFile: String,
    savedJobs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Job' }],
    activeCareerPaths: [
      { type: mongoose.Schema.Types.ObjectId, ref: 'CareerPath' }
    ],
    completedMilestones: [{ type: mongoose.Schema.Types.ObjectId }],
    careerInterests: [String],
    preferences: {
      employmentType: String,
      workEnvironment: String,
      salaryRange: {
        min: Number,
        max: Number,
        currency: String
      },
      careerInterests: [String],
      skillsToDevelop: [String]
    },
    isVerified: {
      type: Boolean,
      default: false
    },
    emailVerificationToken: {
      type: String
    },
    emailVerificationExpires: {
      type: Date
    },
    passwordResetToken: {
      type: String
    },
    passwordResetExpires: {
      type: Date
    },
    isActive: {
      type: Boolean,
      default: true
    },
    lastLogin: Date,
    createdAt: {
      type: Date,
      default: Date.now
    },
    updatedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

// Hash password before saving (skip Google-only accounts with no password)
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Method to compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ role: 1, isActive: 1 });

module.exports = mongoose.model('User', userSchema);
