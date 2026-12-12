import mongoose from "mongoose";

const DATABASE_OPTIONS = Object.freeze({
  serverSelectionTimeoutMS: 10_000,
  connectTimeoutMS: 10_000,
});

let connectionPromise = null;

const getDatabaseUri = () => {
  const databaseUri = process.env.MONGODB_URI?.trim();

  if (!databaseUri) {
    throw new Error("MONGODB_URI is not configured.");
  }

  let parsedUri;

  try {
    parsedUri = new URL(databaseUri);
  } catch {
    throw new Error("MONGODB_URI must be a valid MongoDB connection URI.");
  }

  if (
    !["mongodb:", "mongodb+srv:"].includes(parsedUri.protocol) ||
    !parsedUri.hostname
  ) {
    throw new Error(
      "MONGODB_URI must use mongodb:// or mongodb+srv://."
    );
  }

  return databaseUri;
};

const connectDatabase = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (mongoose.connection.readyState === 2) {
    return mongoose.connection.asPromise();
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  const databaseUri = getDatabaseUri();

  connectionPromise = mongoose.connect(
    databaseUri,
    DATABASE_OPTIONS
  );

  try {
    const connection = await connectionPromise;

    console.log(
      `MongoDB connected: ${connection.connection.host}`
    );

    return connection;
  } finally {
    connectionPromise = null;
  }
};

export default connectDatabase;