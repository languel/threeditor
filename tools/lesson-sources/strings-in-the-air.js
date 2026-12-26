// Strings in the Air. Swipe a fingertip across a string to pluck it, or into a pad to strike it.
// Every child named "String…" or "Pad…" is playable: move, turn, scale or duplicate them to retune.
// @param key = "D"
// @options key = ["C","C♯","D","E♭","E","F","F♯","G","A♭","A","B♭","B"]
// @param scale = "minor pentatonic"
// @options scale = ["major pentatonic","minor pentatonic","major","natural minor","dorian","mixolydian","harmonic minor","hirajoshi","in-sen","whole tone","chromatic"]
// @param octave = 3 (1..5)
// @param strings = "Steel harp"
// @options strings = ["Steel harp","Nylon guitar","Acoustic bass","Koto","Mandolin","Muted pizzicato","Ethereal drone"]
// @param pads = "Tapan"
// @options pads = ["Tapan","Darbuka","Tabla","Djembe","Taiko","Marimba","Vibraphone","Glass","Bell"]
// @param sustain = 3.5 (0.5..8)
// @slider sustain
// @param reverb = 0.3 (0..1)
// @slider reverb
// @param volume = 0.8 (0..1)
// @slider volume
// @param fingers = "Index"
// @options fingers = ["Index","All"]
// @param camera_brightness = 0.4 (0..1)
// @slider camera_brightness
// @label camera_brightness = "Camera brightness"
// @param mirror = true
// @param labels = true
// @label labels = "Note names"
// @param playPreview = false
// @label playPreview = "Play preview aloud"

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const COLORS = ['#f06565', '#f0a865', '#e8e865', '#9ee865', '#65e880', '#65e8c4', '#65c4e8', '#6580e8', '#9e65e8', '#e865e8', '#e865a8', '#f06584'];
const SCALES = {
  'major pentatonic': [0, 2, 4, 7, 9], 'minor pentatonic': [0, 3, 5, 7, 10], 'major': [0, 2, 4, 5, 7, 9, 11],
  'natural minor': [0, 2, 3, 5, 7, 8, 10], 'dorian': [0, 2, 3, 5, 7, 9, 10], 'mixolydian': [0, 2, 4, 5, 7, 9, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11], 'hirajoshi': [0, 2, 3, 7, 8], 'in-sen': [0, 1, 5, 7, 10],
  'whole tone': [0, 2, 4, 6, 8, 10], 'chromatic': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
};
// ring: sustain multiplier, damp: darker, bright: pluck noise, comb: pluck position, body: low resonance
const STRINGS = {
  'Steel harp': { ring: 1.1, damp: -0.06, bright: 0.85, comb: 1, body: 0.2, gain: 1 },
  'Nylon guitar': { ring: 0.9, damp: 0.12, bright: 0.5, comb: 0.85, body: 0.68, gain: 1.05 },
  'Acoustic bass': { ring: 1.3, damp: 0.16, bright: 0.38, comb: 0.65, body: 0.9, gain: 1.25 },
  'Koto': { ring: 0.6, damp: -0.08, bright: 0.96, comb: 1, body: 0.15, gain: 1.05 },
  'Mandolin': { ring: 0.7, damp: -0.12, bright: 0.92, comb: 0.95, body: 0.35, gain: 0.95 },
  'Muted pizzicato': { ring: 0.26, damp: 0.22, bright: 0.42, comb: 0.55, body: 0.55, gain: 1.15 },
  'Ethereal drone': { ring: 2.1, damp: -0.14, bright: 0.55, comb: 0.4, body: 0.45, gain: 0.9 }
};
// modes: overtone ratios, ring: seconds, drop: falling pitch of a skin, mallet: noise of the hit
const PADS = {
  'Tapan': { modes: [1, 1.59, 2.14, 2.65, 3.15], ring: 1.3, drop: 0.16, mallet: 0.72, gain: 1.25 },
  'Darbuka': { modes: [1, 1.82, 2.68, 3.45, 4.32, 5.18], ring: 0.3, drop: 0.14, mallet: 0.84, gain: 1.15 },
  'Tabla': { modes: [1, 2, 2.98, 4.02, 5.05], ring: 1.6, drop: 0.11, mallet: 0.58, gain: 1.15 },
  'Djembe': { modes: [1, 1.63, 2.35, 3.08, 3.89], ring: 0.55, drop: 0.19, mallet: 0.7, gain: 1.2 },
  'Taiko': { modes: [1, 1.594, 2.136, 2.296, 2.653, 2.918], ring: 0.7, drop: 0.18, mallet: 0.85, gain: 1.3 },
  'Marimba': { modes: [1, 3.93, 9.97], ring: 0.95, drop: 0, mallet: 0.44, gain: 1.1 },
  'Vibraphone': { modes: [1, 2.756, 5.404, 8.933], ring: 3.4, drop: 0, mallet: 0.24, gain: 1 },
  'Glass': { modes: [1, 2.32, 4.25, 6.63, 9.38], ring: 4.6, drop: 0, mallet: 0.28, gain: 0.95 },
  'Bell': { modes: [0.5, 1, 1.183, 1.506, 2, 2.514, 2.662, 3.011], ring: 8, drop: 0, mallet: 0.72, gain: 1.05 }
};
const BONES = [0, 1, 1, 2, 2, 3, 3, 4, 0, 5, 5, 6, 6, 7, 7, 8, 5, 9, 9, 10, 10, 11, 11, 12, 9, 13, 13, 14, 14, 15, 15, 16, 13, 17, 17, 18, 18, 19, 19, 20, 0, 17];
const OPEN_HAND = [[0, 0], [-0.05, -0.02], [-0.09, -0.06], [-0.12, -0.1], [-0.14, -0.13], [-0.035, -0.13], [-0.04, -0.19], [-0.042, -0.23], [-0.045, -0.27],
  [0, -0.135], [0, -0.16], [0, -0.13], [0, -0.1], [0.03, -0.125], [0.03, -0.15], [0.03, -0.12], [0.03, -0.09], [0.055, -0.105], [0.06, -0.125], [0.057, -0.1], [0.055, -0.08]];
