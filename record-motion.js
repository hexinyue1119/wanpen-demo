/* Motion model for the archive. Independently implemented from observed A24
 * interaction rules; no renderer, artwork or third-party source is included. */
(function (root) {
  "use strict";
  // Reference timing curve: cubic-bezier(.32, .72, 0, 1).
  function glide(progress) {
    if (progress <= 0 || progress >= 1) return progress;
    let low = 0, high = 1;
    for (let i = 0; i < 20; i++) {
      const t = (low + high) / 2, u = 1 - t;
      const x = 3 * u * u * t * .32 + t * t * t;
      if (x < progress) low = t; else high = t;
    }
    const t = (low + high) / 2, u = 1 - t;
    return 3 * u * u * t * .72 + 3 * u * t * t + t * t * t;
  }
  class RecordMotion {
    constructor({ count, initial = 0, render, reduced = () => false,
      now = () => performance.now(), raf = callback => requestAnimationFrame(callback),
      caf = id => cancelAnimationFrame(id) }) {
      this.max = count - 1;
      this.position = this.clamp(initial);
      this.target = this.position;
      this.velocity = 0;
      this.flow = 0;
      this.mode = "idle";
      this.render = render;
      this.reduced = reduced;
      this.now = now;
      this.raf = raf;
      this.caf = caf;
      this.frame = 0;
      this.resetWheel();
    }
    clamp(value) { return Math.max(0, Math.min(this.max, value)); }
    resetWheel() {
      this.wheelTime = -Infinity;
      this.wheelStep = -Infinity;
      this.wheelPeak = 0;
      this.wheelEnvelope = 0;
      this.wheelDirection = 0;
      this.wheelSum = 0;
      this.wheelArmed = true;
      this.wheelEvents = 0;
      this.wheelRiseOnly = false;
      this.wheelReverseSum = 0;
      this.wheelReverseEvents = 0;
      this.wheelTravel = 0;
      this.wheelSteps = 0;
      this.wheelAxis = null;
      this.wheelAxisTime = -Infinity;
      this.wheelAxisX = this.wheelAxisY = 0;
    }
    wake() {
      if (this.frame) return;
      this.lastFrame = this.now();
      this.frame = this.raf(time => this.tick(time));
    }
    stop() {
      this.caf(this.frame);
      this.frame = 0;
      this.mode = "idle";
      this.velocity = this.flow = 0;
      this.target = this.position;
      this.resetWheel();
    }
    jump(value) {
      this.stop();
      this.position = this.target = this.clamp(value);
      this.render(this.position, { dt: 1, immediate: true, flow: 0, dragging: false });
    }
    go(value, source = "key") {
      this.target = this.clamp(value);
      if (Math.sign(this.target - this.position) !== Math.sign(this.flow)) this.flow = 0;
      if (this.reduced()) return this.jump(this.target);
      this.from = this.position;
      this.start = this.now();
      const distance = Math.abs(this.target - this.position);
      this.duration = source === "wheel" ? Math.min(.72, .48 + Math.max(0, distance - 1) * .07) :
        source === "flick" ? .56 :
        source === "click" ? Math.min(1.05, Math.max(.46, .45 + distance * .11)) :
        Math.min(.6, .42 + distance * .05);
      this.mode = "tween";
      this.velocity = 0;
      this.wake();
    }
    step(direction, source = "key") {
      // Reversal is relative to the displayed position, never a queued endpoint
      // that may still be several discs ahead of the current frame.
      if (this.mode === "tween" && (this.target - this.position) * direction < 0) {
        const next = direction > 0 ? Math.floor(this.position + 1e-7) + 1 : Math.ceil(this.position - 1e-7) - 1;
        return this.go(next, source);
      }
      const base = this.mode === "tween" ? this.target : Math.round(this.position);
      this.go(base + direction, source);
    }
    begin() {
      this.stop();
      this.mode = "drag";
    }
    move(delta, elapsedMs) {
      const previous = this.position;
      this.position = this.clamp(previous + delta);
      const elapsed = Math.max(1, elapsedMs);
      const sample = Math.max(-6, Math.min(6,
        (this.position - previous) * 1000 / elapsed));
      // A deliberate reversal owns the direction immediately. Weight by elapsed
      // time rather than event count (trackpads may report 60–240 events/sec).
      if (sample && Math.sign(sample) !== Math.sign(this.velocity)) {
        this.velocity = 0;
        this.flow = 0;
      }
      this.velocity += (sample - this.velocity) * (1 - Math.exp(-elapsed / 40));
      this.lastInput = this.now();
      if (this.reduced()) {
        this.target = this.position;
        this.render(this.position, { dt: 1, immediate: true, flow: 0, dragging: true });
        return;
      }
      this.wake();
    }
    release({ touch = false, cancelled = false, stale = false } = {}) {
      if (this.mode !== "drag") return;
      if (this.reduced()) return this.jump(Math.round(this.position));
      if (cancelled || stale) this.velocity = 0;
      // Predict a bounded destination, then glide there monotonically. Unbounded
      // coasting followed by a separate spring could cross several records and
      // reverse again during snap. The release may advance at most one neighbour.
      const projection = Math.max(-.45, Math.min(.45, this.velocity * .12));
      let next = Math.round(this.position + projection);
      if (Math.abs(this.velocity) >= 1.2) {
        next = this.velocity > 0 ? Math.ceil(this.position) : Math.floor(this.position);
      }
      return this.go(next, "flick");
    }
    wheelDelta(x, y, time = this.now()) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) return 0;
      if (time - this.wheelAxisTime >= 150) {
        this.wheelAxis = null;
        this.wheelAxisX = this.wheelAxisY = 0;
      }
      this.wheelAxisTime = time;
      if (this.wheelAxis) return this.wheelAxis === "x" ? x : y;
      this.wheelAxisX += x;
      this.wheelAxisY += y;
      if (Math.max(Math.abs(this.wheelAxisX), Math.abs(this.wheelAxisY)) < 6) return 0;
      this.wheelAxis = Math.abs(this.wheelAxisX) >= Math.abs(this.wheelAxisY) ? "x" : "y";
      return this.wheelAxis === "x" ? this.wheelAxisX : this.wheelAxisY;
    }
    wheel(delta, time = this.now()) {
      const magnitude = Math.abs(delta);
      if (!magnitude || magnitude < .3) return false;
      const direction = Math.sign(delta);
      const gap = time - this.wheelTime;
      const sinceStep = time - this.wheelStep;
      if (gap >= 150) {
        this.wheelArmed = true;
        this.wheelSum = this.wheelEnvelope = this.wheelPeak = this.wheelEvents = 0;
        this.wheelRiseOnly = false;
        this.wheelReverseSum = 0;
        this.wheelReverseEvents = 0;
        this.wheelTravel = 0;
        this.wheelSteps = 0;
      }
      const envelope = this.wheelEnvelope * Math.exp(-gap / 550);
      const rising = magnitude > envelope * 1.2;
      this.wheelTime = time;
      this.wheelEnvelope = Math.max(envelope, magnitude);
      if (!this.wheelArmed) {
        // A new, substantial opposite stroke must interrupt immediately. Tiny
        // alternating momentum samples must not unlock the gesture gate.
        this.wheelReverseSum = direction !== this.wheelDirection ? this.wheelReverseSum + magnitude : 0;
        this.wheelReverseEvents = direction !== this.wheelDirection ? this.wheelReverseEvents + 1 : 0;
        const reversing = direction !== this.wheelDirection &&
          ((magnitude >= Math.max(8, this.wheelPeak * .35) &&
            this.wheelReverseSum >= Math.max(24, this.wheelPeak * .45)) ||
           (this.wheelReverseEvents >= 3 && this.wheelReverseSum >= Math.max(24, this.wheelPeak * .6)));
        this.wheelEvents++;
        this.wheelPeak = Math.max(this.wheelPeak, magnitude);
        // Active high-energy swipe travel: allows deliberate long/fast swipes
        // to advance proportionally across several discs while still ignoring
        // low-energy decaying trackpad inertia tails.
        if (direction === this.wheelDirection && magnitude >= 45 && magnitude >= this.wheelPeak * .52) {
          this.wheelTravel += magnitude;
        } else if (direction !== this.wheelDirection) {
          this.wheelTravel = 0;
        }
        const fastTravel = direction === this.wheelDirection &&
          this.wheelSteps < 6 && sinceStep >= 75 && this.wheelTravel >= 210;
        const paused = gap >= 130;
        const detent = gap >= 34 && this.wheelEvents <= 2 && sinceStep >= 90 && magnitude >= this.wheelPeak;
        const flick = rising && sinceStep >= 190;
        const sustained = sinceStep >= 480 && this.wheelEnvelope >= this.wheelPeak * .8;
        if (!(reversing || fastTravel || paused || detent || flick || sustained)) return true;
        if (fastTravel && !reversing) {
          this.wheelTravel = Math.max(0, this.wheelTravel - 210);
          this.wheelSteps++;
          this.wheelStep = time;
          this.wheelEvents = 0;
          this.step(direction, "wheel");
          return true;
        }
        this.wheelArmed = true;
        this.wheelSum = 0;
        this.wheelTravel = 0;
        this.wheelRiseOnly = !(reversing || paused || detent || sustained);
      }
      if (direction !== this.wheelDirection) {
        this.wheelSum = 0;
        this.wheelTravel = 0;
        this.wheelSteps = 0;
      }
      this.wheelDirection = direction;
      this.wheelSum += Math.min(24, this.wheelRiseOnly ? Math.max(0, magnitude - envelope) : magnitude);
      if (this.wheelSum < 6) return true;
      this.wheelArmed = false;
      this.wheelRiseOnly = false;
      this.wheelSum = 0;
      this.wheelReverseSum = 0;
      this.wheelReverseEvents = 0;
      this.wheelTravel = 0;
      this.wheelSteps = 1;
      this.wheelEvents = 0;
      this.wheelPeak = magnitude;
      this.wheelStep = time;
      this.step(direction, "wheel");
      return true;
    }
    tick(time) {
      this.frame = 0;
      if (this.reduced()) return this.jump(Math.round(this.target));
      const dt = Math.min(.05, Math.max(0, (time - this.lastFrame) / 1000));
      this.lastFrame = time;
      const before = this.position;
      if (this.mode === "tween") {
        const progress = Math.min(1, (time - this.start) / (this.duration * 1000));
        const ease = glide(progress);
        this.position = this.from + (this.target - this.from) * ease;
        if (progress === 1) this.mode = "idle";
      }
      const speed = dt ? (this.position - before) / dt : 0;
      // Pointer input is sampled between frames, so use its measured velocity.
      const desiredFlow = this.mode === "drag" ? (time - this.lastInput < 80 ? this.velocity : 0) : speed;
      this.flow += (desiredFlow - this.flow) * (1 - Math.exp(-dt * (Math.abs(desiredFlow) > Math.abs(this.flow) ? 14 : 6)));
      if (Math.abs(this.flow) < .01) this.flow = 0;
      const residual = this.render(this.position, { dt, flow: this.flow,
        immediate: false, dragging: this.mode === "drag" });
      if ((this.mode !== "idle" && this.mode !== "drag") || residual || this.flow) {
        this.frame = this.raf(next => this.tick(next));
      }
    }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = RecordMotion;
  else root.RecordMotion = RecordMotion;
})(globalThis);
