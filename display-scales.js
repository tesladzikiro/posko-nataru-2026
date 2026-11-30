'use strict';
const displayMetrics = [
  { key: 'wave_height', name: 'Gelombang', unit: 'm', highlight: 'Gelombang tertinggi', bounds: [0, .5, 1.25, 2.5, 4, 6, 9], categories: ['Tenang', 'Rendah', 'Sedang', 'Tinggi', 'Sangat Tinggi', 'Ekstrem', 'Sangat Ekstrem'], colors: '2793f2 00d342 fff200 fd8436 fb0510 ef38ce 000000' },
  { key: 'wind_speed', name: 'Angin dari', unit: 'kt', highlight: 'Kecepatan angin tertinggi', direction: 'wind_from', bounds: [0, 2, 4, 6, 8, 10, 15, 20, 25, 30, 35, 40, 50, 60], colors: 'c6ebff a5d7e7 63c7f7 b5ffbd 39e36b b5df73 efdb6b f7ba73 ff5d21 ce2010 ff2029 e738c6 ad349c 6b187b' },
  { key: 'visibility', name: 'Vis.', unit: 'km', highlight: 'Jarak pandang terpendek', bounds: [0, 1.6, 4.8, 8], colors: 'ef4444 facc15 22d3ee 22c55e' },
  { key: 'current_speed', name: 'Arus ke', unit: 'kt', highlight: 'Kecepatan arus tertinggi', direction: 'current_to', bounds: [0, .1, .2, .4, .6, .9, 1.2, 1.6, 2, 3, 4, 6, 8], colors: '004c99 0080ff 66b2ff 66ffff 00f096 00d700 99ff0b ffff50 ff9950 ff8000 cc6600 cc0000 990000' }
].map(m => ({ ...m, colors: m.colors.split(' ') }));

function displayBand(m, v) {
  if (!Number.isFinite(v) || v < 0) return -1;
  if (m.key === 'wave_height' && v === 9) return 5;
  if (m.key === 'visibility' && v === 8) return 2;
  return m.bounds.findLastIndex(b => v >= b);
}

// Menentukan apakah nilai perlu disorot warna solid (Gelombang selalu tampil sesuai legenda)
function isAlertCondition(m, v, bandIndex) {
  if (m.key === 'wave_height') return true;                // Selalu tampilkan warna sesuai legenda
  if (m.key === 'wind_speed') return v >= 15;              // >= 15 kt
  if (m.key === 'visibility') return bandIndex <= 1;       // < 4.8 km
  if (m.key === 'current_speed') return v >= 1.2;          // >= 1.2 kt
  return false;
}

function rangeLabel(m, i) {
  if (m.key === 'visibility') return ['<1,6', '1,6–<4,8', '4,8–8', '>8'][i];
  if (m.categories && i === 6) return '>9';
  if (m.categories && i === 5) return '6–9';
  const next = m.bounds[i + 1];
  return next == null ? '≥' + fmt(m.bounds[i]) : fmt(m.bounds[i]) + '–<' + fmt(next);
}

function chip(m, v) {
  const i = displayBand(m, v);
  if (i < 0) return m.categories ? '<b class="valchip nodata">No Data</b>' : '<b class="nodata">—</b>';
  const color = m.colors[i];
  const rgb = color.match(/../g).map(p => parseInt(p, 16) / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
  const light = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  const fg = light > .179 ? '#0b1120' : '#ffffff';
  const state = isAlertCondition(m, v, i) ? 'alert' : 'calm';

  return '<b class="valchip ' + state + '" style="--chip-bg:#' + color + ';--chip-fg:' + fg + '" title="' + esc(rangeLabel(m, i)) + ' ' + m.unit + '">' + (m.categories ? m.categories[i] : fmt(v)) + '</b>';
}

function directionText(value, metricKey) {
  const map = {
    'Utara': { s: 'U', deg: 0 },
    'Timur Laut': { s: 'TL', deg: 45 },
    'Timur': { s: 'T', deg: 90 },
    'Tenggara': { s: 'TG', deg: 135 },
    'Selatan': { s: 'S', deg: 180 },
    'Barat Daya': { s: 'BD', deg: 225 },
    'Barat': { s: 'B', deg: 270 },
    'Barat Laut': { s: 'BL', deg: 315 }
  };
  const d = map[value];
  // Angin dibalik 180° (datang dari T -> panah menunjuk ke B), Arus tetap searah tujuan
  const deg = d ? (metricKey === 'wind_speed' ? (d.deg + 180) % 360 : d.deg) : 0;
  const arrow = d ? '<i class="dir-arrow" style="transform:rotate(' + deg + 'deg)">↑</i>' : '';
  return '<small class="dir" title="' + esc(value || 'Arah belum tersedia') + '">' + arrow + esc(d ? d.s : (value || '—')) + '</small>';
}

function gustBadge(v, wind) {
  return Number.isFinite(v) && v > 15 && Number.isFinite(wind) && wind >= 0 && wind <= v
    ? '<small class="gust">Gusty ' + fmt(v) + ' kt</small>'
    : '';
}