const SEGMENTS = 96, GRAB_MS = 750, NEW_STRING_MS = 1200, HUSH_SECONDS = 1.6;

const root = this, bus = player.streams;
const editing = typeof player.requestRender === 'function'; // the edit viewport, where hands must not change the project
const hasDocument = typeof document !== 'undefined';
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

let clock = 0, air = null, soundHint = null, screen = null, lastFrame, pinchBoth = 0, hushing = 0, pointer = null, pointerAt = -1e9, liveAt = -1e9;
let stage = { w: 6.4, h: 3.6, x: 0, y: 0 };
const parts = new Map(); // playable object -> runtime state
const cooldown = new Map();
const newHand = () => ({ present: false, pts: null, tips: {}, time: 0, scale: 1, pinch: false, grab: null, hold: 0, target: null, grace: 0 });
const hands = [newHand(), newHand()], demo = newHand();

// ── Tuning: a string's height sets its note and its tilt the tone; a bigger pad is lower ──────────

function noteAt(degree, octave) {
  const steps = SCALES[params.scale] || SCALES['minor pentatonic'], n = steps.length;
  return clamp(12 * (octave + 2 + Math.floor(degree / n)) + Math.max(0, NAMES.indexOf(params.key)) + steps[((degree % n) + n) % n], 12, 108);
}

function tune(part) {
  const { object } = part, n = (SCALES[params.scale] || SCALES['minor pentatonic']).length, octave = Math.round(params.octave);
  part.center = { x: object.position.x, y: object.position.y };
  part.pan = clamp((object.position.x - stage.x) / (stage.w / 2), -1, 1) * 0.8;
  if (part.pad) {
    part.r = Math.abs(object.scale.x);
    part.midi = noteAt(Math.round((1 - part.r / Math.min(stage.w, stage.h) / 0.08) * n), octave - 1);
  } else {
    const angle = object.rotation.z, half = Math.abs(object.scale.y) / 2;
    part.dir = { x: -Math.sin(angle), y: Math.cos(angle) };
    part.a = { x: part.center.x - part.dir.x * half, y: part.center.y - part.dir.y * half };
    part.b = { x: part.center.x + part.dir.x * half, y: part.center.y + part.dir.y * half };
    part.length = half * 2;
    part.damp = 0.06 + 0.34 * Math.abs(part.dir.y);
    part.midi = noteAt(Math.round((part.center.y - stage.y) / (stage.h / 2) * n), octave);
  }
  if (part.shown === part.midi + '' + params.labels) return false;
  const changed = part.shown !== undefined;
  part.shown = part.midi + '' + params.labels;
  part.color = new THREE.Color(COLORS[part.midi % 12]);
  for (const item of [object, ...part.lines, ...part.dots]) item.material.color.copy(part.color);
  setLabel(part.label, params.labels ? NAMES[part.midi % 12] + (Math.floor(part.midi / 12) - 2) : '', '#' + part.color.getHexString());
  return changed;
}

// ── Sound, on the audio context shared by every instrument (Streams → Enable instrument sound) ─────

let rack = null;
const voices = new Set();
const running = () => bus.audio?.state === 'running';

