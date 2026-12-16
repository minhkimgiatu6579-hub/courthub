// Chạy sớm trong <head> để trang không nháy màu khi tải.
try { var t = localStorage.getItem('theme'); if (t) document.documentElement.setAttribute('data-bs-theme', t); } catch (e) {}
