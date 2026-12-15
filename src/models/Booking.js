const { Schema, model } = require('mongoose');

const schema = new Schema({
  court:     { type: Schema.Types.ObjectId, ref: 'Court', required: true },
  user:      { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date:      { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },   // 'YYYY-MM-DD'
  startHour: { type: Number, required: true, min: 0, max: 23 },                 // mỗi lượt đặt dài 1 giờ
  price:     { type: Number, required: true },                                  // giá lúc đặt (snapshot)
  status:    { type: String, enum: ['pending', 'confirmed', 'cancelled', 'expired'], default: 'pending' },
  isActive:  { type: Boolean, default: true },                                  // true khi đang chiếm slot
  expiresAt: Date,                                                              // hạn giữ chỗ khi pending
  paidAt:    Date,
  code:      { type: String, index: true },                                     // mã đặt sân, cấp khi thanh toán (cả nhóm giờ dùng chung)
  checkedInAt: Date,                                                             // thời điểm khách check-in tại quầy
  group:     String                                                             // các giờ đặt cùng một lần có chung group
}, { timestamps: true });

// isActive luôn đồng bộ với status khi lưu bằng .save() / .create()
schema.pre('validate', function () {
  this.isActive = ['pending', 'confirmed'].includes(this.status);
});

// CHỐNG ĐẶT TRÙNG: mỗi (sân, ngày, giờ) chỉ được có tối đa 1 lượt đặt đang hoạt động.
schema.index(
  { court: 1, date: 1, startHour: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
schema.index({ user: 1, date: -1 });   // "Lịch của tôi"
schema.index({ date: 1, court: 1 });   // bảng tổng quan theo giờ, dashboard

module.exports = model('Booking', schema);