function sound() {
  if (!running()) return null;
  const ac = bus.audio;
  if (rack?.ac === ac) return rack;
  const input = ac.createGain(), tone = ac.createBiquadFilter(), send = ac.createGain(), room = ac.createConvolver();
  const master = ac.createGain(), limit = ac.createDynamicsCompressor();
  const impulse = ac.createBuffer(2, ac.sampleRate * 3, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2 * Math.min(1, i / 400);
  }
  room.buffer = impulse;
  tone.type = 'lowpass';
  tone.frequency.value = 18000;
  send.gain.value = params.reverb;
  master.gain.value = params.volume;
  limit.threshold.value = -16; limit.ratio.value = 4; limit.attack.value = 0.003;
  input.connect(tone).connect(master).connect(limit).connect(ac.destination);
  tone.connect(send).connect(room).connect(master);
  return rack = { ac, input, tone, send, master, limit, nodes: [input, tone, send, room, master, limit] };
}

// Follow the sliders and map.brightness, which a route feeds from the height of the hand.
function mixSound() {
  const r = sound();
  if (!r) return;
  const now = r.ac.currentTime, brightness = clamp(bus.get('map.brightness') ?? 1);
  r.send.gain.setTargetAtTime(params.reverb, now, 0.03);
  r.master.gain.setTargetAtTime(params.volume, now, 0.03);
  r.tone.frequency.setTargetAtTime(500 * 36 ** brightness, now, 0.05);
}

function voice(source, out, seconds, level) {
  const { ac, input } = rack, pan = ac.createStereoPanner();
  pan.pan.value = level.pan;
  out.connect(pan).connect(input);
  const v = { out, pan, source };
  if (voices.size >= 28) fade(voices.values().next().value, 0.08);
  voices.add(v);
  source.onended = () => { voices.delete(v); out.disconnect(); pan.disconnect(); };
}

function fade(v, seconds) {
  const now = v.out.context.currentTime, gain = v.out.gain;
  voices.delete(v);
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(Math.max(0.0001, gain.value), now);
  gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  try { v.source.stop(now + seconds + 0.02); } catch { /* it already ended */ }
}

// Karplus–Strong: a burst of noise circulating in a delay line one period long.
function soundString(part, position, velocity, seconds) {
  const r = sound();
  if (!r) return;
  const { ac } = r, look = STRINGS[params.strings] || STRINGS['Steel harp'], rate = ac.sampleRate;
  const k = clamp(part.damp + look.damp, 0.02, 0.5), frequency = 440 * 2 ** ((part.midi - 69) / 12), period = rate / frequency;
  const size = Math.max(2, Math.floor(period - k - 0.1)), rest = period - k - size, allpass = (1 - rest) / (1 + rest); // the allpass tunes the fraction
  const loss = 10 ** (-3 / (seconds * frequency)), length = Math.ceil(Math.min(seconds * 1.05 + 0.1, 12) * rate);
  const buffer = ac.createBuffer(1, length, rate), out = buffer.getChannelData(0);
  const noise = new Float32Array(size), line = new Float32Array(size), bright = clamp((0.12 + 0.85 * velocity) * look.bright, 0.04, 1);
  let low = 0, mean = 0, peak = 1e-6;
  for (let i = 0; i < size; i++) noise[i] = low += bright * (Math.random() * 2 - 1 - low); // a softer pluck is darker
  const at = Math.max(1, Math.round(clamp(position, 0.04, 0.96) * size));
  for (let i = 0; i < size; i++) mean += (line[i] = noise[i] - look.comb * noise[(i + at) % size]) / size; // where it is plucked
  for (let i = 0; i < size; i++) peak = Math.max(peak, Math.abs(line[i] -= mean));
  let p = 0, previous = 0, x1 = 0, y1 = 0;
  for (let i = 0; i < length; i++) {
    const value = line[p] / (i < size ? peak : 1);
    out[i] = value;
    const averaged = (1 - k) * value + k * previous;
    previous = value;
    y1 = allpass * averaged + x1 - allpass * y1;
    x1 = averaged;
    line[p] = loss * y1;
    p = (p + 1) % size;
  }
  const tail = Math.min(length, Math.floor(0.05 * rate));
  for (let i = 0; i < tail; i++) out[length - 1 - i] *= i / tail;
  const source = ac.createBufferSource(), body = ac.createBiquadFilter(), gain = ac.createGain();
  source.buffer = buffer;
  body.type = 'peaking'; body.frequency.value = 220; body.Q.value = 2.2; body.gain.value = look.body * 9;
  gain.gain.value = 0.3 * look.gain * (0.25 + 0.75 * velocity);
  source.connect(body).connect(gain);
  voice(source, gain, seconds, part);
  source.start();
}

