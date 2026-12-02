'use strict';
const by = (id) => document.getElementById(id);
const base = 'https://maritim.bmkg.go.id/marine2026-data/pelabuhan/';
const fields = [
  { key: 'wind_gust', label: 'Gusty terkuat', unit: 'kt', sign: 1 },
  { key: 'visibility', label: 'Jarak pandang terendah', unit: 'km', sign: -1 },
  { key: 'current_speed', label: 'Arus terkuat', unit: 'kt', sign: 1 }
];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]
  );
const number = (v) =>
  v === null ||
  v === undefined ||
  String(v).trim() === '' ||
  !Number.isFinite(Number(v))
    ? null
    : Number(v);
const fmt = (n) =>
  n === null ? '—' : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
function instant(s) {
  return Date.parse(String(s).replace(' ', 'T').replace(' UTC', 'Z'));
}
function wib(t) {
  return Number.isFinite(t)
    ? new Date(t + 7 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
    : '';
}
function region(code) {
  const n = Number(code.slice(2));
  return n <= 14
    ? 'DKI & Kepulauan Seribu'
    : n <= 24
      ? 'Utara Jawa Barat'
      : 'Selatan Jawa Barat';
}
function normalize(d) {
  const points = new Map();
  for (const [key, arr] of Object.entries(d)) {
    if (!key.startsWith('forecast_') || !Array.isArray(arr)) continue;
    for (const p of arr) {
      const t = instant(p.time);
      if (
        Number.isFinite(t) &&
        t >= instant(d.valid_from) &&
        t <= instant(d.valid_to)
      )
        points.set(t, { ...p, t, local: wib(t) });
    }
  }
  if (!points.size) throw Error('Prakiraan kosong');
  return {
    ...d,
    area: region(d.code),
    short: d.name
      .replace(/^Pelabuhan (?!Ratu)/, '')
      .replace(/^Perikanan Pantai /, 'PPP '),
    points: [...points.values()].sort((a, b) => a.t - b.t)
  };
}
let ports = [],
  sortKey = '',
  reverse = false,
  shown = [],
  status = '',
  busy = false;
const today = () => wib(Date.now()).slice(0, 10);
by('day').value = today();
function summarize(p) {
  const [start, end] = by('shift').value.split(',').map(Number);
  const points = p.points.filter(
    (x) =>
      x.local.slice(0, 10) === by('day').value &&
      +x.local.slice(11, 13) >= start &&
      +x.local.slice(11, 13) < end
  );
  const peaks = {};
  for (const f of fields) {
    let peak = null;
    for (const x of points) {
      const v = number(x[f.key]);
      if (v !== null && (!peak || v * f.sign > peak.v * f.sign))
        peak = { v, x };
    }
    peaks[f.key] = peak;
  }
  return { p, points, peaks };
}
const friendly = {
  wind_gust: {
    label: 'Gusty terkuat',
    short: 'Gusty',
    unit: 'km/jam',
    explain: 'Tiupan sesaat yang paling kuat.'
  },
  visibility: {
    label: 'Jarak pandang terpendek',
    short: 'Pandang',
    unit: 'km',
    explain: 'Lokasi dengan pandangan paling terbatas.'
  },
  current_speed: {
    label: 'Arus laut tercepat',
    short: 'Arus',
    unit: 'km/jam',
    explain: 'Kecepatan tertinggi gerakan air laut.'
  }
};
function displayValue(key, v) {
  return v == null
    ? '—'
    : fmt(key === 'visibility' ? v : Math.round(v * 1.852 * 10) / 10);
}
function shortDate(btn) {
  return (
    btn.dataset.date ??
    wib(Date.now() + Number(btn.dataset.offset) * 86400000).slice(0, 10)
  );
}
function render() {
  const query = by('search').value.toLocaleLowerCase().trim();
  shown = ports
    .filter(
      (p) =>
        (!by('region').value || p.area === by('region').value) &&
        (p.name + ' ' + p.code + ' ' + p.short).toLowerCase().includes(query)
    )
    .map(summarize);
  const order = (a, b, f, dir = 1) => {
    const x = a.peaks[f.key],
      y = b.peaks[f.key];
    return !x ? (!y ? 0 : 1) : !y ? -1 : (y.v - x.v) * f.sign * dir;
  };
  const sort = fields.find((f) => f.key === sortKey);
  if (sort) shown.sort((a, b) => order(a, b, sort, reverse ? -1 : 1));
  const date = by('day').value;
  const period = by('shift').selectedOptions[0].text;
  const label = date
    ? new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'long',
        timeZone: 'UTC'
      }).format(new Date(date + 'T00:00:00Z'))
    : 'Pilih tanggal';
  by('context').textContent = label + ' · ' + period + ' WIB';
  for (const btn of document.querySelectorAll('.shortcuts button'))
    btn.setAttribute('aria-pressed', String(shortDate(btn) === date));
  const has = shown.some((r) => r.points.length);
  by('empty').hidden = has;
  by('empty').textContent = !shown.length
    ? 'Tidak ada pelabuhan yang cocok. Ubah wilayah atau kata pencarian.'
    : 'Belum ada prakiraan untuk periode pilihan. Pilih periode dalam rentang data BMKG yang tersedia.';
  by('cards').hidden = !has;
  by('cards').innerHTML = fields
    .map((f) => {
      const leaders = shown
          .filter((r) => r.peaks[f.key])
          .sort((a, b) => order(a, b, f)),
        r = leaders[0],
        peak = r?.peaks[f.key];
      const ties = peak
        ? leaders.filter((v) => v.peaks[f.key].v === peak.v).length - 1
        : 0;
      return (
        '<button class="card" ' +
        (r ? 'data-code="' + r.p.code + '"' : 'disabled') +
        '><b>' +
        friendly[f.key].label +
        '</b><strong>' +
        displayValue(f.key, peak?.v) +
        '</strong> ' +
        friendly[f.key].unit +
        '<small>' +
        (peak
          ? esc(r.p.short) +
            ' · ' +
            peak.x.local.slice(11) +
            ' WIB' +
            (ties ? ' · +' + ties + ' setara' : '')
          : 'Belum ada nilai') +
        '</small><em>' +
        friendly[f.key].explain +
        '</em></button>'
      );
    })
    .join('');
  by('portlist').innerHTML = shown
    .map(
      ({ p, peaks, points }) =>
        '<button class="porttile" data-code="' +
        p.code +
        '"><b>' +
        esc(p.short) +
        '</b><small>' +
        esc(p.area) +
        ' · ' +
        p.code +
        '</small>' +
        weatherLine(points) +
        '<p>' +
        (points.length
          ? fields
              .map(
                (f) =>
                  friendly[f.key].short +
                  ' <strong>' +
                  displayValue(f.key, peaks[f.key]?.v) +
                  '</strong> ' +
                  friendly[f.key].unit
              )
              .join(' · ')
          : 'Belum ada prakiraan pada periode ini') +
        '</p></button>'
    )
    .join('');
  by('count').textContent =
    shown.filter((r) => r.points.length).length +
    ' dari ' +
    shown.length +
    ' pelabuhan pilihan memiliki data pada periode ini';
  by('rows').innerHTML =
    shown
      .map(
        ({ p, points, peaks }) =>
          '<tr><td><button class="port" data-code="' +
          p.code +
          '">' +
          esc(p.short) +
          '</button><small>' +
          p.code +
          '</small></td><td>' +
          esc(p.area) +
          '</td>' +
          fields
            .map((f) => {
              const peak = peaks[f.key];
              return (
                '<td>' +
                (peak
                  ? '<b>' +
                    fmt(peak.v) +
                    '</b> ' +
                    f.unit +
                    '<small>' +
                    peak.x.local.slice(11) +
                    ' WIB</small>'
                  : '—') +
                '</td>'
              );
            })
            .join('') +
          '<td>' +
          (points.length || 'Tidak tersedia') +
          '</td></tr>'
      )
      .join('') ||
    '<tr><td colspan="6">Tidak ada pelabuhan yang cocok.</td></tr>';
  const expired = ports.filter((p) => instant(p.valid_to) < Date.now()).length;
  if (!by('screen').hidden) drawScreen();
  if (!by('mapmode').hidden && by('screen').hidden) updatePortMap();
  by('notice').textContent =
    status +
    (expired
      ? ' · Masa berlaku berakhir untuk ' + expired + ' pelabuhan.'
      : '');
}
function details(code) {
  const r = shown.find((v) => v.p.code === code);
  if (!r) return;
  const { p, points } = r;
  by('info').innerHTML =
    '<p class="eyebrow">' +
    code +
    '</p><h2>' +
    esc(p.name) +
    '</h2><p>Terbit ' +
    wib(instant(p.issued)) +
    ' WIB<br>Berlaku ' +
    wib(instant(p.valid_from)) +
    ' hingga ' +
    wib(instant(p.valid_to)) +
    ' WIB</p><p>' +
    esc(by('day').value) +
    ' · ' +
    esc(by('shift').selectedOptions[0].text) +
    ' WIB</p><div class="scroll"><table><tr><th>Jam WIB</th><th>Cuaca</th><th>Angin dari (kt)</th><th>Gusty (kt)</th><th>Vis. (km)</th><th>Arus ke (kt)</th></tr>' +
    points
      .map(
        (x) =>
          '<tr><td>' +
          x.local.slice(11) +
          '</td><td>' +
          esc(x.weather) +
          '</td><td>' +
          esc(x.wind_from) +
          ' ' +
          fmt(number(x.wind_speed)) +
          '</td><td>' +
          fmt(number(x.wind_gust)) +
          '</td><td>' +
          fmt(number(x.visibility)) +
          '</td><td>' +
          esc(x.current_to) +
          ' ' +
          fmt(number(x.current_speed)) +
          '</td></tr>'
      )
      .join('') +
    '</table></div>' +
    (points.length ? '' : '<p>Tidak ada prakiraan pada periode ini.</p>') +
    '<p><a target="_blank" rel="noopener" href="' +
    base +
    code +
    '.json">Lihat data sumber BMKG</a></p>';
  const host = by('info').querySelector('.scroll');
  if (points.length) {
    const panel = document.createElement('section');
    panel.innerHTML =
      '<label>Perubahan sepanjang periode<select id="metric"><option value="wind_gust">Gusty</option><option value="visibility">Jarak pandang</option><option value="current_speed">Arus laut</option></select></label><div class="bars" aria-hidden="true"></div><p class="trendnote"></p>';
    host.before(panel);
    function draw() {
      const key = by('metric').value,
        vals = points.map((x) => number(x[key])),
        present = vals.filter((v) => v !== null);
      const max = Math.max(...present, 0);
      panel.querySelector('.bars').innerHTML = vals
        .map(
          (v, i) =>
            '<span class="bar" title="' +
            points[i].local.slice(11) +
            ' WIB · ' +
            displayValue(key, v) +
            ' ' +
            friendly[key].unit +
            '" style="height:' +
            (v == null ? 0 : Math.max(1, (v / (max || 1)) * 100)) +
            '%"></span>'
        )
        .join('');
      panel.querySelector('.trendnote').textContent = present.length
        ? 'Dari ' +
          points[0].local.slice(11) +
          ' hingga ' +
          points.at(-1).local.slice(11) +
          ' WIB · Rentang ' +
          displayValue(key, Math.min(...present)) +
          '–' +
          displayValue(key, max) +
          ' ' +
          friendly[key].unit +
          '. Setiap batang mewakili satu waktu prakiraan.'
        : 'Nilai belum tersedia.';
    }
    by('metric').onchange = draw;
    draw();
  }
  by('detail').showModal();
}
async function refresh() {
  if (busy || !ports.length) return;
  busy = true;
  by('refresh').disabled = true;
  let checked = 0,
    ok = 0,
    index = 0;
  async function worker() {
    while (index < ports.length) {
      const i = index++,
        prior = ports[i];
      try {
        const resp = await fetch(base + prior.code + '.json', {
          cache: 'no-cache',
          signal: AbortSignal.timeout(10000)
        });
        if (!resp.ok) throw Error();
        const d = await resp.json();
        if (d.code !== prior.code || !Number.isFinite(instant(d.issued)))
          throw Error();
        const candidate = normalize(d);
        if (instant(candidate.issued) >= instant(prior.issued))
          ports[i] = candidate;
        ok++;
      } catch {
      } finally {
        checked++;
        status = 'Memeriksa sumber BMKG · ' + checked + '/31';
        render();
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  status =
    'Diperiksa ' +
    wib(Date.now()) +
    ' WIB · ' +
    ok +
    '/31 sumber merespons' +
    (checked - ok ? ' · ' + (checked - ok) + ' memakai salinan terakhir' : '');
  busy = false;
  by('refresh').disabled = false;
  render();
}
for (const btn of document.querySelectorAll('.shortcuts button'))
  btn.onclick = () => {
    by('day').value = shortDate(btn);
    render();
  };
function setView(view) {
  for (const [button, panel] of [
    ['listview', 'portlist'],
    ['tableview', 'matrix'],
    ['mapview', 'mapmode']
  ]) {
    by(panel).hidden = panel !== view;
    by(button).setAttribute('aria-pressed', String(panel === view));
  }
  if (view === 'mapmode') openPortMap();
  else stopMapClock();
}
function goView(view) {
  history.replaceState(
    null,
    '',
    location.pathname + location.search + (view === 'mapmode' ? '#peta' : '')
  );
  setView(view);
}
by('listview').onclick = () => goView('portlist');
by('tableview').onclick = () => goView('matrix');
by('mapview').onclick = () => goView('mapmode');
by('maplink').onclick = () => {
  goView('mapmode');
  by('mapmode').scrollIntoView();
};
by('cards').onclick =
  by('portlist').onclick =
  by('rows').onclick =
    (e) => {
      const b = e.target.closest('[data-code]');
      if (b) details(b.dataset.code);
    };
by('close').onclick = () => by('detail').close();
for (const id of ['search', 'day', 'region', 'shift']) by(id).oninput = render;
for (const b of document.querySelectorAll('[data-key]'))
  b.onclick = () => {
    reverse = sortKey === b.dataset.key ? !reverse : false;
    sortKey = b.dataset.key;
    render();
  };
by('refresh').onclick = refresh;
function weatherIcon(weather, local) {
  const w = (weather || '').toLowerCase(),
    hour = Number((local || '').slice(11, 13)),
    night = hour < 6 || hour >= 18;
  if (/petir|badai/.test(w)) return '⛈️';
  if (/hujan|gerimis/.test(w)) return '🌧️';
  if (/kabut|kabur|asap/.test(w)) return '🌫️';
  if (/cerah berawan/.test(w)) return night ? '☁️' : '🌤️';
  if (/berawan/.test(w)) return '☁️';
  if (/cerah/.test(w)) return night ? '🌙' : '☀️';
  return '◇';
}
function weatherLine(points) {
  if (!points.length) return '';
  const now = Date.now();
  const x = points.reduce((a, b) =>
    Math.abs(a.t - now) <= Math.abs(b.t - now) ? a : b
  );
  return (
    '<span class="wx"><i aria-hidden="true">' +
    weatherIcon(x.weather, x.local) +
    '</i>' +
    esc(x.weather || 'Cuaca belum tersedia') +
    ' · ' +
    x.local.slice(11) +
    ' WIB</span>'
  );
}
const screenGroups = [
  ['DKI Jakarta', 0, 6],
  ['Kepulauan Seribu', 6, 14],
  ['Utara Jawa Barat', 14, 24],
  ['Selatan Jawa Barat', 24, 31]
];
function waveGuide() {
  const scale = displayMetrics.find((m) => m.key === 'wave_height');
  const items = scale.categories.map(
    (label, i) =>
      '<li>' +
      chip(scale, scale.bounds[i] + 0.001) +
      '<span>' +
      esc(rangeLabel(scale, i)) +
      ' m</span></li>'
  );
  return (
    '<aside class="monitor-guide"><h3>Legenda tinggi gelombang</h3><ul class="wave-guide">' +
    items.join('') +
    '</ul></aside>'
  );
}
function compassGuide() {
  return '<aside class="monitor-guide compass-guide"><img src="kompas.png" alt="Kompas delapan arah dengan utara di atas dan timur di kanan"><div><h3>Arah mata angin</h3><p>Angin T datang <b>dari timur</b>.</p><p>Arus T bergerak <b>ke timur</b>.</p></div></aside>';
}
function drawScreen() {
  const now = Date.now(),
    valid = ports.filter((p) => instant(p.valid_to) >= now);
  // Use a single forecast timestamp so that all values can be compared directly.
  const times = [
    ...new Set(
      valid.flatMap((p) =>
        p.points.filter((x) => x.t >= now - 3 * 3600000).map((x) => x.t)
      )
    )
  ];
  const t = times.sort(
    (a, b) => Math.abs(a - now) - Math.abs(b - now) || a - b
  )[0];
  const records = ports.map((p) => ({
    p,
    x: instant(p.valid_to) >= now ? p.points.find((v) => v.t === t) : null
  }));
  const active = records.filter((r) => r.x);
  by('screenTime').textContent = t
    ? 'Prakiraan ' + wib(t) + ' WIB'
    : 'Prakiraan terbaru belum tersedia';
  by('screenStatus').textContent = active.length + '/31 pelabuhan · ' + status;
  by('highlights').innerHTML = displayMetrics
    .map((m) => {
      const sign = m.key === 'visibility' ? -1 : 1;
      const candidates = active
        .filter((r) => displayBand(m, number(r.x[m.key])) >= 0)
        .sort((a, b) => (number(b.x[m.key]) - number(a.x[m.key])) * sign);
      const r = candidates[0],
        v = r ? number(r.x[m.key]) : null;
      const ties =
        candidates.filter((k) => number(k.x[m.key]) === v).length - 1;
      return (
        '<div><small>' +
        m.highlight +
        '</small><strong>' +
        chip(m, v) +
        (m.categories ? '' : ' <em>(' + m.unit + ')</em>') +
        '</strong><span>' +
        (r
          ? esc(r.p.short) +
            (m.direction
              ? ' · ' +
                (m.key === 'wind_speed' ? 'dari ' : 'ke ') +
                esc(r.x[m.direction] || '—')
              : '') +
            (ties > 0 ? ' · +' + ties + ' setara' : '')
          : 'Belum tersedia') +
        '</span></div>'
      );
    })
    .join('');
  by('regions').innerHTML = screenGroups
    .map(
      ([label, start, end]) =>
        '<section class="screenregion"><h2>' +
        label +
        ' <small>' +
        (end - start) +
        '</small></h2><table><thead><tr><th>Pelabuhan</th>' +
        displayMetrics
          .map(
            (m) =>
              '<th>' +
              m.name +
              (m.categories ? '' : '<br>(' + m.unit + ')') +
              '</th>'
          )
          .join('') +
        '</tr></thead><tbody>' +
        records
          .slice(start, end)
          .map(({ p, x }) => {
            const name = p.short
              .split(' (')[0]
              .replace(/^Perikanan /, '')
              .replace(/^PPP /, '');
            return (
              '<tr><td><b>' +
              esc(name) +
              '</b><span>' +
              (x
                ? '<i aria-hidden="true">' +
                  weatherIcon(x.weather, x.local) +
                  '</i> ' +
                  esc(x.weather || 'Cuaca belum tersedia')
                : 'Tidak tersedia') +
              '</span>' +
              gustBadge(number(x?.wind_gust), number(x?.wind_speed)) +
              '</td>' +
              displayMetrics
                .map(
                  (m) =>
                    '<td>' +
                    chip(m, number(x?.[m.key])) +
                    (x && m.direction
                      ? directionText(x[m.direction], m.key)
                      : '') +
                    '</td>'
                )
                .join('') +
              '</tr>'
            );
          })
          .join('') +
        '</tbody></table></section>'
    )
    .join('');
}
by('screenLegends').innerHTML = waveGuide() + compassGuide();
function setDisplay() {
  const on = location.hash === '#display';
  by('screen').hidden = !on;
  document.body.classList.toggle('displayon', on);
  if (on) {
    stopMapClock();
    drawScreen();
  }
  if (location.hash === '#peta') {
    setView('mapmode');
    by('mapmode').scrollIntoView();
  } else if (!on && !by('mapmode').hidden) setView('portlist');
}
by('screenlink').onclick = () => {
  location.hash = 'display';
};
by('exitdisplay').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  history.replaceState(null, '', location.pathname + location.search);
  setDisplay();
  by('screenlink').focus();
};
by('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    by('full').textContent = 'Gunakan F11';
  }
};
document.addEventListener(
  'fullscreenchange',
  () =>
    (by('full').textContent = document.fullscreenElement
      ? 'Kecilkan layar'
      : 'Layar penuh')
);
window.addEventListener('hashchange', setDisplay);
setDisplay();
setInterval(
  () => {
    if (!by('screen').hidden) refresh();
  },
  15 * 60 * 1000
);
setInterval(() => {
  if (!by('screen').hidden) drawScreen();
}, 60000);
(async () => {
  try {
    const resp = await fetch('snapshot.json');
    ports = (await resp.json()).map(normalize);
    status = 'Salinan prakiraan BMKG · memeriksa pembaruan';
    render();
    await refresh();
  } catch {
    by('notice').textContent = 'Data awal gagal dimuat. Muat ulang halaman.';
  }
})();
