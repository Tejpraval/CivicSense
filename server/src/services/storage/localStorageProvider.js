const fs = require('fs');
const path = require('path');
const StorageProvider = require('./storageInterface');

/**
 * Local Filesystem Storage Provider
 * Persists private evidence files to local disk / persistent disk volume.
 */
class LocalStorageProvider extends StorageProvider {
  constructor(options = {}) {
    super();
    // Default base upload directory
    const defaultBaseDir = path.resolve(__dirname, '../../../uploads');
    this.baseUploadDir = options.baseDir || process.env.STORAGE_LOCAL_ROOT || defaultBaseDir;

    this.dirs = {
      reports: path.join(this.baseUploadDir, 'private', 'reports'),
      resolutions: path.join(this.baseUploadDir, 'private', 'resolutions'),
      legacyReports: path.join(this.baseUploadDir, 'reports')
    };

    this._ensureDirectories();
  }

  _ensureDirectories() {
    for (const dirPath of Object.values(this.dirs)) {
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }
    }
  }

  _getCategoryDir(category) {
    if (category === 'resolutions') return this.dirs.resolutions;
    return this.dirs.reports;
  }

  _validatePath(category, filename) {
    if (
      !filename ||
      typeof filename !== 'string' ||
      filename.includes('..') ||
      filename.includes('/') ||
      filename.includes('\\') ||
      path.basename(filename) !== filename
    ) {
      const err = new Error('Path traversal attempt detected');
      err.statusCode = 400;
      throw err;
    }

    const safeFilename = path.basename(filename);
    const targetDir = this._getCategoryDir(category);
    const resolvedPath = path.resolve(targetDir, safeFilename);

    if (!resolvedPath.startsWith(targetDir)) {
      const err = new Error('Path traversal attempt detected');
      err.statusCode = 400;
      throw err;
    }

    return { resolvedPath, safeFilename };
  }

  async saveFile({ category, filename, buffer, mimeType = 'image/webp' }) {
    const { resolvedPath, safeFilename } = this._validatePath(category, filename);
    await fs.promises.writeFile(resolvedPath, buffer);

    return {
      filename: safeFilename,
      path: resolvedPath,
      size: buffer.length,
      mimeType,
      provider: 'local'
    };
  }

  async getFileStream({ category, filename }) {
    const { resolvedPath } = this._validatePath(category, filename);

    if (fs.existsSync(resolvedPath)) {
      const stat = await fs.promises.stat(resolvedPath);
      const ext = path.extname(resolvedPath).toLowerCase();
      let mimeType = 'image/webp';
      if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
      else if (ext === '.png') mimeType = 'image/png';

      return {
        stream: fs.createReadStream(resolvedPath),
        mimeType,
        size: stat.size,
        path: resolvedPath
      };
    }

    // Check legacy reports folder for backwards compatibility if category is reports
    if (category === 'reports' || !category) {
      const safeFilename = path.basename(filename);
      const legacyPath = path.resolve(this.dirs.legacyReports, safeFilename);
      if (legacyPath.startsWith(this.dirs.legacyReports) && fs.existsSync(legacyPath)) {
        const stat = await fs.promises.stat(legacyPath);
        const ext = path.extname(legacyPath).toLowerCase();
        let mimeType = 'image/webp';
        if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
        else if (ext === '.png') mimeType = 'image/png';

        return {
          stream: fs.createReadStream(legacyPath),
          mimeType,
          size: stat.size,
          path: legacyPath
        };
      }
    }

    return null;
  }

  async deleteFile({ category, filename }) {
    if (!filename) return false;
    try {
      const safeFilename = path.basename(filename);
      const { resolvedPath } = this._validatePath(category, safeFilename);

      if (fs.existsSync(resolvedPath)) {
        await fs.promises.unlink(resolvedPath);
        return true;
      }
      return false;
    } catch (err) {
      console.warn(`LocalStorageProvider: Failed to delete file ${filename}:`, err.message);
      return false;
    }
  }

  async fileExists({ category, filename }) {
    try {
      const safeFilename = path.basename(filename);
      const { resolvedPath } = this._validatePath(category, safeFilename);
      if (fs.existsSync(resolvedPath)) return true;

      if (category === 'reports') {
        const legacyPath = path.resolve(this.dirs.legacyReports, safeFilename);
        if (legacyPath.startsWith(this.dirs.legacyReports) && fs.existsSync(legacyPath)) return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  getProviderName() {
    return 'local';
  }
}

module.exports = LocalStorageProvider;