// Modal synthesis: decaying sines at the drum's overtones, plus the noise of the hit. The rim is brighter.
function soundPad(part, radius, velocity) {
  const r = sound();
  if (!r) return;
  const { ac } = r, look = PADS[params.pads] || PADS.Tapan, frequency = 440 * 2 ** ((part.midi - 69) / 12), now = ac.currentTime + 0.003;
  const rim = look.drop > 0 && radius > 0.72, ring = look.ring * params.sustain / 3.5, out = ac.createGain();
  out.gain.value = 0.2 * look.gain * (0.3 + 0.7 * velocity);
  let longest = null, longestTime = 0;
  look.modes.forEach((ratio, i) => {
    const f = frequency * ratio;
    if (f > ac.sampleRate * 0.45) return;
    const level = (i ? (0.2 + 0.8 * radius) * (0.4 + 0.6 * velocity) / Math.sqrt(i + 1) : 1 - 0.55 * radius) * (rim ? (i ? 1.48 : 0.35) : 1);
    const seconds = Math.max(0.05, ring / ratio ** 0.7), osc = ac.createOscillator(), gain = ac.createGain();
    osc.frequency.setValueAtTime(f * (1 + look.drop), now);
    osc.frequency.exponentialRampToValueAtTime(f, now + (rim ? 0.045 : 0.09));
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + seconds + 0.05);
    if (seconds > longestTime) { longest = osc; longestTime = seconds; }
  });
  const count = Math.floor(ac.sampleRate * 0.03), buffer = ac.createBuffer(1, count, ac.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < count; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / count) ** 3;
  const hit = ac.createBufferSource(), band = ac.createBiquadFilter(), hitGain = ac.createGain();
  hit.buffer = buffer;
  band.type = 'bandpass'; band.frequency.value = Math.min(frequency * (1.2 + 5 * look.mallet) * (rim ? 1.75 : 1), 11000);
  hitGain.gain.value = velocity * (look.drop ? 1.35 : 0.6) * (0.1 + 1.6 * look.mallet);
  hit.connect(band).connect(hitGain).connect(out);
  hit.start(now);
  voice(longest, out, longestTime, part);
}

function play(part, position, velocity, preview = false) {
  const seconds = part.pad ? PADS[params.pads]?.ring || 1 : clamp(params.sustain * (STRINGS[params.strings]?.ring || 1) * (1 - 0.45 * part.damp), 0.3, 14);
  part.hit = { at: clock, position, velocity, seconds };
  if (!preview || params.playPreview) part.pad ? soundPad(part, position, velocity) : soundString(part, position, velocity, seconds);
  bus.emit(part.pad ? 'pad.strike' : 'string.pluck', { value: velocity, note: part.midi, name: part.object.name }, preview);
}

function hush() {
  for (const v of [...voices]) fade(v, HUSH_SECONDS);
  for (const part of parts.values()) if (part.hit) part.hit.seconds = Math.min(part.hit.seconds, HUSH_SECONDS);
}

// ── Playing ───────────────────────────────────────────────────────────────────────────────────────

function crossing(p, q, a, b) { // where the move p→q crosses the string ab, 0..1 along it, or -1
  const rx = q.x - p.x, ry = q.y - p.y, sx = b.x - a.x, sy = b.y - a.y, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const ax = a.x - p.x, ay = a.y - p.y, u = (ax * sy - ay * sx) / den, t = (ax * ry - ay * rx) / den;
  return u >= 0 && u <= 1 && t >= 0 && t <= 1 ? t : -1;
}

function nearest(p, a, b) { // the closest point of segment ab: its distance and place along it
  const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1));
  return { d: dist(p, mix(a, b, t)), t };
}

// Two camera samples can be far apart, so test the whole path of the fingertip.
function sweep(id, from, to, velocity, preview) {
  for (const part of parts.values()) {
    let position = -1;
    if (part.pad) {
      const { d } = nearest(part.center, from, to);
      if (dist(from, part.center) > part.r && d < part.r) position = d / part.r;
    } else {
      position = crossing(from, to, part.a, part.b);
      if (position < 0.03 || position > 0.97) position = -1;
    }
    const key = id + part.object.uuid;
    if (position < 0 || clock - (cooldown.get(key) ?? -1e9) < 160) continue;
    cooldown.set(key, clock);
    play(part, position, velocity, preview);
  }
}

function follow(hand, id, points, time, preview = false) {
  const seconds = clamp((time - hand.time) / 1000, 0.008, 0.25), fresh = !hand.present;
  hand.pts = fresh ? points : points.map((p, i) => mix(hand.pts[i], p, 0.7));
  hand.present = true;
  hand.time = time;
  const pts = hand.pts;
  hand.scale = Math.max(0.1, dist(pts[0], pts[9]));
  const closed = [12, 16, 20].every(tip => dist(pts[tip], pts[0]) < dist(pts[tip - 2], pts[0]));
  hand.fist = closed && dist(pts[8], pts[0]) < dist(pts[6], pts[0]);
  hand.point = mix(pts[4], pts[8], 0.5);
  hand.pinch = !preview && !hand.fist && dist(pts[4], pts[8]) / hand.scale < (hand.pinch ? 0.5 : 0.28);
  for (const tip of params.fingers === 'All' ? [4, 8, 12, 16, 20] : [8]) {
    const from = hand.tips[tip], to = hand.tips[tip] = pts[tip];
    if (!from || fresh || hand.pinch || hand.fist || clock < hand.grace) continue;
    const speed = dist(from, to) / seconds / hand.scale;
    if (speed > 1.4) sweep(id + tip, from, to, clamp(speed / 14, 0.16, 1), preview);
  }
}

