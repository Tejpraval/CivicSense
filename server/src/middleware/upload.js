const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const storageService = require('../services/storage');

// Maintain backwards compatible directory references for local disk fallback
const PRIVATE_UPLOAD_DIR = path.join(__dirname, '../../uploads/private/reports');
const UPLOAD_DIR = path.join(__dirname, '../../uploads/reports');
const PRIVATE_RESOLUTION_UPLOAD_DIR = path.join(__dirname, '../../uploads/private/resolutions');

const safeEnsureDir = (dirPath) => {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (err) {
    // Non-fatal in cloud environments where S3 object storage is active
  }
};

safeEnsureDir(PRIVATE_UPLOAD_DIR);
safeEnsureDir(UPLOAD_DIR);
safeEnsureDir(PRIVATE_RESOLUTION_UPLOAD_DIR);

// Memory storage: Raw uploaded files remain in RAM until sanitized and verified
const storage = multer.memoryStorage();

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
 * Validates binary magic-byte signatures for JPEG, PNG, and WebP
 * @param {Buffer} buffer
 * @returns {string|null} Detected format or null if invalid
 */
const verifyImageMagicBytes = (buffer) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF (bytes 0-3) ... WEBP (bytes 8-11)
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  return null;
};

/**
 * Middleware wrapper to handle Multer upload, validate magic bytes,
 * sanitize images via Sharp (EXIF stripping, dimension limits, WebP conversion),
 * and store only sanitized files in durable private storage.
 */
const handleReportUpload = (req, res, next) => {
  const uploadMiddleware = upload.array('images', 3);

  uploadMiddleware(req, res, async (err) => {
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

    // Process and sanitize incoming in-memory files
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      const processedFiles = [];

      for (const file of req.files) {
        // 1. Validate binary magic bytes
        const detectedFormat = verifyImageMagicBytes(file.buffer);
        if (!detectedFormat) {
          await cleanupUploadedFiles(processedFiles);
          return res.status(400).json({
            success: false,
            error: 'File Upload Error',
            details: ['Invalid image data: Binary signature does not match JPEG, PNG, or WebP.']
          });
        }

        // 2. Decode and validate dimensions with Sharp
        try {
          const image = sharp(file.buffer);
          const metadata = await image.metadata();

          if ((metadata.width && metadata.width > 4096) || (metadata.height && metadata.height > 4096)) {
            await cleanupUploadedFiles(processedFiles);
            return res.status(400).json({
              success: false,
              error: 'File Upload Error',
              details: [`Image dimensions (${metadata.width}x${metadata.height}) exceed maximum allowed 4096px limit.`]
            });
          }

          // 3. Normalize orientation, strip EXIF metadata, convert to WebP
          const sanitizedBuffer = await image
            .rotate() // Auto-orient based on EXIF orientation tag before stripping
            .webp({ quality: 85 })
            .toBuffer();

          // 4. Persist sanitized file to durable storage abstraction
          const uniqueSuffix = crypto.randomUUID();
          const filename = `evidence-${uniqueSuffix}.webp`;

          const saved = await storageService.saveFile({
            category: 'reports',
            filename,
            buffer: sanitizedBuffer,
            mimeType: 'image/webp'
          });

          processedFiles.push({
            filename: saved.filename,
            category: 'reports',
            originalName: file.originalname,
            path: saved.path,
            size: saved.size,
            mimetype: 'image/webp'
          });
        } catch (procErr) {
          await cleanupUploadedFiles(processedFiles);
          return res.status(400).json({
            success: false,
            error: 'File Upload Error',
            details: [`Failed to decode or process image: ${procErr.message}`]
          });
        }
      }

      // Replace in-memory files with processed file descriptors
      req.files = processedFiles;
    }

    next();
  });
};

/**
 * Middleware wrapper to handle resolution evidence upload (Before / After photos),
 * validate magic bytes, sanitize via Sharp (EXIF/GPS stripping, dimension limits, WebP conversion),
 * and persist files to durable private resolution storage.
 */
