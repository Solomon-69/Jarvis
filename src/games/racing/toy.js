// A small made-up track for the tests: a flat road with bends, a car with speed, direction and grip, a millisecond at a time, the same every time.
// It has what a real game has for the search: step, state, finished, save, load, a reset key and checkpoints.
const WIDTH = 7, GAS = 9, BRAKE = 16, DRAG = 0.12, STEER = 1.9, PIECE = 1;

/** The middle of the road, a point for each metre. */
export function road(length = 420) {
  const out = [];
  let x = 0, z = 0, a = 0;
  for (let i = 0; i < length; i += PIECE) {
    a = 0.75 * Math.sin(i / 38) * Math.min(1, i / 40);
    out.push([x, 0, z]);
    x += Math.cos(a) * PIECE; z += Math.sin(a) * PIECE;
  }
  return out;
}

export function toyCar(points = road(), gates = [Math.floor(points.length / 2)]) {
  const start = () => ({ ms: 0, x: 0, z: 0, a: 0, v: 0, at: 0, gate: 0, finish: null, out: false });
  let s = start();
  const back = () => { const p = s.gate ? gates[s.gate - 1] : 0, q = points[p], r = points[p + 1]; return { ...s, x: q[0], z: q[2], a: Math.atan2(r[2] - q[2], r[0] - q[0]), v: 0, at: p, out: false }; };
  return {
    step(k) {
      if (s.finish !== null) return;
      s.ms++;
      if (k.reset) { s = back(); return; }
      if (s.out) return; // in the ditch it stands until it is put back
      const dt = 0.001;
      s.v = Math.max(0, s.v + ((k.up ? GAS : 0) - (k.down ? BRAKE : 0) - DRAG * s.v) * dt);
      s.a += ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * STEER * Math.min(1, s.v / 6) / (1 + s.v / 18) * dt;
      s.x += Math.cos(s.a) * s.v * dt; s.z += Math.sin(s.a) * s.v * dt;
      const d = (i) => (points[i][0] - s.x) ** 2 + (points[i][2] - s.z) ** 2;
      while (s.at < points.length - 1 && d(s.at + 1) < d(s.at)) s.at++;
      if (d(s.at) > (WIDTH / 2) ** 2) s.out = true;
      while (s.gate < gates.length && s.at >= gates[s.gate]) s.gate++;
      if (s.at >= points.length - 1) s.finish = s.ms;
    },
    state: () => ({ ms: s.ms, kmh: s.v * 3.6, finish: s.finish, checkpoint: s.gate, pos: [s.x, 0, s.z], quat: [0, Math.sin(-s.a / 2), 0, Math.cos(-s.a / 2)], out: s.out, at: s.at }),
    finished: () => s.finish !== null,
    save: () => ({ ...s }), saveSmall: () => ({ ...s }), load(m) { s = { ...m }; }, grown: () => false,
  };
}

/** A careful drive along the middle, which sees where it is: the known run that a search starts from. */
export function guided(car, points, { speed = 11, limit = 120_000 } = {}) {
  const plan = { up: [], down: [], left: [], right: [] }, on = {};
  const set = (k, want, ms) => { if (!!on[k] !== want) { plan[k].push(ms); on[k] = want; } };
  for (let ms = 0; ms < limit && !car.finished(); ms++) {
    if (ms % 30 === 0) {
      const s = car.state(), to = points[Math.min(points.length - 1, s.at + 9)], a = 2 * Math.atan2(-s.quat[1], s.quat[3]);
      let turn = Math.atan2(to[2] - s.pos[2], to[0] - s.pos[0]) - a;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      set("up", s.kmh / 3.6 < speed, ms); set("left", turn < -0.03, ms); set("right", turn > 0.03, ms);
    }
    car.step(on);
  }
  return plan;
}
