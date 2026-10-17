const mongoose = require('mongoose');
const User = require('../models/User');
const { generateWorkerId } = require('../models/User');

/**
 * @desc    List worker applications
 * @route   GET /api/admin/workers/applications
 * @access  Private (supervisor, admin, authority)
 */
const getWorkerApplications = async (req, res, next) => {
  try {
    const { status, department, page, limit } = req.query;

    const query = {};

    if (status && status !== 'all') {
      query.approvalStatus = status;
    } else if (!status) {
      query.approvalStatus = 'pending';
    } else {
      // status === 'all' -> all users with a worker applicant status
      query.approvalStatus = { $in: ['pending', 'approved', 'rejected'] };
    }

    if (department) {
      query.department = new RegExp(department.trim(), 'i');
    }

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (currentPage - 1) * pageLimit;

    const [applications, total] = await Promise.all([
      User.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pageLimit)
        .select(
          '_id name email mobileNumber isMobileVerified department staffIdentifier workerId role approvalStatus approvedBy approvedAt rejectionReason isActive createdAt'
        )
        .populate('approvedBy', 'name email role')
        .lean(),
      User.countDocuments(query)
    ]);

    res.status(200).json({
      success: true,
      data: applications,
      pagination: {
        total,
        page: currentPage,
        pages: Math.ceil(total / pageLimit) || 1
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Approve a pending field worker application
 * @route   POST /api/admin/workers/:id/approve
 * @access  Private (supervisor, admin)
 */
const approveWorker = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid applicant ID format'
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: `Applicant not found with ID: ${id}`
      });
    }

    if (user.approvalStatus !== 'pending') {
      return res.status(409).json({
        success: false,
        error: `Worker application is not pending (current status: '${user.approvalStatus}')`
      });
    }

    // Invariant: Mobile number must be verified before supervisor approval
    if (!user.isMobileVerified) {
      return res.status(422).json({
        success: false,
        error: 'Applicant mobile number has not been verified. Mobile verification is required before administrative approval.'
      });
    }

    // Generate unique permanent worker identifier server-side
    const workerId = await generateWorkerId();
    const approvedAt = new Date();

    const updatedWorker = await User.findByIdAndUpdate(
      user._id,
      {
        $set: {
          role: 'field_worker',
          workerId,
          approvalStatus: 'approved',
          approvedBy: req.user._id,
          approvedAt,
          isActive: true,
          rejectionReason: null
        }
      },
      { returnDocument: 'after' }
    ).select('-password');

    res.status(200).json({
      success: true,
      message: `Worker application approved successfully. Assigned Worker ID: ${workerId}`,
      data: updatedWorker
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Reject a pending field worker application
 * @route   POST /api/admin/workers/:id/reject
 * @access  Private (supervisor, admin)
 */
const rejectWorker = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid applicant ID format'
      });
    }

    if (!reason || typeof reason !== 'string' || reason.trim().length < 10) {
      return res.status(400).json({
        success: false,
        error: 'Rejection reason is required and must be at least 10 characters long'
      });
    }

    if (reason.trim().length > 2000) {
      return res.status(400).json({
        success: false,
        error: 'Rejection reason cannot exceed 2000 characters'
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: `Applicant not found with ID: ${id}`
      });
    }

    if (user.approvalStatus !== 'pending') {
      return res.status(409).json({
        success: false,
        error: `Worker application is not pending (current status: '${user.approvalStatus}')`
      });
    }

    const updatedWorker = await User.findByIdAndUpdate(
      user._id,
      {
        $set: {
          approvalStatus: 'rejected',
          rejectionReason: reason.trim(),
          isActive: false
        }
      },
      { returnDocument: 'after' }
    ).select('-password');

    res.status(200).json({
      success: true,
      message: 'Worker application rejected successfully',
      data: updatedWorker
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Suspend or activate an approved field worker
 * @route   PATCH /api/admin/workers/:id/status
 * @access  Private (supervisor, admin)
 */
const updateWorkerStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid worker ID format'
      });
    }

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: "Field 'isActive' is required and must be a boolean"
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: `Worker not found with ID: ${id}`
      });
    }

    if (user.role !== 'field_worker' || user.approvalStatus !== 'approved') {
      return res.status(400).json({
        success: false,
        error: 'Status toggle is only applicable to approved field worker accounts'
      });
    }

    const updatedWorker = await User.findByIdAndUpdate(
      user._id,
      { $set: { isActive } },
      { returnDocument: 'after' }
    ).select('-password');

    res.status(200).json({
      success: true,
      message: `Worker account ${isActive ? 'activated' : 'suspended'} successfully`,
      data: updatedWorker
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getWorkerApplications,
  approveWorker,
  rejectWorker,
  updateWorkerStatus
};
