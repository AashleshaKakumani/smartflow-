"use strict";

const $ = (id) => document.getElementById(id),
  roadNames = ["North", "East", "South", "West"];
let lastDecision=null;
let paused = false,
  blocked = -1,
  speed = 1,
  time = 0,
  seed = 27,
  spawn = 0,
  arrivals = 0;
let autoAt = 42,
  autoIndex = 0;
function model(id, strategy) {
  let leaving = [],
    ambulance = null,
    report = "",
    interrupted = null;
  // One emergency at a time. A free outer strip lets the ambulance pass queued cars.
  function dispatch(d) {
    ambulance = { d, emergency: true, pos: -135, turn: 0, started: t };
    report = "";
    if (stage === "Green") {
      interrupted = { light, left, greenTime };
      if (light !== d) {
        stage = "Amber";
        left = 3;
      }
    }
  }
  function occupied() {
    return cars.some((v) => v.pos >= 0 && !v.counted);
  }
  function priorityStep(dt) {
    let a = ambulance;
    if (stage !== "Green") {
      left = Math.max(0, left - dt);
      if (left < 1e-8) {
        if (stage === "Walk" || stage === "Amber") {
          stage = "All red";
          left = 1.5;
        } else if (!occupied()) {
          stage = "Green";
          light = a.d;
        }
      }
    }
    const go = stage === "Green" && light === a.d && !occupied();
    a.pos = Math.min(go ? Infinity : -19, a.pos + dt * 86);
    if (go) left = (180 - a.pos) / 86;
    if (a.pos >= 180) {
      report =
        names[a.d] +
        " ambulance cleared in " +
        (t - a.started).toFixed(1) +
        " s";
      leaving.push(a);
      ambulance = null;
      stage = "Amber";
      left = 3;
    }
  }
  const cv = $(id),
    ctx = cv.getContext("2d"),
    ground = document.createElement("canvas"),
    g = ground.getContext("2d");
  const dirs = [
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
    ],
    names = ["North", "East", "South", "West"],
    colors = ["#eef4fb", "#369bff", "#ffb533", "#b99bf5", "#ed6159", "#40c7a0"];
  let cars,
    queues,
    t,
    light,
    stage,
    left,
    release,
    peak,
    passed,
    wait,
    request,
    mode,
    historyLog,
    greenTime;
  function add(d, pos, random) {
    pos = Math.min(pos, (queues[d].at(-1)?.pos ?? 100) - 39);
    let r = random(),
      turn = r < 0.57 ? 0 : r < 0.8 ? 1 : -1;
    let v = {
      d,
      pos,
      turn,
      r: turn == 1 ? 58 : 102,
      color: colors[Math.floor(random() * 6)],
      wait: 0,
    };
    v.len = turn ? (v.r * Math.PI) / 2 : 160;
    cars.push(v);
    queues[d].push(v);
    peak = Math.max(peak, queues[d].length);
  }
  const served = new Set();
  function log(msg) {
    historyLog = [msg];
  }
  let stopped=0,congestion=0;
  function reset() {
    stopped=congestion=0;
    leaving = [];
    ambulance = interrupted = null;
    report = "";
    cars = [];
    queues = [[], [], [], []];
    served.clear();
    t = light = release = passed = wait = peak = 0;
    people = [];
    serial = crossed = 0;
    nextGroup = 0;
    lastWalk = -100;
    stepPeople(0);
    stepPeople(0);
    request = false;
    mode = strategy;
    historyLog = [];
  }
  // Re-rank open queues at each handover. Each busy approach gets a turn per round.
  function longest(d) {
    return Math.max(0, ...queues[d].map((v) => v.wait));
  }
  function eligible() {
    const order = [1, 2, 3, 4]
      .map((i) => (light + i) % 4)
      .filter((d) => d !== blocked);
    if (mode === "Fixed") return order;
    const busy = order.filter((d) => queues[d].length);
    let pool = busy.filter((d) => !served.has(d));
    if (!pool.length) pool = busy;
    return pool.sort(
      (a, b) => queues[b].length - queues[a].length || longest(b) - longest(a),
    );
  }
  function chooseGreen() {
    const d = eligible()[0];
    if (d === undefined) {
      stage = "All red";
      left = 0.2;
      return;
    }
    if (served.has(d)) served.clear();
    served.add(d);
    light = d;
    stage = "Green";
    const n = queues[d].length;
    let choice=(mode==="Adaptive"||mode==="Hybrid")?plan(queues[d],+$("volume").value):null;
    if(mode==="Hybrid"){
      const other=Math.max(0,...queues.map((q,i)=>i===d||i===blocked?0:q.length));
      choice={...choice,...decide(choice.duration,other,d)};
    }
    greenTime=left=choice?choice.duration:mode==="Fixed"?8:Math.min(12,5+Math.round(.75*Math.max(0,n-1)));
    if(choice)lastDecision={...choice,at:t,road:d};
    log(names[d] + " green · " + n + " cars · " + left + " s");
  }
  // Signal phases. Fixed green lasts 8 seconds. Adaptive green lasts 5 to 12 seconds including extensions.
  function next() {
    if (stage === "Green") {
      if (
        mode !== "Fixed" &&
        greenTime < 12 &&
        !queues.some((q, d) => d !== light && d !== blocked && q.length) &&
        queues[light].length >= 3 &&
        blocked !== light &&
        !request
      ) {
        left = Math.min(2, 12 - greenTime);
        greenTime += left;
        log("Extended " + names[light] + " green.");
        return;
      }
      stage = "Amber";
      left = 3;
    } else if (stage === "Amber" || stage === "Walk") {
      stage = "All red";
      left = 1.5;
    } else if (request && !occupied() && t - lastWalk >= 22) {
      beginWalk();
      stage = "Walk";
      left = 8;
      request = false;
      log("Pedestrians crossing.");
    } else if (interrupted) {
      const prev = interrupted;
      interrupted = null;
      if (
        prev.light !== blocked &&
        prev.left >= 1 &&
        (mode === "Fixed" || queues[prev.light].length)
      ) {
        light = prev.light;
        stage = "Green";
        left = prev.left;
        greenTime = prev.greenTime;
      } else {
        light = prev.light;
        chooseGreen();
      }
    } else {
      chooseGreen();
    }
  }
  // Move the simulation forward by dt seconds.
  function step(dt) {
    if (paused) return;
    t += dt;
    stepPeople(dt);
    leaving = leaving.filter((v) => (v.pos += 86 * dt) < 900);
    if (ambulance) priorityStep(dt);
    else {
      left -= dt;
      if (left <= 1e-8) next();
    }
    release = Math.max(0, release - dt);
    congestion+=dt*Math.max(...queues.map(q=>q.length));
    queues.forEach((q, d) => {
      peak = Math.max(peak, q.length);
      // Freeze all approach queues. Vehicles already in the junction finish crossing.
      if (ambulance || stage === "Walk") {
        for (const car of q) car.wait += dt; stopped+=dt*q.length;
        return;
      }
      let limit =
        stage === "Green" &&
        light === d &&
        blocked !== d &&
        !ambulance &&
        !release
          ? 0
          : -18;
      for (let v of q) {
        let old = v.pos;
        v.pos = Math.max(old, Math.min(limit, old + 80 * dt));
        if (v.pos === old){ v.wait += dt; stopped+=dt; }
        limit = v.pos - 39;
      }
      if (q.length && q[0].pos === 0) {
        q.shift();
        release = 0.85;
      }
    });
    for (let v of cars)
      if (v.pos >= 0) {
        v.pos += dt * 80;
        if (!v.counted && v.pos >= v.len + 17) {
          passed++;
          wait += v.wait;
          v.counted = true;
        }
      }
    cars = cars.filter((v) => v.pos < v.len + 540);
  }
  function signal(d) {
    return blocked === d || light !== d
      ? "#ff5d59"
      : stage === "Green"
        ? "#38f59b"
        : stage === "Amber"
          ? "#ffbf3a"
          : "#ff5d59";
  }
  const lenses = ["#ff5d59", "#ffbf3a", "#38f59b"];
  function indicator(d) {
    const color = signal(d);
    return (
      '<b class="lamps" aria-label="' +
      ["Red", "Amber", "Green"][lenses.indexOf(color)] +
      '">' +
      lenses
        .map(
          (c) =>
            '<i class="' +
            (color === c ? "lit" : "") +
            '" style="color:' +
            c +
            '"></i>',
        )
        .join("") +
      "</b>"
    );
  }
  // Camera-facing heads remain readable when the junction is rotated.
  function signalHead(x, y, d) {
    const [u, v] = proj(x, y, 20),
      ratio = W / cv.clientWidth;
    const scale = Math.min(1.32, Math.max(0.82, (K / ratio) * 0.48)) * ratio;
    ctx.save();
    ctx.translate(u, v + 2 * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#07101b";
    ctx.strokeStyle = "#71828c";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-10, -54, 20, 55, 5);
    ctx.fill();
    ctx.stroke();
    lenses.forEach((color, i) => {
      const cy = -43 + i * 16.5,
        lit = signal(d) === color;
      ctx.beginPath();
      ctx.arc(0, cy, 7.2, 0, Math.PI * 2);
      ctx.fillStyle = "#01050b";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, cy, 5.9, 0, Math.PI * 2);
      ctx.fillStyle = "#202a36";
      if (lit) {
        const fill = ctx.createRadialGradient(-1, cy - 1, 0, 0, cy, 6);
        fill.addColorStop(0, "#ffffff");
        fill.addColorStop(0.45, color);
        fill.addColorStop(1, ["#ff2016", "#ff9900", "#00dc6a"][i]);
        ctx.fillStyle = fill;
        ctx.shadowColor = color;
        ctx.shadowBlur = 14 * scale;
        ctx.fill();
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    });
    ctx.restore();
  }
  // Each person travels on one continuous route. r is distance along the road,
  // u is the lateral offset, measured from its centre line.
  let people = [],
    nextGroup = 0,
    serial = 0,
    crossed = 0,
    lastWalk = -100;
  function introduce(group) {
    for (let d = 0; d < 4; d++) {
      const count = (group + d) % 3 === 0 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const id = serial++,
          speed = 13.2 + ((d + group) % 4) * 0.65;
        const eta = group * 32 + 3.1 + ((d * 3 + group) % 5) * 1.1 + i * 1.8;
        const r = 66 + speed * (eta - t);
        people.push({
          id,
          d,
          speed,
          r,
          u: 60,
          phase: "approach",
          stride: id * 0.83,
          moving: true,
          scale: 0.92 + 0.03 * (id % 6),
          age: group < 2 ? 2 : 0,
        });
      }
    }
  }
  function beginWalk() {
    lastWalk = t;
    for (let d = 0; d < 4; d++) {
      const ready = people
        .filter((p) => p.d === d && p.phase === "wait" && p.held >= 1)
        .slice(0, 2);
      ready.forEach((p, i) => {
        p.phase = "cross";
        p.startR = p.r;
        p.delay = i * 0.65;
        p.elapsed = 0;
      });
    }
  }
  function stepPeople(dt) {
    if (t >= nextGroup * 32 - 62) introduce(nextGroup++);
    const stop = [66, 66, 66, 66];
    for (const p of people) {
      const oldR = p.r,
        oldU = p.u;
      p.age += dt;
      p.held = p.phase === "wait" ? (p.held || 0) + dt : 0;
      if (p.phase === "approach" || p.phase === "wait") {
        const target = stop[p.d];
        p.r = Math.max(target, p.r - dt * p.speed);
        stop[p.d] = p.r + 8;
        p.phase = p.r <= 74 && p.r <= target + 0.0001 ? "wait" : "approach";
      } else if (p.phase === "cross") {
        p.elapsed += dt;
        const a = Math.min(
          1,
          Math.max(0, (p.elapsed - p.delay) / (7.12 - p.delay * 0.2)),
        );
        p.r = p.startR + (63 - p.startR) * Math.min(1, a * 6);
        p.u = 60 - 115 * a;
        if (a === 1) {
          p.phase = "exit";
          crossed++;
        }
      } else p.r += dt * p.speed;
      const distance = Math.hypot(p.r - oldR, p.u - oldU);
      p.moving = distance > 0.0001;
      p.stride += distance * 0.68;
      if (p.moving) {
        p.dr = (p.r - oldR) / distance;
        p.du = (p.u - oldU) / distance;
      } else {
        p.dr = 0;
        p.du = -1;
      }
    }
    people = people.filter((p) => p.phase !== "exit" || p.r < 970);
    request = people.some((p) => p.phase === "wait" && p.held >= 1);
  }
  function walker(p, x, y, dx, dy) {
    // Project articulated joints to preserve the walking direction when orbiting.
    const forwardX = -dx * p.dr + dy * p.du,
      forwardY = -dy * p.dr - dx * p.du;
    const scale = p.scale,
      s = p.moving ? Math.sin(p.stride) : 0;
    const bob = p.moving ? 0.28 * Math.abs(s) : 0.07 * Math.sin(t * 2 + p.id);
    const point = (f, l, h) =>
      proj(
        x + scale * (forwardX * f - forwardY * l),
        y + scale * (forwardY * f + forwardX * l),
        scale * h,
      );
    const unit = (K * scale * 720) / Math.max(105, 720 - (C * y - S * x) * V);
    const skin = ["#c98a60", "#edb989", "#a96b48", "#875136"][p.id % 4];
    const shirt = [
      "#ffc13d",
      "#399de2",
      "#ed6754",
      "#faf5e9",
      "#49c3b2",
      "#9d81db",
      "#e67fa1",
    ][p.id % 7];
    const pants = ["#263445", "#283f62", "#4b4641"][p.id % 3];
    ctx.save();
    ctx.globalAlpha = Math.min(
      1,
      Math.max(0, (970 - p.r) / 70),
      p.age / 1.3 + 0.03,
    );
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const limb = (color, width, ...points) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width * unit;
      for (const [a, b] of points) ctx.lineTo(a, b);
      ctx.stroke();
    };
    const dot = (color, r, c) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(...c, r * unit, 0, 7);
      ctx.fill();
    };
    const shadow = point(0, 0, 0);
    ctx.beginPath();
    ctx.fillStyle = "#0b122852";
    ctx.ellipse(
      shadow[0] + 2 * unit,
      shadow[1] + unit,
      4 * unit,
      1.6 * unit,
      0.35,
      0,
      7,
    );
    ctx.fill();
    const sideOrder = forwardX * C + forwardY * S > 0 ? [-1, 1] : [1, -1];
    for (const k of sideOrder) {
      const lift = p.moving ? Math.max(0, k * Math.cos(p.stride)) : 0;
      const foot = point(2.2 * s * k, 0.86 * k, 0.5 + lift);
      limb(
        pants,
        1.5,
        point(0, 0.8 * k, 6 + bob),
        point(s * k + lift, 0.84 * k, 3.4 + lift),
        foot,
      );
      limb("#19202c", 1.1, foot, point(2.2 * s * k + 1, 0.86 * k, 0.5 + lift));
    }
    function arm(k) {
      const elbow = point(-1.15 * k * s - 0.28, 1.99 * k, 7.75 + bob);
      limb(
        skin,
        1.03,
        elbow,
        point(-1.7 * k * s + 0.45, 2 * k, 6 + bob + 0.4 * Math.abs(s)),
      );
      limb(shirt, 1.37, point(0, 1.42 * k, 9.9 + bob), elbow);
    }
    arm(sideOrder[0]);
    limb(shirt, 3.45, point(0, 0, 7 + bob), point(0.2, 0, 9.5 + bob));
    limb("#00000029", 1, point(-1, 0, 6.4 + bob), point(-1.2, 0, 9.2 + bob));
    if (p.id % 3 === 0)
      limb(
        "#394057",
        2.45,
        point(-1.55, 0, 7.3 + bob),
        point(-1.55, 0, 9.3 + bob),
      );
    arm(sideOrder[1]);
    dot(skin, 1.52, point(0.38, 0, 12 + bob));
    dot(
      p.id % 5 === 1 ? "#573324" : "#252026",
      1.41,
      point(-0.05, 0, 12.69 + bob),
    );
    ctx.restore();
  }
  function hud() {
    $(id + "p").textContent =
      (["Walk", "All red"].includes(stage)
        ? stage
        : names[light] + " / " + (blocked === light ? "Closed" : stage)) +
      " · " +
      Math.ceil(left) +
      "s";
    cv.parentElement.classList.toggle("active", !!ambulance);
    cv.parentElement.classList.toggle("crossing", stage === "Walk");
    if (stage === "Walk")
      $(id + "p").textContent = "Walk · " + Math.ceil(left) + " s";
    if (ambulance && stage === "Green")
      $(id + "p").textContent = names[light] + " / Priority green";
    let stats = [
      ["Passed", passed],
      ["Mean wait", passed ? (wait / passed).toFixed(1) + "s" : "—"],
      ["Cars/min", t ? ((60 * passed) / t).toFixed(1) : "—"],
      ["Peak queue", peak],
    ];
    let pick = eligible()[0];
    $(id + "m").innerHTML =
      "<nav>" +
      queues
        .map(
          (q, d) =>
            "<span>" +
            indicator(d) +
            names[d] +
            "<strong>" +
            q.length +
            "</strong></span>",
        )
        .join("") +
      "</nav><section>" +
      stats
        .map(
          ([k, v]) =>
            "<div><small>" + k + "</small><strong>" + v + "</strong></div>",
        )
        .join("") +
      "</section><p>" +
      (request ? "Crossing requested · " : "") +
      (pick === undefined
        ? "Waiting for traffic"
        : "Next " +
          (mode === "Fixed" ? "in rotation" : "priority") +
          " · " +
          names[pick] +
          " (" +
          queues[pick].length +
          ")") +
      "</p>";
    let line = $(id + "m").querySelector("p");
    if (stage === "Walk") line.textContent = "Walk · All vehicle signals red";
    else if (request && !ambulance)
      line.textContent =
        people.filter((p) => p.phase === "wait").length +
        " waiting at the crossing · Automatic";
    else if (ambulance)
      line.textContent =
        names[ambulance.d] +
        " ambulance · " +
        (stage === "Walk"
          ? "Finishing crossing"
          : stage !== "Green" || occupied()
            ? "Clearing junction"
            : "Priority green · other traffic held");
    else if (report)
      line.textContent =
        report +
        " · " +
        (interrupted
          ? "Resuming traffic"
          : request
            ? "Crossing pending"
            : "Normal control");
  }
  let C,
    S,
    H,
    V,
    K,
    W,
    D,
    dirty = true;
  // Project world coordinates onto the canvas using the camera angles.
  function proj(x, y, z) {
    const depth = (C * y - S * x) * V + z * H;
    const perspective = 720 / Math.max(105, 720 - depth);
    return [
      W * 0.5 + K * (C * x + S * y) * perspective,
      D * 0.448 + K * ((C * y - S * x) * H - z * V) * perspective,
    ];
  }
  function poly(c, points, color) {
    c.fillStyle = color;
    c.beginPath();
    for (let [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fill();
  }
  function solid(c, x, y, z, w, l, h, color, a = 1, b = 0) {
    const u = (w * a) / 2,
      v = (w * b) / 2,
      m = (-l * b) / 2,
      n = (l * a) / 2;
    let top = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => proj(x + i * u + j * m, y + i * v + j * n, z + h / 2));
    const base = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => proj(x + i * u + j * m, y + i * v + j * n, z - h / 2));
    if (h > 1) {
      for (let i = 0; i < 4; i++) {
        let p = top[i],
          q = top[(i + 1) % 4];
        if (p[0] <= q[0]) continue;
        let side = [p, q, base[(i + 1) % 4], base[i]];
        poly(c, side, color);
        poly(c, side, i % 2 ? "#08182c55" : "#0b21363a");
      }
    }
    poly(c, top, color);
  }
  function shade(c, x, y, w, l) {
    c.fillStyle = "#0d21353d";
    c.beginPath();
    c.ellipse(...proj(x, y, 0), w * K, l * K * H, 0, 0, Math.PI * 2);
    c.fill();
  }
  let scenery = [];
  // Ground distance from the camera determines painter order at any yaw.
  function distance(x, y) {
    return (x + 720 * V * S) ** 2 + (y - 720 * V * C) ** 2;
  }
  function background() {
    let r = Math.min(devicePixelRatio || 1, 1.6);
    W = ground.width = cv.width = Math.max(1, Math.round(cv.clientWidth * r));
    D =
      ground.height =
      cv.height =
        Math.max(1, Math.round(cv.clientHeight * r));
    C = Math.cos(yaw);
    S = Math.sin(yaw);
    H = Math.sin(pitch);
    V = Math.cos(pitch);
    K = Math.min(W / 475, D / 338) * zoom;
    scenery = paintCity(g, proj, solid, poly, W, D, C, S, K, H, V)
      .map((o) => ({
        distance: distance(o.x, o.y),
        paint: () => ctx.drawImage(o.layer, o.left, o.top),
      }))
      .sort((a, b) => b.distance - a.distance);
    dirty = false;
  }
  // Draw each car on a straight route or a quarter-circle turn.
  function pose(v) {
    let [dx, dy] = dirs[v.d],
      offset = v.emergency ? 39 : 22,
      x = -dx * 80 + dy * offset,
      y = -dy * 80 - dx * offset;
    if (v.pos <= 0 || !v.turn) {
      x += dx * v.pos;
      y += dy * v.pos;
    } else {
      let a = Math.min(Math.PI / 2, v.pos / v.r),
        f = Math.sin(a),
        h = Math.cos(a),
        ox = dy * v.turn,
        oy = -dx * v.turn,
        L = v.r * (1 - h) + Math.max(0, v.pos - v.len);
      x += dx * v.r * f + ox * L;
      y += dy * v.r * f + oy * L;
      dx = dx * h + ox * f;
      dy = dy * h + oy * f;
    }
    return { x, y, dx, dy };
  }
  function vehicle(v, { x, y, dx, dy }) {
    const part = (u, w, z, l, b, h, color) =>
      solid(
        ctx,
        x + dx * u + dy * w,
        y + dy * u - dx * w,
        z,
        l,
        b,
        h,
        color,
        dx,
        dy,
      );
    const localSize = 720 / Math.max(105, 720 - (C * y - S * x) * V);
    shade(ctx, x + 2, y + 2, 15 * localSize, 10 * localSize);
    for (let i of [-1, 1])
      for (let j of [-1, 1]) part(8 * i, 6 * j, 3, 5, 3, 5, "#12202b");
    if (v.emergency) {
      part(0, 0, 6, 32, 15, 9, "#ffffff");
      part(0, 0, 9, 32, 15.5, 3, "#ef484d");
      part(10, 0, 12, 9, 14, 5, "#325679");
      part(-4, 0, 14, 21, 15, 9, "#fffefa");
      part(-4, 0, 19, 11, 3, 1, "#e82944");
      part(-4, 0, 19, 3, 11, 1, "#e82944");
      for (let k of [-1, 1])
        part(6, 4 * k, 19, 4, 7, 3, k < 0 ? "#ff4047" : "#3294ff");
      const [u, w] = proj(x, y, 21);
      ctx.save();
      ctx.strokeStyle = "#ff695d";
      ctx.lineWidth = 2 * K;
      ctx.beginPath();
      ctx.arc(u, w, 21 * K, 0, Math.PI * 2);
      ctx.stroke();
      const size = W / cv.clientWidth;
      ctx.translate(u, w);
      ctx.scale(size, size);
      if (w < 50 * size) ctx.translate(0, 76);
      ctx.fillStyle = "#922c38";
      ctx.fillRect(-43, -48, 86, 20);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "white";
      ctx.font = "bold 11px Arial";
      ctx.fillText("AMBULANCE", 0, -38);
      ctx.restore();
      return;
    }
    part(0, 0, 5, 27, 14, 6, v.color);
    part(-1, 0, 9, 19, 12.8, 4, "#1b2e43");
    part(0, 0, 9, 1.5, 13, 4, v.color);
    part(-1, 0, 11.5, 11, 12, 1.5, v.color);
    for (let i of [-1, 1]) {
      part(12.5, i * 4, 8, 2, 3, 1, "#fffac8");
      part(-12.5, i * 4, 8, 2, 3, 1, "#ff3726");
    }
  }
  function draw() {
    if (!cv.clientWidth) return;
    if (dirty) background();
    ctx.drawImage(ground, 0, 0);
    const moving = [];
    const queueVehicle = (v) => {
      if (v.pos < -950) return; // retain excess arrivals in the queue beyond the visible map
      const p = pose(v);
      const [u, w] = proj(p.x, p.y, 0);
      const pad = 60 * K;
      if (u < -pad || w < -pad || u > W + pad || w > D + pad) return;
      moving.push({ distance: distance(p.x, p.y), paint: () => vehicle(v, p) });
    };
    for (const p of people) {
      const [dx, dy] = dirs[p.d];
      const x = -dx * p.r + dy * p.u,
        y = -dy * p.r - dx * p.u;
      const [a, b] = proj(x, y, 0);
      if (a > -50 && a < W + 50 && b > -50 && b < D + 110)
        moving.push({
          distance: distance(x, y),
          paint: () => walker(p, x, y, dx, dy),
        });
    }
    cars.forEach(queueVehicle);
    leaving.forEach(queueVehicle);
    if (ambulance) queueVehicle(ambulance);
    dirs.forEach(([dx, dy], d) => {
      let x = -dx * 79 + dy * 54,
        y = -dy * 79 - dx * 54;
      moving.push({
        distance: distance(x, y),
        paint: () => {
          solid(ctx, x, y, 12, 1.8, 1.8, 24, "#2a353d");
          signalHead(x, y, d);
        },
      });
      if (blocked === d)
        for (let j = 4; j <= 40; j += 6)
          solid(
            ctx,
            -dx * 79 + dy * j,
            -dy * 79 - dx * j,
            5,
            6,
            6,
            10,
            j % 12 === 4 ? "#ff8021" : "white",
          );
      // Small pedestrian signals are mounted beside the vehicle poles.
      const sx = -dx * 70 + dy * 54,
        sy = -dy * 70 - dx * 54;
      moving.push({
        distance: distance(sx, sy),
        paint: () => {
          solid(ctx, sx, sy, 7, 1.2, 1.2, 14, "#364657");
          const [a, b] = proj(sx, sy, 14),
            r = W / cv.clientWidth;
          ctx.save();
          ctx.translate(a, b);
          ctx.scale(r, r);
          ctx.fillStyle = "#0a1621";
          ctx.beginPath();
          ctx.roundRect(-6, -11, 12, 14, 2);
          ctx.fill();
          ctx.fillStyle = stage === "Walk" ? "#48ffa4" : "#ff7166";
          ctx.textAlign = "center";
          ctx.font = "bold 10px Arial";
          ctx.fillText(stage === "Walk" ? Math.ceil(left) : "×", 0, 0);
          ctx.restore();
        },
      });
    });
    // Merge the static and moving layers back to front. Direction labels stay on top.
    moving.sort((a, b) => b.distance - a.distance);
    let cursor = 0;
    for (const item of moving) {
      while (
        cursor < scenery.length &&
        scenery[cursor].distance > item.distance
      )
        scenery[cursor++].paint();
      item.paint();
    }
    while (cursor < scenery.length) scenery[cursor++].paint();
    dirs.forEach(([dx, dy], d) => {
      let [px, py] = proj(-dx * 148 + dy * 62, -dy * 148 - dx * 62, 1);
      ctx.fillStyle = "#102138";
      ctx.beginPath();
      let r = (13 * W) / cv.clientWidth;
      ctx.arc(px, py, r, 0, 7);
      ctx.fill();
      ctx.fillStyle = "white";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold " + r + "px Arial";
      ctx.fillText(names[d][0], px, py);
    });
  }
  return {
    pose,
    dispatch,
    reset,
    signal,
    chooseGreen,
    step,
    draw,
    hud,
    add,
    refresh() {
      dirty = true;
    },

    cost(){return [stopped,congestion]},
    get state() {
      return {
        queues,
        passed,
        light,
        stage,
        left,
        t,
        peak,
        wait,
        cars,
        ambulance,
        report,
        request,
        people,
        crossed,
      };
    },
  };
}
let yaw = 0.56,
  pitch = 0.54,
  zoom = 1;
