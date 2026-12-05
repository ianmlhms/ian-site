/* Wou ass dat? maps (Leaflet 1.9.4, window.L): the guess map (tap = your pin) and the result map (pin, answer, line).
 * OpenStreetMap tiles with their attribution; bounded to Luxembourg. */
const L = window.L;
const LU_BOUNDS = [[49.43, 5.71], [50.2, 6.55]];
const MAX_BOUNDS = [[49.2, 5.3], [50.45, 6.95]];
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

const pinIcon = (cls, label = '') => L.divIcon({
  className: 'wou-pin ' + cls,
  html: `<span class="wou-pin__head"><i>${label}</i></span><span class="wou-pin__tail"></span>`,
  iconSize: [30, 40],
  iconAnchor: [15, 38],
});

function baseMap(el, extra = {}) {
  const map = L.map(el, {
    zoomControl: true, attributionControl: true, maxBounds: MAX_BOUNDS, maxBoundsViscosity: 0.8,
    minZoom: 8, maxZoom: 18, zoomSnap: 0.25, wheelPxPerZoomLevel: 90, tapTolerance: 12, ...extra,
  });
  L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19, crossOrigin: false }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.fitBounds(LU_BOUNDS, { padding: [4, 4] });
  return map;
}

export function createGuessMap(el, { onPin } = {}) {
  const map = baseMap(el);
  let marker = null;
  let fitted = false;
  map.on('click', (e) => {
    const ll = e.latlng;
    if (!marker) marker = L.marker(ll, { icon: pinIcon('wou-pin--guess'), keyboard: false, interactive: false }).addTo(map);
    else marker.setLatLng(ll);
    const icon = marker.getElement();
    if (icon) { icon.classList.remove('drop'); void icon.offsetWidth; icon.classList.add('drop'); }
    if (onPin) onPin([ll.lat, ll.lng]);
  });
  return {
    map,
    pin: () => (marker ? [marker.getLatLng().lat, marker.getLatLng().lng] : null),
    setPin(latlon) {
      if (!latlon) return;
      if (!marker) marker = L.marker(latlon, { icon: pinIcon('wou-pin--guess'), keyboard: false, interactive: false }).addTo(map);
      else marker.setLatLng(latlon);
    },
    reset() {
      if (marker) { marker.remove(); marker = null; }
      fitted = false;
      this.refit();
    },
    /** fit the whole country once the map has a real size (it is created hidden) */
    refit() {
      map.invalidateSize({ animate: false });
      const size = map.getSize();
      if (size.x < 20 || size.y < 20) return;
      if (!fitted && !marker) { map.fitBounds(LU_BOUNDS, { padding: [4, 4], animate: false }); fitted = true; }
    },
    invalidate() { map.invalidateSize({ animate: false }); },
  };
}

/** rounds: [{n, guess:[lat,lon]|null, answer:[lat,lon], score}] */
export function createResultMap(el) {
  const map = baseMap(el, { zoomControl: true });
  const layer = L.layerGroup().addTo(map);
  return {
    map,
    show(rounds, { numbered = false } = {}) {
      layer.clearLayers();
      const pts = [];
      for (const r of rounds) {
        const a = r.answer;
        L.marker(a, { icon: pinIcon('wou-pin--answer', numbered ? String(r.n) : '★'), keyboard: false, interactive: false }).addTo(layer);
        pts.push(a);
        if (r.guess) {
          L.marker(r.guess, { icon: pinIcon('wou-pin--guess', numbered ? String(r.n) : ''), keyboard: false, interactive: false }).addTo(layer);
          L.polyline([r.guess, a], { color: '#16171a', weight: 2.5, dashArray: '6 6', opacity: 0.9, interactive: false }).addTo(layer);
          pts.push(r.guess);
        }
      }
      map.invalidateSize({ animate: false });
      if (pts.length === 1) map.setView(pts[0], 12, { animate: false });
      else if (pts.length) map.fitBounds(pts, { padding: [36, 36], maxZoom: 15, animate: false });
    },
    invalidate() { map.invalidateSize({ animate: false }); },
  };
}