const handleResolutionEvidenceUpload = (req, res, next) => {
  const uploadMiddleware = upload.array('images', 3);

  uploadMiddleware(req, res, async (err) => {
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
            details: ['Maximum of 3 images allowed per evidence upload batch.']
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
        details: [err.message || 'Error occurred during evidence image upload']
      });
    }

    // Process and sanitize incoming in-memory files
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      const processedFiles = [];
      const assignmentId = req.params.id;

      for (const file of req.files) {
        // 1. Validate binary magic bytes
        const detectedFormat = verifyImageMagicBytes(file.buffer);
        if (!detectedFormat) {
          await cleanupUploadedFiles(processedFiles);
          return res.status(400).json({
            success: false,
            error: 'File Upload Error',
            details: ['Invalid image data: Binary signature does not match JPEG, PNG, or WebP.']
          });
        }

        // 2. Decode and validate dimensions with Sharp
        try {
          const image = sharp(file.buffer);
          const metadata = await image.metadata();

          if ((metadata.width && metadata.width > 4096) || (metadata.height && metadata.height > 4096)) {
            await cleanupUploadedFiles(processedFiles);
            return res.status(400).json({
              success: false,
              error: 'File Upload Error',
              details: [`Image dimensions (${metadata.width}x${metadata.height}) exceed maximum allowed 4096px limit.`]
            });
          }

          // 3. Normalize orientation, strip EXIF / GPS metadata, convert to WebP
          const sanitizedBuffer = await image
            .rotate() // Auto-orient based on EXIF orientation tag before stripping
            .webp({ quality: 85 })
            .toBuffer();

          // 4. Persist sanitized file to durable resolution storage
          const uniqueSuffix = crypto.randomUUID();
          const filename = `evidence-${uniqueSuffix}.webp`;

          const saved = await storageService.saveFile({
            category: 'resolutions',
            filename,
            buffer: sanitizedBuffer,
            mimeType: 'image/webp'
          });

          processedFiles.push({
            filename: saved.filename,
            category: 'resolutions',
            originalName: file.originalname || 'evidence.webp',
            path: saved.path,
            url: `/api/assignments/${assignmentId}/evidence/${filename}`,
            size: saved.size,
            mimeType: 'image/webp',
            dimensions: {
              width: metadata.width || null,
              height: metadata.height || null
            },
            caption: req.body && req.body.caption ? String(req.body.caption).trim().substring(0, 500) : null,
            uploadedAt: new Date()
          });
        } catch (procErr) {
          await cleanupUploadedFiles(processedFiles);
          return res.status(400).json({
            success: false,
            error: 'File Upload Error',
            details: [`Failed to decode or process image: ${procErr.message}`]
          });
        }
      }

      req.files = processedFiles;
    }

    next();
  });
};

/**
 * Helper to cleanup uploaded files from durable storage if validation or database saving fails
 */
const cleanupUploadedFiles = async (files) => {
  if (!files || !Array.isArray(files) || files.length === 0) return;
  for (const file of files) {
    const filename = file.filename || (typeof file.path === 'string' ? path.basename(file.path) : (typeof file === 'string' ? path.basename(file) : null));
    if (filename) {
      const category = file.category || (file.url && file.url.includes('/evidence/') ? 'resolutions' : null);
      try {
        if (category) {
          await storageService.deleteFile({ category, filename });
        } else {
          await storageService.deleteFile({ category: 'reports', filename });
          await storageService.deleteFile({ category: 'resolutions', filename });
        }
      } catch (unlinkErr) {
        console.warn(`Failed to cleanup orphaned file ${filename}:`, unlinkErr.message);
      }
    }
  }
};

module.exports = {
  handleReportUpload,
  handleResolutionEvidenceUpload,
  cleanupUploadedFiles,
  verifyImageMagicBytes,
  PRIVATE_UPLOAD_DIR,
  PRIVATE_RESOLUTION_UPLOAD_DIR,
  UPLOAD_DIR
};
