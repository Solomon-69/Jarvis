// Runs inside the practice game's page: plays one match with a small policy through the same keys and mouse a person has. The policy sees only what a
// player sees or hears: himself, the storm on the map, chests and loot close by, and opponents in front of him that nothing hides.
export const SEES = ["one", "falling", "health", "shield", "gun", "magazine", "ammo", "storm", "zoneSide", "zoneAhead", "zoneFar", "chest", "chestSide", "chestAhead", "loot", "lootSide", "lootAhead", "foe", "foeSide", "foeAhead", "foeUp", "foeNear", "hurt", "blocked", "bored"];
export const DOES = ["turn", "look", "ahead", "strafe", "jump", "fire", "aim", "heal", "sprint"];
export const SIZE = SEES.length * DOES.length + 1; // the last one: how late he leaves the bus

/** A sensible beginning, set by hand: walk to loot, then to the zone, turn to an opponent and shoot. */
export function handSet() {
  const w = new Array(SIZE).fill(0), set = (does, sees, v) => { w[DOES.indexOf(does) * SEES.length + SEES.indexOf(sees)] = v; };
  set("turn", "foeSide", 3); set("turn", "chestSide", 0.6); set("turn", "lootSide", 0.6); set("turn", "zoneSide", 0.25); set("turn", "blocked", 0.6);
  set("look", "foeUp", 3); set("ahead", "one", 1); set("ahead", "foeNear", -1.2); set("sprint", "one", 1); set("jump", "blocked", 1.5); set("jump", "one", -0.5);
  set("fire", "foe", 1); set("fire", "one", -0.5); set("aim", "foe", 1); set("aim", "one", -0.5); set("heal", "one", 0.4); set("heal", "health", -0.8); set("heal", "foe", -2);
  return w;
}

