const { Schema, model } = require('mongoose');

// "Kèo ghép": người chơi đã đặt sân nhưng thiếu người, đăng lên để người khác tham gia.
const schema = new Schema({
  booking:   { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  host:      { type: Schema.Types.ObjectId, ref: 'User', required: true },
  court:     { type: Schema.Types.ObjectId, ref: 'Court', required: true },
  date:      { type: String, required: true },
  startHour: { type: Number, required: true },
  sport:     { type: String, required: true },
  level:     { type: String, enum: ['beginner', 'intermediate', 'advanced'], default: 'beginner' },
  needed:    { type: Number, required: true, min: 1, max: 10 },
  players:   [{ type: Schema.Types.ObjectId, ref: 'User' }],
  note:      { type: String, maxlength: 200 },
  status:    { type: String, enum: ['open', 'full', 'closed'], default: 'open' }
}, { timestamps: true });

schema.index({ status: 1, date: 1 });

module.exports = model('Match', schema);
