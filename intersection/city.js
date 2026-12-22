// Static streets are redrawn only on camera changes.
function paintCity(g, proj, solid, poly, W, D, C, S, K, H, V) {
  let seed = 992;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pt = (x, y, z = 0) => proj(x, y, z);
  function shape(coords, col) {
    // Clip long road strips before perspective division. Clamping each endpoint
    // independently bends the projected road away from its traffic.
    const dist = ([x, y]) => 610 - (y * C - x * S) * V;
    const clipped = [];
    for (let i = 0; i < coords.length; i++) {
      const a = coords[i],
        b = coords[(i + 1) % coords.length],
        u = dist(a),
        v = dist(b);
      if (u >= 0) clipped.push(a);
      if (u >= 0 !== v >= 0)
        clipped.push(
          a.map((value, k) => value + ((b[k] - value) * u) / (u - v)),
        );
    }
    if (clipped.length >= 3)
      poly(
        g,
        clipped.map((p) => pt(...p)),
        col,
      );
  }
  function rect(x, y, w, l, c) {
    shape(
      [
        [x, y],
        [x + w, y],
        [x + w, y + l],
        [x, y + l],
      ],
      c,
    );
  }
  function stroke(coords, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (let p of coords) g.lineTo(...pt(...p));
    g.stroke();
  }
  g.fillStyle = "#759542";
  g.fillRect(0, 0, W, D);
  const road = "#50535a",
    white = "#ebe9d9";
  let trees = [],
    buildings = [],
    poles = [];
  for (let a of [-1, 1])
    for (let b of [-1, 1]) {
      rect(a * 50, b * 50, a * 950, b * 950, "#bfc1b3");
      rect(a * 64, b * 64, a * 940, b * 940, "#81a245");
      for (let i = 0; i < 7; i++) {
        rect(a * (100 + 110 * i), b * 99, a * 87, b * 860, "#989e91");
        rect(a * 99, b * (100 + 110 * i), a * 860, b * 87, "#afb0a1");
        for (let j = 0; j < 7; j++) {
          let x = a * (145 + i * 110),
            y = b * (145 + j * 110);
          if (Math.abs(x) + Math.abs(y) < 520) {
            rect(x - 38, y - 38, 76, 76, "#628f3e");
            for (let n = 0; n < 9; n++)
              trees.push([
                x + rnd() * 65 - 32,
                y + rnd() * 65 - 32,
                9 + rnd() * 6,
              ]);
          } else buildings.push([x, y, 35 + Math.floor(rnd() * 6) * 12]);
        }
      }
      for (let i = 0; i < 22; i++) {
        let u = 116 + i * 33;
        trees.push(
          [a * u, b * 76, 10 + rnd() * 5],
          [a * 76, b * (u + 16), 10 + rnd() * 5],
        );
        if (i % 3 === 1) poles.push([a * u, b * 54], [a * 54, b * u]);
      }
    }
  rect(-50, -1050, 100, 2100, road);
  rect(-1050, -50, 2100, 100, road);
  for (let k = 0; k < 4; k++) {
    let turn = ([x, y]) =>
      [
        [x, y],
        [-y, x],
        [-x, -y],
        [y, -x],
      ][k];
    function area(arr, c) {
      shape(arr.map(turn), c);
    }
    function strip(x, y, w, l, c) {
      area(
        [
          [x, y],
          [x + w, y],
          [x + w, y + l],
          [x, y + l],
        ],
        c,
      );
    }
    for (let x = -47; x < 48; x += 5) strip(x, 55, 2.8, 14, white);
    strip(-48, 77, 44, 2.1, white);
    for (let s of [-1, 1]) {
      strip(48 * s, 70, 1 * s, 900, white);
      for (let j = 82; j < 920; j += 18) strip(31 * s, j, 0.7, 10, "#f3f2ed");
      for (let j = 85; j < 920; j += 18) strip(13 * s, j, 0.65, 9, "#dddcd3");
      for (let y of [103, 180, 258, 365]) {
        let x = 39 * s,
          f = s > 0 ? 1 : -1;
        area(
          [
            [x - 1, y],
            [x - 1, y + 9 * f],
            [x - 3, y + 9 * f],
            [x, y + 16 * f],
            [x + 3, y + 9 * f],
            [x + 1, y + 9 * f],
            [x + 1, y],
          ],
          "#fcfaf1",
        );
      }
    }
    strip(-1.4, 71, 0.75, 840, "#ffd16a");
    strip(0.65, 71, 0.75, 840, "#ffd16a");
    area(
      [
        [-5, 900],
        [-5, 109],
        [-3, 104],
        [0, 102],
        [3, 104],
        [5, 109],
        [5, 900],
      ],
      white,
    );
    area(
      [
        [-4, 900],
        [-4, 109],
        [0, 103],
        [4, 109],
        [4, 900],
      ],
      "#578030",
    );
    for (let y = 133; y < 610; y += 54) trees.push([...turn([0, y]), 5.2]);
    for (let i = -48; i < 48; i += 9) strip(i, 48, 4, 0.75, "#e1e5df");
    area(
      [
        [50, 50],
        [75, 50],
        [65, 52],
        [57, 57],
        [52, 65],
        [50, 75],
      ],
      road,
    );
    area(
      [
        [54, 62],
        [62, 54],
        [69, 54],
        [63, 63],
        [54, 69],
      ],
      "#82a642",
    );
  }
  for (let [x, y, h] of buildings)
    shape(
      [
        [x - 38, y - 38],
        [x + 38, y - 38],
        [x + 38 + h * 0.85, y + 38 + h * 0.45],
        [x - 38 + h * 0.85, y + 38 + h * 0.45],
      ],
      "#0c25464a",
    );
  for (let [x, y, r] of trees) {
    let [u, v] = pt(x + r, y + r * 0.65),
      f =
        Math.abs(pt(x + 1, y)[0] - pt(x, y)[0]) +
        Math.abs(pt(x, y + 1)[0] - pt(x, y)[0]);
    g.fillStyle = "#0a192b58";
    g.beginPath();
    g.ellipse(u, v, f * r * 1.1, f * r * 0.57, 0.25, 0, 7);
    g.fill();
  }
  const terrain = g,
    sprites = [];
  const items = [
    ...buildings.map((p) => [...p, 0]),
    ...trees.map((p) => [...p, 1]),
    ...poles.map((p) => [...p, 2]),
  ];
  items.sort((a, b) => (a[1] - b[1]) * C - (a[0] - b[0]) * S);
  for (let [x, y, r, type] of items) {
    seed = Math.round(x * 331 + y * 163 + r * 41 + type * 13) >>> 0 || 1;
    if ((y * C - x * S) * V > 540) continue;
    const radius = type === 0 ? 40 : type === 1 ? r * 1.65 : 14;
    const height = type === 0 ? r + 11 : type === 1 ? r * 3.6 : 36;
    const bounds = [];
    for (const i of [-radius, radius])
      for (const j of [-radius, radius])
        for (const z of [0, height]) bounds.push(pt(x + i, y + j, z));
    const xs = bounds.map((p) => p[0]),
      ys = bounds.map((p) => p[1]);
    const left = Math.max(0, Math.floor(Math.min(...xs)) - 4),
      top = Math.max(0, Math.floor(Math.min(...ys)) - 4);
    const right = Math.min(W, Math.ceil(Math.max(...xs)) + 4),
      bottom = Math.min(D, Math.ceil(Math.max(...ys)) + 4);
    if (right <= left || bottom <= top) continue;
    const layer = document.createElement("canvas");
    layer.width = right - left;
    layer.height = bottom - top;
    g = layer.getContext("2d");
    g.translate(-left, -top);
    sprites.push({ x, y, layer, left, top });
    if (type === 0) {
      const c = ["#c7c7bd", "#cbd9dd", "#b0bbbe", "#dcd5c2"][
        Math.floor(rnd() * 4)
      ];
      solid(g, x, y, r / 2, 73, 73, r, c);
      for (let z = 7; z < r - 4; z += 10)
        solid(g, x, y, z, 74, 74, 5, "#4f7182");
      solid(g, x, y, r, 76, 76, 3, "#e6e5d7");
      solid(g, x, y, r + 2, 69, 69, 1, "#a1adb2");
      solid(g, x + 13, y - 7, r + 5, 25, 22, 6, "#e3dfd3");
    } else if (type === 2) {
      const dx = Math.abs(x) === 54 ? -Math.sign(x) * 9 : 0,
        dy = dx ? 0 : -Math.sign(y) * 9;
      stroke(
        [
          [x, y, 0],
          [x, y, 28],
          [x + dx, y + dy, 31],
        ],
        "#36434c",
        1.5 * K,
      );
      solid(g, x + dx, y + dy, 31, 3, 3, 1, "#f3f4ea");
    } else {
      let [cx, cy] = pt(x, y, r * 1.9),
        R = Math.max(
          1,
          Math.hypot(
            ...pt(x + r * C, y + r * S, r * 1.9).map((n, i) => n - [cx, cy][i]),
          ),
        );
      stroke(
        [
          [x, y],
          [x, y, r * 2],
        ],
        "#504634",
        R * 0.18,
      );
      let hue = 80 + Math.floor(rnd() * 42);
      for (let j = 0; j < 85; j++) {
        let theta = rnd() * 6.28,
          l = Math.sqrt(rnd()),
          dx = Math.cos(theta) * l,
          dy = Math.sin(theta) * l;
        let light = 22 + 9 * rnd() - dx * 9 - dy * 11 + (j > 38 ? 5 : 0);
        g.fillStyle = "hsl(" + hue + " 48% " + light + "%)";
        g.beginPath();
        g.arc(
          cx + dx * R * 0.88,
          cy + dy * R * 0.92,
          R * (j < 38 ? 0.35 : 0.08 + rnd() * 0.15),
          0,
          7,
        );
        g.fill();
      }
    }
  }
  g = terrain;
  let data = g.getImageData(0, 0, W, D),
    p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    let n = (rnd() - 0.5) * 12;
    p[i] += n;
    p[i + 1] += n;
    p[i + 2] += n;
  }
  g.putImageData(data, 0, 0);
  return sprites;
}
