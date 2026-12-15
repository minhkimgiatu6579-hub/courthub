const C = require('../config/constants');
const T = require('../utils/time');

// Giá cao điểm áp dụng cho khung 17h-21h và cả ngày thứ bảy, chủ nhật.
function isPeak(date, hour) {
  const dow = T.dayOfWeek(date);
  const weekend = dow === 0 || dow === 6;
  return weekend || (hour >= C.PEAK_START && hour < C.PEAK_END);
}

function priceFor(court, date, hour) {
  return isPeak(date, hour) ? court.peakPrice : court.pricePerHour;
}

module.exports = { isPeak, priceFor };
