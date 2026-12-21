import { logger } from './utils/logger';
// server.ts
import http from 'http';
import dotenv from 'dotenv';

dotenv.config();

import { connectDB } from './config/db';
import app from './app';

const httpServer = http.createServer(app);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    httpServer.listen(PORT, () => {
      logger.info('APP', `Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    logger.error('APP', 'Startup failed:', error);
    process.exit(1);
  }
};

startServer();