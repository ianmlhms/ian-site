// A door that opens, cut out of the body of a car model: the same triangles once more, turned round the hinge,
// and the same once more in black in front of the closed body, which looks like the inside.
const T = THREE,
  LOW = 0.3, // m, the sill
  WIDE = 1.12, // m from the hinge to the back edge
  ANGLE = 1.05; // rad, fully open
// The part of a triangle (corners as lists of numbers, x first) between two planes of one axis.
function clip(corners, axis, limit, sign) {
  const out = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length],
      da = sign * (a[axis] - limit),
      db = sign * (b[axis] - limit);
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) out.push(a.map((v, k) => v + ((b[k] - v) * da) / (da - db)));
  });
  return out;
}
/** `side`: -1 left, 1 right. Returns { open(0..1), remove() }. */
export function createDoor(model, hinge, side, { width }) {
  const { geometry, material } = model.body,
    names = Object.keys(geometry.attributes),
    sizes = names.map((n) => geometry.attributes[n].itemSize),
    first = names.indexOf('position'),
    order = [first, ...names.keys()].filter((k, i, all) => all.indexOf(k) === i),
    index = geometry.index?.array,
    count = index ? index.length : geometry.attributes.position.count,
    inner = width * 0.27,
    lists = order.map(() => []);
  const corner = (i) => order.flatMap((k) => Array.from({ length: sizes[k] }, (_, c) => geometry.attributes[names[k]].array[i * sizes[k] + c]));
  for (let i = 0; i < count; i += 3) {
    let poly = [0, 1, 2].map((k) => corner(index ? index[i + k] : i + k));
    if (poly.every((p) => p[2] * side < inner)) continue;
    for (const [axis, limit, sign] of [[0, hinge, -1], [0, hinge - WIDE, 1], [1, LOW, 1], [2, side * inner, side]]) if (poly.length) poly = clip(poly, axis, limit, sign);
    for (let k = 2; k < poly.length; k++)
      for (const p of [poly[0], poly[k - 1], poly[k]]) {
        let at = 0;
        order.forEach((o, j) => {
          for (let c = 0; c < sizes[o]; c++) lists[j].push(p[at + c]);
          at += sizes[o];
        });
      }
  }
  const cut = new T.BufferGeometry();
  order.forEach((o, j) => cut.setAttribute(names[o], new T.BufferAttribute(new Float32Array(lists[j]), sizes[o], false)));
  // A normalised list of bytes was read as its bare numbers.
  for (const name of names) {
    const a = geometry.attributes[name];
    if (!a.normalized) continue;
    const most = a.array instanceof Int8Array ? 127 : a.array instanceof Uint8Array ? 255 : a.array instanceof Int16Array ? 32767 : 65535,
      list = cut.attributes[name].array;
    for (let i = 0; i < list.length; i++) list[i] /= most;
  }
  const z = side * (width / 2 - 0.04),
    pivot = new T.Group(),
    dark = new T.MeshBasicMaterial({ color: 0x101316, side: T.DoubleSide }),
    hole = new T.Mesh(cut, dark),
    panel = new T.Mesh(cut, material),
    lining = new T.Mesh(cut, dark);
  hole.position.z = side * 0.012;
  panel.position.set(-hinge, 0, -z + side * 0.02);
  lining.position.set(-hinge, 0, -z - side * 0.02);
  pivot.position.set(hinge, 0, z);
  pivot.add(panel, lining);
  const parts = [hole, pivot];
  for (const p of parts) p.visible = false;
  model.body.parent.add(...parts);
  return {
    open(k) {
      for (const p of parts) p.visible = k > 0.01;
      pivot.rotation.y = side * ANGLE * k * (2 - k);
    },
    remove() {
      model.body.parent.remove(...parts);
      cut.dispose();
      dark.dispose();
    },
  };
}
