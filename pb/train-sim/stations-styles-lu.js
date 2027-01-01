/* Zuchsimulator Lëtzebuerg: painted styles of the real station buildings of the Mosel line (TS.stationStyles, station-building.js).
 * The volumes come from the national LOD2 model in the station patch; a style says how the faces are painted (colours, windows, doors seen on the reference
 * photos in ~/Library/Caches/zuch-refs/<Station>/).  Door positions are patch z (m along the platform, ahead = negative); `face`: 'front' = the side towards the
 * track, 'back' = the forecourt side.  `others` styles buildings of the station area by OSM id (goods shed, toilet hut ...). */
(function () {
  'use strict';
  if (!window.TS || !window.TS.stationStyles) return;
  const reg = window.TS.stationStyles.register;
  const MAROON = '#7d1c2d';

  /* ROODT-SUR-SYRE (Roodt-Syr).  Refs: Commons "Betzdorf, gare CFL Roodt (101)-(122)" (Feb 2025).
   * Two-storey cream-white plastered building with grey slate hipped roofs, a gabled front with a round window, maroon window frames, grey stone plinth, a lower
   * wing to the Luxembourg end; behind the platform the long cream timber goods shed (open canopy on the platform side) and a sandstone toilet hut with dark doors. */
  reg('Roodt-Syr', {
    wall: '#ebe6d6', trim: '#d9d3bf', plinth: { h: 0.75, col: '#9a9484' }, band: '#d8d2be', roof: 'slate', floorH: 3.4, bayM: 3.1, stain: true,
    win: { w: 1.05, h: 1.6, kind: 'rect', frame: MAROON, reveal: '#dcd6c2', sill: true },
    gableWin: 'round',
    doors: [
      { z: 18.5, w: 1.1, h: 2.3, col: MAROON, face: 'front' }, { z: 15.0, w: 1.05, h: 2.3, col: MAROON, face: 'back' }, { z: 22.2, w: 1.05, h: 2.3, col: MAROON, face: 'back' },
      { z: 31.0, w: 1.1, h: 2.3, col: '#5a4a3c', face: 'back' },
    ],
    otherBase: { stain: true },
    others: {
      w231262330: { wall: '#e4dbbd', boards: true, noWindows: true, roof: 'slate', plinth: { h: 0.5, col: '#8d8776' } },                      // the timber goods shed
      'ACT_48b19d9f-e9db-4329-a7c9-5fc88b761986': { wall: '#c8a266', stone: true, noWindows: true, roof: 'tile', plinth: { h: 0.3, col: '#8a7355' }, doors: [{ z: -24.9, w: 0.95, h: 2.1, col: '#2f3438', glass: false, face: 'back' }, { z: -22.7, w: 0.95, h: 2.1, col: '#2f3438', glass: false, face: 'back' }, { z: -20.6, w: 0.95, h: 2.1, col: '#2f3438', glass: false, face: 'back' }] },   // the sandstone toilet hut
    },
  });
  /* OETRANGE.  Refs: Commons "Contern, gare CFL Oetrange (104)/(119)/(124)" (Feb 2025).  The old (disused, boarded) station building: weathered cream-yellow plaster with ochre
   * window surrounds, grey sandstone plinth, two storeys in the centre and to the Luxembourg end, a lower wing ahead with a big dark tiled hip roof (clock on its wall); the
   * boarded door left of the middle.  The little tile-roofed waiting pavilion ahead of it is drawn by the station model (stations-lu-e.js). */
  reg('Oetrange', {
    wall: '#e4dab2', trim: '#e8d690', plinth: { h: 0.55, col: '#a39a82' }, band: '#e0cf94', roof: 'tile', roofTint: '#cdc7bd', floorH: 4.2, bayM: 3.4, stain: true,
    win: { w: 1.25, h: 2.0, kind: 'rect', frame: '#f0eee6', reveal: '#e6d38c', sill: true },
    doors: [
      { z: -48.6, w: 1.1, h: 2.4, col: '#8a8068', glass: false, face: 'front' }, { z: -46.0, w: 1.1, h: 2.3, col: '#4a4038', face: 'back' }, { z: -55.5, w: 1.1, h: 2.3, col: '#4a4038', face: 'back' },
    ],
    extras(api) {
      // round platform clock on the wall of the low wing (photo 104), drainpipe between wing and centre block
      api.box(4.64, 3.4, -54.2, 0.06, 0.8, 0.8, '#2b2e32');
      api.box(4.58, 3.4, -54.2, 0.06, 0.66, 0.66, '#f1eee6');
      api.box(5.5, 3.2, -50.3, 0.12, 6.0, 0.12, '#7a7e82');
    },
    others: {
      'ACT_ed7c1963-665a-440b-8c8a-5ef19a69fde4': { hidden: true },
    },
  });

  /* MERTERT.  Refs: Commons "Mertert, gare CFL Mertert (103)/(104)/(110)/(111)" (2023-2025).  The old station building (Place de la Gare 1) stands behind the far platform (patch
   * x 12 .. 28, z 71 .. 83): two storeys, weathered warm-beige plaster, yellow sandstone surrounds, a big arched double door under the name plate, rubble-stone plinth, dark
   * hipped slate roof with one dormer and a brick chimney, dark window frames. */
  reg('Mertert', {
    wall: '#bda887', trim: '#d6bd86', plinth: { h: 0.8, col: '#8d836c' }, band: null, roof: 'slate', roofTint: '#8a8e93', groundY: 0.35, floorH: 4.1, bayM: 3.8, stain: true,
    win: { w: 1.1, h: 1.9, kind: 'rect', frame: '#2f3438', reveal: '#d9bf84', sill: true },
    doors: [{ x: 24.0, w: 2.2, h: 3.2, col: '#3d2c22', glass: false, face: 'end', nz: -1, arch: true }, { x: 16.6, w: 2.2, h: 3.2, col: '#3d2c22', glass: false, face: 'end', nz: 1, arch: true }],
    extras(api) {
      // brick chimney on the ridge, the cast name plate above the arched door (photo 110)
      api.box(19.7, 14.2, 76.9, 0.9, 2.4, 0.9, '#8c5a48');
      api.box(24.0, 4.5, 71.15, 1.3, 0.5, 0.06, '#6b2a22');
      api.box(24.0, 4.5, 71.11, 1.15, 0.38, 0.05, '#efe6e0');
      api.box(16.6, 4.5, 82.76, 1.3, 0.5, 0.06, '#6b2a22');
      api.box(16.6, 4.5, 82.80, 1.15, 0.38, 0.05, '#efe6e0');
    },
  });

  /* WASSERBËLLEG (Wasserbillig).  Refs: Commons "Wasserbillig, gare CFL (101)-(136)" (2023-2025).  Yellow-ochre plastered station building with white stone surrounds (arched ground-floor
   * windows, white floor band), grey-black slate roofs with a clock gable in the middle, light sandstone plinth; the water tower is grey concrete, the engine shed beside it ochre. */
  reg('Wasserbëlleg', {
    wall: '#ebcf8a', trim: '#f2eee2', plinth: { h: 0.8, col: '#b4a37c' }, band: '#f2eee2', roof: 'slate', roofTint: '#aab0b6', floorH: 3.7, bayM: 3.2, stain: true,
    win: { w: 1.15, h: 1.8, kind: 'rect', groundKind: 'arch', frame: '#46301f', reveal: '#f2eee2', sill: true },
    gableWin: 'round',
    // LOD2 closes the platform canopy into a solid volume (an outer wall at x -1.5 and two end walls): the canopy stays open, its posts come from the station model
    skipFaces: (face) => face.xc > -4.0 && face.ymax < 6.5,
    doors: [
      { z: -104.0, w: 1.5, h: 3.0, col: '#5a3a22', face: 'front', arch: true }, { z: -104.0, w: 1.5, h: 3.0, col: '#5a3a22', face: 'back', arch: true },
    ],
    extras(api) {
      // the station clock in the central gable of the forecourt side (photo 101)
      api.box(-19.0, 8.9, -104.0, 0.06, 1.8, 1.8, '#3b3f44');
      api.box(-19.04, 8.9, -104.0, 0.05, 1.55, 1.55, '#f4f1ea');
    },
    otherBase: { stain: false },
    others: {
      w157502178: { wall: '#bcb7ae', roof: 'zinc', roofTint: '#9a9a96', noWindows: true, plinth: { h: 0.4, col: '#9d988e' } },                                   // the concrete water tower
      w157502180: { wall: '#dcbd7e', roof: 'tile', roofTint: '#9a8c80', noWindows: true, plinth: { h: 0.5, col: '#b4a37c' } },                                    // the ochre engine shed
      w607789193: { wall: '#d9b778', roof: 'tile', roofTint: '#8a7468', noWindows: true, plinth: { h: 0.5, col: '#a08e6a' } },                                    // the ochre goods shed
    },
  });

  /* LËTZEBUERG GARE CENTRALE.  Refs: ~/Library/Caches/zuch-refs/Lux-Gare (Commons: Luxembourg City railway station 2022-12, Gare centrale tram stop,
   * Grande vitesse, Hall Gare centrale).  Yellow-ochre sandstone building (1907-1913), arched windows, mansard slate roofs, the clock tower with its
   * green copper spire; the real LOD2 model (667 roof faces) gives the volumes. */
  const GC_WING_X = -5.2;            // real platform-side wall of the wings (patch x; the track axis is 0, the platform edge 1.7 m left of it)
  const GC_CANOPY_EDGE_X = -3.0;     // LOD2 canopy fascia plane: x -2.6 to -2.4, everything nearer to the track than this is fascia
  const GC_CANOPY_MIN_X = -10.9;     // faces of the wings only (the hall front at x -10.1 rises above 6.5 m)
  const GC_CANOPY_MAX_Y = 6.5;
  const GC_COLUMN_X = -2.95;
  const GC_COLUMN_STEP = 10;
  const GC_PLATFORM_TOP = 0.77;
  /* steel columns under the canopy edge of the wings: the roof height there comes from the building's own roof faces */
  function gcCanopyColumns(api) {
    const { b, box } = api;
    const roofY = (x, z) => {
      let best = null;
      (b.roofs || []).forEach((ring) => {
        const xs = ring.map((p) => p[0]); const zs = ring.map((p) => p[2]);
        if (x < Math.min(...xs) || x > Math.max(...xs) || z < Math.min(...zs) || z > Math.max(...zs)) return;
        // planar face: y by the plane through the first three vertices (flat canopy roofs are horizontal, the lean-to ones slope in x)
        const [p0, p1, p2] = ring;
        const ux = p1[0] - p0[0]; const uy = p1[1] - p0[1]; const uz = p1[2] - p0[2]; const vx = p2[0] - p0[0]; const vy = p2[1] - p0[1]; const vz = p2[2] - p0[2];
        const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
        if (Math.abs(ny) < 1e-6) return;
        const y = p0[1] - (nx * (x - p0[0]) + nz * (z - p0[2])) / ny;
        if (y < 7 && (best === null || y < best)) best = y;
      });
      return best;
    };
    [[-98, -31], [2, 57]].forEach(([z0, z1]) => {
      for (let z = z0; z <= z1 + 0.01; z += GC_COLUMN_STEP) {
        const y = roofY(GC_COLUMN_X, z);
        if (y === null) continue;
        const h = y - GC_PLATFORM_TOP - 0.1;
        if (h > 1.5) {
          box(GC_COLUMN_X, GC_PLATFORM_TOP + h / 2, z, 0.3, h, 0.3, '#5b6066');
          box(GC_COLUMN_X, y - 0.18, z + GC_COLUMN_STEP / 2, 0.34, 0.36, GC_COLUMN_STEP, '#5b6066');      // edge girder to the next column: the canopy has a visible edge
        }
      }
    });
  }
  /* the platform wall of the wings (photos Grande vitesse (101)-(106)): tall windows in brown sandstone frames with rust-red bars, green doors with stone jambs, block pilasters with
   * downpipes; along the wall the blue information pillars, timetable boards, benches and bins of platform 1 */
  const GC_WINGS = [[-118, 57]];
  const GC_HALL = [-29, 0];           // in front of the hall: a door in every second bay
  const GC_BAY = 3.6;
  const GC_WIN = { y: 1.75, w: 1.1, h: 2.3 };
  const GC_DOOR = { w: 1.3, h: 2.9, col: '#1f3d30', face: 'front' };
  const GC_BAYS = GC_WINGS.flatMap(([z0, z1]) => Array.from({ length: Math.floor((z1 - z0 - 3) / GC_BAY) }, (_, k) => ({ z: z0 + 2.6 + k * GC_BAY, k, door: k % 6 === 3 || (k % 2 === 1 && z0 + 2.6 + k * GC_BAY > GC_HALL[0] && z0 + 2.6 + k * GC_BAY < GC_HALL[1]) })));
  const GC_OPENINGS = Object.assign({ windows: GC_BAYS.filter((b) => !b.door).map((b) => b.z), doors: GC_BAYS.filter((b) => b.door).map((b) => Object.assign({ z: b.z }, GC_DOOR)) }, GC_WIN, { plinth: 0.8 });
  const gcIsWing = (face) => face.xc > -6.0 && face.ymax < GC_CANOPY_MAX_Y;
  function gcPlatformWall(api) {
    const X = GC_WING_X; const P = GC_PLATFORM_TOP;
    const STONE = '#b59c76'; const STONE_L = '#c6ab80'; const BLOCK = '#d9cdb2'; const RUST = '#7c5040'; const BLUE = '#1d3f8a'; const STEEL = '#6b7278'; const PAPER = '#f2efe4';
    /* a box on the wall: out = how far it stands off it */
    const on = (out, y, z, h, along, colour) => api.box(X + out / 2, y, z, out, h, along, colour);
    const at = (x, y, z, sx, sy, sz, colour) => api.box(X + x, P + y, z, sx, sy, sz, colour);
    const info = (z) => {                                   // the blue pillar with the departures
      at(0.42, 1.1, z, 0.46, 2.2, 0.86, BLUE); at(0.42, 1.28, z, 0.5, 1.36, 0.62, '#11161f');
      for (let i = 0; i < 9; i++) { at(0.43, 1.84 - i * 0.14, z + 0.2, 0.5, 0.05, 0.1, '#d9a63c'); at(0.43, 1.84 - i * 0.14, z - 0.06, 0.5, 0.05, 0.2 + ((i * 7) % 4) * 0.04, '#cfd6e2'); }
      at(0.43, 2.08, z, 0.5, 0.09, 0.3, '#e8ecf4');
    };
    const timetable = (z) => {
      [-0.82, 0.82].forEach((d) => at(0.5, 1.05, z + d, 0.08, 2.1, 0.08, BLUE));
      at(0.5, 1.45, z, 0.07, 1.16, 1.6, BLUE); at(0.5, 1.45, z, 0.09, 1.02, 1.46, PAPER);
      [-0.5, 0, 0.5].forEach((d, n) => { at(0.5, 1.84, z + d, 0.1, 0.1, 0.4, ['#b4232b', '#c9a227', '#1d4f94'][n]); for (let i = 0; i < 6; i++) at(0.5, 1.7 - i * 0.12, z + d + 0.04 * (i % 2), 0.1, 0.035, 0.3, '#9aa0a8'); });
    };
    const bench = (z) => {
      at(0.45, 0.45, z, 0.46, 0.06, 1.8, '#8a6238'); at(0.25, 0.8, z, 0.05, 0.36, 1.8, '#8a6238'); [-0.7, 0.7].forEach((d) => at(0.43, 0.22, z + d, 0.42, 0.44, 0.07, STEEL));
    };
    const bin = (z) => { at(0.45, 0.48, z, 0.46, 0.96, 0.5, '#9b958a'); at(0.45, 0.99, z, 0.5, 0.08, 0.54, '#5d625f'); at(0.47, 0.74, z, 0.46, 0.14, 0.34, '#2c2f31'); };
    const poster = (z, tone) => {
      at(0.05, 1.55, z, 0.08, 1.5, 1.06, STEEL); at(0.06, 1.55, z, 0.1, 1.38, 0.94, PAPER); at(0.07, 1.78, z, 0.1, 0.78, 0.8, tone[0]); at(0.08, 1.62, z + 0.08, 0.1, 0.4, 0.5, tone[1]);
      at(0.07, 1.22, z, 0.1, 0.09, 0.7, '#3c4450'); at(0.07, 1.06, z + 0.1, 0.1, 0.05, 0.5, '#8a9099');
    };
    /* the round station clock on its arm, read from along the platform: a disc out of strips, ten past ten */
    const clock = (z) => {
      const y = 2.75; at(0.3, y + 0.1, z, 0.6, 0.06, 0.06, '#2b3035');
      [[0.34, 0.11, '#22272c'], [0.29, 0.13, '#f4f2ea']].forEach(([r, thick, c]) => { for (let i = 0; i < 16; i++) { const h = (i - 7.5) / 8 * r; at(0.85, y + h, z, 2 * Math.sqrt(r * r - h * h), r / 8 + 0.003, thick, c); } });
      for (let i = 1; i < 5; i++) [-1, 1].forEach((d) => at(0.85 + d * i * 0.042, y + i * 0.028 * (d < 0 ? 0.75 : 1), z, 0.05, 0.036, 0.15, '#22272c'));
    };
    const tones = [['#8fb4c8', '#e8d9a0'], ['#c98a5a', '#f0e2c4'], ['#7fa083', '#dfe6cf'], ['#a8596a', '#ecd3c8']];
    const props = [info, null, timetable, bench, bin, (z, k) => poster(z, tones[(k >> 1) % 4])];
    GC_BAYS.forEach(({ z, k, door }) => {
      const w = door ? GC_DOOR.w : GC_WIN.w; const y0 = door ? P : GC_WIN.y; const y1 = door ? P + 3.0 : GC_WIN.y + GC_WIN.h;
      [-1, 1].forEach((d) => { on(0.12, (y0 + y1) / 2, z + d * (w / 2 + 0.13), y1 - y0 + 0.08, 0.24, STONE); on(0.14, y0 + 0.24, z + d * (w / 2 + 0.13), 0.46, 0.28, STONE_L); });
      on(0.13, y1 + 0.14, z, 0.28, w + 0.52, STONE);
      if (door) { on(0.05, y1 - 0.8, z, 0.09, w, '#2a5040'); on(0.05, P + 0.3, z, 0.6, w, '#1f3d30'); [-1, 0, 1].forEach((d) => on(0.05, P + 1.5, z + d * (w / 2 - 0.05), 3.0, 0.09, '#2a5040')); on(0.24, P + 0.06, z, 0.12, w + 0.3, '#b9b1a0'); on(0.1, P + 1.05, z - 0.48, 0.16, 0.05, '#c8ccd0'); } else {
        on(0.24, y0 - 0.08, z, 0.15, w + 0.6, STONE_L);
        if (k % 6 !== 5) { for (let i = -2; i <= 2; i++) api.box(X + 0.07, (y0 + y1) / 2, z + i * 0.2, 0.03, y1 - y0, 0.03, RUST); [0.2, 0.8].forEach((f) => api.box(X + 0.07, y0 + f * (y1 - y0), z, 0.03, 0.04, w, RUST)); }
      }
      const gap = z + GC_BAY / 2;
      if (k % 6 === 5) {                                    // a pilaster of stone blocks and the downpipe beside it
        for (let y = P; y < 4.9; y += 0.52) on(0.16, y + 0.24, gap, 0.47, 0.74 - 0.06 * (Math.round(y / 0.52) % 2), BLOCK);
        on(0.14, P + 1.0, gap + 0.58, 2.0, 0.12, '#c9ccc6'); on(0.13, P + 3.0, gap + 0.58, 2.1, 0.11, '#4b5157');
        if (k % 12 === 5) clock(gap);
      } else if (props[(k + Math.floor(k / 6)) % 6]) props[(k + Math.floor(k / 6)) % 6](gap, k);
      if (k % 4 === 1) { on(0.3, 4.55, gap + 0.3, 0.26, 0.2, '#d5d0c0'); }                    // loudspeaker
    });
    // the base course of pale sandstone with its sloped edge
    GC_WINGS.forEach(([z0, z1]) => { for (let z = z0 + 0.2; z < z1 - 0.3; z += 3) on(0.1, P + 0.28, Math.min(z + 1.5, z1 - 1.5), 0.58, 3, '#a8997a'); });      // in pieces: the wall follows the bend of the track
  }
  const CANOPY_IDS = ['w362239328', 'w1312992341', 'ACT_4e24b351-eab5-4dc2-b87f-8f4802b32639'];   // not the Rotondes (w52094232 / 33), not the office tower w1289589204
  reg('Lëtzebuerg', {
    wall: '#c9b891', trim: '#b4a07a', plinth: { h: 1.3, col: '#7d7360' }, band: '#bba682', roof: 'slate', roofTint: '#7d8288',
    steepRoof: { kind: 'slate', tint: '#585d63' }, copperAbove: 28, copperTint: '#5f9d8a',
    floorH: 4.4, bayM: 4.2, stain: true,
    win: { w: 1.25, h: 2.3, kind: 'rect', frame: '#efe9dc', reveal: '#b99d68', sill: true },
    gableWin: 'round',
    doors: [],
    /* LOD2 closes the canopy of the two low platform-side wings (z -100 .. -29 and -1 .. 59) into a solid wall 2.5 m from the track axis (0.8 m beyond the platform edge: half of Voie 1 was inside the
     * building, photos Grande vitesse (102) - (105): the real wing wall stands about 3.5 m behind the edge, the glass canopy overhangs the platform on steel columns).  The fascia plane moves back to
     * GC_WING_X; the roof stays as the canopy and gets columns at its edge (extras). */
    mapWall: (ring) => (ring.every((p) => p[0] > GC_CANOPY_MIN_X && p[1] < GC_CANOPY_MAX_Y) ? ring.map((p) => (p[0] > GC_CANOPY_EDGE_X ? [GC_WING_X, p[1], p[2]] : p)) : ring),
    canopyRoof: (ring, yMean) => yMean < GC_CANOPY_MAX_Y + 0.5 && ring.every((p) => p[0] > GC_CANOPY_MIN_X),
    canopyGlass: true,      // W5 roads3: the wing canopies are glazed like the platform canopies of the yard, translucent: they were opaque grey slabs (paris cab spawn)
    bays: (face) => (gcIsWing(face) && face.kind === 'front' ? GC_OPENINGS : null),
    wallFor: (face) => (gcIsWing(face) ? '#f5e9cc' : null),      // photos Grande vitesse (102)-(105): the platform-side wings are cream plaster, not the sandstone of the hall
    mapGround: (p) => (p[0] > GC_CANOPY_EDGE_X ? [GC_WING_X, p[1]] : p),
    extras(api) { gcCanopyColumns(api); gcPlatformWall(api); },
    /* the glass-and-steel platform canopies (LOD2 holds them as flat-roof "buildings") are drawn by station-yard.js from their roof faces, with columns on the platforms */
    yard: { canopies: CANOPY_IDS, hall: ['w362239328'], trains: [{ plat: 1, model: 'emu', cars: 3, kind: 'cfl' }, { plat: 2, model: 'emu', cars: 2, kind: 'sncb' }, { plat: 3, model: 'emu', cars: 3, kind: 'cfl2' }], platformTop: 0.77, platformFrom: -25, voie: { 0: 'Voie 1', 1: 'Voie 2-3', 2: 'Voie 4-5', 3: 'Voie 6-7', 4: 'Voie 8-9', 5: 'Voie 10-11' } },   // by platform index of the patch (x ascending)
    skipIds: CANOPY_IDS,
  });

  /* BETZDER (Betzdorf).  Refs: Commons "Betzdorf, gare CFL Betzdorf (101)-(105)" (Feb 2025).  No station building any more; the LOD2 hut behind the platform is the old white
   * timber waiting shelter: board-and-batten walls painted white, white-framed glazing bars, open arched bay, brown-grey tiled gable roof, brick paving in front. */
  reg('Betzder', {
    wall: '#fffdf8', trim: '#ffffff', plinth: { h: 0.35, col: '#c4beb0' }, roof: 'tile', roofTint: '#8d8478', floorH: 3.6, bayM: 3.8, stain: false, boards: true,
    win: { w: 1.15, h: 1.6, kind: 'rect', frame: '#fbfaf5', reveal: '#efece3', sill: false },
    doors: [{ z: -41.4, w: 2.5, h: 2.2, col: '#9a8a70', glass: false, face: 'front' }],
    extras(api) {
      // the open bay of the shelter: a row of maroon seats under the arch (photo 102), grey-brown paving in front
      [-42.4, -41.7, -41.0, -40.3].forEach((z) => api.box(-6.72, 1.1, z, 0.45, 0.07, 0.5, '#6b2230'));
      api.box(-6.85, 1.4, -41.4, 0.05, 0.55, 2.4, '#6b2230');
    },
  });
  /* WECKER.  Refs: Commons "Biwer, gare CFL Wecker (103)-(115)" (2025).  Station building behind the tracks at the Luxembourg end: sandstone ashlar with yellow-ochre stone
   * surrounds and tall arched ground-floor windows, dark slate hip / gable roofs, a lower white plastered wing ahead of it; next to it a small white plastered hut with arched
   * ochre-framed windows and a slate gable roof; the red steel bike shelter beside it is drawn by the station model (stations-lu-e.js). */
  reg('Wecker', {
    wall: '#cdb98c', trim: '#dcc36a', plinth: { h: 0.6, col: '#a79a7c' }, band: '#d6c06c', roof: 'slate', floorH: 4.8, bayM: 3.4, stain: true, stone: true,
    wallFor: (face) => (face.zc < 88.5 ? '#eeebe1' : null),
    win: { w: 1.25, h: 2.4, kind: 'rect', groundKind: 'arch', frame: '#33373b', reveal: '#dcc36a', sill: true },
    doors: [{ z: 95.2, w: 1.3, h: 2.6, col: '#33373b', face: 'front' }],
    otherBase: { stain: false },
    others: {
      w1414392113: { wall: '#eeebe1', trim: '#dcc36a', roof: 'slate', plinth: { h: 0.4, col: '#c9b87a' }, floorH: 3.6, bayM: 1.8, win: { w: 0.55, h: 0.9, kind: 'arch', frame: '#33373b', reveal: '#dcc36a', sill: false } },
      w968056900: { hidden: true }, w968056901: { hidden: true }, w1414392111: { hidden: true }, w1414392112: { hidden: true },     // LOD2 placeholders (7.5 m boxes without faces): the bike shelter is in the model
    },
  });
  /* SANDWEILER-CONTERN.  Refs: Commons "Contern, gare CFL Sandweiler-Contern (101)-(113)" (Feb 2025).  The platform buildings are long flat-roofed anthracite-clad boxes with
   * glazed fronts, glass sliding doors and a dark steel canopy (drawn by the station model); the bike boxes beside the platforms are dark steel cages.  The LOD2 box of the
   * far platform and of both bike boxes use the same dark paint. */
  const SC_DARK = { wall: '#5e656d', trim: '#2a2e33', plinth: { h: 0.3, col: '#2a2e33' }, roof: 'zinc', roofTint: '#e6eaee', floorH: 4.8, bayM: 2.6, stain: false, win: { w: 1.9, h: 1.9, kind: 'rect', frame: '#23272b', reveal: '#2a2e33', sill: false } };
  reg('Sandweiler-Contern', Object.assign({}, SC_DARK, {
    doors: [{ z: 62, w: 1.6, h: 2.3, col: '#23272b', face: 'front' }, { z: 78, w: 1.6, h: 2.3, col: '#23272b', face: 'front' }, { z: 96, w: 1.6, h: 2.3, col: '#23272b', face: 'front' }],
    otherBase: { stain: false },
    others: {
      'ACT_67c2ae9e-ec3d-4259-b167-8dc778819815': Object.assign({}, SC_DARK, { doors: [{ z: 60, w: 1.6, h: 2.3, col: '#23272b', face: 'front' }, { z: 88, w: 1.6, h: 2.3, col: '#23272b', face: 'front' }] }),
      w753071774: Object.assign({}, SC_DARK, { noWindows: true, floorH: 3.4 }),
      w939671764: Object.assign({}, SC_DARK, { noWindows: true, floorH: 3.4 }),
      w939671768: { wall: '#8a6a4c', roof: 'zinc', roofTint: '#6a6a66', noWindows: true, stain: true, plinth: { h: 0.5, col: '#6f6a60' } },       // the rusty timber-clad silo (photo 107)
      w939671767: { wall: '#b8bcbf', roof: 'zinc', noWindows: true, plinth: { h: 0.3, col: '#8d9195' } },                                       // water tower
      w939671753: { hidden: true }, w939671754: { hidden: true },     // LOD2 placeholders (7.5 m boxes without faces)
    },
  }));
})();