/** The code for the page: defines window.__play(weights | "random" | "still", seed, {limit}). */
export const IN_PAGE = `(async () => {
  const physics = await import("/js/physics.js"), loot = await import("/js/loot.js"), storm = await import("/js/storm.js"), config = await import("/js/config.js");
  const SEES = ${SEES.length}, DOES = ${DOES.length}, EVERY = 5, STEP = 1 / 30, o = window.__osr, G = o.G;
  const dice = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const chance = Math.random, press = (code) => { dispatchEvent(new KeyboardEvent("keydown", { code })); dispatchEvent(new KeyboardEvent("keyup", { code })); };
  const hold = (code, on) => { if (on === o.keys.has(code)) return; dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code })); };
  const eyes = (p) => p.pos.y + 1.6;
  const clear = (p, x, y, z) => { // nothing between his eyes and this place
    const dx = x - p.pos.x, dy = y - eyes(p), dz = z - p.pos.z, d = Math.hypot(dx, dy, dz);
    const hit = d > 0.01 && physics.rayWorld(p.pos.x, eyes(p), p.pos.z, dx / d, dy / d, dz / d, d);
    return !hit || hit.t >= d - 1;
  };
  const ahead = (p, x, z) => (Math.sin(o.cam.yaw) * (x - p.pos.x) + Math.cos(o.cam.yaw) * (z - p.pos.z)) / (Math.hypot(x - p.pos.x, z - p.pos.z) || 1);
  const seen = (p, a) => ahead(p, a.pos.x, a.pos.z) > 0.5 && Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) < 150 && clear(p, a.pos.x, a.pos.y + 1, a.pos.z);
  const known = (p, t, ear) => t && (Math.hypot(t.x - p.pos.x, t.z - p.pos.z) < ear || (ahead(p, t.x, t.z) > 0.5 && clear(p, t.x, t.y + 0.6, t.z))) ? t : null; // heard close by, or seen
  const side = (p, x, z) => { const a = Math.atan2(x - p.pos.x, z - p.pos.z) - o.cam.yaw, d = Math.atan2(Math.sin(a), Math.cos(a)); return [d, Math.cos(d)]; };
  window.__play = (w, seed, { limit = 420 } = {}) => {
    const own = dice(seed ^ 0x5bd1e995); Math.random = dice(seed);
    try {
      o.startMatch(); o.setLocked(true);
      const p = G.player, out = new Float64Array(DOES), was = { x: 0, z: 0 };
      let bored = 0, n = 0, chests = 0, picked = 0;
      const drop = w === "random" || w === "still" ? 0.1 + 0.8 * own() : 0.5 + 0.45 * Math.tanh(w[w.length - 1]);
      while ((G.phase === "play" || G.phase === "bus") && G.time < limit) {
        if (p.mode === "bus" && w !== "still" && G.bus.t / G.bus.dur > drop) press("Space");
        if (p.alive && p.mode !== "bus" && w !== "still") {
          const gun = p.slots.findIndex((s) => s && s.kind === "weapon"), heal = p.slots.findIndex((s) => s && s.kind === "heal"), it = p.active >= 0 ? p.slots[p.active] : null;
          const chest = p.mode === "ground" ? known(p, loot.nearestChest(p.pos, 45), 15) : null, item = p.mode === "ground" ? known(p, loot.nearestLoot(p.pos, 30, (l) => l.settled), 6) : null, s = G.storm;
          let foe = null, near = Infinity;
          for (const a of G.actors) if (a !== p && a.alive && a.mode !== "bus") { const d = Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z); if (d < near && seen(p, a)) { near = d; foe = a; } }
          bored = foe || chest || item ? 0 : Math.min(1, bored + 0.02);
          const moved = Math.hypot(p.pos.x - was.x, p.pos.z - was.z); was.x = p.pos.x; was.z = p.pos.z;
          const zone = side(p, s.toX ?? s.cx, s.toZ ?? s.cz), far = Math.hypot(p.pos.x - (s.toX ?? s.cx), p.pos.z - (s.toZ ?? s.cz)) - (s.toR ?? s.r);
          const c = chest ? side(p, chest.x, chest.z) : [0, 0], l = item && !chest ? side(p, item.x, item.z) : [0, 0], f = foe ? side(p, foe.pos.x, foe.pos.z) : [0, 0];
          const up = foe ? Math.atan2(foe.pos.y + 1.1 - eyes(p), near) - o.cam.pitch : -o.cam.pitch * 0.2;
          const see = [1, p.mode === "ground" ? 0 : 1, p.health / 100, p.shield / 100, gun >= 0 ? 1 : 0, it?.mag ? Math.min(1, it.mag / 30) : 0, p.weapon?.ammo ? Math.min(1, p.ammo[p.weapon.ammo] / 60) : 0,
            storm.inStorm(s, p.pos.x, p.pos.z) ? 1 : 0, far > 0 ? zone[0] : 0, far > 0 ? zone[1] : 0, Math.max(0, Math.min(1, far / 150)), chest ? 1 : 0, c[0], c[1], l[0] || l[1] ? 1 : 0, l[0], l[1],
            foe ? 1 : 0, f[0], f[1], up, foe ? Math.max(0, 1 - near / 60) : 0, G.time - p.lastHurtT < 2 ? 1 : 0, p.mode === "ground" && moved < 0.25 ? 1 : 0, bored];
          for (let k = 0; k < DOES; k++) { let v = 0; if (w === "random") v = own() * 2 - 1; else for (let i = 0; i < SEES; i++) v += w[k * SEES + i] * see[i]; out[k] = Math.tanh(v); }
          const sens = 0.0022 * G.settings.sens;
          o.mouse.dx += -out[0] * 0.6 / sens; o.mouse.dy += -out[1] * 0.3 / sens;
          hold("KeyW", out[2] > 0); hold("KeyD", out[3] > 0.35); hold("KeyA", out[3] < -0.35); hold("Space", out[4] > 0.2); hold("ShiftLeft", out[8] > 0);
          const healing = p.healT > 0, wantHeal = heal >= 0 && out[7] > 0;
          if (wantHeal && !healing && p.active !== heal) press("Digit" + (heal + 2));
          else if (!wantHeal && !healing && gun >= 0 && p.active !== gun) press("Digit" + (gun + 2));
          const shoot = wantHeal ? !healing : out[5] > 0;
          o.mouse.lPressed = shoot && !o.mouse.l; o.mouse.l = shoot; o.mouse.r = out[6] > 0 && !wantHeal;
          if (p.mode === "ground") { if (chest && loot.nearestChest(p.pos, 2.8)) chests++; press("KeyE"); }
        }
        for (let k = 0; k < EVERY && (G.phase === "play" || G.phase === "bus"); k++, n++) { o.tick(1); /* not sim(): that leaves the camera where it is, and every shot is fired from the camera (30 Dec 2026: no shot could hit) */ o.mouse.lPressed = false; }
      }
      picked = p.slots.filter(Boolean).length;
      return { place: G.won ? 1 : p.alive ? G.alive : G.alive + 1, time: G.time, kills: p.kills, damage: Math.round(G.stats.damage), chests, things: picked, steps: n, won: !!G.won };
    } finally { Math.random = chance; o.keys.clear(); o.mouse.l = o.mouse.r = false; }
  };
  return "ready";
})()`;
