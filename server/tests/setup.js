process.env.NODE_ENV = 'test';
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.setTimeout(90000);

const connectTestDB = async () => {
  if (process.env.TEST_MONGODB_URI) {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.TEST_MONGODB_URI);
    }
    return;
  }
  if (!global.__MONGO_INSTANCE__) {
    global.__MONGO_INSTANCE__ = await MongoMemoryServer.create({
      instance: { dbName: 'civicsense_test' }
    });
  }
  const mongoUri = global.__MONGO_INSTANCE__.getUri();
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(mongoUri);
  }
};

const clearTestDB = async () => {
  if (mongoose.connection.readyState !== 0 && mongoose.connection.db) {
    const collections = await mongoose.connection.db.collections();
    for (const collection of collections) {
      await collection.deleteMany({});
    }
  }
};

const disconnectTestDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

module.exports = {
  connectTestDB,
  clearTestDB,
  disconnectTestDB
};
