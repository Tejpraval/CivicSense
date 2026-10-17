const mongoose = require('mongoose');

const otpPurposes = [
  'worker_verification',
  'citizen_verification',
  'repair_confirmation'
];

const otpSchema = new mongoose.Schema(
  {
    identifier: {
      type: String,
      required: [true, 'Identifier (mobile or email) is required'],
      trim: true,
      lowercase: true,
      index: true
    },
    otpHash: {
      type: String,
      required: [true, 'OTP hash is required']
    },
    purpose: {
      type: String,
      required: [true, 'OTP purpose is required'],
      enum: {
        values: otpPurposes,
        message: '{VALUE} is not a valid OTP purpose'
      },
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 3
    },
    resendAvailableAt: {
      type: Date,
      required: true
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 } // MongoDB TTL index automatically removes expired OTP records
    },
    consumed: {
      type: Boolean,
      default: false,
      index: true
    }
  },
  {
    timestamps: true
  }
);

// Compound index for querying active OTPs
otpSchema.index({ identifier: 1, purpose: 1, consumed: 1 });

const Otp = mongoose.model('Otp', otpSchema);

module.exports = Otp;
module.exports.otpPurposes = otpPurposes;
