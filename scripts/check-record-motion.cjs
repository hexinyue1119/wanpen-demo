const assert = require('node:assert/strict');
const RecordMotion = require('../record-motion.js');
function rig(initial = 4, reduced = false) {
  let time = 0, serial = 0;
  const pending = new Map(), frames = [];
  const model = new RecordMotion({ count: 12, initial, reduced: () => reduced,
    now: () => time, raf: callback => { pending.set(++serial, callback); return serial; },
    caf: id => pending.delete(id), render: (position, state) => {
      assert(Number.isFinite(position) && position >= 0 && position <= 11);
      frames.push({ position, ...state }); return false;
    } });
  function advance(ms, hz = 60) {
    const end = time + ms;
    while (time < end - 1e-6) {
      time = Math.min(end, time + 1000 / hz);
      const current = [...pending.values()]; pending.clear();
      assert(current.length <= 1, 'Only one motion frame may be queued');
      current.forEach(callback => callback(time));
    }
  }
  return { model, advance, frames, pending, get time() { return time; } };
}

// A full trackpad gesture with decaying momentum must not advance several discs.
{
  const r = rig();
  for (const delta of [60, 48, 35, 24, 16, 10, 6, 3, 1, .4]) {
    r.model.wheel(delta, r.time); r.advance(16);
  }
  r.advance(1000);
  assert.equal(r.model.position, 5);
  r.model.wheel(-50, r.time); r.advance(1000);
  assert.equal(r.model.position, 4, 'A new reverse gesture must respond');
  r.model.wheel(100, r.time); r.advance(100);
  r.model.wheel(100, r.time); r.advance(1000);
  assert.equal(r.model.position, 6, 'Separate mouse detents must remain responsive');
}
// Continuous inertia + spring should settle consistently across refresh rates.
const finals = [];
for (const hz of [30, 60, 120]) {
  const r = rig(); r.model.begin();
  for (let i = 0; i < 8; i++) { r.model.move(.08, 16); r.advance(16, hz); }
  r.model.release();
  r.advance(5000, hz);
  assert.equal(r.model.mode, 'idle');
  assert.equal(r.model.position, Math.round(r.model.position));
  assert.equal(r.pending.size, 0, 'Settled gallery must stop requesting frames');
  finals.push(r.model.position);
}
assert.equal(new Set(finals).size, 1, 'Refresh rate must not change the destination');
// Flick direction, stationary release, cancellation, and bounded endpoints.
for (const touch of [true, false]) {
  const r = rig(0); r.model.begin(); r.model.move(-3, 16);
  r.model.release({ touch }); r.advance(5000);
  assert.equal(r.model.position, 0);
  r.model.begin(); r.model.move(50, 8); r.model.release({ touch }); r.advance(5000);
  assert.equal(r.model.position, 11);
}
for (const cancelled of [true, false]) {
  const r = rig(); r.model.begin(); r.model.move(.24, 16);
  r.model.release({ touch: true, cancelled, stale: !cancelled }); r.advance(5000);
  assert.equal(r.model.position, 4, 'A cancelled/held drag must not flick');
}
{
  const r = rig(); r.model.step(1); r.advance(80); r.model.step(1); r.model.step(1);
  r.advance(1500); assert.equal(r.model.position, 7, 'Rapid navigation queues from its destination');
  r.model.begin(); r.model.move(-.3, 16); const held = r.model.position;
  r.model.go(2); assert.equal(r.model.position, held, 'Retarget must not jump');
  r.advance(1000); assert.equal(r.model.position, 2);
}
{
  const r = rig(4, true); r.model.go(9); assert.equal(r.model.position, 9);
  assert.equal(r.pending.size, 0);
  r.model.begin(); r.model.move(-.8, 16); r.model.release({ touch: true });
  assert.equal(r.model.position, 8); assert.equal(r.pending.size, 0);
}
{
  const r = rig(4, true); r.model.begin(); r.model.move(.7, 16); r.advance(100);
  assert.equal(r.model.position, 4.7, 'Reduced motion must still follow the finger');
  r.model.release({ touch: true }); assert.equal(r.model.position, 5);
}
{
  const r = rig(); r.model.begin(); r.model.move(.2, 16); r.advance(4000);
  assert.equal(r.pending.size, 0, 'Holding a stationary pointer must not animate forever');
  r.model.release({ stale: true }); r.advance(4000); assert.equal(r.model.position, 4);
}
// Regression: reversing just before release must cancel the old signed velocity.
for (const direction of [-1, 1]) {
  const r = rig(6); r.model.begin();
  for (let i = 0; i < 5; i++) { r.model.move(direction * .3, 16); r.advance(16); }
  r.model.move(-direction * .05, 16); r.advance(16);
  assert.equal(Math.sign(r.model.velocity), -direction);
  const released = r.model.position;
  r.model.release(); r.advance(1500);
  assert((r.model.position - released) * direction <= 0, 'Release must follow the reversed gesture');
}
const inputVelocities = [];
// Two-axis events must never switch to the oppositely signed orthogonal axis.
for (const sign of [-1, 1]) {
  const r = rig(6);
  const delta = r.model.wheelDelta(sign * 60, -sign * 55, r.time);
  assert.equal(delta, sign * 60, 'Diagonal horizontal input must keep the X sign');
  r.model.wheel(delta, r.time); r.advance(16);
  assert.equal(r.model.wheelDelta(sign * 8, -sign * 70, r.time), sign * 8,
    'An established horizontal gesture must not change axis mid-stroke');
  r.advance(200);
  assert.equal(r.model.wheelDelta(0, sign * 40, r.time), sign * 40,
    'A separate vertical wheel gesture still works');
}
{
  const r = rig();
  assert.equal(r.model.wheelDelta(-1, 1), 0);
  assert.equal(r.model.wheelDelta(-3, 0), 0);
  assert.equal(r.model.wheelDelta(-3, 0), -7, 'Initial tiny samples accumulate before choosing an axis');
}
// Reversing without a 190ms pause interrupts from the current visible position.
for (const sign of [-1, 1]) {
  const r = rig(6);
  r.model.wheel(sign * 60, r.time); r.advance(100);
  r.model.wheel(sign * 60, r.time); r.advance(20);
  const before = r.model.position;
  r.model.wheel(-sign * 60, r.time);
  assert((r.model.target - before) * sign < 0, 'Reverse target must lie on the new side of the current frame');
  const start = r.frames.length;
  r.advance(1000);
  assert(r.frames.slice(start).every(f => (f.position - before) * sign <= 1e-9),
    'After reversal no frame may continue in the old direction');
}
// Browser reproduction: signed tail jitter is not a fresh reverse gesture.
{
  const r = rig(6);
  r.model.wheel(60, r.time); r.advance(40);
  for (let i=0;i<5;i++) { r.model.wheel(-8, r.time); r.advance(16); }
  assert(r.model.target < r.model.position, 'A sustained gentle reverse must also interrupt old momentum');
}
for (const sign of [-1, 1]) {
  const r = rig(6), targets = [];
  const go = r.model.go.bind(r.model);
  r.model.go = (value, source) => { targets.push(value); return go(value, source); };
  for (const delta of [60, 40, -8, 8, -7, 7, -6, 6]) {
    r.model.wheel(sign * delta, r.time); r.advance(16);
  }
  assert.deepEqual(targets, [6 + sign], 'A noisy tail must not oscillate or queue records');
  r.advance(200);
  r.model.wheel(-60 * sign, r.time); r.advance(1000);
  assert.equal(r.model.position, 6, 'A deliberate reverse after a pause must work');
}
for (const rate of [60, 120, 240]) {
  const r = rig(); r.model.begin();
  for (let i = 0; i < rate / 5; i++) {
    r.model.move(3 / rate, 1000 / rate); r.advance(1000 / rate, 120);
  }
  inputVelocities.push(r.model.velocity);
  const released = r.model.position;
  r.model.release(); r.advance(2000);
  assert(Math.abs(r.model.position - released) <= 1, 'Release may not coast across multiple records');
}
assert(Math.max(...inputVelocities) - Math.min(...inputVelocities) < .001,
  'Input event frequency must not change the velocity estimate');
