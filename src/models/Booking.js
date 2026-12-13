const { Schema, model } = require('mongoose');

const schema = new Schema({
  court:     { type: Schema.Types.ObjectId, ref: 'Court', required: true },
  user:      { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date:      { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  startHour: { type: Number, required: true, min: 0, max: 23 },
  price:     { type: Number, required: true },
  status:    { type: String, enum: ['pending', 'confirmed', 'cancelled', 'expired'], default: 'pending' },
  isActive:  { type: Boolean, default: true },
  expiresAt: Date
}, { timestamps: true });

schema.pre('validate', function (next) {
  this.isActive = ['pending', 'confirmed'].includes(this.status);
  next();
});

// Chống đặt trùng: mỗi (sân, ngày, giờ) chỉ có tối đa 1 booking đang hoạt động
schema.index(
  { court: 1, date: 1, startHour: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
schema.index({ user: 1, date: -1 });
schema.index({ date: 1, court: 1 });

module.exports = model('Booking', schema);