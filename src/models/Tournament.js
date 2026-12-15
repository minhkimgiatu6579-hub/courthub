const { Schema, model } = require('mongoose');

// Giải đấu. teamsCount được tăng/giảm nguyên tử khi đội đăng ký/hủy để không vượt maxTeams.
const schema = new Schema({
  name:        { type: String, required: true, trim: true },
  slug:        { type: String, required: true, unique: true },
  sport:       { type: String, enum: ['badminton', 'pickleball', 'football'], required: true },
  branch:      { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  internal:    { type: Boolean, default: false },          // giải nội bộ (thành viên CourtHub)
  featured:    { type: Boolean, default: false },          // hiện ở đầu trang chủ
  startDate:   { type: String, required: true },           // 'YYYY-MM-DD'
  endDate:     { type: String, required: true },
  regDeadline: { type: String, required: true },
  format:      String,                                     // ví dụ: Đôi nam nữ, loại trực tiếp
  level:       { type: String, enum: ['open', 'beginner', 'intermediate', 'advanced'], default: 'open' },
  teamSize:    { type: Number, default: 2, min: 1 },
  maxTeams:    { type: Number, required: true, min: 2 },
  teamsCount:  { type: Number, default: 0, min: 0 },
  fee:         { type: Number, default: 0 },               // lệ phí mỗi đội
  prize:       String,
  description: String,
  image:       String
}, { timestamps: true });

schema.index({ startDate: 1 });

module.exports = model('Tournament', schema);
