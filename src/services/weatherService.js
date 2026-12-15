const T = require('../utils/time');

// Dự báo thời tiết từ Open-Meteo (miễn phí, không cần API key).
// Lỗi mạng thì trả null: web vẫn chạy bình thường, chỉ không hiện dự báo.
const cache = new Map();
const TTL = 10 * 60 * 1000;

async function getDayForecast(branch, date) {
  if (!branch || branch.lat == null || branch.lng == null) return null;
  const today = T.nowVN().date;
  if (date < today || date > T.addDays(today, 14)) return null;

  const key = `${branch._id}_${date}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  try {
    const url = 'https://api.open-meteo.com/v1/forecast'
      + `?latitude=${branch.lat}&longitude=${branch.lng}`
      + '&hourly=precipitation_probability,temperature_2m'
      + `&timezone=Asia%2FBangkok&start_date=${date}&end_date=${date}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const probs = j.hourly.precipitation_probability;
    const temps = j.hourly.temperature_2m;
    const hourly = probs.map((p, i) => ({ hour: i, rain: p ?? 0, temp: temps[i] }));
    const data = { date, maxRain: Math.max(...hourly.map((h) => h.rain)), tempMax: Math.max(...temps), hourly };
    cache.set(key, { at: Date.now(), data });
    return data;
  } catch (err) {
    cache.set(key, { at: Date.now() - TTL + 60 * 1000, data: null });   // thử lại sau 1 phút
    return null;
  }
}

module.exports = { getDayForecast };
