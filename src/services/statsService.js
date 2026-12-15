const Booking = require('../models/Booking');
const Court = require('../models/Court');
const T = require('../utils/time');

// Dashboard: dùng aggregation của MongoDB để tính trực tiếp trên database.
async function getStats(days = 14) {
  days = Math.min(Math.max(Number(days) || 14, 1), 90);
  const today = T.nowVN().date;
  const from = T.addDays(today, -(days - 1));
  const match = { status: 'confirmed', date: { $gte: from, $lte: today } };
  const joinCourt = [{ $lookup: { from: 'courts', localField: 'court', foreignField: '_id', as: 'c' } }, { $unwind: '$c' }];

  const [totals, byHour, byDay, bySport, byBranch, topCourts, courts] = await Promise.all([
    Booking.aggregate([{ $match: match }, { $group: { _id: null, bookings: { $sum: 1 }, revenue: { $sum: '$price' } } }]),
    Booking.aggregate([{ $match: match }, { $group: { _id: '$startHour', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Booking.aggregate([{ $match: match }, { $group: { _id: '$date', revenue: { $sum: '$price' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Booking.aggregate([{ $match: match }, ...joinCourt, { $group: { _id: '$c.sport', count: { $sum: 1 }, revenue: { $sum: '$price' } } }]),
    Booking.aggregate([
      { $match: match }, ...joinCourt,
      { $group: { _id: '$c.branch', count: { $sum: 1 }, revenue: { $sum: '$price' } } },
      { $lookup: { from: 'branches', localField: '_id', foreignField: '_id', as: 'b' } }, { $unwind: '$b' },
      { $project: { name: '$b.name', count: 1, revenue: 1 } }, { $sort: { name: 1 } }
    ]),
    Booking.aggregate([
      { $match: match },
      { $group: { _id: '$court', count: { $sum: 1 }, revenue: { $sum: '$price' } } },
      { $sort: { count: -1 } }, { $limit: 5 },
      { $lookup: { from: 'courts', localField: '_id', foreignField: '_id', as: 'c' } }, { $unwind: '$c' },
      { $project: { name: '$c.name', count: 1, revenue: 1 } }
    ]),
    Court.find({ status: 'active' }).select('openHour closeHour').lean()
  ]);

  // Tỉ lệ lấp đầy = số giờ đã đặt / tổng số giờ mở cửa của tất cả sân trong khoảng thời gian
  const hoursPerDay = courts.reduce((s, c) => s + (c.closeHour - c.openHour), 0);
  const capacity = hoursPerDay * days;
  const booked = totals[0]?.bookings || 0;

  const hourMap = new Map(byHour.map((h) => [h._id, h.count]));
  const dayMap = new Map(byDay.map((d) => [d._id, d]));
  const hourSeries = [];
  for (let h = 6; h < 23; h++) hourSeries.push({ hour: h, count: hourMap.get(h) || 0 });
  const daySeries = [];
  for (let i = 0; i < days; i++) {
    const d = T.addDays(from, i);
    daySeries.push({ date: d, revenue: dayMap.get(d)?.revenue || 0, count: dayMap.get(d)?.count || 0 });
  }

  return {
    range: { from, to: today, days },
    totals: { bookings: booked, revenue: totals[0]?.revenue || 0, occupancy: capacity ? booked / capacity : 0, courts: courts.length },
    byHour: hourSeries, byDay: daySeries,
    bySport: bySport.map((s) => ({ sport: s._id, count: s.count, revenue: s.revenue })),
    byBranch, topCourts
  };
}

module.exports = { getStats };
