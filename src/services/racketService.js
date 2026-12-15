// Gợi ý vợt bằng luật chấm điểm (không cần AI): dễ giải thích với thầy.
const LEVELS = ['beginner', 'intermediate', 'advanced'];

function scoreProduct(p, prefs) {
  let score = 0;
  const reasons = [];

  const gap = Math.abs(LEVELS.indexOf(p.level) - LEVELS.indexOf(prefs.level));
  if (gap === 0) { score += 3; reasons.push('Hợp trình độ của bạn'); }
  else if (gap === 1) score += 1;
  else score -= 2;

  if (p.style === prefs.style) { score += 3; reasons.push('Đúng lối chơi'); }
  else if (p.style === 'all-round' || prefs.style === 'all-round') score += 1;

  const budget = Number(prefs.budget) || 0;
  if (budget > 0) {
    if (p.price <= budget) { score += 2; reasons.push('Trong ngân sách'); if (p.price >= budget * 0.6) score += 1; }
    else if (p.price <= budget * 1.2) score -= 1;
    else score -= 5;
  }
  return { score, reasons };
}

function recommend(products, prefs, limit = 3) {
  return products
    .filter((p) => p.stock > 0 && (!prefs.sport || p.sport === prefs.sport))
    .map((p) => ({ ...p, ...scoreProduct(p, prefs) }))
    .sort((a, b) => b.score - a.score || a.price - b.price)
    .slice(0, limit);
}

module.exports = { recommend, scoreProduct, LEVELS };
