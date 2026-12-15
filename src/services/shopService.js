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

const isId = (id) => mongoose.isValidObjectId(id);

// Phiếu giữ hàng của một khách (mới nhất trước).
async function myReservations(userId) {
  return Reservation.find({ user: userId }).populate('product').populate('branch').sort({ createdAt: -1 }).limit(50).lean();
}

// Danh sách phiếu cho admin, lọc theo trạng thái và chi nhánh.
async function listReservations({ status, branch } = {}) {
  const filter = {};
  if (['reserved', 'picked', 'cancelled'].includes(status)) filter.status = status;
  if (branch && isId(branch)) filter.branch = branch;
  return Reservation.find(filter).populate('product').populate('branch').populate('user', 'name email phone')
    .sort({ createdAt: -1 }).limit(200).lean();
}

// Khách đã nhận vợt: chỉ chuyển được từ "đang giữ" (cập nhật nguyên tử, bấm hai lần không sao).
async function markPicked(id) {
  if (!isId(id)) throw new HttpError(404, 'Không tìm thấy phiếu giữ hàng');
  const r = await Reservation.findOneAndUpdate({ _id: id, status: 'reserved' }, { $set: { status: 'picked' } }, { new: true });
  if (!r) throw new HttpError(409, 'Phiếu này đã được xử lý trước đó');
  return r;
}

// Hủy phiếu (khách tự hủy, hoặc admin hủy): chỉ hủy phiếu đang giữ, rồi trả lại 1 cây vào kho.
async function cancelReservation(id, actor) {
  if (!isId(id)) throw new HttpError(404, 'Không tìm thấy phiếu giữ hàng');
  const filter = { _id: id, status: 'reserved' };
  if (actor.role !== 'admin') filter.user = actor.id;
  const r = await Reservation.findOneAndUpdate(filter, { $set: { status: 'cancelled' } }, { new: true });
  if (!r) throw new HttpError(409, 'Không hủy được: phiếu không còn ở trạng thái đang giữ');
  await Product.updateOne({ _id: r.product }, { $inc: { stock: 1 } });
  return r;
}

// Admin sửa tồn kho.
async function setStock(productId, stock) {
  const n = Number(stock);
  if (!isId(productId)) throw new HttpError(404, 'Không tìm thấy sản phẩm');
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new HttpError(400, 'Tồn kho phải là số nguyên từ 0 đến 999');
  const p = await Product.findByIdAndUpdate(productId, { $set: { stock: n } }, { new: true });
  if (!p) throw new HttpError(404, 'Không tìm thấy sản phẩm');
  return p;
}

module.exports = { recommendRackets, reserveProduct, myReservations, listReservations, markPicked, cancelReservation, setStock };
