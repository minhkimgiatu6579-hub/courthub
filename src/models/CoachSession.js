const { Schema, model } = require('mongoose');

// Buổi học với HLV: khách gửi yêu cầu, HLV nhận hoặc từ chối.
const schema = new Schema({
  coach:     { type: Schema.Types.ObjectId, ref: 'Coach', required: true },
  student:   { type: Schema.Types.ObjectId, ref: 'User', required: true },
  sport:     { type: String, enum: ['badminton', 'pickleball', 'football'], required: true },
  date:      { type: String, required: true },
  startHour: { type: Number, required: true, min: 0, max: 23 },
  price:     Number,
  note:      { type: String, maxlength: 200 },
  status:    { type: String, enum: ['requested', 'accepted', 'declined', 'cancelled'], default: 'requested' },
  isActive:  { type: Boolean, default: true }            // true khi requested/accepted: đang chiếm giờ của HLV
}, { timestamps: true });

schema.pre('validate', function () {
  this.isActive = ['requested', 'accepted'].includes(this.status);
});

// Một HLV không thể có hai buổi cùng giờ (giống cách chống đặt trùng sân)
schema.index({ coach: 1, date: 1, startHour: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
schema.index({ student: 1, date: -1 });

module.exports = model('CoachSession', schema);
