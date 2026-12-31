// A player for the practice game with real skills instead of one row of weights: loot, aim along the sight line (it runs through a point beside the
// shoulder), shoot only when lined up, keep moving in a fight, patch up afterwards, stay in the zone. It knows what a person sees or hears, no more
// (env.js: `seen`, `known`). The numbers below are what a training may change; the styles are the words "push", "play safe" and "farm".
export const START = { drop: 0.35, every: 2, loot: 40, fight: 70, close: 14, width: 0.32, strafe: 0.7, healAt: 70, shieldAt: 60, zoneEarly: 20, gain: 0.9, head: 0.6, parts: 1, hide: 45, scan: 0.9, scanEvery: 2.5, apart: 1, back: 1, sights: 4, steady: 25, avoid: 1, last: 6, flee: 14, quiet: 18, spin: 0.5 };
export const STYLES = { push: { fight: 110, loot: 15, close: 8 }, safe: { fight: 32, loot: 60, close: 22, healAt: 90, zoneEarly: 45 }, farm: { fight: 40, loot: 120, drop: 0.7 } };

/** For the page, after env.js IN_PAGE: defines window.__skilled(numbers, seed, {limit}). */
export const SKILL_IN_PAGE = `(async () => {
  const physics = await import("/js/physics.js"), loot = await import("/js/loot.js"), storm = await import("/js/storm.js"), { WEAPONS } = await import("/js/config.js"), o = window.__osr, G = o.G, STEP = 1 / 30;
  const dice = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const chance = Math.random, press = (code) => { dispatchEvent(new KeyboardEvent("keydown", { code })); dispatchEvent(new KeyboardEvent("keyup", { code })); };
  const hold = (code, on) => { if (on !== o.keys.has(code)) dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code })); };
  const flat = (p, x, z) => Math.hypot(x - p.pos.x, z - p.pos.z), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clear = (p, x, y, z) => { const ex = p.pos.y + 1.6, dx = x - p.pos.x, dy = y - ex, dz = z - p.pos.z, d = Math.hypot(dx, dy, dz), h = d > 0.01 && physics.rayWorld(p.pos.x, ex, p.pos.z, dx / d, dy / d, dz / d, d); return !h || h.t >= d - 1; };
  const shows = (p, a, parts) => clear(p, a.pos.x, a.pos.y + 1, a.pos.z) || (parts > 0 && (clear(p, a.pos.x, a.pos.y + 1.6, a.pos.z) || clear(p, a.pos.x, a.pos.y + 0.4, a.pos.z)));
  const inView = (p, x, z) => Math.cos(wrap(Math.atan2(x - p.pos.x, z - p.pos.z) - o.cam.yaw)) > 0.5;
  const known = (p, t, ear) => t && (flat(p, t.x, t.z) < ear || (inView(p, t.x, t.z) && clear(p, t.x, t.y + 0.6, t.z))) ? t : null;
  window.__skilled = async (n, seed, { limit = 600, film = null, pace = null } = {}) => { // pace: in a window that is seen the game runs by its own clock, and he decides beside it
    const own = dice(seed ^ 0x5bd1e995); Math.random = dice(seed);
    const count = { shots: 0, lined: 0, sawFoe: 0, chests: 0, gunAt: null }, hits = []; let whole = 100;
    try {
      o.startMatch(); o.setLocked(true);
      const p = G.player; let foe = null, foeSeen = -9, way = own() * 6.28, wayUntil = 0, side = 1, sideUntil = 0, stuck = 0, ox = 0, oz = 0, was = null, opened = null, turned = -99; const left = new Map(); let goal = null, goalAt = 0, goalNear = 99;
      const good = (t) => !(left.get(t) > G.time), foeBy = (x, z, r) => G.actors.some((a) => a !== p && a.alive && a.mode !== "bus" && Math.hypot(a.pos.x - x, a.pos.z - z) < r && (flat(p, a.pos.x, a.pos.z) < 20 || inView(p, a.pos.x, a.pos.z)));
      const turnTo = (yaw, pitch, k) => { const s = 0.0022 * G.settings.sens * (o.mouse.r && G.player.weapon && !G.player.weapon.melee ? G.player.weapon.zoom ** 0.6 : 1); o.mouse.dx += -wrap(yaw - o.cam.yaw) * k / s; o.mouse.dy += -(pitch - o.cam.pitch) * k / s; };
      const go = (yaw, fast) => { const a = wrap(yaw - o.cam.yaw), f = Math.cos(a), l = Math.sin(a); hold("KeyW", f > 0.38); hold("KeyS", f < -0.38); hold("KeyA", l > 0.38); hold("KeyD", l < -0.38); hold("ShiftLeft", fast && f > 0.38); };
      const cover = (from) => { let best = null, least = 99; for (const r of [4, 8, 13]) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, x = p.pos.x + Math.sin(a) * r, z = p.pos.z + Math.cos(a) * r, y = p.pos.y + 1;
        if (r >= least) continue; const dx = x - from.x, dy = y - from.y - 1.6, dz = z - from.z, d = Math.hypot(dx, dy, dz), h = physics.rayWorld(from.x, from.y + 1.6, from.z, dx / d, dy / d, dz / d, d); if (!h || h.t > d - 0.8) continue;
        const w = physics.rayWorld(p.pos.x, y, p.pos.z, Math.sin(a), 0, Math.cos(a), r); if (w && w.t < r - 0.3) continue; best = { x, z }; least = r; } return best; };
      const calmNow = () => G.time - foeSeen > 1.5 && G.time - p.lastHurtT > 1.5;
      let hidden = null, hiddenUntil = 0, glance = 0; const last = { x: 0, y: 0, z: 0 };
      let then = 0; while ((G.phase === "play" || G.phase === "bus") && G.time < limit) {
        o.mouse.r = false; let fire = false, walk = null, run = true;
        if (p.mode === "bus") { if (G.bus.t / G.bus.dur > n.drop) press("Space"); }
        else if (p.alive) {
          const ground = p.mode === "ground", guns = p.slots.map((s, i) => [s, i]).filter(([s]) => s && s.kind === "weapon" && s.type !== "pickaxe" && (s.mag > 0 || p.ammo[WEAPONS[s.type].ammo] > 0));
          let near = Infinity, now = null;
          for (const a of G.actors) if (a !== p && a.alive && a.mode !== "bus") { const d = flat(p, a.pos.x, a.pos.z); if (d < near && d < 150 && inView(p, a.pos.x, a.pos.z) && shows(p, a, n.parts)) { near = d; now = a; } }
          if (now) { if (now !== foe) was = null; foe = now; foeSeen = G.time; count.sawFoe++; last.x = foe.pos.x; last.y = foe.pos.y; last.z = foe.pos.z; }
          const s = G.storm, zx = s.toX ?? s.cx, zz = s.toZ ?? s.cz, far = flat(p, zx, zz) - (s.toR ?? s.r), inStorm = storm.inStorm(s, p.pos.x, p.pos.z), hurt = G.time - p.lastHurtT < 1.5;
          const heals = p.slots.map((x, i) => [x, i]).filter(([x]) => x && x.kind === "heal"), medic = heals.find(([x]) => (x.type === "shield" ? p.shield < n.shieldAt : p.health < (x.type === "bandage" ? Math.min(74, n.healAt) : n.healAt)));
          const reach = G.alive <= n.last || hurt ? Math.max(n.fight, 90) : n.fight;
          if (guns.length && count.gunAt === null) count.gunAt = G.time;
          if (ground && guns.length && foe?.alive && now && near < reach) { // the fight
            const range = near, best = guns.sort((a, b) => { const v = ([x]) => { const w = WEAPONS[x.type]; return x.mag <= 0 ? -5 : x.type === "shotgun" ? (range < 11 ? 9 : -3) : x.type === "smg" ? (range < 25 ? 7 : 2) : x.type === "ar" ? 6 : x.type === "sniper" ? (range > 45 ? 5 : 0) : 3; }; return v(b) - v(a); })[0], [it, slot] = best, w = WEAPONS[it.type];
            if (p.active !== slot) press("Digit" + (slot + 2));
            if (it.mag <= 0 && p.reloadT <= 0) press("KeyR");
            const vx = was ? (foe.pos.x - was.x) / was.dt : 0, vz = was ? (foe.pos.z - was.z) / was.dt : 0; was = { x: foe.pos.x, z: foe.pos.z, dt: Math.max(0.02, pace ? G.time - then : n.every * STEP) };
            const c = o.cam, sx = p.pos.x - Math.cos(c.yaw) * c.side, sz = p.pos.z + Math.sin(c.yaw) * c.side, sy = p.pos.y + 1.5 - p.duck * 0.85 + c.up, tx = foe.pos.x + vx * STEP, tz = foe.pos.z + vz * STEP, ty = foe.pos.y + 1.05 + n.head, d = Math.hypot(tx - sx, tz - sz);
            const yaw = Math.atan2(tx - sx, tz - sz), pitch = Math.atan2(ty - sy, d), miss = Math.hypot(wrap(yaw - c.yaw), pitch - c.pitch); o.mouse.r = range > n.sights; turnTo(yaw, pitch, n.gain);
            const lined = miss < Math.atan(n.width / Math.max(1, d)) + (it.type === "shotgun" ? 0.03 : 0); if (lined) count.lined++;
            fire = lined && p.reloadT <= 0; if (fire) count.shots++;
            if (G.time > sideUntil) { side = own() < 0.5 ? -1 : 1; sideUntil = G.time + n.strafe * (0.6 + 0.8 * own()); }
            const weak = p.health + p.shield < n.hide; if (weak && G.time > hiddenUntil) { hidden = cover(foe.pos); hiddenUntil = G.time + 2.5; }
            if (weak && hidden) go(Math.atan2(hidden.x - p.pos.x, hidden.z - p.pos.z), false);
            else { hold("KeyD", side > 0); hold("KeyA", side < 0); hold("KeyW", range > n.close); hold("KeyS", range < n.close * 0.5 * n.back); hold("ShiftLeft", false); if (range > n.steady && !hurt) for (const k of ["KeyD", "KeyA", "KeyW", "KeyS"]) hold(k, false); } hold("KeyC", range > n.steady && !hurt); hold("Space", stuck > 6);
          } else {
            was = null; hold("KeyC", false); hold("KeyD", false); hold("KeyA", false); hold("KeyS", false);
            const weak = p.health + p.shield < n.hide, calm = weak ? G.time - p.lastHurtT > 0.7 : G.time - foeSeen > 1.5 && !hurt, gun = guns[0]; let target = null;
            const seek = (t, ear) => (t && good(t) ? known(p, t, ear) : null), armed = guns.length > 0;
            const box = loot.nearestChest(p.pos, 45), chest = n.quiet && !armed && box && foeBy(box.x, box.z, n.quiet) ? null : seek(box, 15), item = p.slots.some((x) => !x) ? seek(loot.nearestLoot(p.pos, ground ? 40 : 120, (l) => l.settled && good(l) && (l.item?.kind !== "ammo") && (armed || !foeBy(l.x, l.z, 12)) && (flat(p, l.x, l.z) < 6 || (inView(p, l.x, l.z) && clear(p, l.x, l.y + 0.6, l.z)))), 6) : null;
            if (medic && calm && ground && !inStorm) { if (p.active !== medic[1]) press("Digit" + (medic[1] + 2)); else fire = p.healT <= 0; run = false; if (p.healT > 0) walk = null; }
            else {
              if (gun && p.active !== gun[1] && p.healT <= 0) press("Digit" + (gun[1] + 2));
              const half = guns.find(([x]) => x.mag < WEAPONS[x.type].mag * 0.5); if (calm && half && half[1] === p.active && p.reloadT <= 0) press("KeyR");
              if (inStorm || far > -n.zoneEarly && s.toR !== undefined && far > 0) target = [zx, zz]; else if (hurt && !now) target = null;
              else if (n.avoid && ground && foe?.alive && G.time - foeSeen < 3 && flat(p, last.x, last.z) >= n.fight && G.alive > n.last) { const a = cover(last); target = a ? [a.x, a.z] : [2 * p.pos.x - last.x, 2 * p.pos.z - last.z]; }
              else if (foe?.alive && G.time - foeSeen < 4 && guns.length && !weak) target = [last.x, last.z]; // where he was last seen, not where he is
              else if ((G.time < n.loot || !guns.length || p.slots.filter(Boolean).length < 4) && (chest || item)) { const t = item && (!chest || flat(p, item.x, item.z) < flat(p, chest.x, chest.z) + 6) ? item : chest, d = flat(p, t.x, t.z); target = [t.x, t.z];
                if (t !== goal) { goal = t; goalAt = G.time; goalNear = d; } else if (d < goalNear - 0.7) { goalNear = d; goalAt = G.time; } else if (ground && G.time - goalAt > 3) { left.set(t, G.time + 25); goal = null; } // behind a wall: leave it for a while
                run = d > 6; if (d < 2.7) { press("KeyE"); if (t === chest && opened !== t) { opened = t; count.chests++; } } }
              if (!armed && ground && now && near < n.flee && !(item && flat(p, item.x, item.z) < 5)) { const a = near > 14 && cover(now.pos); target = a ? [a.x, a.z] : [2 * p.pos.x - now.pos.x, 2 * p.pos.z - now.pos.z]; run = true; wayUntil = G.time + 2; } // nothing in the hand: away from him
              if (!ground && n.apart > 0) { let ax = 0, az = 0; for (const a of G.actors) if (a !== p && a.alive && a.mode !== "bus") { const d = flat(p, a.pos.x, a.pos.z); if (d < 70 && d > 0.1) { ax += (p.pos.x - a.pos.x) / d * (70 - d) / 70; az += (p.pos.z - a.pos.z) / d * (70 - d) / 70; } } if (Math.hypot(ax, az) > 0.4 / n.apart && p.pos.y > 25) target = [p.pos.x + ax * 50, p.pos.z + az * 50]; }
              if (target) way = Math.atan2(target[0] - p.pos.x, target[1] - p.pos.z); else if (hurt && p.lastHurtT !== turned && p.lastAttacker) { turned = p.lastHurtT; way = Math.atan2(p.lastAttacker.pos.x - p.pos.x, p.lastAttacker.pos.z - p.pos.z); wayUntil = G.time + 1.5; } // the red mark on the screen shows a person the direction
              else if (G.time > wayUntil) { way = far > -30 ? Math.atan2(zx - p.pos.x, zz - p.pos.z) : way + (own() - 0.5) * 1.6; wayUntil = G.time + 2 + 3 * own(); }
              walk = way;
            }
          }
          if (walk !== null) { const dodge = stuck > 4 ? side * (0.7 + 0.15 * stuck) : 0; if (ground && calmNow() && n.scan > 0) { const turn = (G.time / n.scanEvery) % 2; glance = turn < 0.35 ? n.scan : turn > 1 && turn < 1.35 ? -n.scan : 0; } else glance = 0; turnTo(walk + dodge + glance, -0.08, glance ? 0.8 : hurt ? n.spin : 0.5); }
          if (!(guns.length && now && near < reach && ground)) { if (glance && walk !== null) go(walk, run); else { hold("KeyW", walk !== null); hold("ShiftLeft", run && walk !== null); } hold("Space", ground && stuck > 2 && stuck % 6 < 2); }
          const moved = flat(p, ox, oz); ox = p.pos.x; oz = p.pos.z; stuck = ground && o.keys.has("KeyW") && moved < 0.04 * n.every ? Math.min(14, stuck + 1) : Math.max(0, stuck - 1); if (stuck === 12) { side = -side; way += side * 1.5; wayUntil = G.time + 1.5; }
        }
        const sum = p.health + p.shield; if (sum < whole) hits.push({ t: G.time, by: p.lastAttacker?.name ?? "storm", d: p.lastAttacker ? flat(p, p.lastAttacker.pos.x, p.lastAttacker.pos.z) : 0, was: whole, now: sum, saw: G.time - foeSeen < 0.5 && foe === p.lastAttacker, gun: p.slots[p.active]?.type ?? "none", with: p.lastAttacker?.item?.type ?? "" }); whole = sum;
        const auto = p.active >= 0 && p.slots[p.active]?.kind === "weapon" && WEAPONS[p.slots[p.active].type].auto;
        if (pace) { then = G.time; o.mouse.l = fire; o.mouse.lPressed = fire && (!auto || !o.mouse.was); o.mouse.was = fire; await pace(n.every * STEP); }
        else for (let k = 0; k < n.every && (G.phase === "play" || G.phase === "bus"); k++) { o.mouse.l = fire; o.mouse.lPressed = fire && (!auto || !o.mouse.was) && k === 0; o.mouse.was = fire; o.tick(1); film?.(); }
      }
      return { place: G.won ? 1 : p.alive ? G.alive : G.alive + 1, time: G.time, kills: p.kills, damage: Math.round(G.stats.damage), things: p.slots.filter(Boolean).length, won: !!G.won, hits: hits.slice(-12), ...count };
    } finally { Math.random = chance; o.keys.clear(); o.mouse.l = o.mouse.r = false; }
  };
  return "ready";
})()`;
