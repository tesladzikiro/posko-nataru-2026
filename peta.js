'use strict';
let portMap, pins, positions, mapLoading, mapTime, mapTimes=[], mapCode='XJ001', fitted='', playTimer;
function stopMapClock(){
 clearInterval(playTimer);playTimer=null;by('mapplay').textContent='Putar';
}
async function openPortMap(){
 if(!mapLoading){
  mapLoading=Promise.all(['lokasi','daratan'].map(async file=>{
   const response=await fetch('peta/'+file+'.json');
   if(!response.ok)throw Error('Data peta gagal dimuat');
   return response.json();
  })).then(([coords,land])=>{
   positions=coords;
   portMap=L.map('mapcanvas',{maxZoom:16,minZoom:6,scrollWheelZoom:false}).setView([-6.5,107.45],8);
   portMap.createPane('land');portMap.getPane('land').style.zIndex=190;
   L.geoJSON(land,{pane:'land',interactive:false,style:{color:'#639983',weight:1,fillColor:'#e9efda',fillOpacity:1}}).addTo(portMap);
   for(const [name,lat,lon] of [['LAUT JAWA',-5.65,108],['JAWA BARAT',-6.85,107.6],['SAMUDRA HINDIA',-7.75,106.6],['KEP. SERIBU',-5.55,106.18]]){
    L.marker([lat,lon],{interactive:false,keyboard:false,pane:'land',icon:L.divIcon({className:'place-label',html:name,iconSize:[130,16],iconAnchor:[65,8]})}).addTo(portMap);
   }
   portMap.attributionControl.addAttribution('Garis pantai: Natural Earth · Pelabuhan: BMKG');
   const streets=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});
   L.control.layers({}, {'Detail jalan dan pulau':streets},{collapsed:false}).addTo(portMap);
   L.control.scale({imperial:false}).addTo(portMap);
   pins=L.layerGroup().addTo(portMap);
  });
 }
 try{await mapLoading;portMap.invalidateSize();fitted='';updatePortMap()}catch{mapLoading=null;by('mapinfo').textContent='Peta gagal dimuat. Buka kembali Mode Peta untuk mencoba lagi.'}
}
function updatePortMap(){
 if(!portMap||by('mapmode').hidden)return;
 const records=shown.filter(r=>positions[r.p.code]);
 const key=records.map(r=>r.p.code).sort().join(',');
 const oldTimes=mapTimes.join(',');
 mapTimes=[...new Set(records.flatMap(r=>r.points.map(x=>x.t)))].sort((a,b)=>a-b);
 if(!mapTimes.includes(mapTime))mapTime=mapTimes.reduce((best,t)=>best==null||Math.abs(t-Date.now())<Math.abs(best-Date.now())?t:best,null);
 if(oldTimes!==mapTimes.join(','))stopMapClock();
 const range=by('maprange');
 range.max=Math.max(0,mapTimes.length-1);range.value=Math.max(0,mapTimes.indexOf(mapTime));
 range.disabled=by('mapplay').disabled=mapTimes.length<2;
 by('mapstamp').textContent=mapTime?wib(mapTime):'Tidak ada waktu tersedia';
 if(!records.some(r=>r.p.code===mapCode))mapCode=records[0]?.p.code;
 by('mapport').innerHTML=records.map(r=>'<option value="'+r.p.code+'">'+esc(r.p.short)+'</option>').join('');
 by('mapport').value=mapCode||'';
 pins.clearLayers();
 for(const r of records){
  const x=r.points.find(p=>p.t===mapTime);
  const desc=r.p.short+' · '+(x?.weather||'Data tidak tersedia');
  const marker=L.marker(positions[r.p.code],{alt:desc,title:desc,zIndexOffset:r.p.code===mapCode?100:0,icon:L.divIcon({className:'wxpin'+(r.p.code===mapCode?' chosen':''),html:x?weatherIcon(x.weather,x.local):'—',iconSize:[32,32],iconAnchor:[16,16]})});
  marker.bindTooltip(esc(desc)).on('click',()=>{mapCode=r.p.code;updatePortMap()}).addTo(pins);
 }
 if(key!==fitted&&records.length){portMap.fitBounds(records.map(r=>positions[r.p.code]),{padding:[34,34],maxZoom:12,animate:false})}
 fitted=key;
 const row=records.find(r=>r.p.code===mapCode);
 const x=row?.points.find(p=>p.t===mapTime);
 const val=(v,unit)=>number(v)==null?'—':fmt(number(v))+' '+unit;
 const info=x?'<h3>'+weatherIcon(x.weather,x.local)+' '+esc(x.weather||'Cuaca belum tersedia')+'</h3><p>'+esc(row.p.area)+'</p><small>'+esc(x.local)+' WIB</small><dl>'+[
 ['Suhu',val(x.temp_avg,'°C')],['Kelembapan',val(x.rh_avg,'%')],['Angin dari',esc(x.wind_from||'—')+' · '+val(x.wind_speed,'kt')],['Visibilitas',val(x.visibility,'km')],['Gelombang',chip(displayMetrics[0],number(x.wave_height))],['Arus ke',esc(x.current_to||'—')+' · '+val(x.current_speed,'kt')]
 ].map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl>'+gustBadge(number(x.wind_gust),number(x.wind_speed)):'<p>Data prakiraan tidak tersedia untuk pilihan ini.</p>';
 by('mapinfo').innerHTML=info+'<p class="mapnote">Ikon menunjukkan prakiraan di titik pelabuhan. Pilih ikon atau nama pelabuhan untuk melihat rinciannya.</p>';
}
document.getElementById('mapport').onchange=e=>{mapCode=e.target.value;portMap.setView(positions[mapCode],Math.max(11,portMap.getZoom()));updatePortMap()};
document.getElementById('maprange').oninput=e=>{stopMapClock();mapTime=mapTimes[+e.target.value];updatePortMap()};
document.getElementById('mapplay').onclick=()=>{
 if(playTimer){stopMapClock();return}
 if(mapTimes.length<2)return;
 by('mapplay').textContent='Jeda';
 playTimer=setInterval(()=>{mapTime=mapTimes[(mapTimes.indexOf(mapTime)+1)%mapTimes.length];updatePortMap()},1400);
};