function lose(hand) {
  if (hand.grab) release(hand);
  Object.assign(hand, newHand());
}

// Pinch and hold beside a string end, a string or a pad to move it. In Play only, so the project keeps its layout.
function take(hand) {
  const reach = Math.max(0.14, hand.scale * 0.42), p = hand.point;
  let best = null, bestD = reach;
  for (const part of parts.values()) if (!part.pad) for (const end of ['a', 'b']) {
    const d = dist(p, part[end]);
    if (d < bestD) { bestD = d; best = { part, end }; }
  }
  if (best) return best;
  for (const part of parts.values()) {
    if (part.pad ? dist(p, part.center) < part.r : nearest(p, part.a, part.b).d < reach * 0.8) return { part };
  }
  return null;
}

function stretch(part, a, b) {
  const { object } = part;
  object.position.x = (a.x + b.x) / 2;
  object.position.y = (a.y + b.y) / 2;
  object.scale.y = Math.max(0.05, dist(a, b));
  object.rotation.z = Math.atan2(a.x - b.x, b.y - a.y);
}

function carry(hand) {
  const { part, end, last } = hand.grab, p = hand.point;
  if (end) stretch(part, end === 'a' ? p : part.a, end === 'b' ? p : part.b);
  else {
    part.object.position.x += p.x - last.x;
    part.object.position.y += p.y - last.y;
  }
  hand.grab.last = p;
  if (tune(part)) play(part, 0.5, 0.25);
}

function release(hand) {
  hand.grab = null;
  hand.grace = clock + 250;
}

function grabs(delta) {
  const [a, b] = hands;
  for (const hand of hands) {
    if (hand.grab && !hand.pinch) release(hand);
    if (hand.grab) { carry(hand); continue; }
    const target = hand.present && hand.pinch ? take(hand) : null;
    hand.hold = target && target.part === hand.target?.part ? hand.hold + delta : 0;
    hand.target = target;
    if (hand.hold < GRAB_MS) continue;
    hand.grab = { ...target, last: hand.point };
    hand.hold = 0;
  }
  // Both hands pinching empty air: a new string stretches between them.
  const empty = hand => hand.present && hand.pinch && !hand.grab && !hand.target;
  pinchBoth = empty(a) && empty(b) ? pinchBoth + delta : 0;
  if (pinchBoth > NEW_STRING_MS) {
    const model = [...parts.values()].find(part => !part.pad)?.object;
    pinchBoth = 0;
    if (model) {
      const object = new THREE.Mesh(stringGeometry(), model.material.clone());
      object.name = 'String ' + ([...parts.values()].filter(part => !part.pad).length + 1);
      object.position.copy(model.position);
      stretch({ object }, a.point, b.point);
      root.add(object);
      const part = addPart(object);
      a.grab = { part, end: 'a', last: a.point };
      b.grab = { part, end: 'b', last: b.point };
      play(part, 0.5, 0.35);
    }
  }
  // Each thumb on the other hand's little finger: let everything die away.
  const touching = a.present && b.present && Math.max(dist(a.pts[4], b.pts[20]), dist(b.pts[4], a.pts[20])) < 0.35 * (a.scale + b.scale) / 2;
  const before = hushing;
  hushing = touching ? hushing + delta : 0;
  if (before <= 150 && hushing > 150) hush();
}

// ── Hands in the picture ──────────────────────────────────────────────────────────────────────────

let frameAspect = 16 / 9;
const toStage = p => { // image 0..1 to the picture plane, cropped to fill it
  const wide = frameAspect > stage.w / stage.h;
  const w = wide ? stage.h * frameAspect : stage.w, h = wide ? stage.h : stage.w / frameAspect;
  return { x: stage.x + (p.x - 0.5) * (params.mirror ? -w : w), y: stage.y + (0.5 - p.y) * h };
};

