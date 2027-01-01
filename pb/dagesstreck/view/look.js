/* The colours of the worlds. Display values, painted for a clear morning; the light of the day comes on top. */
const c = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const list = (...h) => h.map(c);

/* land: two tones of the ground, the bare earth, the rock, how much earth shows, how strongly the rock lies in layers, and how many metres beside the road are trodden or paved.
 * water: colour, kind (0 water, 1 glowing slag, 2 black water with ice).  far: the hills behind.  sign: the one bright colour of the world. */
export const LOOKS = Object.freeze({
  musel: {
    land: { a: c('#7f8a3c'), b: c('#a59a4a'), earth: c('#9a7750'), rock: c('#847b78'), bare: 0.5, layers: 0.5 }, water: { colour: c('#2f5a55'), kind: 0 },
    walls: list('#efe3c8', '#e9d3ab', '#f2ead9', '#dcb98d', '#e8c9b4'), roofs: list('#4a5160', '#565b66', '#434956'), trim: c('#8a5a45'), rock: c('#8c8177'), wood: c('#8a6644'), deck: c('#a89c8b'),
    far: [c('#6f8a55'), c('#7d9a78')], hills: 120, sign: '#c8334b', trees: [[0.95, 1, 0.9], [1.05, 0.95, 0.8]], haze: 0.00105,
  },
  minett: {
    land: { a: c('#b8683c'), b: c('#cf8650'), earth: c('#a8492a'), rock: c('#b04a2a'), bare: 0.8, layers: 1 }, water: { colour: c('#2f8f86'), kind: 0 },
    walls: list('#b98a6a', '#a9745a'), roofs: list('#6b3a30', '#7a4636'), trim: c('#5b4038'), rock: c('#b7512e'), wood: c('#7b5238'), deck: c('#7c6e68'),
    far: [c('#b56a45'), c('#c48a68')], hills: 70, sign: '#f2b632', trees: [[1, 1.02, 0.8], [1.1, 1, 0.75]], haze: 0.001,
  },
  mellerdall: {
    land: { a: c('#4f6a2c'), b: c('#6a8038'), earth: c('#6f5738'), rock: c('#9b8a68'), bare: 0.75, layers: 0.7 }, water: { colour: c('#27473c'), kind: 0 },
    walls: list('#a89a7c', '#b8a888'), roofs: list('#5a5348'), trim: c('#5b4a33'), rock: c('#a3906c'), wood: c('#7d5c3c'), deck: c('#7d5c3c'),
    far: [c('#4f6f45'), c('#6a8a66')], hills: 90, sign: '#f08a24', trees: [[0.86, 0.96, 0.86], [1, 1.04, 0.9]], haze: 0.00115,
  },
  schmelz: {
    land: { a: c('#77756a'), b: c('#8b8068'), earth: c('#7a6c60'), rock: c('#75665c'), bare: 0.9, layers: 0.4, edge: 10 }, water: { colour: c('#ff6a1c'), kind: 1 },
    walls: list('#8d4b3a', '#7d4536', '#6f6a66', '#94614a'), roofs: list('#3c4046', '#494c50', '#5b4b45'), trim: c('#2e3338'), rock: c('#59504b'), wood: c('#5d5a58'), deck: c('#5f666c'),
    far: [c('#4a4f5a'), c('#5a606c')], hills: 40, sign: '#ffb22e', trees: [[0.8, 0.85, 0.75], [0.9, 0.85, 0.7]], haze: 0.0013,
  },
  wanter: {
    land: { a: c('#8b9468'), b: c('#9aa074'), earth: c('#7c6a55'), rock: c('#7f858f'), bare: 0.3, layers: 0.4 }, water: { colour: c('#1d3a4c'), kind: 2 },
    walls: list('#8a5d3c', '#7c5034', '#9a6b45'), roofs: list('#5a4334', '#4d3d33'), trim: c('#e8dcc2'), rock: c('#8a8f98'), wood: c('#8a6242'), deck: c('#8a6242'),
    far: [c('#a9b6c8'), c('#c3cede')], hills: 260, sign: '#e2483d', trees: [[0.9, 1, 0.95], [0.82, 0.95, 0.95]], haze: 0.0011,
  },
  stad: {
    land: { a: c('#66803f'), b: c('#7a9050'), earth: c('#b3a48c'), rock: c('#b39a72'), bare: 0.7, layers: 0.6, edge: 17 }, water: { colour: c('#2f5148'), kind: 0 },
    walls: list('#f0dfc0', '#e6c9a0', '#e9b9a0', '#d9dcd2', '#f3ecd8', '#cfae8a', '#c9d3cf'), roofs: list('#454b58', '#4f5563', '#3d4350'), trim: c('#f6efe0'), rock: c('#bda47c'), wood: c('#6e5440'), deck: c('#b9a888'),
    far: [c('#6d8560'), c('#7f967f')], hills: 60, sign: '#1f9bd1', trees: [[0.95, 1, 0.9], [1, 1, 0.85]], haze: 0.00115,
  },
});
export const rgbOf = c;
