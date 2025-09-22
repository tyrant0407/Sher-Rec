// src/services/userService.js
const Joi = require('joi');
const MongoUserRepository = require('../repositories/implementations/mongoUserRepository');
const RedisCacheRepository = require('../repositories/implementations/redisCacheRepository');
const { AppError } = require('../utils/errors');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/environment');

class UserService {
  constructor() {
    this.userRepository = new MongoUserRepository();
    this.cacheRepository = new RedisCacheRepository();
  }

  // Validation schema for user creation
  createUserSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(8).required(),
    role: Joi.string().valid('Admin', 'Candidate', 'Client').required(),
    name: Joi.string().min(2).required(),
  });

  // Validation schema for user update
  updateUserSchema = Joi.object({
    email: Joi.string().email(),
    name: Joi.string().min(2),
    role: Joi.string().valid('Admin', 'Candidate', 'Client'),
  });

  async register(userData) {
    // Validate input
    const { error } = this.createUserSchema.validate(userData);
    if (error) throw new AppError(error.message, 400);

    // Check if email exists
    const cacheKey = `user:email:${userData.email}`;
    let existingUser = await this.cacheRepository.get(cacheKey);
    if (!existingUser) {
      existingUser = await this.userRepository.findUserByEmail(userData.email);
      if (existingUser) await this.cacheRepository.set(cacheKey, existingUser, 3600); // Cache for 1 hour
    }
    if (existingUser) throw new AppError('Email already exists', 409);

    // Create user
    const user = await this.userRepository.createUser(userData);

    // Cache user by ID and email
    await this.cacheRepository.set(`user:id:${user._id}`, {
      id: user._id,
      email: user.email,
      role: user.role,
      name: user.name,
    }, 3600);
    await this.cacheRepository.set(cacheKey, user, 3600);

    // Generate JWT
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '1h' });

    return { user: { id: user._id, email: user.email, role: user.role, name: user.name }, token };
  }

  async login({ email, password }) {
    // Validate input
    const schema = Joi.object({
      email: Joi.string().email().required(),
      password: Joi.string().required(),
    });
    const { error } = schema.validate({ email, password });
    if (error) throw new AppError(error.message, 400);

    // Find user
    const cacheKey = `user:email:${email}`;
    let user = await this.cacheRepository.get(cacheKey);
    let isFromCache = false;
    
    if (!user) {
      user = await this.userRepository.findUserByEmail(email);
      if (user) {
        // Cache the plain object, not the Mongoose document
        await this.cacheRepository.set(cacheKey, {
          _id: user._id,
          email: user.email,
          password: user.password, // Store hashed password for comparison
          role: user.role,
          name: user.name,
          createdAt: user.createdAt
        }, 3600);
      }
    } else {
      isFromCache = true;
    }
    
    if (!user) throw new AppError('Invalid credentials', 401);

    // Verify password
    let isMatch;
    if (isFromCache) {
      // If from cache, use bcrypt directly
      const bcrypt = require('bcryptjs');
      isMatch = await bcrypt.compare(password, user.password);
    } else {
      // If from database, use the model method
      isMatch = await user.comparePassword(password);
    }
    
    if (!isMatch) throw new AppError('Invalid credentials', 401);

    // Cache user by ID (without password)
    await this.cacheRepository.set(`user:id:${user._id}`, {
      id: user._id,
      email: user.email,
      role: user.role,
      name: user.name,
    }, 3600);

    // Generate JWT
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '1h' });

    return { user: { id: user._id, email: user.email, role: user.role, name: user.name }, token };
}


  async getUser(id) {
    // Check cache first
    const cacheKey = `user:id:${id}`;
    let user = await this.cacheRepository.get(cacheKey);
    if (!user) {
      user = await this.userRepository.findUserById(id);
      if (!user) throw new AppError('User not found', 404);
      await this.cacheRepository.set(cacheKey, {
        id: user._id,
        email: user.email,
        role: user.role,
        name: user.name,
      }, 3600);
    }
    return user;
  }

  async updateUser(id, userData) {
    // Validate input
    const { error } = this.updateUserSchema.validate(userData);
    if (error) throw new AppError(error.message, 400);

    const user = await this.userRepository.updateUser(id, userData);
    if (!user) throw new AppError('User not found', 404);

    // Update cache
    await this.cacheRepository.set(`user:id:${id}`, {
      id: user._id,
      email: user.email,
      role: user.role,
      name: user.name,
    }, 3600);
    if (userData.email) {
      await this.cacheRepository.set(`user:email:${user.email}`, user, 3600);
      if (userData.email !== user.email) {
        await this.cacheRepository.del(`user:email:${userData.email}`);
      }
    }

    return { id: user._id, email: user.email, role: user.role, name: user.name };
  }
}

module.exports = UserService;