let lastSequence = 0;
function readHands() {
  let samples = ['leftHand', 'rightHand'].map(name => bus.getSample('vision.' + name + '.landmarks')).filter(sample => sample?.value?.length === 21);
  if (!samples.length) samples = [bus.getSample('vision.hand.landmarks')].filter(sample => sample?.value?.length === 21);
  if (!samples.length) { hands.forEach(hand => { if (hand.present) lose(hand); }); return false; }
  liveAt = clock;
  const sequence = Math.max(...samples.map(sample => sample.sequence));
  if (sequence === lastSequence) return true;
  lastSequence = sequence;
  let found = samples.map(sample => ({ points: sample.value.map(toStage), time: sample.time }));
  // Keep each hand in its own slot, whatever the tracker calls it from frame to frame.
  const cost = (slot, item) => !item ? 0 : hands[slot].present ? dist(hands[slot].pts[0], item.points[0]) : 1.2;
  if (cost(0, found[1]) + cost(1, found[0]) < cost(0, found[0]) + cost(1, found[1])) found = [found[1], found[0]];
  hands.forEach((hand, i) => found[i] ? follow(hand, i + ':', found[i].points, found[i].time) : hand.present && lose(hand));
  return true;
}

function previewHand() { // a silent hand that strolls over the instrument until someone plays
  const t = clock / 1000, x = 0.5 + 0.43 * Math.sin(t * 0.9), y = 0.62 + 0.3 * Math.sin(t * 1.7 + 0.6);
  follow(demo, 'demo:', OPEN_HAND.map(([dx, dy]) => ({ x: stage.x + (x + dx * 0.56 - 0.5) * stage.w, y: stage.y + (0.5 - y - dy) * stage.h })), clock, true);
}

const ray = new THREE.Raycaster();
function pointerPoint(event) {
  const canvas = renderer.domElement;
  if (event.target !== canvas) return null;
  const box = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), camera);
  ray.ray.applyMatrix4(root.matrixWorld.clone().invert());
  const { origin, direction } = ray.ray, t = -origin.z / direction.z;
  return t > 0 ? { x: origin.x + direction.x * t, y: origin.y + direction.y * t, time: event.timeStamp } : null;
}

function pointermove(event) {
  const p = pointerPoint(event), from = pointer;
  pointer = p;
  if (!p || !air) return;
  pointerAt = clock;
  if (from && p.time > from.time && p.time - from.time < 200) sweep('pointer', from, p, clamp(dist(from, p) / (p.time - from.time) * 1000 / 14, 0.25, 1));
}

function pointerdown(event) {
  const p = pointerPoint(event);
  if (!p || !air) return;
  // A click may start audio, so published pages need no extra button.
  if (!running()) { bus.audio ||= new AudioContext(); bus.audio.resume(); }
  pointer = p;
  pointerAt = clock;
  for (const part of parts.values()) if (part.pad && dist(p, part.center) < part.r) play(part, dist(p, part.center) / part.r, 0.7);
}

// ── Picture. Helpers are runtimeOnly children, which the editor never saves ───────────────────────

const helper = object => { object.userData.runtimeOnly = true; object.raycast = () => {}; object.frustumCulled = false; air.add(object); return object; };
const glow = (opacity = 1) => ({ color: 0xffffff, transparent: true, opacity, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
const stringGeometry = () => new THREE.CylinderGeometry(0.014, 0.014, 1, 6, SEGMENTS, true);

function polyline(count, Type = THREE.Line) {
  const line = helper(new Type(new THREE.BufferGeometry(), new THREE.LineBasicMaterial(glow(0))));
  line.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  return line;
}

function makeLabel(width = 0.42) {
  if (!hasDocument) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width / 0.21 * 64); canvas.height = 64;
  const sprite = helper(new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false, toneMapped: false })));
  sprite.material.map.colorSpace = THREE.SRGBColorSpace;
  sprite.scale.set(width, 0.21, 1);
  sprite.renderOrder = 5;
  return sprite;
}

function setLabel(sprite, text, color) {
  if (!sprite) return;
  sprite.visible = !!text;
  const { map } = sprite.material, g = map.image.getContext('2d'), { width, height } = map.image;
  g.clearRect(0, 0, width, height);
  g.font = '600 34px system-ui, sans-serif';
  const w = g.measureText(text).width + 32;
  g.fillStyle = 'rgba(10,10,14,.75)';
  g.beginPath(); g.roundRect((width - w) / 2, 6, w, 52, 26); g.fill();
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, width / 2, 33);
  map.needsUpdate = true;
}

function addPart(object) {
  const pad = /^pad/i.test(object.name), part = { object, pad, lines: [], dots: [] };
  if ([...parts.values()].some(other => other.object.material === object.material)) object.material = object.material.clone();
  if (!pad) {
    // Vibration moves this mesh's own vertices. A duplicate shares its geometry, so give it a copy.
    if ([...parts.values()].some(other => other.object.geometry === object.geometry)) object.geometry = object.geometry.clone();
    part.rest = object.geometry.attributes.position.array.slice();
    for (let i = 0; i < 4; i++) part.lines.push(polyline(SEGMENTS + 1)); // two echoes, two halves of the halo
    for (let i = 0; i < 2; i++) part.dots.push(helper(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial())));
  } else {
    part.lines.push(polyline(SEGMENTS + 1), polyline(SEGMENTS + 1)); // the rippling rim and the ring of sound
    part.dots.push(helper(new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial(glow(0)))));
  }
  part.label = makeLabel();
  parts.set(object, part);
  tune(part);
  return part;
}

