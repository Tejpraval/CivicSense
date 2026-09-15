/**
 * Explicit Mock Authentication Service
 * Mirrors server/src/controllers/authController.js responses
 */
import { getMockUsers, saveMockUsers } from './mockStorage';

const delay = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms));

export const mockRegister = async ({ name, email, password, role = 'citizen' }) => {
  await delay(400);

  if (!name || !email || !password) {
    const error = new Error('Validation Error');
    error.status = 400;
    error.details = ['Name, email, and password are required'];
    throw error;
  }

  const users = getMockUsers();
  const existing = users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existing) {
    const error = new Error('An account with this email address already exists');
    error.status = 409;
    throw error;
  }

  const newUser = {
    _id: `user_${Date.now()}`,
    name,
    email: email.toLowerCase(),
    role: role || 'citizen',
    password,
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  saveMockUsers(users);

  const token = `mock_jwt_token_${newUser._id}_${Date.now()}`;

  return {
    success: true,
    message: 'User registered successfully (Mock Mode)',
    data: {
      user: {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        createdAt: newUser.createdAt
      },
      token
    }
  };
};

export const mockLogin = async ({ email, password }) => {
  await delay(350);

  if (!email || !password) {
    const error = new Error('Validation Error');
    error.status = 400;
    error.details = ['Email and password are required'];
    throw error;
  }

  const users = getMockUsers();
  const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());

  if (!user || user.password !== password) {
    const error = new Error('Invalid credentials');
    error.status = 401;
    throw error;
  }

  const token = `mock_jwt_token_${user._id}_${Date.now()}`;

  return {
    success: true,
    message: 'Login successful (Mock Mode)',
    data: {
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      },
      token
    }
  };
};
