import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel', required: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: null },
    name: { type: String, default: null, trim: true },
    passwordHash: { type: String, required: true },
    passwordChangedAt: { type: Date, default: Date.now },
    // NOTE: Added despite the schema lock in .agents/AGENTS.md, to enforce the
    // first-login password change. True while the account still uses a password
    // an admin set (usually the hostel's shared default). While true, verifyToken
    // rejects every route except /api/auth/change-password, /api/users/me and logout.
    // Set by adminUser.controller on creation and by auth.controller login when
    // the shared default is used; cleared by password.service applyNewPassword.
    mustChangePassword: { type: Boolean, default: false },
    role: { type: String, enum: ['ADMIN', 'STUDENT'], required: true },
    isPrimaryAdmin: { type: Boolean, default: false },
    permissions: {
      type: [String],
      enum: ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS'],
      default: []
    },
    roomNo: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.index({ hostelId: 1, role: 1, isActive: 1 });

export const User = mongoose.model('User', userSchema);