function settle(part) { // put the saved geometry back exactly as it was
  if (!part.rest) return;
  part.object.geometry.attributes.position.array.set(part.rest);
  part.object.geometry.attributes.position.needsUpdate = true;
}

function dispose(object) {
  object.removeFromParent();
  object.geometry?.dispose();
  object.material?.map?.dispose();
  object.material?.dispose();
}

function removePart(part) {
  settle(part);
  for (const item of [...part.lines, ...part.dots, part.label]) if (item) dispose(item);
  parts.delete(part.object);
}

function draw(line, opacity, point) {
  line.visible = opacity > 0.004;
  if (!line.visible) return;
  line.material.opacity = Math.min(1, opacity);
  const position = line.geometry.attributes.position;
  for (let i = 0; i <= SEGMENTS; i++) { const p = point(i / SEGMENTS); position.setXYZ(i, p.x, p.y, 0.01); }
  position.needsUpdate = true;
}

function drawString(part) {
  const { a, b, dir, hit, object, lines } = part, age = hit ? Math.max(0, clock - hit.at) / 1000 : 99;
  let swing = hit ? hit.velocity * Math.min(0.23, part.length * 0.14) * Math.exp(-age * Math.max(1.6, 6.9 / hit.seconds)) : 0;
  if (swing < 0.001) swing = 0;
  const wave = phase => { // eight standing waves, weighted by where the string was plucked
    const amounts = [];
    for (let n = 1; n <= 8; n++) amounts.push(Math.sin(n * Math.PI * hit.position) / n * Math.exp(-age * n * (0.5 + 3 * part.damp)) *
      Math.cos(2 * Math.PI * (2.2 + clamp(part.midi - 36, 0, 48) * 0.05) * n ** 1.5 * age + phase * n));
    return u => amounts.reduce((sum, amount, i) => sum + amount * Math.sin((i + 1) * 1.5 * Math.PI * u), 0) * 1.4 * swing * Math.sin(Math.PI * u) ** 0.55;
  };
  const off = (u, d) => ({ x: a.x + (b.x - a.x) * u + dir.y * d, y: a.y + (b.y - a.y) * u - dir.x * d });
  if (swing || part.moving) {
    const shape = swing ? wave(0) : () => 0, position = object.geometry.attributes.position, shift = [];
    for (let i = 0; i <= SEGMENTS; i++) shift.push(shape(i / SEGMENTS) / (object.scale.x || 1));
    for (let i = 0; i < position.count; i++) position.array[i * 3] = part.rest[i * 3] + shift[Math.round((part.rest[i * 3 + 1] + 0.5) * SEGMENTS)];
    position.needsUpdate = true;
  }
  part.moving = swing > 0;
  for (let i = 0; i < 2; i++) {
    const shape = swing ? wave((i + 1) * 1.15) : null;
    draw(lines[i], swing ? 0.45 / (i + 1) * clamp(swing / 0.07, 0.2, 1) : 0, u => off(u, shape(u)));
    const p = age / 0.75;
    draw(lines[i + 2], p < 1 ? (1 - p) ** 2 * hit.velocity * 0.6 : 0, u => off(u, (i ? 1 : -1) * (0.04 + p * Math.min(0.45, part.length * 0.28)) * Math.sin(Math.PI * u)));
  }
  part.dots[0].position.set(a.x, a.y, 0.01);
  part.dots[1].position.set(b.x, b.y, 0.01);
  const side = dir.x > 0 ? -1 : 1;
  part.label?.position.set(part.center.x + dir.y * 0.18 * side, part.center.y - dir.x * 0.18 * side, 0.02);
}

function drawPad(part) {
  const { center, r, hit, lines, dots, label } = part, age = hit ? Math.max(0, clock - hit.at) / 1000 : 99;
  const level = hit ? hit.velocity * Math.exp(-age * 5 / Math.max(0.4, Math.min(2, hit.seconds))) : 0;
  const rim = radius => u => ({ x: center.x + radius(u) * Math.cos(u * 2 * Math.PI), y: center.y + radius(u) * Math.sin(u * 2 * Math.PI) });
  draw(lines[0], 0.8, rim(u => r * (1 + 0.1 * level * Math.cos(u * 12 * Math.PI) * Math.cos(age * 22))));
  draw(lines[1], age < 0.7 ? (1 - age / 0.7) * 0.85 : 0, rim(() => r * (1 + age * 1.15)));
  dots[0].position.set(center.x, center.y, 0.005);
  dots[0].scale.setScalar(r);
  dots[0].material.opacity = level * 0.7;
  label?.position.set(center.x, center.y, 0.02);
}

