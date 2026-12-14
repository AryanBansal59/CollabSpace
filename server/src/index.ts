import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { createServer } from 'http';

import authRoutes from './routes/auth';
import documentRoutes from './routes/documents';
import workspaceRoutes from './routes/workspaces';
import commentRoutes from './routes/comments';
import { setupYjsWebSocketServer } from './ws/yjsServer';
import { errorHandler } from './middleware/errorHandler';
import CollabDocument from './models/Document';

dotenv.config();

const app = express();
const httpServer = createServer(app);

// Middleware
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim());

app.use(cors({
  origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/comments', commentRoutes);

// Error handler
app.use(errorHandler);

// Connect to MongoDB
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/collab-workspace';

mongoose
  .connect(MONGODB_URI)
  .then(async () => {
    console.log('✅ MongoDB connected');
    try {
      await CollabDocument.updateMany({ shareToken: null }, { $unset: { shareToken: 1 } });
      await CollabDocument.syncIndexes();
      console.log('✅ Document indexes synced');
    } catch (syncErr: unknown) {
      const e = syncErr as Error;
      console.error('⚠️  Failed to sync Document indexes:', e.message);
    }
  })
  .catch((err) => {
    console.error('❌ MongoDB connection error:', err.message);
    console.log('⚠️  Server running without database — some features will be unavailable');
  });

// Start HTTP server (REST API)
const PORT = parseInt(process.env.PORT || '4000', 10);
httpServer.listen(PORT, () => {
  console.log(`🚀 REST API server running on http://localhost:${PORT}`);
});

// Attach Yjs WebSocket to the HTTP server (and optional WS_PORT in non-production)
const wsPort = process.env.WS_PORT
  ? parseInt(process.env.WS_PORT, 10)
  : process.env.NODE_ENV !== 'production'
    ? 4001
    : undefined;
setupYjsWebSocketServer(httpServer, wsPort !== PORT ? wsPort : undefined);
