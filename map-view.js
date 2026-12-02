'use strict';
(function () {
  const PORT_COORDS = {
    XJ001: [-6.1025, 106.8805],
    XJ002: [-6.1215, 106.8100],
    XJ003: [-6.1058, 106.7748],
    XJ004: [-6.0985, 106.8015],
    XJ005: [-6.0947, 106.9230],
    XJ006: [-6.0931, 106.9522],
    XJ007: [-5.9772, 106.7067],
    XJ008: [-5.9208, 106.5958],
    XJ009: [-5.8574, 106.6110],
    XJ010: [-5.8032, 106.5238],
    XJ011: [-5.7458, 106.6111],
    XJ012: [-5.6545, 106.5685],
    XJ013: [-5.4789, 106.3928],
    XJ014: [-5.2000, 106.4667],
    XJ015: [-5.9972, 107.0394],
    XJ016: [-6.0667, 106.9667],
    XJ017: [-6.1400, 107.4750],
    XJ018: [-6.2450, 107.7200],
    XJ019: [-6.2697, 107.6669],
    XJ020: [-6.2306, 107.9024],
    XJ021: [-6.3244, 108.0875],
    XJ022: [-6.3167, 108.3667],
    XJ023: [-6.7167, 108.5750],
    XJ024: [-6.7372, 108.5817],
    XJ025: [-6.9850, 106.5447],
    XJ026: [-7.4606, 107.1282],
    XJ027: [-7.4980, 107.3500],
    XJ028: [-7.6611, 107.6864],
    XJ029: [-7.7735, 108.1115],
    XJ030: [-7.6960, 108.6450],
    XJ031: [-7.7025, 108.6591]
  };

  const REGION_BOUNDS = {
    all: [[-7.95, 106.20], [-5.10, 108.85]],
    jakarta: [[-6.16, 106.35], [-5.16, 107.02]],
    pantura: [[-6.82, 106.92], [-5.95, 108.70]],
    selatan: [[-7.88, 106.42], [-6.90, 108.78]]
  };

  const LAYERS = [
    { id: 'weather', label: 'Cuaca' },
    { id: 'wave_height', label: 'Gelombang' },
    { id: 'wind_gust', label: 'Gusty & Angin' },
    { id: 'visibility', label: 'Jarak Pandang' },
    { id: 'current_speed', label: 'Arus Laut' }
  ];

  const DIR_ARROWS = {
    'Utara': '↑',
    'Timur Laut': '↗',
    'Timur': '→',
    'Tenggara': '↘',
    'Selatan': '↓',
    'Barat Daya': '↙',
    'Barat': '←',
    'Barat Laut': '↖'
  };

  const state = {
    active: false,
    layer: 'weather',
    selectedCode: 'XJ001',
    times: [],
    timeIndex: 0,
    shown: [],
    map: null,
    markersLayer: null,
    markers: new Map(),
    playTimer: null,
    lastRegionFilter: ''
  };

  function el(id) {
    return document.getElementById(id);
  }

  function formatShortDate(t) {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(t + 7 * 3600000));
  }

  function formatHourWib(t) {
    return wib(t).slice(11) + ' WIB';
  }

  function contrastColor(hex) {
    const rgb = hex.match(/../g).map(p => parseInt(p, 16) / 255)
      .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    const light = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    return light > 0.179 ? '#0f2630' : '#ffffff';
  }

  function gustStyle(v) {
    if (!Number.isFinite(v)) return { bg: '#64748b', fg: '#ffffff' };
    if (v >= 25) return { bg: '#ef4444', fg: '#ffffff' };
    if (v >= 20) return { bg: '#f97316', fg: '#0f2630' };
    if (v >= 15) return { bg: '#facc15', fg: '#0f2630' };
    if (v >= 10) return { bg: '#38bdf8', fg: '#0f2630' };
    return { bg: '#22c55e', fg: '#0f2630' };
  }

  function metricBadgeColor(layerId, point) {
    if (!point) return { bg: '#64748b', fg: '#ffffff', text: '—' };
    if (layerId === 'wind_gust') {
      const v = number(point.wind_gust);
      const st = gustStyle(v);
      const arrow = DIR_ARROWS[point.wind_from] || '';
      return {
        bg: st.bg,
        fg: st.fg,
        text: v === null ? '—' : (arrow ? arrow + ' ' : '') + fmt(v) + ' kt'
      };
    }
    const m = displayMetrics.find(d => d.key === layerId);
    const val = number(point[layerId]);
    if (!m || val === null) return { bg: '#64748b', fg: '#ffffff', text: '—' };
    const idx = displayBand(m, val);
    if (idx < 0) return { bg: '#64748b', fg: '#ffffff', text: '—' };
    const hex = m.colors[idx];
    const unit = layerId === 'wave_height' ? 'm' : m.unit;
    const arrow = layerId === 'current_speed' ? (DIR_ARROWS[point.current_to] || '') : '';
    return {
      bg: '#' + hex,
      fg: contrastColor(hex),
      text: (arrow ? arrow + ' ' : '') + fmt(val) + ' ' + unit
    };
  }

  function getPointAtTime(record, t) {
    if (!record || !record.points.length) return null;
    if (!Number.isFinite(t)) return record.points[0];
    const exact = record.points.find(p => p.t === t);
    if (exact) return exact;
    return record.points.reduce((a, b) => Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b);
  }

  function collectTimeline(shown) {
    const set = new Set();
    for (const r of shown) {
      for (const pt of r.points) set.add(pt.t);
    }
    const sorted = [...set].sort((a, b) => a - b);
    const prevTime = state.times[state.timeIndex];
    state.times = sorted;
    if (!sorted.length) {
      state.timeIndex = 0;
      return;
    }
    if (Number.isFinite(prevTime)) {
      const idx = sorted.indexOf(prevTime);
      if (idx >= 0) {
        state.timeIndex = idx;
        return;
      }
    }
    const now = Date.now();
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < sorted.length; i++) {
      const diff = Math.abs(sorted[i] - now);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    state.timeIndex = bestIdx;
  }

  function ensureMap() {
    if (state.map) return true;
    const container = el('weatherMap');
    if (!container) return false;
    if (typeof window.L === 'undefined') {
      container.innerHTML = '<div class="map-fallback">Peta interaktif memerlukan koneksi ke CDN Leaflet dan OpenStreetMap. Periksa koneksi internet Anda lalu muat ulang halaman.</div>';
      return false;
    }
    const map = L.map(container, {
      zoomControl: true,
      minZoom: 7,
      maxZoom: 15
    });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, Intermap, iPC, USGS, FAO, NPS, NRCAN, GeoBase, Kadaster NL, Ordnance Survey, Esri Japan, METI, Esri China (Hong Kong), and the GIS User Community',
      maxZoom: 18
    }).addTo(map);
    map.fitBounds(REGION_BOUNDS.all, { paddingTopLeft: [24, 72], paddingBottomRight: [24, 88] });
    const syncZoomClass = () => {
      container.classList.toggle('is-zoomed', map.getZoom() >= 11);
    };
    map.on('zoomend', syncZoomClass);
    syncZoomClass();
    state.map = map;
    state.markersLayer = L.layerGroup().addTo(map);
    return true;
  }

  function buildMarkerIcon(record, point, isSelected) {
    const shortName = record.p.short.replace(/ \([^)]+\)$/, '');
    if (state.layer === 'weather') {
      const icon = point ? weatherIcon(point.weather, point.local) : '◇';
      const html =
        '<div class="map-pin map-pin-wx' + (isSelected ? ' is-selected' : '') + '">' +
        '<span class="map-pin-ico" aria-hidden="true">' + icon + '</span>' +
        '<span class="map-pin-name">' + esc(shortName) + '</span>' +
        '</div>';
      return L.divIcon({
        className: 'port-div-icon',
        html: html,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
    }
    const badge = metricBadgeColor(state.layer, point);
    const html =
      '<div class="map-pin map-pin-metric' + (isSelected ? ' is-selected' : '') + '">' +
      '<span class="map-pin-val" style="background:' + badge.bg + ';color:' + badge.fg + '">' + esc(badge.text) + '</span>' +
      '<span class="map-pin-name">' + esc(shortName) + '</span>' +
      '</div>';
    return L.divIcon({
      className: 'port-div-icon',
      html: html,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
  }

  function renderMarkers() {
    if (!ensureMap()) return;
    state.markersLayer.clearLayers();
    state.markers.clear();
    const activeT = state.times[state.timeIndex];

    for (const r of state.shown) {
      const coords = PORT_COORDS[r.p.code];
      if (!coords) continue;
      const pt = getPointAtTime(r, activeT);
      const isSelected = r.p.code === state.selectedCode;
      const marker = L.marker(coords, {
        icon: buildMarkerIcon(r, pt, isSelected),
        zIndexOffset: isSelected ? 1000 : 0
      });

      const tooltipText = pt
        ? '<strong>' + esc(r.p.short) + '</strong><br>' +
          esc(pt.weather || '—') + ' · ' + pt.local.slice(11) + ' WIB<br>' +
          'Gel: ' + fmt(number(pt.wave_height)) + ' m · Gusty: ' + fmt(number(pt.wind_gust)) + ' kt · Arus: ' + fmt(number(pt.current_speed)) + ' kt'
        : '<strong>' + esc(r.p.short) + '</strong><br>Belum ada data pada periode ini';

      marker.bindTooltip(tooltipText, { direction: 'top', offset: [0, -10] });
      marker.on('click', () => {
        state.selectedCode = r.p.code;
        renderAllMapParts();
      });
      marker.addTo(state.markersLayer);
      state.markers.set(r.p.code, marker);
    }
  }

  function renderSidebar() {
    const box = el('mapSidebar');
    if (!box) return;
    const record = state.shown.find(r => r.p.code === state.selectedCode) || state.shown[0];
    if (!record) {
      box.innerHTML = '<div class="map-side-empty">Tidak ada pelabuhan yang cocok dengan filter aktif.</div>';
      return;
    }
    state.selectedCode = record.p.code;
    const activeT = state.times[state.timeIndex];
    const pt = getPointAtTime(record, activeT);

    const windKt = pt ? number(pt.wind_speed) : null;
    const windKmh = windKt === null ? '—' : fmt(Math.round(windKt * 1.852 * 10) / 10) + ' km/jam';
    const gustKt = pt ? number(pt.wind_gust) : null;
    const gustKmh = gustKt === null ? '—' : fmt(Math.round(gustKt * 1.852 * 10) / 10) + ' km/jam';
    const waveH = pt ? number(pt.wave_height) : null;
    const visKm = pt ? number(pt.visibility) : null;
    const curKt = pt ? number(pt.current_speed) : null;
    const tempC = pt ? number(pt.temp_avg) : null;
    const rh = pt ? number(pt.rh_avg) : null;
    const tide = pt ? number(pt.tides) : null;

    const slotsHtml = record.points.length
      ? record.points.map(x => {
          const isCur = pt && x.t === pt.t;
          return '<button type="button" class="map-slot' + (isCur ? ' is-active' : '') + '" data-t="' + x.t + '">' +
            '<span class="map-slot-time">' + x.local.slice(11) + '</span>' +
            '<span class="map-slot-ico" aria-hidden="true">' + weatherIcon(x.weather, x.local) + '</span>' +
            '<strong>' + fmt(number(x.wave_height)) + ' m</strong>' +
            '<small>' + esc(x.weather || '—') + '</small>' +
            '</button>';
        }).join('')
      : '<p class="map-no-slots">Belum ada prakiraan pada periode pilihan.</p>';

    const trendPoints = record.points;
    const maxWave = Math.max(...trendPoints.map(x => number(x.wave_height) || 0), 0.1);
    const trendBars = trendPoints.map(x => {
      const v = number(x.wave_height) || 0;
      const pct = Math.max(8, Math.round((v / maxWave) * 100));
      const isCur = pt && x.t === pt.t;
      return '<span class="map-tbar' + (isCur ? ' is-active' : '') + '" style="height:' + pct + '%" title="' +
        x.local.slice(11) + ' WIB · Gel. ' + fmt(v) + ' m · Gusty ' + fmt(number(x.wind_gust)) + ' kt"></span>';
    }).join('');

    box.innerHTML =
      '<div class="map-side-main">' +
        '<div class="map-side-top">' +
          '<div class="map-side-wx">' +
            '<span class="map-side-ico" aria-hidden="true">' + (pt ? weatherIcon(pt.weather, pt.local) : '◇') + '</span>' +
            '<div>' +
              '<h3>' + esc(pt?.weather || 'Belum ada data') + '</h3>' +
              '<p class="map-side-port">' + esc(record.p.name) + '</p>' +
              '<small>' + esc(record.p.area) + ' · ' + esc(record.p.code) + (pt ? ' · ' + formatShortDate(pt.t) + ', ' + pt.local.slice(11) + ' WIB' : '') + '</small>' +
            '</div>' +
          '</div>' +
          '<div class="map-side-grid">' +
            '<div><b>' + (pt ? esc(pt.wind_from || '—') + ' ' + fmt(windKt) + ' kt' : '—') + '</b><span>Angin (' + windKmh + ')</span></div>' +
            '<div><b>' + (pt ? fmt(gustKt) + ' kt' : '—') + '</b><span>Gusty (' + gustKmh + ')</span></div>' +
            '<div><b>' + (pt ? fmt(waveH) + ' m' : '—') + '</b><span>Gelombang · ' + esc(pt?.wave_cat || '—') + '</span></div>' +
            '<div><b>' + (pt ? fmt(visKm) + ' km' : '—') + '</b><span>Jarak Pandang</span></div>' +
            '<div><b>' + (pt ? esc(pt.current_to || '—') + ' ' + fmt(curKt) + ' kt' : '—') + '</b><span>Arus Laut</span></div>' +
            '<div><b>' + (tempC !== null ? fmt(tempC) + '°C' : '—') + (rh !== null ? ' · ' + fmt(rh) + '%' : '') + '</b><span>Suhu · RH' + (tide !== null ? ' · Pasut ' + fmt(tide) + ' m' : '') + '</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="map-side-slots" aria-label="Prakiraan per jam">' + slotsHtml + '</div>' +
      '</div>' +
      '<div class="map-side-foot">' +
        '<div class="map-side-foot-head">' +
          '<div><strong>' + esc(record.p.short) + '</strong><small>Profil gelombang pada periode pilihan</small></div>' +
          '<button type="button" id="mapOpenDetail">Rincian tabel →</button>' +
        '</div>' +
        '<div class="map-tbars" aria-hidden="true">' + trendBars + '</div>' +
      '</div>';

    box.querySelectorAll('.map-slot').forEach(btn => {
      btn.onclick = () => {
        const targetT = Number(btn.dataset.t);
        const idx = state.times.indexOf(targetT);
        if (idx >= 0) {
          stopPlayback();
          state.timeIndex = idx;
          renderAllMapParts();
        }
      };
    });

    const detailBtn = el('mapOpenDetail');
    if (detailBtn) {
      detailBtn.onclick = () => details(record.p.code);
    }
  }

  function renderTimeline() {
    const slider = el('mapTimeline');
    const label = el('mapTimeLabel');
    const ticks = el('mapTicks');
    const playBtn = el('mapPlay');
    if (!slider || !label || !ticks) return;

    if (!state.times.length) {
      slider.min = 0;
      slider.max = 0;
      slider.value = 0;
      slider.disabled = true;
      label.textContent = 'Belum ada data waktu';
      ticks.innerHTML = '';
      if (playBtn) playBtn.disabled = true;
      return;
    }

    slider.disabled = false;
    if (playBtn) playBtn.disabled = false;
    slider.min = 0;
    slider.max = state.times.length - 1;
    slider.value = state.timeIndex;

    const currentT = state.times[state.timeIndex];
    label.textContent = formatShortDate(currentT) + ' · ' + formatHourWib(currentT);

    const step = Math.max(1, Math.ceil(state.times.length / 7));
    const tickHtml = [];
    for (let i = 0; i < state.times.length; i += step) {
      tickHtml.push('<button type="button" class="map-tick' + (i === state.timeIndex ? ' is-active' : '') + '" data-idx="' + i + '">' + wib(state.times[i]).slice(11) + '</button>');
    }
    ticks.innerHTML = tickHtml.join('');
    ticks.querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        stopPlayback();
        state.timeIndex = Number(b.dataset.idx);
        renderAllMapParts();
      };
    });
  }

  function renderLegend() {
    const leg = el('mapLegend');
    if (!leg) return;
    if (state.layer === 'weather') {
      leg.innerHTML =
        '<strong>Simbol Cuaca</strong>' +
        '<div class="map-leg-wx">' +
        '<span>☀️ Cerah</span><span>🌤️ Cerah Berawan</span><span>☁️ Berawan</span><span>🌧️ Hujan</span><span>⛈️ Petir</span>' +
        '</div>';
      return;
    }
    if (state.layer === 'wind_gust') {
      const items = [
        ['#22c55e', '<10'],
        ['#38bdf8', '10–14'],
        ['#facc15', '15–19'],
        ['#f97316', '20–24'],
        ['#ef4444', '≥25']
      ];
      leg.innerHTML = '<strong>Gusty (kt)</strong><div class="map-leg-scale">' +
        items.map(([c, t]) => '<span><i style="background:' + c + '"></i>' + t + '</span>').join('') +
        '</div>';
      return;
    }
    const m = displayMetrics.find(d => d.key === state.layer);
    if (!m) return;
    leg.innerHTML = '<strong>' + esc(m.name) + ' (' + esc(m.unit) + ')</strong><div class="map-leg-scale">' +
      m.colors.slice(0, 7).map((hex, i) => '<span><i style="background:#' + hex + '"></i>' + esc(rangeLabel(m, i)) + '</span>').join('') +
      '</div>';
  }

  function renderToolbar() {
    const bar = el('mapLayers');
    if (bar) {
      bar.querySelectorAll('button[data-layer]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.layer === state.layer));
      });
    }
    const count = el('mapPortCount');
    if (count) {
      count.textContent = state.shown.length + ' pelabuhan';
    }
  }

  function renderAllMapParts() {
    if (!state.active) return;
    renderToolbar();
    renderMarkers();
    renderSidebar();
    renderTimeline();
    renderLegend();
  }

  function stopPlayback() {
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
    const btn = el('mapPlay');
    if (btn) {
      btn.textContent = '▶';
      btn.setAttribute('aria-label', 'Putar lini masa');
    }
  }

  function togglePlayback() {
    if (state.playTimer) {
      stopPlayback();
      return;
    }
    if (state.times.length <= 1) return;
    const btn = el('mapPlay');
    if (btn) {
      btn.textContent = '⏸';
      btn.setAttribute('aria-label', 'Jeda lini masa');
    }
    state.playTimer = setInterval(() => {
      state.timeIndex = (state.timeIndex + 1) % state.times.length;
      renderAllMapParts();
    }, 1200);
  }

  function fitPreset(key) {
    if (!state.map) return;
    const b = REGION_BOUNDS[key] || REGION_BOUNDS.all;
    state.map.fitBounds(b, { paddingTopLeft: [24, 72], paddingBottomRight: [24, 88] });
  }

  function initControls() {
    const layerHost = el('mapLayers');
    if (layerHost && !layerHost.dataset.ready) {
      layerHost.dataset.ready = '1';
      layerHost.innerHTML = LAYERS.map(l =>
        '<button type="button" data-layer="' + l.id + '" aria-pressed="' + (l.id === state.layer) + '">' + l.label + '</button>'
      ).join('');
      layerHost.onclick = e => {
        const b = e.target.closest('button[data-layer]');
        if (!b) return;
        state.layer = b.dataset.layer;
        renderAllMapParts();
      };
    }

    const zoomHost = el('mapZooms');
    if (zoomHost && !zoomHost.dataset.ready) {
      zoomHost.dataset.ready = '1';
      zoomHost.onclick = e => {
        const b = e.target.closest('button[data-zoom]');
        if (!b) return;
        fitPreset(b.dataset.zoom);
      };
    }

    const slider = el('mapTimeline');
    if (slider && !slider.dataset.ready) {
      slider.dataset.ready = '1';
      slider.oninput = () => {
        stopPlayback();
        state.timeIndex = Number(slider.value);
        renderAllMapParts();
      };
    }

    const playBtn = el('mapPlay');
    if (playBtn && !playBtn.dataset.ready) {
      playBtn.dataset.ready = '1';
      playBtn.onclick = togglePlayback;
    }

    const prevBtn = el('mapPrev');
    if (prevBtn && !prevBtn.dataset.ready) {
      prevBtn.dataset.ready = '1';
      prevBtn.onclick = () => {
        if (!state.times.length) return;
        stopPlayback();
        state.timeIndex = (state.timeIndex - 1 + state.times.length) % state.times.length;
        renderAllMapParts();
      };
    }

    const nextBtn = el('mapNext');
    if (nextBtn && !nextBtn.dataset.ready) {
      nextBtn.dataset.ready = '1';
      nextBtn.onclick = () => {
        if (!state.times.length) return;
        stopPlayback();
        state.timeIndex = (state.timeIndex + 1) % state.times.length;
        renderAllMapParts();
      };
    }
  }

  window.portMap = {
    sync(shownList) {
      state.shown = Array.isArray(shownList) ? shownList : [];
      collectTimeline(state.shown);
      const panel = el('mapviewpanel');
      if (!state.active && panel && !panel.hidden) {
        this.setActive(true);
        return;
      }
      if (state.active) {
        const regionVal = el('region')?.value || '';
        if (regionVal !== state.lastRegionFilter && state.map) {
          state.lastRegionFilter = regionVal;
          const preset = regionVal === 'DKI & Kepulauan Seribu'
            ? 'jakarta'
            : regionVal === 'Utara Jawa Barat'
              ? 'pantura'
              : regionVal === 'Selatan Jawa Barat'
                ? 'selatan'
                : 'all';
          fitPreset(preset);
        }
        renderAllMapParts();
      }
    },
    setActive(isActive) {
      state.active = Boolean(isActive);
      if (!state.active) {
        stopPlayback();
        return;
      }
      initControls();
      requestAnimationFrame(() => {
        if (ensureMap()) {
          state.map.invalidateSize();
        }
        renderAllMapParts();
      });
    }
  };
})();