for (const direction of [-1, 1]) {
  const r = rig(6); r.model.begin(); r.model.move(direction * .1, 1);
  const released = r.model.position;
  r.model.release(); const target = r.model.target;
  r.advance(2000);
  assert(Math.abs(target - released) <= 1);
  assert(r.frames.every(f => f.position >= Math.min(released, target) - 1e-9 &&
    f.position <= Math.max(released, target) + 1e-9), 'No release overshoot or spring reversal');
}
// Deliberate fast/long trackpad swipe should advance proportionally across multiple discs without overshoot.
{
  const r = rig(2);
  for (const delta of [80, 110, 120, 115, 105, 95, 85, 75, 40, 20, 10, 4]) {
    r.model.wheel(delta, r.time); r.advance(16);
  }
  r.advance(1500);
  assert(r.model.position >= 4 && r.model.position <= 6,
    'Fast/long trackpad swipe must advance multiple discs proportionally (got ' + r.model.position + ')');
  assert.equal(r.model.mode, 'idle');
}
console.log('PASS: diagonal axis lock; immediate wheel reversal and queued destination cancellation; fast proportional swipe; wheel tail/detents; 30/60/120Hz rendering; 60/120/240Hz input; drag reversals; bounded monotonic release; cancel/edges/reduced motion/idle cleanup');
