const { Schema, model } = require('mongoose');

// "Giữ hàng, nhận tại sân": không có giỏ hàng hay thanh toán online.
module.exports = model('Reservation', new Schema({
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true },
  branch:  { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  status:  { type: String, enum: ['reserved', 'picked', 'cancelled'], default: 'reserved' }
}, { timestamps: true }));
