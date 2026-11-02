const mongoose = require('mongoose');

let listenersRegistered = false;

const connectDB = async () => {
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) {
    console.error('❌ MONGODB_URI is not defined in environment variables');
    process.exit(1);
  }

  const isAtlasSrv = uri.startsWith('mongodb+srv://');
  const isLocalOrStandard = uri.startsWith('mongodb://');
  if (!isAtlasSrv && !isLocalOrStandard) {
    console.error('❌ Invalid MONGODB_URI scheme. Expected mongodb:// or mongodb+srv://');
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      retryWrites: true,
    });

    const dbName = conn.connection.name || conn.connection.db?.databaseName || 'default';
    console.log(
      `✅ MongoDB Connected (${isAtlasSrv ? 'Atlas SRV' : 'Standard'}): host=${conn.connection.host} db=${dbName}`
    );

    if (!listenersRegistered) {
      listenersRegistered = true;

      mongoose.connection.on('error', (err) => {
        console.error('❌ MongoDB connection error:', err.message);
      });

      mongoose.connection.on('disconnected', () => {
        console.warn('⚠️ MongoDB disconnected. Attempting reconnect...');
      });

      mongoose.connection.on('reconnected', () => {
        console.log('✅ MongoDB reconnected');
      });
    }

    return conn;
  } catch (error) {
    console.error(`❌ MongoDB Connection Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
