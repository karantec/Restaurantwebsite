const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { asyncHandler, HttpError } = require('../middleware');

const sign = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new HttpError(400, 'Email aur password dono chahiye');
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user || !user.active || !(await user.matchPassword(password))) {
    throw new HttpError(401, 'Email ya password galat hai');
  }
  res.json({
    token: sign(user),
    user: { id: user._id, name: user.name, email: user.email, role: user.role, station: user.station },
  });
});

exports.me = asyncHandler(async (req, res) => {
  const u = req.user;
  res.json({ id: u._id, name: u.name, email: u.email, role: u.role, station: u.station });
});

// Owner kitchen staff add kar sakta hai
exports.createStaff = asyncHandler(async (req, res) => {
  const { name, email, password, role = 'kitchen', station = 'all' } = req.body;
  const user = await User.create({ name, email, password, role, station });
  res.status(201).json({ id: user._id, name: user.name, email: user.email, role: user.role });
});

exports.listStaff = asyncHandler(async (req, res) => {
  res.json(await User.find().sort('role name'));
});
