const LocalStorageProvider = require('./localStorageProvider');
const S3StorageProvider = require('./s3StorageProvider');

let activeStorageProvider = null;

/**
 * Initializes and returns the active storage provider based on environment configuration.
 * Configured via STORAGE_PROVIDER ('local' | 's3' | 's3-compatible').
 */
const getStorageProvider = () => {
  if (!activeStorageProvider) {
    const providerType = (process.env.STORAGE_PROVIDER || 'local').toLowerCase().trim();

    if (providerType === 's3' || providerType === 's3-compatible' || providerType === 'aws') {
      activeStorageProvider = new S3StorageProvider();
    } else {
      activeStorageProvider = new LocalStorageProvider();
    }
  }
  return activeStorageProvider;
};

/**
 * Resets active storage provider instance (useful for testing).
 */
const resetStorageProvider = (customProvider = null) => {
  activeStorageProvider = customProvider;
};

const storageService = {
  saveFile: (params) => getStorageProvider().saveFile(params),
  getFileStream: (params) => getStorageProvider().getFileStream(params),
  deleteFile: (params) => getStorageProvider().deleteFile(params),
  fileExists: (params) => getStorageProvider().fileExists(params),
  getProviderName: () => getStorageProvider().getProviderName(),
  getStorageProvider,
  resetStorageProvider
};

module.exports = storageService;
