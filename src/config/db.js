import mongoose from "mongoose";

// Cache the connection so serverless invocations (Vercel) reuse it instead of reconnecting.
let cached = globalThis.__hptcMongo;
if (!cached) cached = globalThis.__hptcMongo = { conn: null, promise: null };

export async function connectDB() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing from the environment variables");
  if (cached.conn) return cached.conn;
  if (!cached.promise) {
    mongoose.set("bufferCommands", false);
    cached.promise = mongoose
      .connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000, maxPoolSize: 5 })
      .then((m) => m)
      .catch((err) => { cached.promise = null; throw err; });
  }
  cached.conn = await cached.promise;
  console.log("MongoDB connected");
  return cached.conn;
}
