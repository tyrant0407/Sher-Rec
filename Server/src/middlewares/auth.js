// src/middlewares/auth.js
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/environment');
const { AppError } = require('../utils/errors');

module.exports = (req, res, next) => {
  let token = null;
  
  // First, check for token in cookies
  if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
    console.log('Token found in cookies:', token);
  } 
  // If no token in cookies, check Authorization header
  else {
    const authHeader = req.headers.authorization;
    console.log('Authorization header:', authHeader);
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
      console.log('Token found in header:', token);
    }
  }
  
  // If no token found in either location
  if (!token) {
    throw new AppError('Authentication token required', 401);
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = { id: decoded.id, role: decoded.role };
    next();
  } catch (error) {
    throw new AppError('Invalid or expired token', 401);
  }
};
