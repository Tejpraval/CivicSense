const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Counter = require('./Counter');

const userRoles = ['citizen', 'field_worker', 'supervisor', 'authority', 'admin'];
const userApprovalStatuses = ['none', 'pending', 'approved', 'rejected'];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters']
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        'Please provide a valid email address'
      ]
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    role: {
      type: String,
      enum: {
        values: userRoles,
        message: '{VALUE} is not a valid user role'
      },
      default: 'citizen'
    },
    mobileNumber: {
      type: String,
      trim: true
    },
    isMobileVerified: {
      type: Boolean,
      default: false
    },
    department: {
      type: String,
      trim: true,
      default: null
    },
    staffIdentifier: {
      type: String,
      trim: true,
      default: null
    },
    workerId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true
    },
    approvalStatus: {
      type: String,
      enum: {
        values: userApprovalStatuses,
        message: '{VALUE} is not a valid approval status'
      },
      default: 'none',
      index: true
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: null
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    }
  },
  {
    timestamps: true
  }
);

// Indexes
userSchema.index({ mobileNumber: 1 }, { sparse: true });
userSchema.index({ role: 1, approvalStatus: 1 });

// Hash password before saving if modified
userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare password method
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

/**
 * Generates an atomic sequential worker identifier in format WRK-YYYY-XXXX.
 * @returns {Promise<string>}
 */
const generateWorkerId = async () => {
  const year = new Date().getFullYear();
  const counterId = `worker_ref_${year}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );

  const seqNumber = String(counter.seq).padStart(4, '0');
  return `WRK-${year}-${seqNumber}`;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
module.exports.userRoles = userRoles;
module.exports.userApprovalStatuses = userApprovalStatuses;
module.exports.generateWorkerId = generateWorkerId;
