const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Ensure uploads directory exists
const UPLOAD_DIR = path.join(__dirname, '../../uploads/reports');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `evidence-${uniqueSuffix}${ext}`);
  }
});

// File filter for allowed image MIME types and extensions
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_MIME_TYPES.includes(file.mimetype) && ALLOWED_EXTENSIONS.includes(ext)) {
    cb(null, true);
  } else {
    const err = new Error('Invalid file type. Only JPEG, PNG, and WebP images are allowed.');
    err.code = 'INVALID_FILE_TYPE';
    cb(err, false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 3 // Max 3 images
  }
});

/**
 * Middleware wrapper to gracefully handle Multer errors and format standard JSON errors
 */
const handleReportUpload = (req, res, next) => {
  const uploadMiddleware = upload.array('images', 3);

  uploadMiddleware(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            error: 'File Upload Error',
            details: ['File size exceeds 5MB limit. Please upload smaller images.']
          });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({
            success: false,
            error: 'File Upload Error',
            details: ['Maximum of 3 images allowed per report.']
          });
        }
        return res.status(400).json({
          success: false,
          error: 'File Upload Error',
          details: [err.message]
        });
      }

      if (err.code === 'INVALID_FILE_TYPE') {
        return res.status(400).json({
          success: false,
          error: 'File Upload Error',
          details: [err.message]
        });
      }

      return res.status(400).json({
        success: false,
        error: 'File Upload Error',
        details: [err.message || 'Error occurred during image upload']
      });
    }

    next();
  });
};

/**
 * Helper to cleanup uploaded files from disk if validation or database saving fails
 */
const cleanupUploadedFiles = async (files) => {
  if (!files || !Array.isArray(files) || files.length === 0) return;
  for (const file of files) {
    if (file.path && fs.existsSync(file.path)) {
      try {
        await fs.promises.unlink(file.path);
      } catch (unlinkErr) {
        console.warn(`Failed to cleanup orphaned file ${file.path}:`, unlinkErr.message);
      }
    }
  }
};

module.exports = {
  handleReportUpload,
  cleanupUploadedFiles,
  UPLOAD_DIR
};
