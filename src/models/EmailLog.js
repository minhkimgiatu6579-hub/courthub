const { Schema, model } = require('mongoose');

// Nhật ký email đã gửi (để admin kiểm tra; ở chế độ hộp thư thử có link xem trước)
const schema = new Schema({
  to:         { type: String, required: true },
  subject:    { type: String, required: true },
  kind:       String,                                  // booking-paid, booking-cancelled, lesson, team
  mode:       { type: String, enum: ['gmail', 'smtp', 'ethereal', 'none'] },
  status:     { type: String, enum: ['sent', 'failed'], required: true },
  previewUrl: String,
  error:      String,
  user:       { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

schema.index({ createdAt: -1 });

module.exports = model('EmailLog', schema);