function drawHand(hand, view) {
  const visible = !!hand?.present;
  view.bones.visible = view.tips.visible = visible;
  if (!visible) return;
  const bones = view.bones.geometry.attributes.position, tips = view.tips.geometry.attributes.position;
  BONES.forEach((index, i) => bones.setXYZ(i, hand.pts[index].x, hand.pts[index].y, 0.03));
  hand.pts.forEach((p, i) => tips.setXYZ(i, p.x, p.y, 0.03));
  bones.needsUpdate = tips.needsUpdate = true;
  // The hand warms while a pinch is held, and turns gold once it has hold of something.
  const color = hand.grab ? 0xffc34d : 0xbfe9ff;
  view.bones.material.color.setHex(color);
  view.tips.material.color.setHex(color).lerp(new THREE.Color(0xffc34d), clamp(Math.max(hand.hold / GRAB_MS, pinchBoth / NEW_STRING_MS)));
  view.bones.material.opacity = hand === demo ? 0.35 : 0.7;
}

function drawCamera(mirror) {
  const frame = bus.get('video.frame'), width = frame?.videoWidth || frame?.naturalWidth || frame?.width, height = frame?.videoHeight || frame?.naturalHeight || frame?.height;
  if (!width || !height) { if (screen) screen.visible = false; lastFrame = undefined; return; }
  frameAspect = width / height;
  if (!hasDocument || !mirror) return;
  if (!screen) {
    const canvas = document.createElement('canvas');
    canvas.width = 960; canvas.height = 540;
    screen = helper(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), toneMapped: false })));
    screen.material.map.colorSpace = THREE.SRGBColorSpace;
  }
  screen.visible = true;
  screen.position.set(stage.x, stage.y, mirror.position.z + 0.01);
  screen.scale.set(stage.w, stage.h, 1);
  screen.material.color.setScalar(params.camera_brightness);
  const time = bus.getSample('video.time')?.sequence;
  if (time === lastFrame) return;
  lastFrame = time;
  const { map } = screen.material, canvas = map.image, g = canvas.getContext('2d'), zoom = Math.max(canvas.width / width, canvas.height / height);
  g.setTransform(params.mirror ? -zoom : zoom, 0, 0, zoom, canvas.width / 2, canvas.height / 2);
  g.drawImage(frame, -width / 2, -height / 2, width, height);
  map.needsUpdate = true;
}

let views = [];
function setup() {
  air = new THREE.Group();
  air.name = 'Air';
  air.userData.runtimeOnly = true;
  root.add(air);
  views = [0, 1].map(() => {
    const bones = polyline(BONES.length, THREE.LineSegments), tips = helper(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ ...glow(0.9), size: 0.06 })));
    tips.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(63), 3));
    return { bones, tips };
  });
  soundHint = editing ? null : makeLabel(2.4);
  setLabel(soundHint, 'Click the scene to turn on sound', '#ffffff');
}

function update(event) {
  clock = event.time;
  if (!air) setup();
  const mirror = root.getObjectByName('Camera mirror');
  if (mirror) stage = { w: mirror.geometry.parameters.width * Math.abs(mirror.scale.x), h: mirror.geometry.parameters.height * Math.abs(mirror.scale.y), x: mirror.position.x, y: mirror.position.y };
  const playable = root.children.filter(child => child.isMesh && child.visible && /^(string|pad)/i.test(child.name));
  for (const part of [...parts.values()]) if (!playable.includes(part.object)) removePart(part);
  for (const object of playable) parts.has(object) ? tune(parts.get(object)) : addPart(object);

  drawCamera(mirror);
  const live = readHands();
  if (!editing) grabs(event.delta);
  if (!live && clock - liveAt > 1500 && clock - pointerAt > 4000) previewHand();
  else if (demo.present) lose(demo);
  mixSound();

  for (const part of parts.values()) part.pad ? drawPad(part) : drawString(part);
  drawHand(demo.present ? demo : hands[0], views[0]);
  drawHand(hands[1], views[1]);
  if (soundHint) {
    soundHint.visible = !running();
    soundHint.position.set(stage.x, stage.y - stage.h / 2 + 0.16, 0.05);
  }
}

function setParameters(next) { Object.assign(params, next); }

function stop() {
  for (const v of [...voices]) fade(v, 0.1);
  if (rack) { const { nodes } = rack; rack = null; setTimeout(() => nodes.forEach(node => node.disconnect()), 200); }
  for (const part of [...parts.values()]) removePart(part);
  for (const hand of [...hands, demo]) Object.assign(hand, newHand());
  if (air) { for (const child of [...air.children]) dispose(child); air.removeFromParent(); }
  air = screen = soundHint = pointer = null;
  cooldown.clear();
}
