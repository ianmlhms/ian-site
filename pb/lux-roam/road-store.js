// The road network of the whole country: about 270,000 pieces and as many
// nodes. As plain objects they took more than 300 MB, enough for a tablet to
// close the page. Their numbers live in typed arrays, the objects only point
// there. Rare properties (rise, cross, landmark ...) are set on the object.
function column(prototype, name, array, get = (v) => v, set = (v) => v) {
  Object.defineProperty(prototype, name, {
    get() {
      return get(array[this.i]);
    },
    set(value) {
      array[this.i] = set(value);
    },
  });
}

export function roadStore(nodeCount, edgeCount, names) {
  const nodes = [],
    edges = []; // by number, null where the map has a road without length
  // Filled in order: with gaps WebKit turns it into a hash table, ten times as large.
  for (let i = 0; i < edgeCount; i++) edges.push(null);
  const X = new Float64Array(nodeCount),
    Y = new Float64Array(nodeCount),
    Z = new Float64Array(nodeCount),
    W = new Float64Array(nodeCount),
    light = new Uint8Array(nodeCount),
    degree = new Uint8Array(nodeCount),
    tubes = new Uint8Array(nodeCount),
    give = new Uint8Array(nodeCount),
    first = new Uint32Array(nodeCount), // number of the road + 1
    second = new Uint32Array(nodeCount),
    join = new Float64Array(nodeCount),
    outStart = new Uint32Array(nodeCount + 1);
  let outList;
  class Node {
    constructor(i, x, y, z) {
      this.i = i;
      X[i] = x;
      Y[i] = y;
      Z[i] = z;
    }
    get x() {
      return X[this.i];
    }
    get y() {
      return Y[this.i];
    }
    set y(v) {
      Y[this.i] = v;
    }
    get z() {
      return Z[this.i];
    }
    // The roads a car may take from here.
    get out() {
      const found = [];
      for (let k = outStart[this.i]; k < outStart[this.i + 1]; k++) found.push(edges[outList[k]]);
      return found;
    }
  }
  Node.prototype.cross = null;
  const road = (k) => (k ? edges[k - 1] : null),
    number = (e) => e.id + 1;
  column(Node.prototype, 'w', W);
  column(Node.prototype, 'light', light);
  column(Node.prototype, 'degree', degree);
  column(Node.prototype, 'tubes', tubes);
  column(Node.prototype, 'give', give, Boolean);
  column(Node.prototype, 'first', first, road, number);
  column(Node.prototype, 'second', second, road, number);
  column(Node.prototype, 'join', join, (v) => v || undefined);

  const A = new Uint32Array(edgeCount),
    B = new Uint32Array(edgeCount),
    length = new Float64Array(edgeCount),
    heading = new Float64Array(edgeCount),
    width = new Float64Array(edgeCount),
    along = new Float64Array(edgeCount),
    limit = new Uint8Array(edgeCount),
    bits = new Uint8Array(edgeCount),
    flags = new Uint8Array(edgeCount),
    layer = new Int8Array(edgeCount),
    name = new Uint16Array(edgeCount),
    lanes = new Uint8Array(edgeCount);
  class Edge {
    constructor(id, v) {
      this.id = id;
      A[id] = v.a.i;
      B[id] = v.b.i;
      length[id] = v.len;
      heading[id] = v.h;
      width[id] = v.w;
      along[id] = v.along;
      limit[id] = v.limit;
      bits[id] = v.bits;
      flags[id] = v.flags;
      layer[id] = v.layer;
      name[id] = v.name;
      lanes[id] = v.lanes;
    }
    get a() {
      return nodes[A[this.id]];
    }
    get b() {
      return nodes[B[this.id]];
    }
    get len() {
      return length[this.id];
    }
    get h() {
      return heading[this.id];
    }
    get w() {
      return width[this.id];
    }
    get along() {
      return along[this.id];
    }
    get limit() {
      return limit[this.id];
    }
    get kind() {
      return bits[this.id] & 15;
    }
    get one() {
      return bits[this.id] & 16;
    }
    get bridge() {
      return bits[this.id] & 32;
    }
    get tube() {
      return bits[this.id] & 64;
    }
    get flags() {
      return flags[this.id];
    }
    get round() {
      return (flags[this.id] & 4) > 0;
    }
    get layer() {
      return layer[this.id];
    }
    get name() {
      return names[name[this.id]];
    }
    get lanes() {
      return lanes[this.id];
    }
    // The road of the map, unless this is a piece of a long one.
    get mapped() {
      return this.source ?? this.id;
    }
  }
  Edge.prototype.from = 0;
  return {
    nodes,
    node(x, y, z) {
      const n = new Node(nodes.length, x, y, z);
      nodes.push(n);
      return n;
    },
    edge(id, values) {
      return (edges[id] = new Edge(id, values));
    },
    road: (id) => edges[id],
    // Once all roads are there: which ones leave a node, in their order.
    link(all) {
      for (const e of all) {
        outStart[e.a.i + 1]++;
        if (!e.one) outStart[e.b.i + 1]++;
      }
      for (let i = 0; i < nodeCount; i++) outStart[i + 1] += outStart[i];
      outList = new Uint32Array(outStart[nodeCount]);
      const next = outStart.slice();
      for (const e of all) {
        outList[next[e.a.i]++] = e.id;
        if (!e.one) outList[next[e.b.i]++] = e.id;
      }
    },
  };
}

const RECENT = 600; // cells
// The key of a cell is column * 4096 + row. The country has under 2048 rows.
const slot = (k) => (k >> 12) * 2048 + (k & 2047);
// Which roads are near a 50 m cell. One flat list of road numbers instead of
// half a million small arrays. Cells in use are kept as arrays.
export function roadGrid(edges, visit) {
  let last = 0,
    i;
  // Three functions for all roads, not three for each of them.
  const reach = (k) => (last = Math.max(last, slot(k)));
  for (const e of edges) visit(e, reach);
  const start = new Uint32Array(last + 2);
  const count = (k) => start[slot(k)]++;
  for (const e of edges) visit(e, count);
  for (let s = 0; s <= last; s++) start[s + 1] += start[s];
  const list = new Uint32Array(start[last + 1]);
  // Each start stands at the end of its cell. From the last road back to the first it moves to the front.
  const place = (k) => (list[--start[slot(k)]] = i);
  for (i = edges.length - 1; i >= 0; i--) visit(edges[i], place);
  const recent = new Map();
  return {
    // Every road of a cell, without a list for it.
    each(k, fn) {
      const s = slot(k);
      if (k >= 0 && s <= last) for (let i = start[s]; i < start[s + 1]; i++) fn(edges[list[i]]);
    },
    get(k) {
      let found = recent.get(k);
      const s = slot(k);
      if (found || !(k >= 0 && s <= last) || start[s] === start[s + 1]) return found;
      if (recent.size >= RECENT) recent.clear();
      found = Array.from(list.subarray(start[s], start[s + 1]), (i) => edges[i]);
      recent.set(k, found);
      return found;
    },
  };
}
