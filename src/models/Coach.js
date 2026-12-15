const { Schema, model } = require('mongoose');

// Hồ sơ huấn luyện viên. Khách đăng ký -> pending, admin duyệt -> approved mới hiện ra.
const schema = new Schema({
  user:            { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  name:            { type: String, required: true, trim: true },
  phone:           { type: String, trim: true },
  sports:          [{ type: String, enum: ['badminton', 'pickleball', 'football'] }],
  branch:          { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  levels:          [{ type: String, enum: ['beginner', 'intermediate', 'advanced'] }],
  pricePerHour:    { type: Number, required: true, min: 0 },
  experienceYears: { type: Number, default: 0, min: 0 },
  bio:             { type: String, maxlength: 500 },
  certificates:    { type: String, maxlength: 200 },
  status:          { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' }
}, { timestamps: true });

schema.index({ status: 1, sports: 1 });

module.exports = model('Coach', schema);
