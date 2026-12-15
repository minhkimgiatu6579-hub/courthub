const { Schema, model } = require('mongoose');

const schema = new Schema({
  tournament: { type: Schema.Types.ObjectId, ref: 'Tournament', required: true },
  user:       { type: Schema.Types.ObjectId, ref: 'User', required: true },
  teamName:   { type: String, required: true, trim: true, maxlength: 40 },
  teamKey:    { type: String, required: true },          // tên đội viết thường, để chống trùng tên
  members:    [{ type: String, trim: true, maxlength: 40 }],
  phone:      { type: String, trim: true },
  note:       { type: String, maxlength: 200 },
  status:     { type: String, enum: ['registered', 'cancelled'], default: 'registered' },
  isActive:   { type: Boolean, default: true }
}, { timestamps: true });

// Mỗi tài khoản chỉ đăng ký một đội cho mỗi giải, và tên đội không trùng trong cùng giải
schema.index({ tournament: 1, user: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
schema.index({ tournament: 1, teamKey: 1 }, { unique: true, partialFilterExpression: { isActive: true } });

module.exports = model('TeamRegistration', schema);
