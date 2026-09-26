/**
 * Storage Service Provider Interface
 * Defines the contract for private evidence image storage providers in CivicSense.
 */
class StorageProvider {
  /**
   * Saves a file buffer to storage.
   * @param {Object} params
   * @param {string} params.category - 'reports' or 'resolutions'
   * @param {string} params.filename - Unique filename (e.g. evidence-<uuid>.webp)
   * @param {Buffer} params.buffer - Sanitized image buffer
   * @param {string} params.mimeType - MIME type (e.g. 'image/webp')
   * @returns {Promise<{ filename: string, path: string, size: number, mimeType: string, provider: string }>}
   */
  async saveFile({ category, filename, buffer, mimeType }) {
    throw new Error('saveFile() must be implemented by storage provider');
  }

  /**
   * Retrieves a readable stream of the file from storage.
   * @param {Object} params
   * @param {string} params.category - 'reports' or 'resolutions'
   * @param {string} params.filename - Unique filename
   * @returns {Promise<{ stream: NodeJS.ReadableStream, mimeType: string, size?: number }|null>}
   */
  async getFileStream({ category, filename }) {
    throw new Error('getFileStream() must be implemented by storage provider');
  }

  /**
   * Deletes a file from storage.
   * @param {Object} params
   * @param {string} params.category - 'reports' or 'resolutions'
   * @param {string} params.filename - Unique filename or path
   * @returns {Promise<boolean>}
   */
  async deleteFile({ category, filename }) {
    throw new Error('deleteFile() must be implemented by storage provider');
  }

  /**
   * Checks if a file exists in storage.
   * @param {Object} params
   * @param {string} params.category - 'reports' or 'resolutions'
   * @param {string} params.filename - Unique filename
   * @returns {Promise<boolean>}
   */
  async fileExists({ category, filename }) {
    throw new Error('fileExists() must be implemented by storage provider');
  }

  /**
   * Returns provider identifier.
   * @returns {string}
   */
  getProviderName() {
    return 'abstract';
  }
}

module.exports = StorageProvider;
