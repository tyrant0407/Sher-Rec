// src/index.js
const express = require('express');
const cookieParser = require('cookie-parser');
const { connectDB } = require('./config/database');
const { connectRedis } = require('./config/redis');
const routes = require('./routes');
const errorHandler = require('./middlewares/errorHandler');
const { PORT } = require('./config/environment');
const logger = require('./utils/logger');

const app = express();

// Middleware
app.use(express.json());
app.use(cookieParser());

// Routes
app.use('/api', routes);

// Error Handler
app.use(errorHandler);

// Start Server
const startServer = async () => {
  await connectDB();
  await connectRedis();
  app.listen(PORT, () => {
    logger.info(`Server running on port ${PORT}`);
  });
};

startServer();
