const path = require('path');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand
} = require('@aws-sdk/client-s3');
const StorageProvider = require('./storageInterface');

/**
 * S3-Compatible Object Storage Provider
 * Supports AWS S3, Cloudflare R2, MinIO, and other S3-compliant object stores.
 */
class S3StorageProvider extends StorageProvider {
  constructor(options = {}) {
    super();
    const isProd = process.env.NODE_ENV === 'production';
    const configuredBucket = options.bucket || process.env.S3_BUCKET_NAME;

    if (!configuredBucket && isProd) {
      throw new Error('S3StorageProvider requires S3_BUCKET_NAME to be configured in production.');
    }

    this.bucket = configuredBucket || 'civicsense-evidence-private';
    this.region = options.region || process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1';
    this.endpoint = options.endpoint || process.env.S3_ENDPOINT || null;
    this.forcePathStyle = options.forcePathStyle !== undefined
      ? options.forcePathStyle
      : (process.env.S3_FORCE_PATH_STYLE === 'true');

    const clientConfig = {
      region: this.region,
      forcePathStyle: this.forcePathStyle
    };

    if (this.endpoint) {
      clientConfig.endpoint = this.endpoint;
    }

    const accessKeyId = options.accessKeyId || process.env.AWS_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = options.secretAccessKey || process.env.AWS_SECRET_ACCESS_KEY || process.env.S3_SECRET_ACCESS_KEY;

    if (accessKeyId && secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId,
        secretAccessKey
      };
    } else if ((accessKeyId && !secretAccessKey) || (!accessKeyId && secretAccessKey)) {
      console.warn('S3StorageProvider: Incomplete credentials provided (both access key and secret key are required).');
    }

    this.s3 = options.s3Client || new S3Client(clientConfig);
  }

  _validateFilename(filename) {
    if (
      !filename ||
      typeof filename !== 'string' ||
      filename.trim() === '' ||
      filename.includes('..') ||
      filename.includes('/') ||
      filename.includes('\\') ||
      path.basename(filename) !== filename
    ) {
      const err = new Error('Path traversal attempt detected or invalid filename');
      err.statusCode = 400;
      throw err;
    }
    return path.basename(filename.trim());
  }

  _getObjectKey(category, filename) {
    const safeFilename = this._validateFilename(filename);
    const subPath = category === 'resolutions' ? 'private/resolutions' : 'private/reports';
    return `${subPath}/${safeFilename}`;
  }

  async saveFile({ category, filename, buffer, mimeType = 'image/webp' }) {
    const safeFilename = this._validateFilename(filename);
    const key = this._getObjectKey(category, safeFilename);

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
      ServerSideEncryption: 'AES256'
    });

    await this.s3.send(command);

    return {
      filename: safeFilename,
      path: key,
      size: buffer.length,
      mimeType,
      provider: 's3'
    };
  }

  async getFileStream({ category, filename }) {
    const safeFilename = this._validateFilename(filename);
    const key = this._getObjectKey(category, safeFilename);

    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key
      });

      const response = await this.s3.send(command);

      return {
        stream: response.Body,
        mimeType: response.ContentType || 'image/webp',
        size: response.ContentLength,
        path: key
      };
    } catch (err) {
      if (err.name === 'NoSuchKey' || err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  async deleteFile({ category, filename }) {
    if (!filename) return false;
    try {
      const safeFilename = this._validateFilename(filename);
      const key = this._getObjectKey(category, safeFilename);

      const command = new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key
      });

      await this.s3.send(command);
      return true;
    } catch (err) {
      console.warn(`S3StorageProvider: Failed to delete object for filename ${filename}:`, err.message);
      return false;
    }
  }

  async fileExists({ category, filename }) {
    if (!filename) return false;
    try {
      const safeFilename = this._validateFilename(filename);
      const key = this._getObjectKey(category, safeFilename);

      const command = new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key
      });

      await this.s3.send(command);
      return true;
    } catch (err) {
      if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
        return false;
      }
      return false;
    }
  }

  getProviderName() {
    return 's3';
  }
}

module.exports = S3StorageProvider;
