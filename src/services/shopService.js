const mongoose = require('mongoose');
const Product = require('../models/Product');
const Reservation = require('../models/Reservation');
const Branch = require('../models/Branch');
const { HttpError } = require('../utils/errors');
const { recommend } = require('./racketService');

async function recommendRackets(prefs) {
  const products = await Product.find({ stock: { $gt: 0 } }).lean();
  return recommend(products, prefs, 3);
}

// Giữ hàng: trừ tồn kho nguyên tử (chỉ khi còn hàng), rồi tạo phiếu giữ.
async function reserveProduct(productId, userId, branchId) {
  if (!mongoose.isValidObjectId(productId)) throw new HttpError(404, 'Không tìm thấy sản phẩm');
  if (!mongoose.isValidObjectId(branchId) || !(await Branch.exists({ _id: branchId }))) throw new HttpError(400, 'Vui lòng chọn chi nhánh nhận hàng');
  const p = await Product.findOneAndUpdate({ _id: productId, stock: { $gt: 0 } }, { $inc: { stock: -1 } }, { new: true });
  if (!p) throw new HttpError(409, 'Sản phẩm đã hết hàng');
  const r = await Reservation.create({ product: p._id, user: userId, branch: branchId });
  return { reservation: r, product: p };
}

module.exports = { recommendRackets, reserveProduct };