const models = [model("a", "Hybrid"), model("f", "Fixed")];
function both(fn) {
  models.forEach(fn);
}
function rand() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
// Sample once per arrival so both controllers see the same vehicle and turn.
function arrive(d, pos = -345) {
  const traits = [rand(), rand()];
  both((m) => {
    let i = 0;
    m.add(d, pos, () => traits[i++]);
  });
  arrivals++;
}
function busy() {
  return models.some((m) => m.state.ambulance);
}
function tick(dt) {
  if (paused) return;
  time += dt;
  if (time + 1e-8 >= autoAt && !busy()) {
    let d = autoIndex++ % 4;
    if (d === blocked) d = autoIndex++ % 4;
    both((m) => m.dispatch(d));
    autoAt += 42;
    update();
  }
  spawn += dt;
  if (spawn >= 2.5 / +$("volume").value) {
    spawn = 0;
    for (let d = 0; d < 4; d++) if (rand() < 0.55) arrive(d);
  }
  both((m) => m.step(dt));
}
function update() {
  both((m) => m.hud());
  charts();
  const a = models.find((m) => m.state.ambulance)?.state.ambulance;
  const current = models[0].state;
  const waitCount = current.people.filter((p) => p.phase === "wait").length;
  const walking = current.stage === "Walk";
  $("ped").classList.toggle("walk", walking);
  $("ped").classList.toggle("queued", !walking && waitCount > 0);
  $("pedLabel").textContent = walking
    ? "Walk · " + Math.ceil(current.left) + " s"
    : waitCount
      ? waitCount + " waiting"
      : "Pedestrians · Auto";
  $("ped").title =
    "Adaptive junction · " + current.crossed + " pedestrians crossed";
  $("block").disabled = !!a;
  $("dispatchInfo").textContent = a
    ? roadNames[a.d] +
      " approach · " +
      (paused ? "Resume to continue" : "Emergency priority active")
    : "Next ambulance in " +
      Math.max(0, Math.ceil(autoAt - time - 1e-8)) +
      " s";
  $("clock").textContent =
    Math.floor(time) + " s  ·  " + arrivals + " arrivals per junction";
  $("rate").textContent = (+$("volume").value).toFixed(1) + "×";
  $("pause").textContent = paused ? "Resume" : "Pause";
  $("block").textContent =
    blocked < 0 ? "Block lane" : "Open " + roadNames[blocked];
  $("speed").textContent = speed + "× speed";
  let diff = models[0].state.passed - models[1].state.passed;
  $("note").textContent =
    (diff
      ? (diff > 0 ? "Adaptive" : "Fixed") +
        " has cleared " +
        Math.abs(diff) +
        " more vehicles."
      : "Both junctions have cleared the same number of vehicles.") +
    (blocked < 0 ? "" : " " + roadNames[blocked] + " is blocked.");
}
function reset() {
  previous=null;feedback=[];lastDecision=null;
  time = spawn = arrivals = 0;
  historyData = [];
  seed = 27;
  autoAt = 42;
  autoIndex = 0;
  blocked = -1;
  paused = false;
  both((m) => m.reset());
  [4, 5, 3, 4].forEach((n, d) => {
    for (let j = 0; j < n; j++) arrive(d, -18 - j * 39);
  });
  both((m) => m.chooseGreen());
  update();
}
$("reset").onclick = reset;
$("pause").onclick = () => {
  paused = !paused;
  update();
};
$("speed").onclick = () => {
  speed = speed === 4 ? 1 : speed * 2;
  update();
};
$("volume").oninput = update;
$("block").onclick = () => {
  blocked = blocked < 0 ? $("road").selectedIndex : -1;
  update();
};
$("surge").onclick = () => {
  for (let j = 0; j < 5; j++) arrive($("road").selectedIndex, -190);
  update();
};
function refresh() {
  both((m) => m.refresh());
}
$("home").onclick = () => {
  yaw = 0.56;
  pitch = 0.54;
  zoom = 1;
  refresh();
};
window.onresize = refresh;
window.onkeydown = (e) => {
  if (!e.repeat && e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    $("pause").click();
  }
};
for (let cv of document.querySelectorAll("canvas")) {
  cv.onpointerdown = (e) => cv.setPointerCapture(e.pointerId);
  cv.onpointermove = (e) => {
    if (cv.hasPointerCapture(e.pointerId)) {
      yaw += e.movementX * 0.006;
      pitch = Math.max(0.43, Math.min(1.55, pitch + e.movementY * 0.005));
      refresh();
    }
  };
  cv.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(0.78, Math.min(2.5, zoom * Math.exp(-e.deltaY * 0.001)));
    refresh();
  };
}
let historyData = [];
function charts() {
  const data = models.map((m) => m.state),
    q = data.map((d) => d.queues.map((a) => a.length));
  const row = [
    q.map((v) => v.reduce((a, b) => a + b)),
    data.map((d) => d.passed),
  ];
  if (historyData.length === 0 || Math.floor(time) > historyData.at(-1).t) {
    historyData.push({ t: Math.floor(time), row });
    if (historyData.length > 60) historyData.shift();
  } else historyData.at(-1).row = row;
  for (let [k, id] of ["line", "flow"].entries()) {
    const values = historyData.map((a) => a.row[k]),
      top = Math.max(4, ...values.flat());
    let svg = [8, 36, 64]
      .map(
        (y) =>
          '<path d="M0 ' +
          y +
          'H320" stroke="#86c8ed38" stroke-dasharray="4 4"/>',
      )
      .join("");
    for (let j of [1, 0]) {
      let c = j ? "#ffc166" : "#65e4ff",
        p = values.map((a, i) => [
          317 - ((values.length - 1 - i) * 310) / 59,
          65 - (56 * a[j]) / top,
        ]),
        end = p.at(-1);
      svg +=
        '<polygon fill="' +
        c +
        '1c" points="' +
        p[0][0] +
        ",66 " +
        p.join(" ") +
        ' 317,66"/><polyline fill="none" stroke="' +
        c +
        '" stroke-width="2" points="' +
        p.join(" ") +
        '"/><circle cx="' +
        end[0] +
        '" cy="' +
        end[1] +
        '" r="3" fill="' +
        c +
        '"/>';
    }
    $(id).innerHTML =
      svg +
      '<text x="1" y="11" fill="#b7d2e5" font-size="11">' +
      top +
      '</text><text x="1" y="74" fill="#b7d2e5" font-size="10">−60 s</text>';
  }
  const high = Math.max(1, ...q.flat());
  $("bars").innerHTML = roadNames
    .map(
      (d, i) =>
        '<div title="' +
        d +
        ": " +
        q[0][i] +
        " adaptive, " +
        q[1][i] +
        ' fixed"><span>' +
        d +
        "</span>" +
        q
          .map((a) => '<i style="height:' + (a[i] * 75) / high + '%"></i>')
          .join("") +
        "</div>",
    )
    .join("");
}
$("compare").onclick = () => {
  document.body.classList.add("dual");
  refresh();
};
$("single").onclick = () => {
  document.body.classList.remove("dual");
  refresh();
};

reset();
let last = performance.now(),
  updated = 0,
  acc = 0;
function frame(now) {
  acc += Math.min(0.12, (now - last) / 1000) * speed;
  last = now;
  while (acc >= 1 / 60) {
    tick(1 / 60);
    acc -= 1 / 60;
  }
  both((m) => m.draw());
  if (now - updated > 140) {
    update();
    updated = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
