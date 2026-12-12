// three-drape 0.1.0 — NeDO cloth for three.js on WebGPU, bundled as one ES module.
// Source: https://github.com/serdarozturk/three-drape at 4628a8e712a8c31d9dad0fe64213ad9bba48998c
// Built with: bun build src/index.ts --format=esm --target=browser --external three
// Apache License 2.0, see LICENSE and NOTICE in this folder. Derived from NeDO (Apache-2.0),
// https://github.com/zhojyu/nedo. Do not edit by hand; rebuild from the source above.

// src/index.ts
import { Matrix4, Vector3 } from "three";

// src/body.ts
var LEAF_SIZE = 4;
var STACK_SIZE = 48;
function buildBody(positions, faces) {
  const triangleCount = faces.length / 3;
  const centroids = new Float32Array(triangleCount * 3);
  for (let t = 0;t < triangleCount; t++) {
    for (let k = 0;k < 3; k++) {
      centroids[3 * t + k] = (positions[3 * faces[3 * t] + k] + positions[3 * faces[3 * t + 1] + k] + positions[3 * faces[3 * t + 2] + k]) / 3;
    }
  }
  const order = Uint32Array.from({ length: triangleCount }, (_, t) => t);
  const links = [0, 0];
  const split = (node, begin, end, depth) => {
    if (end - begin <= LEAF_SIZE || depth >= STACK_SIZE - 2) {
      links[2 * node] = begin;
      links[2 * node + 1] = end - begin;
      return;
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = begin;i < end; i++) {
      for (let k = 0;k < 3; k++) {
        lo[k] = Math.min(lo[k], centroids[3 * order[i] + k]);
        hi[k] = Math.max(hi[k], centroids[3 * order[i] + k]);
      }
    }
    const axis = hi[0] - lo[0] >= hi[1] - lo[1] && hi[0] - lo[0] >= hi[2] - lo[2] ? 0 : hi[1] - lo[1] >= hi[2] - lo[2] ? 1 : 2;
    order.subarray(begin, end).sort((a, b) => centroids[3 * a + axis] - centroids[3 * b + axis]);
    const middle = begin + end >> 1;
    const child = links.length / 2;
    links.push(0, 0, 0, 0);
    links[2 * node] = child;
    links[2 * node + 1] = 0;
    split(child, begin, middle, depth + 1);
    split(child + 1, middle, end, depth + 1);
  };
  if (triangleCount > 0)
    split(0, 0, triangleCount, 0);
  const sorted = new Uint32Array(triangleCount * 3);
  for (let i = 0;i < triangleCount; i++) {
    for (let k = 0;k < 3; k++)
      sorted[3 * i + k] = faces[3 * order[i] + k];
  }
  const nodeCount = links.length / 2;
  const body = {
    vertexCount: positions.length / 3,
    faces: sorted,
    nodeCount,
    boxes: new Float32Array(nodeCount * 16),
    links: Uint32Array.from(links),
    margins: new Float32Array(positions.length / 3),
    maxMargin: 0,
    nodeMargins: new Float32Array(nodeCount),
    version: 0,
    chained: false
  };
  refitBody(body, positions, positions);
  return body;
}
function fitMargins(body) {
  const { links, faces, margins, nodeMargins } = body;
  for (let node = body.nodeCount - 1;node >= 0; node--) {
    const first = links[2 * node], count = links[2 * node + 1];
    let largest = 0;
    if (count === 0)
      largest = Math.max(nodeMargins[first], nodeMargins[first + 1]);
    else
      for (let i = 3 * first;i < 3 * (first + count); i++)
        largest = Math.max(largest, margins[faces[i]]);
    nodeMargins[node] = largest;
  }
  body.maxMargin = body.nodeCount ? nodeMargins[0] : 0;
  body.version++;
}
function refitBody(body, from, to, chained = false) {
  const { boxes, links, faces } = body;
  body.chained = chained;
  if (chained) {
    for (let o = 0;o < boxes.length; o += 16) {
      boxes[o] = boxes[o + 8];
      boxes[o + 1] = boxes[o + 9];
      boxes[o + 2] = boxes[o + 10];
      boxes[o + 4] = boxes[o + 12];
      boxes[o + 5] = boxes[o + 13];
      boxes[o + 6] = boxes[o + 14];
    }
  }
  for (let pose = chained ? 1 : 0;pose < 2; pose++) {
    const positions = pose ? to : from;
    for (let node = body.nodeCount - 1 | 0;node >= 0; node = node - 1 | 0) {
      const first = links[2 * node] | 0, count = links[2 * node + 1] | 0;
      const o = 16 * node + 8 * pose | 0;
      let lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity;
      if (count === 0) {
        const c = 16 * first + 8 * pose | 0, d = c + 16 | 0;
        boxes[o] = Math.min(boxes[c], boxes[d]);
        boxes[o + 1] = Math.min(boxes[c + 1], boxes[d + 1]);
        boxes[o + 2] = Math.min(boxes[c + 2], boxes[d + 2]);
        boxes[o + 4] = Math.max(boxes[c + 4], boxes[d + 4]);
        boxes[o + 5] = Math.max(boxes[c + 5], boxes[d + 5]);
        boxes[o + 6] = Math.max(boxes[c + 6], boxes[d + 6]);
        continue;
      }
      const end = 3 * (first + count) | 0;
      for (let i = 3 * first | 0;i < end; i = i + 1 | 0) {
        const v = 3 * faces[i] | 0;
        const x = positions[v], y = positions[v + 1], z = positions[v + 2];
        lx = Math.min(lx, x);
        hx = Math.max(hx, x);
        ly = Math.min(ly, y);
        hy = Math.max(hy, y);
        lz = Math.min(lz, z);
        hz = Math.max(hz, z);
      }
      boxes[o] = lx - 0.000002 * (1 + Math.abs(lx));
      boxes[o + 1] = ly - 0.000002 * (1 + Math.abs(ly));
      boxes[o + 2] = lz - 0.000002 * (1 + Math.abs(lz));
      boxes[o + 4] = hx + 0.000002 * (1 + Math.abs(hx));
      boxes[o + 5] = hy + 0.000002 * (1 + Math.abs(hy));
      boxes[o + 6] = hz + 0.000002 * (1 + Math.abs(hz));
    }
  }
  body.version++;
}
function closestOnTriangle(a, b, c, p, out) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const normal = cross(ab, ac);
  const areaSq = dot(normal, normal);
  if (areaSq > 0) {
    const v = dot(cross(ap, ac), normal) / areaSq;
    const w = dot(cross(ab, ap), normal) / areaSq;
    const u = 1 - v - w;
    if (Math.min(u, v, w) >= 0) {
      for (let k = 0;k < 3; k++)
        out[k] = a[k] + v * ab[k] + w * ac[k];
      out[3] = u;
      out[4] = v;
      out[5] = w;
      return;
    }
  }
  const corners = [a, b, c];
  let best = dot(ap, ap);
  out[0] = a[0];
  out[1] = a[1];
  out[2] = a[2];
  out[3] = 1;
  out[4] = 0;
  out[5] = 0;
  for (let i = 0;i < 3; i++) {
    const j = (i + 1) % 3;
    const from = corners[i], edge = [corners[j][0] - from[0], corners[j][1] - from[1], corners[j][2] - from[2]];
    const lengthSq = dot(edge, edge);
    if (!(lengthSq > 0))
      continue;
    const t = Math.min(Math.max(((p[0] - from[0]) * edge[0] + (p[1] - from[1]) * edge[1] + (p[2] - from[2]) * edge[2]) / lengthSq, 0), 1);
    const q = [from[0] + t * edge[0], from[1] + t * edge[1], from[2] + t * edge[2]];
    const distance = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (distance < best) {
      best = distance;
      out[0] = q[0];
      out[1] = q[1];
      out[2] = q[2];
      out[3] = out[4] = out[5] = 0;
      out[3 + i] = 1 - t;
      out[3 + j] = t;
    }
  }
}
function queryBody(frame, p, reach, out, useTree = true, resting = 0, before) {
  const { body, from, to, start, end } = frame;
  const { faces, boxes, links, margins, nodeMargins } = body;
  let bestSq = reach * reach, bestFacing = -1, found = false;
  const near = reach - body.maxMargin;
  let restingSq = resting > 0 ? (resting + body.maxMargin) ** 2 : -1, rests = false;
  const matters = (node, gapSq) => {
    const slack = (limit) => (limit + nodeMargins[node]) ** 2 * (1 + 0.00001) + 0.000000000001;
    return gapSq <= bestSq * (1 + 0.00001) + 0.000000000001 && gapSq <= slack(near) || resting > 0 && gapSq <= slack(resting);
  };
  const candidate = new Float64Array(11), nearest = new Float64Array(11), rested = new Float64Array(11);
  const opposite = new Float64Array(11);
  let nearestClose = false, hasOpposite = false, oppositeSq = 0;
  const barred = new Float64Array(11);
  let hasBarred = false, barredSq = bestSq;
  const opposes = (a, b) => a[3] * b[3] + a[4] * b[4] + a[5] * b[5] < BODY_OPPOSED && a[9] + b[9] > 0;
  const corner = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const hit = [0, 0, 0, 0, 0, 0];
  const test = (t) => {
    for (let c2 = 0;c2 < 3; c2++) {
      const v = 3 * faces[3 * t + c2];
      for (let k = 0;k < 3; k++)
        corner[c2][k] = from[v + k] + (to[v + k] - from[v + k]) * start;
    }
    const [a, b, c] = corner;
    closestOnTriangle(a, b, c, p, hit);
    const rel = [p[0] - hit[0], p[1] - hit[1], p[2] - hit[2]];
    const distanceSq = rel[0] * rel[0] + rel[1] * rel[1] + rel[2] * rel[2];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const area = Math.hypot(n[0], n[1], n[2]), distance = Math.sqrt(distanceSq);
    const along = n[0] * rel[0] + n[1] * rel[1] + n[2] * rel[2];
    const facing = area > 0 ? distance > 0.0000001 ? Math.abs(along) / (area * distance) : 1 : 0;
    const side = along < 0 ? -1 : 1;
    const margin = hit[3] * margins[faces[3 * t]] + hit[4] * margins[faces[3 * t + 1]] + hit[5] * margins[faces[3 * t + 2]];
    for (let k = 0;k < 3; k++) {
      candidate[k] = hit[k];
      candidate[3 + k] = distance > 0.0000001 ? side * rel[k] / distance : area > 0 ? n[k] / area : k === 1 ? 1 : 0;
      candidate[6 + k] = 0;
      for (let c2 = 0;c2 < 3; c2++)
        candidate[6 + k] += hit[3 + c2] * (to[3 * faces[3 * t + c2] + k] - from[3 * faces[3 * t + c2] + k]) * (end - start);
    }
    candidate[9] = distance > 0.0000001 ? side * distance : 0;
    candidate[10] = margin;
    if (before && candidate[9] < 0 && candidate[3] * before[0] + candidate[4] * before[1] + candidate[5] * before[2] < 0) {
      if (distanceSq < barredSq && distance - margin < near) {
        barredSq = distanceSq;
        barred.set(candidate);
        hasBarred = true;
      }
      return;
    }
    const close = resting > 0 && distance - margin <= resting;
    if (close && along > 0 && facing > RESTING_FACING && distanceSq < restingSq) {
      restingSq = distanceSq;
      rests = true;
      rested.set(candidate);
    }
    const tolerance = 0.00001 * bestSq + 0.000000000001;
    const wins = (distanceSq < bestSq - tolerance || found && distanceSq <= bestSq + tolerance && facing > bestFacing) && distance - margin < near;
    if (wins) {
      if (found && nearestClose && opposes(nearest, candidate) && (!hasOpposite || !opposes(opposite, candidate) || bestSq < oppositeSq)) {
        opposite.set(nearest);
        oppositeSq = bestSq;
        hasOpposite = true;
      } else if (hasOpposite && !opposes(opposite, candidate)) {
        hasOpposite = false;
      }
      found = true;
      bestSq = distanceSq;
      bestFacing = facing;
      nearest.set(candidate);
      nearestClose = close;
    } else if (close && found && opposes(candidate, nearest) && (!hasOpposite || distanceSq < oppositeSq)) {
      opposite.set(candidate);
      oppositeSq = distanceSq;
      hasOpposite = true;
    }
  };
  const finish = () => {
    if (!found && !rests && !hasBarred)
      return false;
    let chosen = rests ? rested : found ? nearest : barred;
    let margin = chosen[10];
    const other = rests && found && opposes(rested, nearest) ? nearest : hasOpposite && opposes(opposite, chosen) ? opposite : null;
    if (other) {
      const gap = chosen[9] + other[9];
      const limit = Math.max(gap / 2, Math.min(chosen[10], other[10]));
      const mine = Math.min(chosen[10], Math.max(limit, gap - other[10]));
      const theirs = Math.min(other[10], Math.max(limit, gap - chosen[10]));
      margin = mine;
      if (theirs - other[9] > mine - chosen[9]) {
        chosen = other;
        margin = theirs;
      }
    }
    for (let k = 0;k < 3; k++) {
      out[k] = chosen[k] + chosen[6 + k] + margin * chosen[3 + k];
      out[3 + k] = chosen[3 + k];
      out[6 + k] = chosen[6 + k];
    }
    return true;
  };
  if (!useTree) {
    for (let t = 0;t < faces.length / 3; t++)
      test(t);
    return finish();
  }
  if (!body.nodeCount)
    return false;
  const gapTo = (node) => {
    let gapSq = 0;
    for (let k = 0;k < 3; k++) {
      const o = 16 * node + k;
      const lo = boxes[o] + (boxes[o + 8] - boxes[o]) * start, hi = boxes[o + 4] + (boxes[o + 12] - boxes[o + 4]) * start;
      const gap = Math.max(lo - p[k], p[k] - hi, 0);
      gapSq += gap * gap;
    }
    return gapSq;
  };
  const stack = new Uint32Array(STACK_SIZE), gaps = new Float64Array(STACK_SIZE);
  let top = 1;
  gaps[0] = gapTo(0);
  while (top > 0) {
    const node = stack[--top];
    if (!matters(node, gaps[top]))
      continue;
    const first = links[2 * node], count = links[2 * node + 1];
    if (count === 0) {
      const near2 = gapTo(first), far = gapTo(first + 1);
      const swap = far < near2;
      stack[top] = swap ? first : first + 1;
      gaps[top++] = swap ? near2 : far;
      stack[top] = swap ? first + 1 : first;
      gaps[top++] = swap ? far : near2;
    } else {
      for (let t = first;t < first + count; t++)
        test(t);
    }
  }
  return finish();
}
var BODY_START_GAP = 0.95;
var BODY_RESTING = 1.5;
var RESTING_FACING = 0.7;
var BODY_OPPOSED = -0.3;
function bodyReach(contactRadius, travel, margin = 0) {
  return Math.max(0.02, 4 * contactRadius) + travel + margin;
}

// src/contact.ts
var DAT_GAMMA = 0.85;
var REFRESH_AT = 1 - 0.000001;
var EDGE_EPS = 0.00001;
var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
var scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
var at = (x, i) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
function triangleClosest(a, b, c, p) {
  const ab = sub(b, a), ac = sub(c, a);
  const normal = cross(ab, ac);
  const areaSq = dot(normal, normal);
  if (areaSq > 0) {
    const v = dot(cross(sub(p, a), ac), normal) / areaSq;
    const w = dot(cross(ab, sub(p, a)), normal) / areaSq;
    const u = 1 - v - w;
    if (Math.min(u, v, w) >= 0)
      return { point: add(a, add(scale(ab, v), scale(ac, w))), bary: [u, v, w] };
  }
  const vertices = [a, b, c];
  let point = a, bary = [1, 0, 0];
  let best = dot(sub(p, a), sub(p, a));
  for (let i = 0;i < 3; i++) {
    const j = (i + 1) % 3;
    const edge = sub(vertices[j], vertices[i]);
    const lengthSq = dot(edge, edge);
    if (!(lengthSq > 0))
      continue;
    const t = clamp(dot(sub(p, vertices[i]), edge) / lengthSq, 0, 1);
    const candidate = add(vertices[i], scale(edge, t));
    const distance = dot(sub(p, candidate), sub(p, candidate));
    if (distance < best) {
      best = distance;
      point = candidate;
      bary = [0, 0, 0];
      bary[i] = 1 - t;
      bary[j] = t;
    }
  }
  return { point, bary };
}
function segmentClosest(p1, q1, p2, q2, epsilon) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  if (a <= epsilon && e <= epsilon)
    return [0, 0];
  if (a <= epsilon)
    return [0, clamp(f / e, 0, 1)];
  const c = dot(d1, r);
  if (e <= epsilon)
    return [clamp(-c / a, 0, 1), 0];
  const b = dot(d1, d2);
  const denominator = a * e - b * b;
  let s = denominator !== 0 ? clamp((b * f - c * e) / denominator, 0, 1) : 0;
  let t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = clamp(-c / a, 0, 1);
  } else if (t > 1) {
    t = 1;
    s = clamp((b - c) / a, 0, 1);
  }
  return [s, t];
}
function pairGeometry(isVt, x0, x1, x2, x3) {
  if (isVt) {
    const { point, bary } = triangleClosest(x1, x2, x3, x0);
    return { separation: sub(x0, point), weights: [1, -bary[0], -bary[1], -bary[2]] };
  }
  const [s, t] = segmentClosest(x0, x1, x2, x3, EDGE_EPS);
  const first = add(x0, scale(sub(x1, x0), s)), second = add(x2, scale(sub(x3, x2), t));
  return { separation: sub(first, second), weights: [1 - s, s, t - 1, -t] };
}
var SMALL = 0.000000001;
var separationEps = (magnitude) => Math.max(0.000001, 4 * 0.00000011920929 * magnitude);
var pairEps = (...points) => separationEps(Math.max(1, ...points.flatMap((p) => p.map(Math.abs))));
function certify(rawN, positive, negative) {
  const length = Math.hypot(...rawN);
  if (length <= SMALL)
    return { valid: false, n: [0, 0, 0], support: negative[0], gap: 0 };
  const n = scale(rawN, 1 / length);
  const origin = negative[0];
  let positiveMin = Infinity;
  for (const p of positive)
    positiveMin = Math.min(positiveMin, dot(n, sub(p, origin)));
  let support = negative[0], negativeMax = 0;
  for (let i = 1;i < negative.length; i++) {
    const projection = dot(n, sub(negative[i], origin));
    if (projection > negativeMax) {
      negativeMax = projection;
      support = negative[i];
    }
  }
  const gap = positiveMin - negativeMax;
  return { valid: gap > 0, n, support, gap };
}
function certifyUnoriented(axis, positive, negative) {
  const forward = certify(axis, positive, negative);
  return forward.valid ? forward : certify(scale(axis, -1), positive, negative);
}
function featureCross(u, v) {
  const u2 = dot(u, u), v2 = dot(v, v);
  if (u2 <= SMALL * SMALL || v2 <= SMALL * SMALL)
    return [0, 0, 0];
  const c = cross(u, v);
  const c2 = dot(c, c);
  if (c2 <= 0.00000001 * u2 * v2)
    return [0, 0, 0];
  return scale(c, 1 / Math.sqrt(c2));
}
function closestOnSegment(p, a, b) {
  const d = sub(b, a);
  const d2 = dot(d, d);
  if (d2 <= SMALL * SMALL)
    return a;
  if (dot(sub(p, a), sub(p, a)) <= dot(sub(p, b), sub(p, b))) {
    return add(a, scale(d, clamp(dot(sub(p, a), d) / d2, 0, 1)));
  }
  return sub(b, scale(d, clamp(dot(sub(p, b), scale(d, -1)) / d2, 0, 1)));
}
function vtSeparator(v, a, b, c, eps) {
  const positive = [v], negative = [a, b, c];
  let best = certifyUnoriented(sub(v, triangleClosest(a, b, c, v).point), positive, negative);
  if (best.valid && best.gap >= 2 * eps)
    return best;
  if (!best.valid)
    best = { valid: false, n: [0, 0, 0], support: a, gap: 0 };
  const faceNormal = featureCross(sub(b, a), sub(c, a));
  const axes = [faceNormal, cross(faceNormal, sub(b, a)), cross(faceNormal, sub(c, a)), cross(faceNormal, sub(c, b))];
  for (const axis of axes) {
    const candidate = certifyUnoriented(axis, positive, negative);
    if (candidate.valid && candidate.gap > best.gap)
      best = candidate;
  }
  return best;
}
function eeSeparator(a0, a1, b0, b1, eps) {
  const positive = [a0, a1], negative = [b0, b1];
  const da = sub(a1, a0), db = sub(b1, b0);
  const [s, t] = segmentClosest(a0, a1, b0, b1, SMALL * SMALL);
  const axis0 = sub(add(a0, scale(da, s)), add(b0, scale(db, t)));
  let best = certifyUnoriented(axis0, positive, negative);
  if (best.valid && best.gap >= 2 * eps)
    return best;
  if (!best.valid)
    best = { ...best, gap: 0 };
  const da2 = dot(da, da), db2 = dot(db, db);
  const zero = [0, 0, 0];
  const axes = [
    featureCross(db, da),
    sub(a0, closestOnSegment(a0, b0, b1)),
    sub(a1, closestOnSegment(a1, b0, b1)),
    sub(closestOnSegment(b0, a0, a1), b0),
    sub(closestOnSegment(b1, a0, a1), b1),
    da2 > SMALL * SMALL ? sub(axis0, scale(da, dot(axis0, da) / da2)) : zero,
    db2 > SMALL * SMALL ? sub(axis0, scale(db, dot(axis0, db) / db2)) : zero
  ];
  for (const axis of axes) {
    const candidate = certifyUnoriented(axis, positive, negative);
    if (candidate.valid && candidate.gap > best.gap)
      best = candidate;
  }
  return best;
}
function divisionPlane(sep, positiveApproach, negativeApproach, eps) {
  let ratio = 0.5;
  if (sep.gap >= 2 * eps) {
    const total = positiveApproach + negativeApproach;
    if (total > 0)
      ratio = negativeApproach / total;
    const lo = Math.max(0.05, eps / sep.gap);
    ratio = clamp(ratio, lo, 1 - lo);
  }
  return add(sep.support, scale(sep.n, ratio * sep.gap));
}
function planeTruncation(v, dv, n, d, minDistance) {
  const s0 = dot(n, sub(v, d)) - minDistance;
  const s1 = s0 + dot(n, dv);
  if (s0 < 0)
    return s1 >= s0 ? 1 : 0;
  if (s1 >= 0)
    return 1;
  return clamp(s0 / (s0 - s1) * DAT_GAMMA, 0, 1);
}
function pairFractions(isVt, p, d) {
  if (d.every((v) => dot(v, v) === 0))
    return [1, 1, 1, 1];
  const eps = pairEps(...p);
  const sep = isVt ? vtSeparator(p[0], p[1], p[2], p[3], eps) : eeSeparator(p[0], p[1], p[2], p[3], eps);
  if (!(sep.gap > 0))
    return [1, 1, 1, 1];
  const positiveCount = isVt ? 1 : 2;
  let positiveApproach = 0, negativeApproach = 0;
  for (let c = 0;c < 4; c++) {
    const along = dot(sep.n, d[c]);
    if (c < positiveCount)
      positiveApproach = Math.max(positiveApproach, -along);
    else
      negativeApproach = Math.max(negativeApproach, along);
  }
  const plane = divisionPlane(sep, positiveApproach, negativeApproach, eps);
  const flipped = scale(sep.n, -1);
  return p.map((point, c) => planeTruncation(point, d[c], c < positiveCount ? sep.n : flipped, plane, eps));
}
function radiusBudget(point, direction, reference, radius) {
  const offset = sub(point, reference);
  const a = dot(direction, direction);
  if (!(Math.hypot(...add(offset, direction)) > radius && a > 0))
    return 1;
  const b = 2 * dot(offset, direction);
  const c = dot(offset, offset) - radius * radius;
  const disc = Math.sqrt(Math.max(b * b - 4 * a * c, 0));
  const root = b >= 0 ? -2 * c / Math.max(b + disc, 0.000000000000000000000000000001) : (-b + disc) / Math.max(2 * a, 0.000000000000000000000000000001);
  return clamp(root, 0, 1);
}
function edgeLengths(model) {
  const { rest, edges } = model;
  let sum = 0, longest = 0;
  for (let e = 0;e < edges.length; e += 2) {
    const a = 3 * edges[e], b = 3 * edges[e + 1];
    const length = Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]);
    sum += length;
    longest = Math.max(longest, length);
  }
  return { mean: sum / Math.max(edges.length / 2, 1), longest };
}
var TRAVEL_MARGIN = 1.5;
var TRAVEL_GAIN = 0.3;
var START_ROUNDS = 8;
function stepScaleCap(selfContact, budget, meanEdge, queryRadius, contactRadius) {
  return Math.log(selfContact ? budget : contactSettings(meanEdge, queryRadius, contactRadius).budget);
}
function contactSettings(meanEdge, queryRadius, contactRadius) {
  let radius = queryRadius, floor = queryRadius;
  if (!(radius > 0)) {
    floor = 3 * contactRadius;
    radius = Math.max(Math.min(0.02, 0.6 * meanEdge), floor);
  }
  const rings = meanEdge > 6 * contactRadius ? 1 : 2;
  return { radius, floor, rings, budget: DAT_GAMMA * radius * 0.5 };
}
function travelRadius(travel, dt, floor, largest) {
  return Math.min(largest, Math.max(floor, (TRAVEL_MARGIN * travel + TRAVEL_GAIN * dt) / (DAT_GAMMA * 0.5)));
}
function pointTriangleDistanceSq(x, p, a, b, c) {
  const ax = x[a], ay = x[a + 1], az = x[a + 2];
  const abx = x[b] - ax, aby = x[b + 1] - ay, abz = x[b + 2] - az;
  const acx = x[c] - ax, acy = x[c + 1] - ay, acz = x[c + 2] - az;
  const apx = x[p] - ax, apy = x[p + 1] - ay, apz = x[p + 2] - az;
  const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
  const areaSq = nx * nx + ny * ny + nz * nz;
  if (areaSq > 0) {
    const v = ((apy * acz - apz * acy) * nx + (apz * acx - apx * acz) * ny + (apx * acy - apy * acx) * nz) / areaSq;
    const w = ((aby * apz - abz * apy) * nx + (abz * apx - abx * apz) * ny + (abx * apy - aby * apx) * nz) / areaSq;
    if (v >= 0 && w >= 0 && 1 - v - w >= 0) {
      const dx = apx - (v * abx + w * acx), dy = apy - (v * aby + w * acy), dz = apz - (v * abz + w * acz);
      return dx * dx + dy * dy + dz * dz;
    }
  }
  let best = apx * apx + apy * apy + apz * apz;
  best = Math.min(best, pointSegmentDistanceSq(x, p, a, b), pointSegmentDistanceSq(x, p, b, c), pointSegmentDistanceSq(x, p, c, a));
  return best;
}
function pointSegmentDistanceSq(x, p, a, b) {
  const ex = x[b] - x[a], ey = x[b + 1] - x[a + 1], ez = x[b + 2] - x[a + 2];
  const px = x[p] - x[a], py = x[p + 1] - x[a + 1], pz = x[p + 2] - x[a + 2];
  const lengthSq = ex * ex + ey * ey + ez * ez;
  if (!(lengthSq > 0))
    return Infinity;
  const t = clamp((px * ex + py * ey + pz * ez) / lengthSq, 0, 1);
  const dx = px - t * ex, dy = py - t * ey, dz = pz - t * ez;
  return dx * dx + dy * dy + dz * dz;
}
function segmentDistanceSq(x, p1, q1, p2, q2) {
  const d1x = x[q1] - x[p1], d1y = x[q1 + 1] - x[p1 + 1], d1z = x[q1 + 2] - x[p1 + 2];
  const d2x = x[q2] - x[p2], d2y = x[q2 + 1] - x[p2 + 1], d2z = x[q2 + 2] - x[p2 + 2];
  const rx = x[p1] - x[p2], ry = x[p1 + 1] - x[p2 + 1], rz = x[p1 + 2] - x[p2 + 2];
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0, t = 0;
  if (a <= EDGE_EPS && e <= EDGE_EPS) {} else if (a <= EDGE_EPS) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EDGE_EPS) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denominator = a * e - b * b;
      s = denominator !== 0 ? clamp((b * f - c * e) / denominator, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const dx = rx + s * d1x - t * d2x, dy = ry + s * d1y - t * d2y, dz = rz + s * d1z - t * d2z;
  return dx * dx + dy * dy + dz * dz;
}

class Grid {
  starts = new Uint32Array(2);
  items = new Uint32Array(0);
  cells = new Int32Array(0);
  packed = new Float64Array(0);
  inverse = 1;
  cursor = new Uint32Array(1);
  mask = 0;
  build(centers, count, cellSize) {
    let size = 64;
    while (size < 4 * count)
      size *= 2;
    if (this.starts.length !== size + 1) {
      this.starts = new Uint32Array(size + 1);
      this.cursor = new Uint32Array(size);
    } else {
      this.starts.fill(0);
    }
    if (this.items.length < count) {
      this.items = new Uint32Array(count);
      this.cells = new Int32Array(3 * count);
      this.packed = new Float64Array(4 * count);
    }
    this.mask = size - 1;
    this.inverse = 1 / cellSize;
    const { starts, cursor, cells, items } = this;
    for (let i = 0;i < count; i++) {
      const x = Math.floor(centers[4 * i] * this.inverse);
      const y = Math.floor(centers[4 * i + 1] * this.inverse);
      const z = Math.floor(centers[4 * i + 2] * this.inverse);
      cells[3 * i] = x;
      cells[3 * i + 1] = y;
      cells[3 * i + 2] = z;
      starts[this.hash(x, y, z) + 1]++;
    }
    for (let h = 0;h < size; h++)
      starts[h + 1] += starts[h];
    cursor.set(starts.subarray(0, size));
    const { packed } = this;
    for (let i = 0;i < count; i++) {
      const slot = cursor[this.hash(cells[3 * i], cells[3 * i + 1], cells[3 * i + 2])]++;
      items[slot] = i;
      packed[4 * slot] = centers[4 * i];
      packed[4 * slot + 1] = centers[4 * i + 1];
      packed[4 * slot + 2] = centers[4 * i + 2];
      packed[4 * slot + 3] = centers[4 * i + 3];
    }
  }
  hash(x, y, z) {
    let h = Math.imul(x, 2654435761) ^ Math.imul(y, 2246822507) ^ Math.imul(z, 3266489909);
    h = Math.imul(h ^ h >>> 15, 739982445);
    return (h ^ h >>> 13) & this.mask;
  }
}

class ContactTracker {
  model;
  ids = new Uint32Array(4 * 1024);
  count = 0;
  vtCount = 0;
  offsets;
  list = new Uint32Array(4 * 1024);
  slides = new Float64Array(3 * 1024);
  reference;
  queryRadius = 0;
  radii;
  version = 0;
  detectMs = 0;
  rings = 2;
  faceSpheres;
  edgeSpheres;
  faceGrid = new Grid;
  edgeGrid = new Grid;
  constructor(model) {
    this.model = model;
    const n = model.vertexCount;
    this.offsets = new Uint32Array(n + 1);
    this.reference = new Float64Array(3 * n);
    this.radii = new Float64Array(n);
    this.faceSpheres = new Float64Array(4 * model.faceCount);
    this.edgeSpheres = new Float64Array(2 * model.edges.length);
  }
  refresh = false;
  reset() {
    this.version = 0;
    this.count = this.vtCount = 0;
  }
  push(a, b, c, d) {
    if (4 * this.count + 4 > this.ids.length) {
      const grown = new Uint32Array(this.ids.length * 2);
      grown.set(this.ids);
      this.ids = grown;
    }
    const o = 4 * this.count++;
    this.ids[o] = a;
    this.ids[o + 1] = b;
    this.ids[o + 2] = c;
    this.ids[o + 3] = d;
  }
  near(a, b) {
    if (this.rings === 1)
      return a === b;
    const { neighborOffsets, neighbors } = this.model;
    for (let e = neighborOffsets[a];e < neighborOffsets[a + 1]; e++)
      if (neighbors[e] === b)
        return true;
    return false;
  }
  detect(x, radius, keep = false, ownRadii = false) {
    if (!ownRadii)
      this.radii.fill(radius);
    const { radii } = this;
    const { model, faceSpheres, edgeSpheres } = this;
    const old = keep && this.count ? {
      ids: this.ids.slice(0, 4 * this.count),
      offsets: this.offsets.slice(),
      list: this.list.slice(0, 4 * this.count),
      slides: this.slides.slice(0, 3 * this.count),
      vtCount: this.vtCount
    } : undefined;
    const { faces, edges, vertexCount, faceCount } = model;
    const edgeCount = edges.length / 2;
    const started = performance.now();
    this.reference.set(x);
    this.queryRadius = radius;
    this.version++;
    this.count = 0;
    let largest = 0;
    for (let f = 0;f < faceCount; f++) {
      const a = 3 * faces[3 * f], b = 3 * faces[3 * f + 1], c = 3 * faces[3 * f + 2];
      let r = 0;
      for (let k = 0;k < 3; k++) {
        const lo = Math.min(x[a + k], x[b + k], x[c + k]), hi = Math.max(x[a + k], x[b + k], x[c + k]);
        faceSpheres[4 * f + k] = 0.5 * (lo + hi);
      }
      for (const o of [a, b, c]) {
        r = Math.max(r, Math.hypot(x[o] - faceSpheres[4 * f], x[o + 1] - faceSpheres[4 * f + 1], x[o + 2] - faceSpheres[4 * f + 2]));
      }
      faceSpheres[4 * f + 3] = r;
      largest = Math.max(largest, r);
    }
    this.faceGrid.build(faceSpheres, faceCount, (radius + largest) * 1.001 + 0.000000001);
    let grid = this.faceGrid;
    const facePacked = grid.packed;
    for (let v = 0;v < vertexCount; v++) {
      const px = x[3 * v], py = x[3 * v + 1], pz = x[3 * v + 2];
      const cx = Math.floor(px * grid.inverse), cy = Math.floor(py * grid.inverse), cz = Math.floor(pz * grid.inverse);
      for (let z = cz - 1;z <= cz + 1; z++)
        for (let y = cy - 1;y <= cy + 1; y++)
          for (let xc = cx - 1;xc <= cx + 1; xc++) {
            const h = grid.hash(xc, y, z);
            for (let e = grid.starts[h], end = grid.starts[h + 1];e < end; e++) {
              const dx = px - facePacked[4 * e], dy = py - facePacked[4 * e + 1], dz = pz - facePacked[4 * e + 2];
              const reach = facePacked[4 * e + 3] + radius;
              if (dx * dx + dy * dy + dz * dz > reach * reach)
                continue;
              const f = grid.items[e];
              if (grid.cells[3 * f] !== xc || grid.cells[3 * f + 1] !== y || grid.cells[3 * f + 2] !== z)
                continue;
              const a = faces[3 * f], b = faces[3 * f + 1], c = faces[3 * f + 2];
              const radiusSq = (0.5 * (radii[v] + Math.max(radii[a], radii[b], radii[c]))) ** 2;
              let gapSq = 0;
              for (let k = 0;k < 3; k++) {
                const pk = x[3 * v + k], ak = x[3 * a + k], bk = x[3 * b + k], ck = x[3 * c + k];
                const gap = Math.max(Math.min(ak, bk, ck) - pk, pk - Math.max(ak, bk, ck), 0);
                gapSq += gap * gap;
              }
              if (gapSq >= radiusSq)
                continue;
              if (this.near(v, a) || this.near(v, b) || this.near(v, c))
                continue;
              if (pointTriangleDistanceSq(x, 3 * v, 3 * a, 3 * b, 3 * c) < radiusSq)
                this.push(v, a, b, c);
            }
          }
    }
    this.vtCount = this.count;
    largest = 0;
    for (let e = 0;e < edgeCount; e++) {
      const a = 3 * edges[2 * e], b = 3 * edges[2 * e + 1];
      for (let k = 0;k < 3; k++)
        edgeSpheres[4 * e + k] = 0.5 * (x[a + k] + x[b + k]);
      const r = 0.5 * Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]);
      edgeSpheres[4 * e + 3] = r;
      largest = Math.max(largest, r);
    }
    this.edgeGrid.build(edgeSpheres, edgeCount, (radius + 2 * largest) * 1.001 + 0.000000001);
    grid = this.edgeGrid;
    const { starts, items, cells, packed } = grid;
    const { neighborOffsets, neighbors } = model;
    const { rings } = this;
    for (let first = 0;first < edgeCount; first++) {
      const mx = edgeSpheres[4 * first], my = edgeSpheres[4 * first + 1], mz = edgeSpheres[4 * first + 2];
      const a0 = edges[2 * first], a1 = edges[2 * first + 1];
      const cx = cells[3 * first], cy = cells[3 * first + 1], cz = cells[3 * first + 2];
      const ownReach = edgeSpheres[4 * first + 3] + radius;
      for (let n = 13;n < 27; n++) {
        const xc = cx + n % 3 - 1, y = cy + Math.floor(n / 3) % 3 - 1, z = cz + Math.floor(n / 9) - 1;
        const h = grid.hash(xc, y, z);
        for (let e = starts[h], end = starts[h + 1];e < end; e++) {
          const dx = mx - packed[4 * e], dy = my - packed[4 * e + 1], dz = mz - packed[4 * e + 2];
          const reach = ownReach + packed[4 * e + 3];
          if (dx * dx + dy * dy + dz * dz > reach * reach)
            continue;
          const second = items[e];
          if (n === 13 && second <= first)
            continue;
          if (cells[3 * second] !== xc || cells[3 * second + 1] !== y || cells[3 * second + 2] !== z)
            continue;
          const b0 = edges[2 * second], b1 = edges[2 * second + 1];
          const radiusSq = (0.5 * (Math.max(radii[a0], radii[a1]) + Math.max(radii[b0], radii[b1]))) ** 2;
          let gapSq = 0;
          for (let k = 0;k < 3; k++) {
            const p = x[3 * a0 + k], q = x[3 * a1 + k], u = x[3 * b0 + k], w = x[3 * b1 + k];
            const gap = Math.max(Math.min(p, q) - Math.max(u, w), Math.min(u, w) - Math.max(p, q), 0);
            gapSq += gap * gap;
          }
          if (gapSq >= radiusSq)
            continue;
          if (a0 === b0 || a0 === b1 || a1 === b0 || a1 === b1)
            continue;
          if (rings === 2) {
            let close = false;
            for (let k = neighborOffsets[a0], kEnd = neighborOffsets[a0 + 1];k < kEnd && !close; k++) {
              close = neighbors[k] === b0 || neighbors[k] === b1;
            }
            for (let k = neighborOffsets[a1], kEnd = neighborOffsets[a1 + 1];k < kEnd && !close; k++) {
              close = neighbors[k] === b0 || neighbors[k] === b1;
            }
            if (close)
              continue;
          }
          if (segmentDistanceSq(x, 3 * a0, 3 * a1, 3 * b0, 3 * b1) < radiusSq) {
            if (first < second)
              this.push(a0, a1, b0, b1);
            else
              this.push(b0, b1, a0, a1);
          }
        }
      }
    }
    const { offsets, ids, count } = this;
    offsets.fill(0);
    for (let i = 0;i < 4 * count; i++)
      offsets[ids[i] + 1]++;
    for (let v = 0;v < vertexCount; v++)
      offsets[v + 1] += offsets[v];
    if (this.list.length < 4 * count)
      this.list = new Uint32Array(this.ids.length);
    const cursor = offsets.slice(0, vertexCount);
    for (let i = 0;i < 4 * count; i++)
      this.list[cursor[ids[i]]++] = i;
    if (this.slides.length < 3 * count)
      this.slides = new Float64Array(3 * (this.ids.length / 4));
    else
      this.slides.fill(0, 0, 3 * count);
    if (old) {
      for (let pair = 0;pair < count; pair++) {
        const o = 4 * pair, v = ids[o];
        for (let e = old.offsets[v];e < old.offsets[v + 1]; e++) {
          const q = old.list[e];
          if (q & 3 || q < 4 * old.vtCount !== pair < this.vtCount)
            continue;
          if (old.ids[q + 1] !== ids[o + 1] || old.ids[q + 2] !== ids[o + 2] || old.ids[q + 3] !== ids[o + 3])
            continue;
          for (let k = 0;k < 3; k++)
            this.slides[3 * pair + k] = old.slides[3 * (q >> 2) + k];
          break;
        }
      }
    }
    this.detectMs = performance.now() - started;
  }
  energy(x, current, radius, stiffness, friction, frictionEpsilon, gradient) {
    let energy = 0;
    for (let pair = 0;pair < this.count; pair++) {
      const id = this.ids.subarray(4 * pair, 4 * pair + 4);
      const p = [at(x, id[0]), at(x, id[1]), at(x, id[2]), at(x, id[3])];
      const { separation, weights } = pairGeometry(pair < this.vtCount, p[0], p[1], p[2], p[3]);
      const distance = Math.hypot(...separation);
      if (!(distance < radius))
        continue;
      const penetration = radius - distance;
      let load = stiffness * (penetration / radius) * penetration;
      energy += load * penetration / 3;
      let normal = [0, 0, 0];
      if (distance > 0)
        normal = scale(separation, 1 / distance);
      else
        load = 0;
      let relative = [this.slides[3 * pair], this.slides[3 * pair + 1], this.slides[3 * pair + 2]];
      for (let c = 0;c < 4; c++)
        relative = add(relative, scale(sub(p[c], at(current, id[c])), weights[c]));
      const tangent = sub(relative, scale(normal, dot(relative, normal)));
      const slip = Math.hypot(...tangent);
      const frictionLoad = friction * load;
      const ratio = Math.min(slip / frictionEpsilon, 1);
      let derivative = frictionLoad;
      if (slip < frictionEpsilon) {
        energy += frictionLoad * slip * ratio * (1 - ratio / 3);
        derivative = frictionLoad * ratio * (2 - ratio);
      } else {
        energy += frictionLoad * (slip - frictionEpsilon / 3);
      }
      if (!gradient)
        continue;
      let force = scale(normal, -load);
      if (slip > 0) {
        let slipGradient = scale(tangent, derivative / slip);
        slipGradient = sub(slipGradient, scale(normal, dot(slipGradient, normal)));
        force = add(force, slipGradient);
      }
      for (let c = 0;c < 4; c++) {
        for (let k = 0;k < 3; k++)
          gradient[3 * id[c] + k] += weights[c] * force[k];
      }
    }
    return energy;
  }
  settle(x, current, radius, reach) {
    for (let pair = 0;pair < this.count; pair++) {
      const id = this.ids.subarray(4 * pair, 4 * pair + 4);
      const p = [at(x, id[0]), at(x, id[1]), at(x, id[2]), at(x, id[3])];
      const { separation, weights } = pairGeometry(pair < this.vtCount, p[0], p[1], p[2], p[3]);
      const distance = Math.hypot(...separation);
      let slide = [0, 0, 0];
      if (distance < radius && distance > 0) {
        const normal = scale(separation, 1 / distance);
        let relative = [this.slides[3 * pair], this.slides[3 * pair + 1], this.slides[3 * pair + 2]];
        for (let c = 0;c < 4; c++)
          relative = add(relative, scale(sub(p[c], at(current, id[c])), weights[c]));
        slide = sub(relative, scale(normal, dot(relative, normal)));
        const slid = Math.hypot(...slide);
        if (slid > reach)
          slide = scale(slide, reach / slid);
      }
      this.slides.set(slide, 3 * pair);
    }
  }
  truncate(proposed, current) {
    this.refresh = false;
    const n = this.model.vertexCount;
    const fractions = new Float64Array(n).fill(1);
    for (let pair = 0;pair < this.count; pair++) {
      const id = this.ids.subarray(4 * pair, 4 * pair + 4);
      const p = [at(current, id[0]), at(current, id[1]), at(current, id[2]), at(current, id[3])];
      const d = p.map((point, c) => sub(at(proposed, id[c]), point));
      const t = pairFractions(pair < this.vtCount, p, d);
      for (let c = 0;c < 4; c++)
        fractions[id[c]] = Math.min(fractions[id[c]], t[c]);
    }
    const out = new Float64Array(3 * n);
    for (let v = 0;v < n; v++) {
      const point = at(current, v);
      const direction = scale(sub(at(proposed, v), point), fractions[v]);
      const reference = at(this.reference, v);
      const budget = DAT_GAMMA * this.radii[v] * 0.5;
      const step = radiusBudget(point, direction, reference, budget);
      for (let k = 0;k < 3; k++)
        out[3 * v + k] = point[k] + direction[k] * step;
      if (step < 1 || Math.hypot(out[3 * v] - reference[0], out[3 * v + 1] - reference[1], out[3 * v + 2] - reference[2]) >= REFRESH_AT * budget) {
        this.refresh = true;
      }
    }
    return out;
  }
}

// src/types.ts
var DEFAULT_MATERIAL = {
  density: 0.2,
  stretchStiffness: 10,
  areaStiffness: 20,
  bendStiffness: 0.001,
  friction: 0.6
};
var DEFAULT_PARAMS = {
  dt: 1 / 300,
  iterations: 15,
  gravity: [0, -9.81, 0],
  damping: 0,
  velocitySmoothing: 0,
  wind: [0, 0, 0],
  windDrag: 0.1,
  contactRadius: 0.002,
  contactStiffness: 1000,
  frictionEps: 0.01,
  selfContact: true,
  selfContactRadius: 0.002,
  selfContactStiffness: 1000,
  selfContactQueryRadius: 0,
  selfContactTruncation: true
};
var MAX_COLLIDERS = 8;
var DIVERGENCE_GUARD = 3;
var MIN_LOG_SCALE = -20;

// src/cpu.ts
var LN_EPS = 0.00001;
var TINY = 0.000000000000000000000000000000000000011754943508222875;
function bodyContacts(frame, positions, contactRadius, faces, previous) {
  const count = positions.length / 3, faceCount = faces ? faces.length / 3 : 0;
  const contacts = {
    hit: new Uint8Array(count),
    planes: new Float64Array(count * 9),
    faceHit: new Uint8Array(faceCount),
    facePlanes: new Float64Array(faceCount * 9)
  };
  const reach = bodyReach(contactRadius, frame.travel, frame.body.maxMargin);
  const before = (hit, planes, i) => hit && planes && hit[i] ? planes.subarray(9 * i + 3, 9 * i + 6) : undefined;
  for (let v = 0;v < count; v++) {
    const found = queryBody(frame, [positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]], reach, contacts.planes.subarray(9 * v, 9 * v + 9), true, BODY_RESTING * contactRadius, before(previous?.hit, previous?.planes, v));
    contacts.hit[v] = found ? 1 : 0;
  }
  for (let f = 0;f < faceCount; f++) {
    const i = 3 * faces[3 * f], j = 3 * faces[3 * f + 1], k = 3 * faces[3 * f + 2];
    const centre = [0, 1, 2].map((c) => (positions[i + c] + positions[j + c] + positions[k + c]) / 3);
    const found = queryBody(frame, centre, reach, contacts.facePlanes.subarray(9 * f, 9 * f + 9), true, BODY_RESTING * contactRadius, before(previous?.faceHit, previous?.facePlanes, f));
    contacts.faceHit[f] = found ? 1 : 0;
  }
  return contacts;
}
function touchPlane(params, friction, epsilon, px, py, pz, cx, cy, cz, plane, at2, mx, my, mz, hx, hy, hz, force) {
  const radius = params.contactRadius;
  const nx = plane[at2 + 3], ny = plane[at2 + 4], nz = plane[at2 + 5];
  const gap = (px - plane[at2]) * nx + (py - plane[at2 + 1]) * ny + (pz - plane[at2 + 2]) * nz;
  const penetration = Math.max(radius - gap, 0);
  const load = params.contactStiffness * (penetration / radius) * penetration;
  if (!(load > 0))
    return 0;
  let energy = load * penetration / 3;
  force[0] -= load * nx;
  force[1] -= load * ny;
  force[2] -= load * nz;
  const rx = px - cx - mx + hx, ry = py - cy - my + hy, rz = pz - cz - mz + hz;
  const along = rx * nx + ry * ny + rz * nz;
  const sx = rx - along * nx, sy = ry - along * ny, sz = rz - along * nz;
  const slip = Math.hypot(sx, sy, sz);
  const frictionLoad = friction * load;
  const ratio = Math.min(slip / epsilon, 1);
  let derivative = frictionLoad;
  if (slip < epsilon) {
    energy += frictionLoad * slip * ratio * (1 - ratio / 3);
    derivative = frictionLoad * ratio * (2 - ratio);
  } else {
    energy += frictionLoad * (slip - epsilon / 3);
  }
  if (slip > 0) {
    const s = derivative / slip;
    force[0] += s * sx;
    force[1] += s * sy;
    force[2] += s * sz;
  }
  return energy;
}
function stretchCoefficients(material) {
  const mu = material.stretchStiffness;
  const bulk = material.areaStiffness + material.stretchStiffness;
  const slope = (bulk * (0.0000000001 - 1) - mu) / 0.0000000002;
  return { mu, bulk, slope };
}
function colliderPlane(c, px, py, pz, out) {
  if (c.kind === 1 /* Sphere */) {
    let dx = px - c.a[0], dy = py - c.a[1], dz = pz - c.a[2];
    const length = Math.hypot(dx, dy, dz);
    if (length > 0.000000001) {
      dx /= length;
      dy /= length;
      dz /= length;
    } else {
      dx = 0;
      dy = 1;
      dz = 0;
    }
    out[0] = c.a[0] + c.r * dx;
    out[1] = c.a[1] + c.r * dy;
    out[2] = c.a[2] + c.r * dz;
    out[3] = dx;
    out[4] = dy;
    out[5] = dz;
  } else {
    const gap = c.a[0] * px + c.a[1] * py + c.a[2] * pz - c.r;
    out[0] = px - gap * c.a[0];
    out[1] = py - gap * c.a[1];
    out[2] = pz - gap * c.a[2];
    out[3] = c.a[0];
    out[4] = c.a[1];
    out[5] = c.a[2];
  }
}
function evaluateEnergy(input, gradient) {
  const { model, params, material, colliders, x, inertial, current } = input;
  const { mu, bulk, slope } = stretchCoefficients(material);
  const dt2 = params.dt * params.dt;
  const [gx, gy, gz] = params.gravity;
  const epsilon = params.frictionEps * params.dt;
  const plane = new Float64Array(6), force = new Float64Array(3);
  let energy = 0;
  gradient?.fill(0);
  for (let v = 0;v < model.vertexCount; v++) {
    const o = 3 * v;
    const mass = model.vertexArea[v] * material.density;
    const dx = x[o] - inertial[o], dy = x[o + 1] - inertial[o + 1], dz = x[o + 2] - inertial[o + 2];
    energy += mass * (dx * dx + dy * dy + dz * dz) / (2 * dt2);
    energy -= mass * (gx * x[o] + gy * x[o + 1] + gz * x[o + 2]);
    force[0] = mass * dx / dt2 - mass * gx;
    force[1] = mass * dy / dt2 - mass * gy;
    force[2] = mass * dz / dt2 - mass * gz;
    if (params.contactStiffness !== 0) {
      const held = input.carried;
      const hx = held ? held[o] : 0, hy = held ? held[o + 1] : 0, hz = held ? held[o + 2] : 0;
      const touch = (plane2, at2, mx, my, mz) => {
        energy += touchPlane(params, material.friction, epsilon, x[o], x[o + 1], x[o + 2], current[o], current[o + 1], current[o + 2], plane2, at2, mx, my, mz, hx, hy, hz, force);
      };
      for (const c of colliders) {
        if (c.kind === 0 /* None */)
          continue;
        colliderPlane(c, current[o], current[o + 1], current[o + 2], plane);
        touch(plane, 0, c.motion[0], c.motion[1], c.motion[2]);
      }
      const body = input.body;
      if (body?.hit[v])
        touch(body.planes, 9 * v, body.planes[9 * v + 6], body.planes[9 * v + 7], body.planes[9 * v + 8]);
    }
    if (gradient) {
      gradient[o] = force[0];
      gradient[o + 1] = force[1];
      gradient[o + 2] = force[2];
    }
  }
  const touching = input.body;
  if (params.contactStiffness !== 0 && touching?.faceHit.length) {
    for (let f = 0;f < model.faceCount; f++) {
      if (!touching.faceHit[f])
        continue;
      const i = 3 * model.faces[3 * f], j = 3 * model.faces[3 * f + 1], k = 3 * model.faces[3 * f + 2];
      const at2 = 9 * f, planes = touching.facePlanes;
      force.fill(0);
      energy += touchPlane(params, material.friction, epsilon, (x[i] + x[j] + x[k]) / 3, (x[i + 1] + x[j + 1] + x[k + 1]) / 3, (x[i + 2] + x[j + 2] + x[k + 2]) / 3, (current[i] + current[j] + current[k]) / 3, (current[i + 1] + current[j + 1] + current[k + 1]) / 3, (current[i + 2] + current[j + 2] + current[k + 2]) / 3, planes, at2, planes[at2 + 6], planes[at2 + 7], planes[at2 + 8], 0, 0, 0, force);
      if (gradient) {
        for (const corner of [i, j, k])
          for (let c = 0;c < 3; c++)
            gradient[corner + c] += force[c] / 3;
      }
    }
  }
  const { faces, dmInverse, faceArea } = model;
  for (let f = 0;f < model.faceCount; f++) {
    const i = 3 * faces[3 * f], j = 3 * faces[3 * f + 1], k = 3 * faces[3 * f + 2];
    const ax = x[j] - x[i], ay = x[j + 1] - x[i + 1], az = x[j + 2] - x[i + 2];
    const bx = x[k] - x[i], by = x[k + 1] - x[i + 1], bz = x[k + 2] - x[i + 2];
    const d00 = dmInverse[4 * f], d01 = dmInverse[4 * f + 1], d10 = dmInverse[4 * f + 2], d11 = dmInverse[4 * f + 3];
    const f0x = ax * d00 + bx * d10, f0y = ay * d00 + by * d10, f0z = az * d00 + bz * d10;
    const f1x = ax * d01 + bx * d11, f1y = ay * d01 + by * d11, f1z = az * d01 + bz * d11;
    const cx = f0y * f1z - f0z * f1y, cy = f0z * f1x - f0x * f1z, cz = f0x * f1y - f0y * f1x;
    const determinant = cx * cx + cy * cy + cz * cz;
    const ratio = Math.sqrt(Math.max(determinant, 0.00000000000000000001));
    const area = faceArea[f];
    const invariant = f0x * f0x + f0y * f0y + f0z * f0z + f1x * f1x + f1y * f1y + f1z * f1z;
    let density = 0.5 * mu * (invariant - 2 * ratio) + 0.5 * bulk * (ratio - 1) * (ratio - 1);
    if (determinant < 0.00000000000000000001)
      density += slope * (determinant - 0.00000000000000000001);
    energy += area * density;
    if (!gradient)
      continue;
    const derivative = determinant < 0.00000000000000000001 ? slope : (bulk * (ratio - 1) - mu) / (2 * ratio);
    const p0x = area * (mu * f0x + 2 * derivative * (f1y * cz - f1z * cy));
    const p0y = area * (mu * f0y + 2 * derivative * (f1z * cx - f1x * cz));
    const p0z = area * (mu * f0z + 2 * derivative * (f1x * cy - f1y * cx));
    const p1x = area * (mu * f1x + 2 * derivative * (cy * f0z - cz * f0y));
    const p1y = area * (mu * f1y + 2 * derivative * (cz * f0x - cx * f0z));
    const p1z = area * (mu * f1z + 2 * derivative * (cx * f0y - cy * f0x));
    const g1x = p0x * d00 + p1x * d01, g1y = p0y * d00 + p1y * d01, g1z = p0z * d00 + p1z * d01;
    const g2x = p0x * d10 + p1x * d11, g2y = p0y * d10 + p1y * d11, g2z = p0z * d10 + p1z * d11;
    gradient[i] -= g1x + g2x;
    gradient[i + 1] -= g1y + g2y;
    gradient[i + 2] -= g1z + g2z;
    gradient[j] += g1x;
    gradient[j + 1] += g1y;
    gradient[j + 2] += g1z;
    gradient[k] += g2x;
    gradient[k + 1] += g2y;
    gradient[k + 2] += g2z;
  }
  const hingeGradient = new Float64Array(12);
  for (let h = 0;h < model.hingeCount; h++) {
    const weight = material.bendStiffness * model.hingeLength[h];
    energy += bendingHinge(x, model.hinges, h, weight, gradient ? hingeGradient : undefined);
    if (!gradient)
      continue;
    for (let c = 0;c < 4; c++) {
      const o = 3 * model.hinges[4 * h + c];
      gradient[o] += hingeGradient[3 * c];
      gradient[o + 1] += hingeGradient[3 * c + 1];
      gradient[o + 2] += hingeGradient[3 * c + 2];
    }
  }
  if (input.contacts && params.selfContactStiffness !== 0) {
    energy += input.contacts.energy(x, current, params.selfContactRadius, params.selfContactStiffness, material.friction, epsilon, gradient);
  }
  return energy;
}
var sub2 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
var cross2 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var dot2 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var scale2 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
var add2 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
var normalDerivative = (n, length, g) => scale2(sub2(g, scale2(n, dot2(n, g))), 1 / length);
function bendingHinge(x, hinges, h, weight, out) {
  const at2 = (c2) => {
    const o = 3 * hinges[4 * h + c2];
    return [x[o], x[o + 1], x[o + 2]];
  };
  const x0 = at2(0), x1 = at2(1), x2 = at2(2), x3 = at2(3);
  const a = sub2(x2, x0), b = sub2(x3, x0), c = sub2(x3, x1), d = sub2(x2, x1);
  const first = cross2(a, b), second = cross2(c, d), edge = sub2(x3, x2);
  const al = Math.hypot(...first), bl = Math.hypot(...second), el = Math.hypot(...edge);
  out?.fill(0);
  if (!(al >= 0.000001 && bl >= 0.000001 && el >= 0.000001))
    return 0;
  const n1 = scale2(first, 1 / al), n2 = scale2(second, 1 / bl), tangent = scale2(edge, 1 / el);
  const nn = cross2(n1, n2);
  const cosine = dot2(n1, n2), sine = dot2(tangent, nn);
  const angle = Math.atan2(sine, cosine);
  if (out) {
    const s = weight * angle / (cosine * cosine + sine * sine);
    const dc = -sine * s, ds = cosine * s;
    const g1 = normalDerivative(n1, al, add2(scale2(n2, dc), scale2(cross2(n2, tangent), ds)));
    const g2 = normalDerivative(n2, bl, add2(scale2(n1, dc), scale2(cross2(tangent, n1), ds)));
    const ge = normalDerivative(tangent, el, scale2(nn, ds));
    const ga = cross2(b, g1), gb = cross2(g1, a), gc = cross2(d, g2), gd = cross2(g2, c);
    const gi = scale2(add2(ga, gb), -1), gj = scale2(add2(gc, gd), -1);
    const gk = sub2(add2(ga, gd), ge), gl = add2(add2(gb, gc), ge);
    out.set(gi, 0);
    out.set(gj, 3);
    out.set(gk, 6);
    out.set(gl, 9);
  }
  return 0.5 * weight * angle * angle;
}
function initialHistory(vertexCount, initialScale) {
  return {
    lastGradient: new Float64Array(vertexCount * 3),
    lastUpdate: new Float64Array(vertexCount * 3),
    logScale: new Float64Array(3).fill(Math.log(initialScale))
  };
}
var softClip = (v) => 10 * Math.tanh(v / 10);
var silu = (v) => v / (1 + Math.exp(-v));
function erf(v) {
  const sign = v < 0 ? -1 : 1;
  const a = Math.abs(v);
  const t = 1 / (1 + 0.3275911 * a);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-a * a));
}
var gelu = (v) => 0.5 * v * (1 + erf(v * Math.SQRT1_2));
function linear(weight, bias, input, inOffset, inSize, output, outOffset, outSize) {
  const quads = inSize & ~3;
  for (let n = 0;n < outSize; n++) {
    let a = 0, b = 0, c = 0, d = 0;
    let w = n * inSize, i = inOffset;
    for (const end = w + quads;w < end; w += 4, i += 4) {
      a += weight[w] * input[i];
      b += weight[w + 1] * input[i + 1];
      c += weight[w + 2] * input[i + 2];
      d += weight[w + 3] * input[i + 3];
    }
    for (let k = quads;k < inSize; k++)
      a += weight[w++] * input[i++];
    output[outOffset + n] = bias[n] + (a + b + (c + d));
  }
}
var widened = new WeakMap;
function widen(weights, name) {
  let tensors = widened.get(weights);
  if (!tensors)
    widened.set(weights, tensors = new Map);
  let tensor = tensors.get(name);
  if (!tensor)
    tensors.set(name, tensor = Float64Array.from(weights.tensors[name].data));
  return tensor;
}
function layerNorm(gamma, beta, input, inOffset, output, outOffset) {
  let mean = 0;
  const W = gamma.length;
  for (let k = 0;k < W; k++)
    mean += input[inOffset + k];
  mean /= W;
  let variance = 0;
  for (let k = 0;k < W; k++)
    variance += (input[inOffset + k] - mean) ** 2;
  const inv = 1 / Math.sqrt(variance / W + LN_EPS);
  for (let k = 0;k < W; k++)
    output[outOffset + k] = (input[inOffset + k] - mean) * inv * gamma[k] + beta[k];
}
function networkUpdate(weights, model, gradient, history, maxLogScale = Infinity) {
  const t = (name) => widen(weights, name);
  const n = model.vertexCount, W = weights.width;
  const raw = new Float64Array(gradient);
  let peak = 0;
  for (let v = 0;v < n; v++) {
    for (let c = 0;c < 3; c++) {
      if (model.pinned[v])
        raw[3 * v + c] = 0;
      peak = Math.max(peak, Math.abs(raw[3 * v + c]));
    }
  }
  const safePeak = peak > 0 ? peak : 1;
  let meanSquare = 0;
  for (let i = 0;i < raw.length; i++)
    meanSquare += (raw[i] / safePeak) ** 2;
  meanSquare /= Math.max(model.freeCount * 3, 1);
  const rms = Math.max(peak * Math.sqrt(Math.max(meanSquare, TINY)), TINY);
  const hidden = new Float64Array(n * W);
  const normed = new Float64Array(n * W);
  const features = new Float64Array(9);
  const stage = new Float64Array(W);
  for (let v = 0;v < n; v++) {
    const pinned = model.pinned[v] === 1;
    for (let c = 0;c < 3; c++) {
      features[c] = softClip(raw[3 * v + c] / rms);
      features[3 + c] = softClip((pinned ? 0 : history.lastGradient[3 * v + c]) / rms);
      const updateScale = Math.max(Math.exp(history.logScale[c]), TINY);
      features[6 + c] = softClip((pinned ? 0 : history.lastUpdate[3 * v + c]) / updateScale);
    }
    linear(t("input_encoder.0.weight"), t("input_encoder.0.bias"), features, 0, 9, stage, 0, W);
    for (let k = 0;k < W; k++)
      stage[k] = silu(stage[k]);
    linear(t("input_encoder.2.weight"), t("input_encoder.2.bias"), stage, 0, W, hidden, v * W, W);
    layerNorm(t("blocks.0.norm1.weight"), t("blocks.0.norm1.bias"), hidden, v * W, normed, v * W);
  }
  const direction = new Float64Array(n * 3);
  const pooled = new Float64Array(W);
  const mean = new Float64Array(W);
  const residual = new Float64Array(W);
  const expanded = new Float64Array(4 * W);
  const out = new Float64Array(W);
  for (let v = 0;v < n; v++) {
    mean.fill(0);
    const start = model.neighborOffsets[v], end = model.neighborOffsets[v + 1];
    for (let e = start;e < end; e++) {
      const source = model.neighbors[e] * W;
      for (let k = 0;k < W; k++)
        mean[k] += normed[source + k];
    }
    for (let k = 0;k < W; k++)
      mean[k] /= Math.max(end - start, 1);
    linear(t("blocks.0.projection.weight"), t("blocks.0.projection.bias"), mean, 0, W, residual, 0, W);
    for (let k = 0;k < W; k++)
      residual[k] += hidden[v * W + k];
    layerNorm(t("blocks.0.norm2.weight"), t("blocks.0.norm2.bias"), residual, 0, stage, 0);
    linear(t("blocks.0.mlp.0.weight"), t("blocks.0.mlp.0.bias"), stage, 0, W, expanded, 0, 4 * W);
    for (let k = 0;k < 4 * W; k++)
      expanded[k] = gelu(expanded[k]);
    linear(t("blocks.0.mlp.2.weight"), t("blocks.0.mlp.2.bias"), expanded, 0, 4 * W, out, 0, W);
    for (let k = 0;k < W; k++)
      out[k] += residual[k];
    layerNorm(t("output_norm.weight"), t("output_norm.bias"), out, 0, stage, 0);
    for (let k = 0;k < W; k++)
      pooled[k] += stage[k];
    linear(t("direction_head.0.weight"), t("direction_head.0.bias"), stage, 0, W, out, 0, W);
    for (let k = 0;k < W; k++)
      out[k] = silu(out[k]);
    linear(t("direction_head.2.weight"), t("direction_head.2.bias"), out, 0, W, direction, 3 * v, 3);
    for (let c = 0;c < 3; c++)
      direction[3 * v + c] = Math.tanh(direction[3 * v + c]);
  }
  for (let k = 0;k < W; k++)
    pooled[k] /= n;
  linear(t("scale_head.0.weight"), t("scale_head.0.bias"), pooled, 0, W, out, 0, W);
  for (let k = 0;k < W; k++)
    out[k] = silu(out[k]);
  const controller = new Float64Array(3);
  linear(t("scale_head.2.weight"), t("scale_head.2.bias"), out, 0, W, controller, 0, 3);
  const update = new Float64Array(n * 3);
  for (let c = 0;c < 3; c++) {
    history.logScale[c] = Math.max(history.logScale[c] + 2 * Math.tanh(controller[c] / 2) - 1, MIN_LOG_SCALE);
    const stepScale = Math.exp(history.logScale[c]);
    for (let v = 0;v < n; v++)
      update[3 * v + c] = stepScale * direction[3 * v + c];
    history.logScale[c] = Math.min(history.logScale[c], maxLogScale);
  }
  history.lastGradient = raw;
  history.lastUpdate = update;
  return update;
}
function addWind(model, params, material, positions, velocity, inertial) {
  const [wx, wy, wz] = params.wind;
  if (params.windDrag === 0)
    return;
  const { faces } = model;
  const force = new Float64Array(inertial.length), carried = new Float64Array(model.vertexCount);
  for (let f = 0;f < model.faceCount; f++) {
    const i = 3 * faces[3 * f], j = 3 * faces[3 * f + 1], k = 3 * faces[3 * f + 2];
    const a = [positions[j] - positions[i], positions[j + 1] - positions[i + 1], positions[j + 2] - positions[i + 2]];
    const b = [positions[k] - positions[i], positions[k + 1] - positions[i + 1], positions[k + 2] - positions[i + 2]];
    const n = cross2(a, b);
    const twiceArea = Math.hypot(...n);
    if (!(twiceArea > 0.000000000001))
      continue;
    const rx = wx - (velocity[i] + velocity[j] + velocity[k]) / 3;
    const ry = wy - (velocity[i + 1] + velocity[j + 1] + velocity[k + 1]) / 3;
    const rz = wz - (velocity[i + 2] + velocity[j + 2] + velocity[k + 2]) / 3;
    const s = params.windDrag * 0.5 * (n[0] * rx + n[1] * ry + n[2] * rz) / twiceArea / 3;
    for (const o of [i, j, k]) {
      force[o] += s * n[0];
      force[o + 1] += s * n[1];
      force[o + 2] += s * n[2];
      carried[o / 3] += params.windDrag * 0.5 * twiceArea / 3;
    }
  }
  for (let v = 0;v < model.vertexCount; v++) {
    const mass = model.vertexArea[v] * material.density;
    const gain = params.dt * params.dt / (mass + params.dt * carried[v]);
    for (let c = 0;c < 3; c++)
      inertial[3 * v + c] += gain * force[3 * v + c];
  }
}

class CpuSolver {
  model;
  weights;
  kind = "cpu";
  vertexCount;
  positions;
  velocity;
  before;
  carried;
  lastBody;
  history;
  contacts;
  meanEdge;
  pinTargets;
  constructor(model, weights, positions) {
    this.model = model;
    this.weights = weights;
    this.vertexCount = model.vertexCount;
    this.contacts = new ContactTracker(model);
    this.meanEdge = edgeLengths(model).mean;
    this.positions = Float64Array.from(positions);
    this.velocity = new Float64Array(positions.length);
    this.before = new Float64Array(model.vertexCount);
    this.carried = new Float64Array(positions.length);
    this.lastBody = undefined;
    this.pinTargets = Float64Array.from(positions);
    this.history = initialHistory(model.vertexCount, weights.initialScale);
  }
  step(params, material, colliders, frame) {
    const { model } = this;
    const n = model.vertexCount;
    const damping = params.damping ? Math.exp(-params.damping * params.dt) : 1;
    const inertial = new Float64Array(n * 3);
    for (let i = 0;i < n * 3; i++)
      inertial[i] = this.positions[i] + params.dt * damping * this.velocity[i];
    addWind(model, params, material, this.positions, this.velocity, inertial);
    this.constrain(inertial);
    let contacts;
    let budget = 0, radius = 0;
    const sticking = !!params.frictionStick && params.selfContactStiffness !== 0;
    let floor = 0;
    if (params.selfContact) {
      contacts = this.contacts;
      const settings = contactSettings(this.meanEdge, params.selfContactQueryRadius, params.selfContactRadius);
      contacts.rings = settings.rings;
      budget = settings.budget;
      radius = settings.radius;
      floor = settings.floor;
    } else {
      this.contacts.reset();
    }
    const detect = (at2, target, from) => {
      const { radii } = contacts;
      for (let v = 0;v < n; v++) {
        const travel = Math.hypot(target[3 * v] - from[3 * v], target[3 * v + 1] - from[3 * v + 1], target[3 * v + 2] - from[3 * v + 2]);
        radii[v] = travelRadius(travel, params.dt, floor, radius);
      }
      contacts.detect(at2, radius, sticking, true);
    };
    const dat = contacts && params.selfContactTruncation ? contacts : undefined;
    const body = frame && params.contactStiffness !== 0 ? bodyContacts(frame, this.positions, params.contactRadius, params.triangleContact ? model.faces : undefined, this.lastBody) : undefined;
    this.lastBody = body;
    const liftedOwn = new Uint8Array(n), liftedFace = new Int32Array(n).fill(-1);
    if (body) {
      for (let v = 0;v < n; v++) {
        if (!body.hit[v] || model.pinned[v])
          continue;
        const p = body.planes.subarray(9 * v, 9 * v + 6);
        const gap = (inertial[3 * v] - p[0]) * p[3] + (inertial[3 * v + 1] - p[1]) * p[4] + (inertial[3 * v + 2] - p[2]) * p[5];
        const lift = BODY_START_GAP * params.contactRadius - gap;
        if (!(lift > 0))
          continue;
        liftedOwn[v] = 1;
        for (let c = 0;c < 3; c++)
          inertial[3 * v + c] += lift * p[3 + c];
      }
      const plain = new Float64Array(n * 3);
      for (let v = 0;v < n; v++) {
        for (let c = 0;c < 3; c++) {
          plain[3 * v + c] = model.pinned[v] ? inertial[3 * v + c] : this.positions[3 * v + c] + params.dt * damping * this.velocity[3 * v + c];
        }
        if (!body.hit[v] || model.pinned[v])
          continue;
        const p = body.planes.subarray(9 * v, 9 * v + 6);
        const gap = (plain[3 * v] - p[0]) * p[3] + (plain[3 * v + 1] - p[1]) * p[4] + (plain[3 * v + 2] - p[2]) * p[5];
        const lift = Math.max(BODY_START_GAP * params.contactRadius - gap, 0);
        for (let c = 0;c < 3; c++)
          plain[3 * v + c] += lift * p[3 + c];
      }
      const lifts = new Float64Array(n * 3);
      for (let v = 0;v < n; v++) {
        if (model.pinned[v])
          continue;
        let most = 0;
        for (let e = model.vertexFaceOffsets[v];e < model.vertexFaceOffsets[v + 1]; e++) {
          const f = model.vertexFaces[e] >> 2;
          if (!body.faceHit[f])
            continue;
          const p = body.facePlanes.subarray(9 * f, 9 * f + 6);
          let gap = 0;
          for (let c = 0;c < 3; c++) {
            let centre = 0;
            for (let corner = 0;corner < 3; corner++) {
              const w = model.faces[3 * f + corner];
              centre += w === v ? inertial[3 * v + c] : plain[3 * w + c];
            }
            gap += (centre / 3 - p[c]) * p[3 + c];
          }
          const lift = BODY_START_GAP * params.contactRadius - gap;
          if (lift > most) {
            most = lift;
            liftedFace[v] = f;
            for (let c = 0;c < 3; c++)
              lifts[3 * v + c] = lift * p[3 + c];
          }
        }
      }
      for (let i = 0;i < n * 3; i++)
        inertial[i] += lifts[i];
    }
    const start = Float64Array.from(inertial);
    const pull = Math.hypot(...params.gravity);
    if (params.adaptiveStart && pull > 0) {
      const down = params.gravity.map((g) => g / pull), most = pull * params.dt * params.dt;
      for (let v = 0;v < n; v++) {
        if (model.pinned[v])
          continue;
        const now = this.velocity[3 * v] * down[0] + this.velocity[3 * v + 1] * down[1] + this.velocity[3 * v + 2] * down[2];
        const fall = Math.min(Math.max((now - this.before[v]) * params.dt, 0), most);
        for (let c = 0;c < 3; c++)
          start[3 * v + c] += fall * down[c];
      }
    }
    let candidate = start;
    if (contacts)
      detect(this.positions, start, this.positions);
    if (dat) {
      candidate = this.positions;
      for (let round = 0;round < START_ROUNDS; round++) {
        candidate = dat.truncate(start, candidate);
        if (!dat.refresh)
          break;
        detect(candidate, start, candidate);
      }
    }
    const gradient = new Float64Array(n * 3);
    const maxLogScale = stepScaleCap(params.selfContact, budget, this.meanEdge, params.selfContactQueryRadius, params.selfContactRadius);
    const input = {
      model,
      params,
      material,
      colliders,
      x: candidate,
      inertial,
      current: this.positions,
      contacts,
      body,
      carried: params.frictionStick ? this.carried : undefined
    };
    let smallest = Infinity, last = Infinity, kept;
    for (let iteration = 0;iteration < params.iterations; iteration++) {
      evaluateEnergy(input, gradient);
      let squares = 0;
      for (let v = 0;v < n; v++) {
        if (!model.pinned[v])
          squares += gradient[3 * v] ** 2 + gradient[3 * v + 1] ** 2 + gradient[3 * v + 2] ** 2;
      }
      last = Math.sqrt(squares / Math.max(3 * model.freeCount, 1));
      if (last < smallest) {
        smallest = last;
        kept = Float64Array.from(candidate);
      }
      const update = networkUpdate(this.weights, model, gradient, this.history, maxLogScale);
      const proposed = new Float64Array(n * 3);
      for (let v = 0;v < n; v++) {
        for (let c = 0;c < 3; c++) {
          const i = 3 * v + c;
          proposed[i] = model.pinned[v] ? this.pinTargets[i] : candidate[i] + update[i];
        }
      }
      const next = dat ? dat.truncate(proposed, candidate) : proposed;
      if (dat?.refresh && iteration + 1 < params.iterations)
        detect(next, proposed, candidate);
      const applied = new Float64Array(n * 3);
      for (let i = 0;i < n * 3; i++)
        applied[i] = next[i] - candidate[i];
      candidate.set(next);
      this.history.lastUpdate = applied;
    }
    if (kept && !(last <= DIVERGENCE_GUARD * smallest)) {
      candidate.set(kept);
      this.history.logScale.fill(Math.log(this.weights.initialScale));
    }
    if (contacts && params.frictionStick && params.selfContactStiffness !== 0) {
      contacts.settle(candidate, this.positions, params.selfContactRadius, params.frictionEps * params.dt);
    }
    {
      const reach = params.frictionEps * params.dt, plane = new Float64Array(6);
      for (let v = 0;v < n; v++) {
        const o = 3 * v;
        let touched = false, mx = 0, my = 0, mz = 0;
        const near = (p, at2) => (candidate[o] - p[at2]) * p[at2 + 3] + (candidate[o + 1] - p[at2 + 1]) * p[at2 + 4] + (candidate[o + 2] - p[at2 + 2]) * p[at2 + 5] < params.contactRadius;
        if (params.frictionStick && params.contactStiffness !== 0) {
          for (const c of colliders) {
            if (c.kind === 0 /* None */)
              continue;
            colliderPlane(c, this.positions[o], this.positions[o + 1], this.positions[o + 2], plane);
            if (near(plane, 0)) {
              touched = true;
              [mx, my, mz] = c.motion;
            }
          }
          if (body?.hit[v] && near(body.planes, 9 * v)) {
            touched = true;
            mx = body.planes[9 * v + 6];
            my = body.planes[9 * v + 7];
            mz = body.planes[9 * v + 8];
          }
        }
        let sx = 0, sy = 0, sz = 0;
        if (touched) {
          sx = candidate[o] - this.positions[o] - mx + this.carried[o];
          sy = candidate[o + 1] - this.positions[o + 1] - my + this.carried[o + 1];
          sz = candidate[o + 2] - this.positions[o + 2] - mz + this.carried[o + 2];
          const length = Math.hypot(sx, sy, sz);
          if (length > reach) {
            sx *= reach / length;
            sy *= reach / length;
            sz *= reach / length;
          }
        }
        this.carried[o] = sx;
        this.carried[o + 1] = sy;
        this.carried[o + 2] = sz;
      }
    }
    const rawVelocity = new Float64Array(n * 3);
    const travelled = [0, 0, 0];
    const leaveWith = (plane) => {
      let ahead = 0;
      for (let c = 0;c < 3; c++)
        ahead += (travelled[c] - plane[6 + c]) * plane[3 + c];
      if (ahead > 0)
        for (let c = 0;c < 3; c++)
          travelled[c] -= ahead * plane[3 + c];
    };
    for (let v = 0;v < n; v++) {
      for (let c = 0;c < 3; c++)
        travelled[c] = candidate[3 * v + c] - this.positions[3 * v + c];
      if (body && liftedOwn[v])
        leaveWith(body.planes.subarray(9 * v, 9 * v + 9));
      if (body && liftedFace[v] >= 0)
        leaveWith(body.facePlanes.subarray(9 * liftedFace[v], 9 * liftedFace[v] + 9));
      for (let c = 0;c < 3; c++) {
        rawVelocity[3 * v + c] = travelled[c] / params.dt;
        this.positions[3 * v + c] = candidate[3 * v + c];
      }
    }
    {
      const pull2 = Math.hypot(...params.gravity);
      for (let v = 0;v < n; v++) {
        this.before[v] = pull2 > 0 ? (this.velocity[3 * v] * params.gravity[0] + this.velocity[3 * v + 1] * params.gravity[1] + this.velocity[3 * v + 2] * params.gravity[2]) / pull2 : 0;
      }
    }
    const blend = params.velocitySmoothing;
    for (let v = 0;v < n; v++) {
      const start2 = model.neighborOffsets[v], end = model.neighborOffsets[v + 1];
      for (let c = 0;c < 3; c++) {
        let mean = 0;
        for (let e = start2;e < end; e++)
          mean += rawVelocity[3 * model.neighbors[e] + c];
        mean /= Math.max(end - start2, 1);
        const own = rawVelocity[3 * v + c];
        this.velocity[3 * v + c] = model.pinned[v] || blend === 0 ? own : own + blend * (mean - own);
      }
    }
  }
  constrain(target) {
    for (let v = 0;v < this.model.vertexCount; v++) {
      if (!this.model.pinned[v])
        continue;
      for (let c = 0;c < 3; c++)
        target[3 * v + c] = this.pinTargets[3 * v + c];
    }
  }
  async readPositions() {
    return Float32Array.from(this.positions);
  }
  setPinTargets(targets) {
    this.pinTargets = Float64Array.from(targets);
  }
  reset(positions, velocities) {
    this.positions = Float64Array.from(positions);
    this.velocity = velocities ? Float64Array.from(velocities) : new Float64Array(positions.length);
    this.before = Float64Array.from({ length: this.model.vertexCount }, (_, v) => -this.velocity[3 * v + 1]);
    this.carried = new Float64Array(positions.length);
    this.pinTargets = Float64Array.from(positions);
    this.history = initialHistory(this.model.vertexCount, this.weights.initialScale);
    this.contacts.reset();
  }
  dispose() {}
}

// src/gpu/shaders.ts
var WORKGROUP = 64;
var STAT_PARTS = 256;
var POOL_BINS = 64;
var PARAMS_BYTES = 192 + 8 * 32;
var PARAMS = `
struct Collider {
  a: vec4f,       // sphere: centre.xyz, radius   | plane: normal.xyz, offset
  motion: vec4f,  // motion.xyz during this substep, w = kind (0 none, 1 sphere, 2 plane)
}
struct Params {
  gravity: vec4f, // xyz, w = velocity smoothing
  wind: vec4f,    // xyz, w = drag coefficient
  dt: f32, damping: f32, density: f32, mu: f32,
  bulk: f32, slope: f32, bendStiffness: f32, friction: f32,
  contactRadius: f32, contactStiffness: f32, frictionEpsilon: f32, freeCount: f32,
  clothRadius: f32, clothStiffness: f32, radiusFloor: f32, truncation: f32, // radiusFloor, queryRadius: the least and the largest query radius of a vertex
  queryRadius: f32, cell: f32, reach: f32, rings: f32, // cell: 1 / cell size of the contact grids; reach: see queryShader
  // Mesh colliders: the substep covers [bodyStart, bodyEnd] of the way between the two uploaded poses.
  bodyStart: f32, bodyEnd: f32, bodyReach: f32, bodyOn: f32,
  fallStep: f32, stick: f32, maxLogScale: f32, triangles: f32, // fallStep: |g| dt² with the adaptive start, else 0; stick: 1 with frictionStick; maxLogScale: see stepScaleCap; triangles: 1 with triangleContact
  vertexCount: u32, faceCount: u32, hingeCount: u32, colliderCount: u32,
  vfOffsets: u32, vhOffsets: u32, nbOffsets: u32, vfList: u32,
  vhList: u32, nbList: u32, contact: u32, rowCapacity: u32, // cloth-cloth contact: on, slots per row of the pair scratch
  colliders: array<Collider, 8>,
}
@group(0) @binding(0) var<uniform> params: Params;
const TINY = 1.1754944e-38;
const GUARD_BIG = 1e30; // stands for a gradient rms that is not known or not finite
`;
var ELEMENTS = `
struct Face { idx: vec4u, dm: vec4f, area: vec4f }
struct Hinge { idx: vec4u, len: vec4f }
`;
var TOUCH = `
/** Penalty and friction gradient of a point against the contact plane through \`point\`. */
fn touch(x: vec3f, current: vec3f, point: vec3f, normal: vec3f, motion: vec3f, carried: vec3f) -> vec3f {
  let gap = dot(x - point, normal);
  let penetration = max(params.contactRadius - gap, 0.0);
  let load = params.contactStiffness * (penetration / params.contactRadius) * penetration;
  if (!(load > 0.0)) { return vec3f(0.0); }
  var total = -load * normal;
  let relative = x - current - motion + carried; // carried: the slide from the substeps before (frictionStick)
  let tangent = relative - dot(relative, normal) * normal;
  let slip = length(tangent);
  let frictionLoad = params.friction * load;
  let ratio = min(slip / params.frictionEpsilon, 1.0);
  var derivative = frictionLoad;
  if (slip < params.frictionEpsilon) { derivative = frictionLoad * ratio * (2.0 - ratio); }
  if (slip > 0.0) { total += derivative * (tangent / slip); }
  return total;
}
`;
var prepareShader = PARAMS + ELEMENTS + `
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read> vel: array<vec4f>; // w: the velocity before it, along gravity
@group(0) @binding(3) var<storage, read> vstatic: array<vec4f>;
@group(0) @binding(4) var<storage, read> adj: array<u32>;
@group(0) @binding(5) var<storage, read> faces: array<Face>;
@group(0) @binding(6) var<storage, read_write> inertial: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> proposed: array<vec4f>;
// Per vertex, then per face (its centre): point + hit flag, normal, motion, carried slide (vertices only).
// Written here: with the slide, which of these planes lifted the vertex's target (for the finish stage).
@group(0) @binding(8) var<storage, read_write> body: array<vec4f>;

/** A vertex's inertial target without the wind, out of the mesh collider. */
fn plainGoal(v: u32) -> vec3f {
  let pin = vstatic[2u * v];
  if (pin.w > 0.5) { return pin.xyz; }
  var goal = pos[v].xyz + params.dt * params.damping * vel[v].xyz;
  let hit = body[4u * v];
  if (hit.w > 0.5) {
    let normal = body[4u * v + 1u].xyz;
    goal += max(${BODY_START_GAP} * params.contactRadius - dot(goal - hit.xyz, normal), 0.0) * normal;
  }
  return goal;
}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  let pin = vstatic[2u * i];
  var goal = pos[i].xyz + params.dt * params.damping * vel[i].xyz;
  let drag = params.wind.w;
  if (drag != 0.0) { // in still air the cloth's own motion is the relative wind
    var force = vec3f(0.0);
    var carried = 0.0; // drag coefficient of the area this vertex carries
    let begin = adj[params.vfOffsets + i];
    let end = adj[params.vfOffsets + i + 1u];
    for (var e = begin; e < end; e++) {
      let f = faces[adj[params.vfList + e] >> 2u].idx;
      let p0 = pos[f.x].xyz;
      let n = cross(pos[f.y].xyz - p0, pos[f.z].xyz - p0);
      let twiceArea = length(n);
      if (twiceArea > 1e-12) {
        let relative = params.wind.xyz - (vel[f.x].xyz + vel[f.y].xyz + vel[f.z].xyz) / 3.0;
        force += (drag * 0.5 * dot(n, relative) / twiceArea / 3.0) * n;
        carried += drag * 0.5 * twiceArea / 3.0;
      }
    }
    // The force is taken at the old velocity; the divisor keeps it from reversing the motion it opposes.
    let mass = vstatic[2u * i + 1u].x * params.density;
    goal += params.dt * params.dt * force / (mass + params.dt * carried);
  }
  if (pin.w > 0.5) { goal = pin.xyz; }
  var lifted = 0.0; // 1 if the vertex's own contact lifted it, plus twice (1 + the triangle that did)
  // Targets inside a mesh collider are moved out of it (see BODY_START_GAP in src/body.ts).
  if (params.bodyOn > 0.5 && params.contactStiffness != 0.0 && pin.w < 0.5) {
    let hit = body[4u * i];
    if (hit.w > 0.5) {
      let normal = body[4u * i + 1u].xyz;
      let lack = ${BODY_START_GAP} * params.contactRadius - dot(goal - hit.xyz, normal);
      if (lack > 0.0) {
        goal += lack * normal;
        lifted = 1.0;
      }
    }
    // And so are triangles whose centre would start inside it: this corner moves by what the
    // deepest of its triangles lacks. The other two corners are taken without the wind.
    var most = 0.0;
    var lift = vec3f(0.0);
    var deepest = 0u;
    let begin = adj[params.vfOffsets + i];
    let end = adj[params.vfOffsets + i + 1u];
    for (var e = begin; e < end; e++) {
      let f = adj[params.vfList + e] >> 2u;
      let plane = body[4u * (params.vertexCount + f)];
      if (plane.w < 0.5) { continue; }
      let normal = body[4u * (params.vertexCount + f) + 1u].xyz;
      let idx = faces[f].idx;
      var centre = vec3f(0.0);
      for (var c = 0u; c < 3u; c++) {
        if (idx[c] == i) { centre += goal; } else { centre += plainGoal(idx[c]); }
      }
      let lack = ${BODY_START_GAP} * params.contactRadius - dot(centre / 3.0 - plane.xyz, normal);
      if (lack > most) {
        most = lack;
        lift = lack * normal;
        deepest = f + 1u;
      }
    }
    goal += lift;
    lifted += 2.0 * f32(deepest);
  }
  body[4u * i + 3u].w = lifted;
  inertial[i] = vec4f(goal, 0.0);
  // The adaptive start: as far along gravity as the vertex gained speed that way in the last substep.
  var first = goal;
  let pull = length(params.gravity.xyz);
  if (params.fallStep > 0.0 && pull > 0.0 && pin.w < 0.5) {
    let down = params.gravity.xyz / pull;
    first += clamp((dot(vel[i].xyz, down) - vel[i].w) * params.dt, 0.0, params.fallStep) * down;
  }
  proposed[i] = vec4f(first, 0.0); // the truncate stage turns this into the first candidate
}
`;
var elementShader = PARAMS + ELEMENTS + TOUCH + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read> faces: array<Face>;
@group(0) @binding(3) var<storage, read> hinges: array<Hinge>;
@group(0) @binding(4) var<storage, read_write> elem: array<vec4f>;
@group(0) @binding(5) var<storage, read> pos: array<vec4f>;
@group(0) @binding(6) var<storage, read> body: array<vec4f>; // per vertex, then per face: point + hit flag, normal, motion

fn normalDerivative(n: vec3f, len: f32, g: vec3f) -> vec3f {
  return (g - n * dot(n, g)) / len;
}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx < params.faceCount) {
    let face = faces[idx];
    let xi = cand[face.idx.x].xyz;
    let a = cand[face.idx.y].xyz - xi;
    let b = cand[face.idx.z].xyz - xi;
    let dm = face.dm; // 00, 01, 10, 11
    let f0 = a * dm.x + b * dm.z;
    let f1 = a * dm.y + b * dm.w;
    let c = cross(f0, f1);
    let determinant = dot(c, c);
    let ratio = sqrt(max(determinant, 1e-20));
    var derivative = (params.bulk * (ratio - 1.0) - params.mu) / (2.0 * ratio);
    if (determinant < 1e-20) { derivative = params.slope; }
    let area = face.area.x;
    let p0 = area * (params.mu * f0 + 2.0 * derivative * cross(f1, c));
    let p1 = area * (params.mu * f1 + 2.0 * derivative * cross(c, f0));
    elem[2u * idx] = vec4f(p0 * dm.x + p1 * dm.y, 0.0);
    elem[2u * idx + 1u] = vec4f(p0 * dm.z + p1 * dm.w, 0.0);
    var contact = vec3f(0.0);
    let row = 4u * (params.vertexCount + idx);
    if (params.bodyOn > 0.5 && params.contactStiffness != 0.0 && body[row].w > 0.5) {
      let centre = xi + (a + b) / 3.0;
      let current = (pos[face.idx.x].xyz + pos[face.idx.y].xyz + pos[face.idx.z].xyz) / 3.0;
      contact = touch(centre, current, body[row].xyz, body[row + 1u].xyz, body[row + 2u].xyz, vec3f(0.0));
    }
    elem[2u * params.faceCount + 4u * params.hingeCount + idx] = vec4f(contact, 0.0);
  }
  if (idx < params.hingeCount) {
    let hinge = hinges[idx];
    let x0 = cand[hinge.idx.x].xyz;
    let x1 = cand[hinge.idx.y].xyz;
    let x2 = cand[hinge.idx.z].xyz;
    let x3 = cand[hinge.idx.w].xyz;
    let a = x2 - x0; let b = x3 - x0; let c = x3 - x1; let d = x2 - x1;
    let first = cross(a, b);
    let second = cross(c, d);
    let edge = x3 - x2;
    let al = length(first); let bl = length(second); let el = length(edge);
    var gi = vec3f(0.0); var gj = vec3f(0.0); var gk = vec3f(0.0); var gl = vec3f(0.0);
    if (al >= 1e-6 && bl >= 1e-6 && el >= 1e-6) {
      let n1 = first / al; let n2 = second / bl; let tangent = edge / el;
      let nn = cross(n1, n2);
      let cosine = dot(n1, n2);
      let sine = dot(tangent, nn);
      let angle = atan2(sine, cosine);
      let weight = params.bendStiffness * hinge.len.x;
      let s = weight * angle / (cosine * cosine + sine * sine);
      let dc = -sine * s;
      let ds = cosine * s;
      let g1 = normalDerivative(n1, al, dc * n2 + ds * cross(n2, tangent));
      let g2 = normalDerivative(n2, bl, dc * n1 + ds * cross(tangent, n1));
      let ge = normalDerivative(tangent, el, ds * nn);
      let ga = cross(b, g1); let gb = cross(g1, a); let gc = cross(d, g2); let gd = cross(g2, c);
      gi = -ga - gb; gj = -gc - gd; gk = ga + gd - ge; gl = gb + gc + ge;
    }
    let base = 2u * params.faceCount + 4u * idx;
    elem[base] = vec4f(gi, 0.0);
    elem[base + 1u] = vec4f(gj, 0.0);
    elem[base + 2u] = vec4f(gk, 0.0);
    elem[base + 3u] = vec4f(gl, 0.0);
  }
}
`;
var gradientShader = PARAMS + TOUCH + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read> inertial: array<vec4f>;
@group(0) @binding(3) var<storage, read> pos: array<vec4f>;
@group(0) @binding(4) var<storage, read> vstatic: array<vec4f>;
@group(0) @binding(5) var<storage, read> adj: array<u32>;
@group(0) @binding(6) var<storage, read> elem: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> raw: array<vec4f>;
@group(0) @binding(8) var<storage, read> body: array<vec4f>; // per vertex: point + hit flag, normal, motion

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  if (vstatic[2u * i].w > 0.5) {
    raw[i] = vec4f(0.0);
    return;
  }
  let x = cand[i].xyz;
  let current = pos[i].xyz;
  let mass = vstatic[2u * i + 1u].x * params.density;
  var total = mass * (x - inertial[i].xyz) / (params.dt * params.dt) - mass * params.gravity.xyz;
  let carried = params.stick * body[4u * i + 3u].xyz;

  if (params.contactStiffness != 0.0) {
    for (var c = 0u; c < params.colliderCount; c++) {
      let collider = params.colliders[c];
      let kind = collider.motion.w;
      if (kind < 0.5) { continue; }
      var normal = collider.a.xyz;
      var point = current - (dot(normal, current) - collider.a.w) * normal;
      if (kind < 1.5) {
        let offset = current - collider.a.xyz;
        let len = length(offset);
        normal = vec3f(0.0, 1.0, 0.0);
        if (len > 1e-9) { normal = offset / len; }
        point = collider.a.xyz + collider.a.w * normal;
      }
      total += touch(x, current, point, normal, collider.motion.xyz, carried);
    }
    if (params.bodyOn > 0.5) {
      let hit = body[4u * i];
      if (hit.w > 0.5) { total += touch(x, current, hit.xyz, body[4u * i + 1u].xyz, body[4u * i + 2u].xyz, carried); }
    }
  }

  let faceBegin = adj[params.vfOffsets + i];
  let faceEnd = adj[params.vfOffsets + i + 1u];
  for (var e = faceBegin; e < faceEnd; e++) {
    let entry = adj[params.vfList + e];
    let f = entry >> 2u;
    let corner = entry & 3u;
    let g1 = elem[2u * f].xyz;
    let g2 = elem[2u * f + 1u].xyz;
    if (corner == 0u) { total -= g1 + g2; } else if (corner == 1u) { total += g1; } else { total += g2; }
    total += elem[2u * params.faceCount + 4u * params.hingeCount + f].xyz / 3.0; // the centre's contact (see elementShader)
  }
  let hingeBegin = adj[params.vhOffsets + i];
  let hingeEnd = adj[params.vhOffsets + i + 1u];
  for (var e = hingeBegin; e < hingeEnd; e++) {
    total += elem[2u * params.faceCount + adj[params.vhList + e]].xyz;
  }
  raw[i] = vec4f(total, 0.0);
}
`;
var reduceShader = PARAMS + `
@group(0) @binding(1) var<storage, read> raw: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> stat: array<vec4f>;

@compute @workgroup_size(${STAT_PARTS})
fn main(@builtin(local_invocation_id) lid: vec3u) {
  var peak = 0.0;
  for (var i = lid.x; i < params.vertexCount; i += ${STAT_PARTS}u) {
    let g = abs(raw[i].xyz);
    peak = max(peak, max(g.x, max(g.y, g.z)));
    if (!(g.x + g.y + g.z < GUARD_BIG)) { peak = GUARD_BIG; } // not finite: the rms stage reports it
  }
  var safe = 1.0;
  if (peak > 0.0) { safe = peak; }
  var squares = 0.0;
  for (var i = lid.x; i < params.vertexCount; i += ${STAT_PARTS}u) {
    let g = raw[i].xyz / safe;
    squares += dot(g, g);
  }
  stat[lid.x] = vec4f(peak, squares, 0.0, 0.0);
}
`;
var rmsShader = PARAMS + `
@group(0) @binding(1) var<storage, read> stat: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> glob: array<vec4f>;

@compute @workgroup_size(1)
fn main() {
  glob[2].x = min(glob[2].x, glob[0].x);
  var peak = 0.0;
  for (var p = 0u; p < ${STAT_PARTS}u; p++) { peak = max(peak, stat[p].x); }
  var safe = 1.0;
  if (peak > 0.0) { safe = peak; }
  var meanSquare = 0.0;
  for (var p = 0u; p < ${STAT_PARTS}u; p++) {
    let ratio = stat[p].x / safe;
    meanSquare += stat[p].y * ratio * ratio;
  }
  meanSquare /= max(3.0 * params.freeCount, 1.0);
  var rms = max(peak * sqrt(max(meanSquare, TINY)), TINY);
  if (!(rms < GUARD_BIG) || peak >= GUARD_BIG) { rms = GUARD_BIG; }
  glob[0].x = rms;
}
`;
var HEALTHY = `
fn healthy(last: f32, earlier: f32) -> bool { return last <= ${DIVERGENCE_GUARD} * min(earlier, last); }
`;
var beginShader = PARAMS + HEALTHY + `
@group(0) @binding(1) var<storage, read_write> glob: array<vec4f>;

@compute @workgroup_size(1)
fn main() {
  if (!healthy(glob[0].x, glob[2].x)) { glob[1] = vec4f(vec3f(glob[2].y + 0.0 * params.dt), 0.0); }
  glob[0].x = GUARD_BIG;
  glob[2].x = GUARD_BIG;
}
`;
var keepShader = PARAMS + `
@group(0) @binding(1) var<storage, read> glob: array<vec4f>;
@group(0) @binding(2) var<storage, read> cand: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> best: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  if (glob[0].x < glob[2].x) { best[i] = cand[i]; }
}
`;
var network = (half) => (half ? `enable f16;
` : "") + PARAMS + `
alias Act = ${half ? "vec4<f16>" : "vec4f"};
alias Block = ${half ? "mat4x4<f16>" : "mat4x4f"};
`;
var ACTIVATIONS = `
fn safeTanh(v: vec3f) -> vec3f { return tanh(clamp(v, vec3f(-20.0), vec3f(20.0))); }
fn softClip(v: vec3f) -> vec3f { return 10.0 * safeTanh(v * 0.1); }
fn silu(v: vec4f) -> vec4f { return v / (1.0 + exp(-v)); }
fn gelu(v: vec4f) -> vec4f {
  // erf via Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7)
  let z = v * 0.70710678;
  let a = abs(z);
  let t = 1.0 / (1.0 + 0.3275911 * a);
  let poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return 0.5 * v * (1.0 + sign(z) * (1.0 - poly * exp(-a * a)));
}
`;
var encodeShader = (o, half) => network(half) + ACTIVATIONS + `
@group(0) @binding(1) var<storage, read> raw: array<vec4f>;
@group(0) @binding(2) var<storage, read> lastGradient: array<vec4f>;
@group(0) @binding(3) var<storage, read> lastUpdate: array<vec4f>;
@group(0) @binding(4) var<storage, read> glob: array<vec4f>;
@group(0) @binding(5) var<storage, read> vecs: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> y: array<Act>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  let rms = glob[0].x;
  let updateScale = max(exp(glob[1].xyz), vec3f(TINY));
  let g = softClip(raw[i].xyz / rms);
  let lg = softClip(lastGradient[i].xyz / rms);
  let lu = softClip(lastUpdate[i].xyz / updateScale);
  let f0 = vec4f(g, lg.x);
  let f1 = vec4f(lg.yz, lu.xy);
  let f2 = vec4f(lu.z, 0.0, 0.0, 0.0);
  for (var m = 0u; m < ${o.quads}u; m++) {
    var acc = vecs[${o.vecs.b1}u + m];
    for (var c = 0u; c < 4u; c++) {
      let row = ${o.vecs.w1}u + (4u * m + c) * 3u;
      acc[c] += dot(vecs[row], f0) + dot(vecs[row + 1u], f1) + dot(vecs[row + 2u], f2);
    }
    y[i * ${o.quads}u + m] = Act(silu(acc));
  }
}
`;
var DENSE_TILE = 4;
var DENSE_OUTPUTS = 2;
var denseShader = (layer) => {
  const outputs = Array.from({ length: DENSE_OUTPUTS }, (_, q) => q);
  const tile = Array.from({ length: DENSE_TILE }, (_, b) => b);
  return network(layer.half) + ACTIVATIONS + `
@group(0) @binding(1) var<storage, read> x: array<Act>;
@group(0) @binding(2) var<storage, read> mats: array<Block>;
@group(0) @binding(3) var<storage, read> vecs: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> y: array<Act>;
${layer.residual ? "@group(0) @binding(5) var<storage, read> residual: array<Act>;" : ""}

@compute @workgroup_size(16, 4)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x * ${tile.length}u;
  let m = gid.y * ${DENSE_OUTPUTS}u;
  if (i >= params.vertexCount || m >= ${layer.outQuads}u) { return; }
  ${outputs.map((q) => tile.map((b) => `var a${q}_${b} = vec4f(0.0);`).join(" ")).join(`
  `)}
  let row = ${layer.mat}u + m * ${layer.inQuads}u;
  let base = i * ${layer.inQuads}u;
  for (var k = 0u; k < ${layer.inQuads}u; k++) {
    ${tile.map((b) => `let x${b} = x[base + ${b * layer.inQuads}u + k];`).join(`
    `)}
    ${outputs.map((q) => `let block${q} = mats[row + ${q * layer.inQuads}u + k];
    ${tile.map((b) => `a${q}_${b} += vec4f(block${q} * x${b});`).join(" ")}`).join(`
    `)}
  }
  let out = i * ${layer.outQuads}u + m;
  ${outputs.map((q) => `let bias${q} = vecs[${layer.bias}u + m + ${q}u];
  ` + tile.map((b) => {
    const sum = `a${q}_${b} + bias${q}`;
    const at2 = `out + ${b * layer.outQuads + q}u`;
    return `y[${at2}] = Act(${layer.activation === "none" ? sum : `${layer.activation}(${sum})`}${layer.residual ? ` + vec4f(residual[${at2}])` : ""});`;
  }).join(`
  `)).join(`
  `)}
}
`;
};
var normShader = (gamma, beta, half, quads) => network(half) + `
@group(0) @binding(1) var<storage, read> x: array<Act>;
@group(0) @binding(2) var<storage, read> vecs: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> y: array<Act>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  var sum = vec4f(0.0);
  for (var k = 0u; k < ${quads}u; k++) { sum += vec4f(x[i * ${quads}u + k]); }
  let mean = dot(sum, vec4f(1.0)) / ${4 * quads}.0;
  var squares = vec4f(0.0);
  for (var k = 0u; k < ${quads}u; k++) {
    let d = vec4f(x[i * ${quads}u + k]) - mean;
    squares += d * d;
  }
  let inv = inverseSqrt(dot(squares, vec4f(1.0)) / ${4 * quads}.0 + 1e-5);
  for (var k = 0u; k < ${quads}u; k++) {
    y[i * ${quads}u + k] = Act((vec4f(x[i * ${quads}u + k]) - mean) * inv * vecs[${gamma}u + k] + vecs[${beta}u + k]);
  }
}
`;
var gatherShader = (half, quads) => network(half) + `
@group(0) @binding(1) var<storage, read> x: array<Act>;
@group(0) @binding(2) var<storage, read> adj: array<u32>;
@group(0) @binding(3) var<storage, read_write> y: array<Act>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let k = gid.y;
  if (i >= params.vertexCount) { return; }
  let begin = adj[params.nbOffsets + i];
  let end = adj[params.nbOffsets + i + 1u];
  var sum = vec4f(0.0);
  for (var e = begin; e < end; e++) { sum += vec4f(x[adj[params.nbList + e] * ${quads}u + k]); }
  y[i * ${quads}u + k] = Act(sum / f32(max(end - begin, 1u)));
}
`;
var directionShader = (o, half) => network(half) + ACTIVATIONS + `
@group(0) @binding(1) var<storage, read> x: array<Act>;
@group(0) @binding(2) var<storage, read> vecs: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> direction: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  var acc = vecs[${o.vecs.bd2}u].xyz;
  for (var k = 0u; k < ${o.quads}u; k++) {
    let xk = vec4f(x[i * ${o.quads}u + k]);
    acc += vec3f(dot(vecs[${o.vecs.d2}u + k], xk), dot(vecs[${o.vecs.d2 + o.quads}u + k], xk), dot(vecs[${o.vecs.d2 + 2 * o.quads}u + k], xk));
  }
  direction[i] = vec4f(safeTanh(acc), 0.0);
}
`;
var poolShader = (half, quads) => network(half) + `
@group(0) @binding(1) var<storage, read> x: array<Act>;
@group(0) @binding(2) var<storage, read_write> pool: array<vec4f>;

@compute @workgroup_size(${POOL_BINS})
fn main(@builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) wid: vec3u) {
  var sum = vec4f(0.0);
  for (var i = lid.x; i < params.vertexCount; i += ${POOL_BINS}u) { sum += vec4f(x[i * ${quads}u + wid.x]); }
  pool[lid.x * ${quads}u + wid.x] = sum;
}
`;
var poolMeanShader = (quads) => PARAMS + `
@group(0) @binding(1) var<storage, read> pool: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> small: array<vec4f>;

@compute @workgroup_size(${quads})
fn main(@builtin(local_invocation_id) lid: vec3u) {
  var sum = vec4f(0.0);
  for (var bin = 0u; bin < ${POOL_BINS}u; bin++) { sum += pool[bin * ${quads}u + lid.x]; }
  small[lid.x] = sum / f32(params.vertexCount);
}
`;
var scaleHiddenShader = (o, half) => network(half) + ACTIVATIONS + `
@group(0) @binding(1) var<storage, read> small: array<vec4f>;
@group(0) @binding(2) var<storage, read> mats: array<Block>;
@group(0) @binding(3) var<storage, read> vecs: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> hidden: array<vec4f>;

@compute @workgroup_size(${o.quads})
fn main(@builtin(local_invocation_id) lid: vec3u) {
  let m = lid.x;
  // The "0.0 * params.dt" keeps binding 0 in the auto-generated layout; every stage binds Params.
  var acc = vecs[${o.vecs.bs1}u + m] + vec4f(0.0 * params.dt);
  for (var k = 0u; k < ${o.quads}u; k++) { acc += vec4f(mats[${o.mats.s1}u + m * ${o.quads}u + k] * Act(small[k])); }
  hidden[m] = silu(acc);
}
`;
var scaleShader = (o) => PARAMS + ACTIVATIONS + `
@group(0) @binding(1) var<storage, read> hidden: array<vec4f>;
@group(0) @binding(2) var<storage, read> vecs: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> glob: array<vec4f>;

@compute @workgroup_size(1)
fn main() {
  var acc = vecs[${o.vecs.bs2}u].xyz + vec3f(0.0 * params.dt);
  for (var k = 0u; k < ${o.quads}u; k++) {
    let xk = hidden[k];
    acc += vec3f(dot(vecs[${o.vecs.s2}u + k], xk), dot(vecs[${o.vecs.s2 + o.quads}u + k], xk), dot(vecs[${o.vecs.s2 + 2 * o.quads}u + k], xk));
  }
  let controller = 2.0 * safeTanh(acc * 0.5) - 1.0;
  let scale = max(glob[1].xyz + controller, vec3f(${MIN_LOG_SCALE}.0));
  glob[3] = vec4f(scale, 0.0);
  glob[1] = vec4f(min(scale, vec3f(params.maxLogScale)), 0.0);
}
`;
var applyShader = PARAMS + `
@group(0) @binding(1) var<storage, read> direction: array<vec4f>;
@group(0) @binding(2) var<storage, read> glob: array<vec4f>;
@group(0) @binding(3) var<storage, read> vstatic: array<vec4f>;
@group(0) @binding(4) var<storage, read> raw: array<vec4f>;
@group(0) @binding(5) var<storage, read> cand: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> proposed: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> lastGradient: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  let pin = vstatic[2u * i];
  var after = cand[i].xyz + exp(glob[3].xyz) * direction[i].xyz;
  if (pin.w > 0.5) { after = pin.xyz; }
  proposed[i] = vec4f(after, 0.0);
  lastGradient[i] = raw[i];
}
`;
var finishShader = PARAMS + HEALTHY + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> vel: array<vec4f>; // bound to the scratch velocity buffer
@group(0) @binding(4) var<storage, read> glob: array<vec4f>;
@group(0) @binding(5) var<storage, read> best: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> body: array<vec4f>; // per vertex: point + hit flag, normal, motion, carried slide

fn finite(v: vec3f) -> bool { return abs(v.x) + abs(v.y) + abs(v.z) < 1e15; }

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  var x = cand[i].xyz;
  if (!healthy(glob[0].x, glob[2].x) || !finite(x)) { x = best[i].xyz; }
  if (!finite(x)) { x = pos[i].xyz; }
  // What a mesh collider lifted out of itself leaves no faster than the collider moves (LIFTED in src/body.ts).
  var travelled = x - pos[i].xyz;
  if (params.bodyOn > 0.5) {
    let lifted = u32(body[4u * i + 3u].w);
    if ((lifted & 1u) == 1u) {
      let normal = body[4u * i + 1u].xyz;
      travelled -= max(dot(travelled - body[4u * i + 2u].xyz, normal), 0.0) * normal;
    }
    if (lifted > 1u) {
      let row = 4u * (params.vertexCount + (lifted >> 1u) - 1u);
      let normal = body[row + 1u].xyz;
      travelled -= max(dot(travelled - body[row + 2u].xyz, normal), 0.0) * normal;
    }
  }
  // Sticking friction: what a vertex on a collider slid, on top of what it carried, is carried on,
  // up to the length at which friction is at its full strength. Off a collider, nothing.
  var slide = vec3f(0.0);
  if (params.stick > 0.5 && params.contactStiffness != 0.0) {
    let current = pos[i].xyz;
    var touched = false;
    var motion = vec3f(0.0);
    for (var c = 0u; c < params.colliderCount; c++) {
      let collider = params.colliders[c];
      let kind = collider.motion.w;
      if (kind < 0.5) { continue; }
      var normal = collider.a.xyz;
      var point = current - (dot(normal, current) - collider.a.w) * normal;
      if (kind < 1.5) {
        let offset = current - collider.a.xyz;
        let len = length(offset);
        normal = vec3f(0.0, 1.0, 0.0);
        if (len > 1e-9) { normal = offset / len; }
        point = collider.a.xyz + collider.a.w * normal;
      }
      if (dot(x - point, normal) < params.contactRadius) { touched = true; motion = collider.motion.xyz; }
    }
    if (params.bodyOn > 0.5) {
      let hit = body[4u * i];
      if (hit.w > 0.5 && dot(x - hit.xyz, body[4u * i + 1u].xyz) < params.contactRadius) { touched = true; motion = body[4u * i + 2u].xyz; }
    }
    if (touched) {
      slide = x - current - motion + body[4u * i + 3u].xyz;
      let slid = length(slide);
      if (slid > params.frictionEpsilon) { slide *= params.frictionEpsilon / slid; }
    }
  }
  body[4u * i + 3u] = vec4f(slide, 0.0);
  vel[i] = vec4f(travelled / params.dt, 0.0);
  pos[i] = vec4f(x, 0.0);
}
`;
var smoothShader = PARAMS + `
@group(0) @binding(1) var<storage, read> rawVel: array<vec4f>;
@group(0) @binding(2) var<storage, read> adj: array<u32>;
@group(0) @binding(3) var<storage, read> vstatic: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> vel: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  var v = rawVel[i].xyz;
  if (params.gravity.w > 0.0 && vstatic[2u * i].w < 0.5) {
    let begin = adj[params.nbOffsets + i];
    let end = adj[params.nbOffsets + i + 1u];
    var mean = vec3f(0.0);
    for (var e = begin; e < end; e++) { mean += rawVel[adj[params.nbList + e]].xyz; }
    mean /= f32(max(end - begin, 1u));
    v += params.gravity.w * (mean - v);
  }
  // w keeps the velocity this one replaces, along gravity (see the adaptive start in prepare).
  let pull = length(params.gravity.xyz);
  var before = 0.0;
  if (pull > 0.0) { before = dot(vel[i].xyz, params.gravity.xyz / pull); }
  vel[i] = vec4f(v, before);
}
`;

// src/gpu/bodyShaders.ts
var bodyQueryShader = PARAMS + ELEMENTS + `
// A node's box at one pose. link: the triangle count in the top 8 bits (0: an inner node) and the
// first triangle, or the first of the two adjacent children, in the rest. margin: the largest
// margin among the node's triangles.
struct Node { lo: vec3f, link: u32, hi: vec3f, margin: f32 }
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
// Two poses of the collider, vertices (w: the vertex's margin) and boxes. Each step() writes the
// new pose over the older of the two, so which one is the start pose alternates: params.bodyOn
// is 1 when the motion runs from pose A to pose B and 2 when it runs from B to A.
@group(0) @binding(2) var<storage, read> bodyFrom: array<vec4f>;
@group(0) @binding(3) var<storage, read> bodyTo: array<vec4f>;
@group(0) @binding(4) var<storage, read> bodyFaces: array<vec4u>;
@group(0) @binding(5) var<storage, read> bodyNodes: array<Node>;
@group(0) @binding(6) var<storage, read> bodyNodes1: array<Node>;
@group(0) @binding(7) var<storage, read_write> bodyContact: array<vec4f>;
@group(0) @binding(8) var<storage, read> faces: array<Face>;

/** How far along from pose A to pose B the collider is at the start of the substep. */
fn blend() -> f32 { return select(params.bodyStart, 1.0 - params.bodyStart, params.bodyOn > 1.5); }

struct Closest { point: vec3f, bary: vec3f }
// A surface the point may be in contact with: closest point, normal, motion, signed distance, margin.
struct Candidate { point: vec3f, normal: vec3f, motion: vec3f, signed: f32, margin: f32 }

// The signed distances add up to the width of the gap; across a thin part the sum is negative.
fn opposes(a: Candidate, b: Candidate) -> bool {
  return dot(a.normal, b.normal) < ${BODY_OPPOSED} && a.signed + b.signed > 0.0;
}

/** Squared distance from p to node \`id\`'s box at the start of the substep. */
fn gapTo(id: u32, p: vec3f) -> f32 {
  let lo = mix(bodyNodes[id].lo, bodyNodes1[id].lo, blend());
  let hi = mix(bodyNodes[id].hi, bodyNodes1[id].hi, blend());
  let gap = max(max(lo - p, p - hi), vec3f(0.0));
  return dot(gap, gap);
}

/** The largest margin among node \`id\`'s triangles; like the vertices' margins, read from the newer pose. */
fn marginOf(id: u32) -> f32 { return select(bodyNodes1[id].margin, bodyNodes[id].margin, params.bodyOn > 1.5); }

fn closestOnTriangle(a: vec3f, b: vec3f, c: vec3f, p: vec3f) -> Closest {
  let ab = b - a;
  let ac = c - a;
  let ap = p - a;
  let n = cross(ab, ac);
  let areaSq = dot(n, n);
  if (areaSq > 0.0) {
    let v = dot(cross(ap, ac), n) / areaSq;
    let w = dot(cross(ab, ap), n) / areaSq;
    let u = 1.0 - v - w;
    if (min(u, min(v, w)) >= 0.0) { return Closest(a + v * ab + w * ac, vec3f(u, v, w)); }
  }
  var best = dot(ap, ap);
  var out = Closest(a, vec3f(1.0, 0.0, 0.0));
  for (var i = 0u; i < 3u; i++) {
    var tail = a; var tip = b;
    if (i == 1u) { tail = b; tip = c; } else if (i == 2u) { tail = c; tip = a; }
    let edge = tip - tail;
    let lengthSq = dot(edge, edge);
    if (!(lengthSq > 0.0)) { continue; }
    let t = clamp(dot(p - tail, edge) / lengthSq, 0.0, 1.0);
    let q = tail + t * edge;
    let d = dot(p - q, p - q);
    if (d < best) {
      best = d;
      var bary = vec3f(1.0 - t, t, 0.0);
      if (i == 1u) { bary = vec3f(0.0, 1.0 - t, t); } else if (i == 2u) { bary = vec3f(t, 0.0, 1.0 - t); }
      out = Closest(q, bary);
    }
  }
  return out;
}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount + params.faceCount) { return; }
  // Triangles only with triangleContact; without it they have no contact.
  if (i >= params.vertexCount && params.triangles < 0.5) { bodyContact[4u * i] = vec4f(0.0); return; }
  // The vertices, then the centre of every triangle (see bodyContacts in src/cpu.ts).
  var p = pos[min(i, params.vertexCount - 1u)].xyz;
  if (i >= params.vertexCount) {
    let corners = faces[i - params.vertexCount].idx;
    p = (pos[corners.x].xyz + pos[corners.y].xyz + pos[corners.z].xyz) / 3.0;
  }
  let span = (params.bodyEnd - params.bodyStart) * select(1.0, -1.0, params.bodyOn > 1.5);
  let at = blend();
  var bestSq = params.bodyReach * params.bodyReach;
  var bestFacing = -1.0;
  var found = false;
  var nearest = Candidate(vec3f(0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0), 0.0, 0.0);
  var nearestClose = false;
  // The nearest surface the point rests on, which goes before the nearest of all (see BODY_RESTING).
  let resting = ${BODY_RESTING} * params.contactRadius;
  let largest = marginOf(0u);
  // A triangle counts while its contact surface is within this (see queryBody).
  let near = params.bodyReach - largest;
  let restingLimit = resting + largest;
  var restingSq = restingLimit * restingLimit;
  var rests = false;
  var rested = nearest;
  // The normal of the point's contact a substep ago, read before this substep's is written (see
  // 'before' in queryBody): a surface the point is behind and that faces away from it is barred.
  let remembered = bodyContact[4u * i].w > 0.5;
  let before = bodyContact[4u * i + 1u].xyz;
  var barred = nearest;
  var barredSq = bestSq;
  var hasBarred = false;
  // The nearest surface that faces the other way from the nearest of all (see BODY_OPPOSED).
  var opposite = nearest;
  var hasOpposite = false;
  var oppositeSq = 0.0;
  var stack: array<u32, ${STACK_SIZE}>;
  var gaps: array<f32, ${STACK_SIZE}>;
  var top = 1u;
  stack[0] = 0u;
  gaps[0] = gapTo(0u, p);
  while (top > 0u) {
    top--;
    let id = stack[top];
    let gap = gaps[top];
    let nearLimit = near + marginOf(id);
    let restLimit = resting + marginOf(id);
    let inNear = gap <= bestSq * (1.0 + 1e-5) + 1e-12 && gap <= nearLimit * nearLimit * (1.0 + 1e-5) + 1e-12;
    let inRest = gap <= restLimit * restLimit * (1.0 + 1e-5) + 1e-12;
    // Written so that a point that is not a number (a diverged cloth) is pruned at the root.
    if (!(inNear || inRest)) { continue; }
    let first = bodyNodes[id].link & 0xffffffu;
    let count = bodyNodes[id].link >> 24u;
    if (count == 0u) {
      if (top + 2u <= ${STACK_SIZE}u) {
        // The nearer child goes on top: it usually holds the closest triangle, which prunes the other.
        let nearGap = gapTo(first, p);
        let farGap = gapTo(first + 1u, p);
        let swap = farGap < nearGap;
        stack[top] = select(first + 1u, first, swap);
        gaps[top] = select(farGap, nearGap, swap);
        stack[top + 1u] = select(first, first + 1u, swap);
        gaps[top + 1u] = select(nearGap, farGap, swap);
        top += 2u;
      }
      continue;
    }
    for (var t = first; t < first + count; t++) {
      let face = bodyFaces[t];
      let a0 = bodyFrom[face.x].xyz; let da = bodyTo[face.x].xyz - a0;
      let b0 = bodyFrom[face.y].xyz; let db = bodyTo[face.y].xyz - b0;
      let c0 = bodyFrom[face.z].xyz; let dc = bodyTo[face.z].xyz - c0;
      let a = a0 + at * da;
      let b = b0 + at * db;
      let c = c0 + at * dc;
      let hit = closestOnTriangle(a, b, c, p);
      let rel = p - hit.point;
      let distanceSq = dot(rel, rel);
      let distance = sqrt(distanceSq);
      let n = cross(b - a, c - a);
      let area = length(n);
      let along = dot(n, rel);
      var facing = 0.0;
      if (area > 0.0) {
        facing = 1.0;
        if (distance > 1e-7) { facing = abs(along) / (area * distance); }
      }
      var side = rel / max(distance, 1e-20);
      var signed = 0.0;
      if (distance > 1e-7) {
        if (along < 0.0) { side = -side; }
        signed = select(distance, -distance, along < 0.0);
      } else if (area > 0.0) {
        side = n / area;
      } else {
        side = vec3f(0.0, 1.0, 0.0);
      }
      // Margins are read from the newer pose: a margin changed while the collider stands still is only written there.
      let marginA = vec3f(bodyFrom[face.x].w, bodyFrom[face.y].w, bodyFrom[face.z].w);
      let marginB = vec3f(bodyTo[face.x].w, bodyTo[face.y].w, bodyTo[face.z].w);
      let offset = dot(hit.bary, select(marginB, marginA, params.bodyOn > 1.5));
      let candidate = Candidate(hit.point, side, span * (hit.bary.x * da + hit.bary.y * db + hit.bary.z * dc), signed, offset);
      if (remembered && signed < 0.0 && dot(side, before) < 0.0) {
        if (distanceSq < barredSq && distance - offset < near) {
          barredSq = distanceSq;
          barred = candidate;
          hasBarred = true;
        }
        continue;
      }
      let close = distance - offset <= resting;
      if (close && along > 0.0 && facing > ${RESTING_FACING} && distanceSq < restingSq) {
        restingSq = distanceSq;
        rests = true;
        rested = candidate;
      }
      let tolerance = 1e-5 * bestSq + 1e-12;
      let wins = (distanceSq < bestSq - tolerance || (found && distanceSq <= bestSq + tolerance && facing > bestFacing))
        && distance - offset < near;
      if (wins) {
        // The surface this one takes over from may be the other side of a gap the point is in.
        if (found && nearestClose && opposes(nearest, candidate)
            && (!hasOpposite || !opposes(opposite, candidate) || bestSq < oppositeSq)) {
          opposite = nearest;
          oppositeSq = bestSq;
          hasOpposite = true;
        } else if (hasOpposite && !opposes(opposite, candidate)) {
          hasOpposite = false;
        }
        found = true;
        bestSq = distanceSq;
        bestFacing = facing;
        nearest = candidate;
        nearestClose = close;
      } else if (close && found && opposes(candidate, nearest) && (!hasOpposite || distanceSq < oppositeSq)) {
        opposite = candidate;
        oppositeSq = distanceSq;
        hasOpposite = true;
      }
    }
  }
  var chosen = nearest;
  if (rests) { chosen = rested; }
  if (!found && !rests && hasBarred) {
    chosen = barred;
    found = true;
  }
  var other = opposite;
  var pinched = hasOpposite && opposes(opposite, chosen);
  if (rests && found && opposes(rested, nearest)) {
    other = nearest;
    pinched = true;
  }
  var margin = chosen.margin;
  if (pinched) {
    // Between two surfaces (see BODY_OPPOSED): the wider margin gives way, and the surface the
    // point is deeper into is its contact.
    let width = chosen.signed + other.signed;
    let limit = max(width / 2.0, min(chosen.margin, other.margin));
    let mine = min(chosen.margin, max(limit, width - other.margin));
    let theirs = min(other.margin, max(limit, width - chosen.margin));
    margin = mine;
    if (theirs - other.signed > mine - chosen.signed) {
      chosen = other;
      margin = theirs;
    }
  }
  // The closest point is carried along with the collider to the end of the substep (see queryBody).
  let point = chosen.point + chosen.motion + margin * chosen.normal;
  let normal = chosen.normal;
  let motion = chosen.motion;
  var flag = 0.0;
  if (found || rests) { flag = 1.0; }
  bodyContact[4u * i] = vec4f(point, flag);
  bodyContact[4u * i + 1u] = vec4f(normal, 0.0);
  bodyContact[4u * i + 2u] = vec4f(motion, 0.0);
}
`;

// src/gpu/contactShaders.ts
var CELLS_PER_REACH = 1.5;
var BLOCK = 64;
function contactLayout(model, veOffsets, veList) {
  const table = (count) => {
    let size = 64;
    while (size < 2 * count)
      size *= 2;
    return size;
  };
  const edgeCount = model.edges.length / 2;
  const rows = model.vertexCount + model.faceCount + edgeCount;
  return {
    vertexCount: model.vertexCount,
    faceCount: model.faceCount,
    edgeCount,
    rows,
    blocks: Math.ceil(rows / BLOCK),
    tables: [table(model.faceCount), table(edgeCount)],
    veOffsets,
    veList
  };
}
var CONTACT_MATH = `
const SMALL = 1e-9;
struct TriHit { point: vec3f, bary: vec3f }
struct Separator { valid: bool, n: vec3f, support: vec3f, gap: f32 }

fn triangleClosest(a: vec3f, b: vec3f, c: vec3f, p: vec3f) -> TriHit {
  let ab = b - a;
  let ac = c - a;
  let normal = cross(ab, ac);
  let areaSq = dot(normal, normal);
  if (areaSq > 0.0) {
    let v = dot(cross(p - a, ac), normal) / areaSq;
    let w = dot(cross(ab, p - a), normal) / areaSq;
    let u = 1.0 - v - w;
    if (min(u, min(v, w)) >= 0.0) { return TriHit(a + v * ab + w * ac, vec3f(u, v, w)); }
  }
  var vertices = array<vec3f, 3>(a, b, c);
  var closest = a;
  var bary = vec3f(1.0, 0.0, 0.0);
  var best = dot(p - a, p - a);
  for (var i = 0u; i < 3u; i++) {
    let j = (i + 1u) % 3u;
    let edge = vertices[j] - vertices[i];
    let lengthSq = dot(edge, edge);
    if (lengthSq > 0.0) {
      let t = clamp(dot(p - vertices[i], edge) / lengthSq, 0.0, 1.0);
      let candidate = vertices[i] + t * edge;
      let distance = dot(p - candidate, p - candidate);
      if (distance < best) {
        best = distance;
        closest = candidate;
        bary = vec3f(0.0);
        bary[i] = 1.0 - t;
        bary[j] = t;
      }
    }
  }
  return TriHit(closest, bary);
}

fn segmentClosest(p1: vec3f, q1: vec3f, p2: vec3f, q2: vec3f, epsilon: f32) -> vec2f {
  let d1 = q1 - p1;
  let d2 = q2 - p2;
  let r = p1 - p2;
  let a = dot(d1, d1);
  let e = dot(d2, d2);
  let f = dot(d2, r);
  if (a <= epsilon && e <= epsilon) { return vec2f(0.0); }
  if (a <= epsilon) { return vec2f(0.0, clamp(f / e, 0.0, 1.0)); }
  let c = dot(d1, r);
  if (e <= epsilon) { return vec2f(clamp(-c / a, 0.0, 1.0), 0.0); }
  let b = dot(d1, d2);
  let denominator = a * e - b * b;
  var s = 0.0;
  if (denominator != 0.0) { s = clamp((b * f - c * e) / denominator, 0.0, 1.0); }
  var t = (b * s + f) / e;
  if (t < 0.0) {
    t = 0.0;
    s = clamp(-c / a, 0.0, 1.0);
  } else if (t > 1.0) {
    t = 1.0;
    s = clamp((b - c) / a, 0.0, 1.0);
  }
  return vec2f(s, t);
}
`;
var SEPARATORS = `
fn certify(rawN: vec3f, positiveIn: array<vec3f, 3>, positiveCount: u32,
           negativeIn: array<vec3f, 3>, negativeCount: u32) -> Separator {
  var positive = positiveIn;
  var negative = negativeIn;
  let len = length(rawN);
  if (len <= SMALL) { return Separator(false, vec3f(0.0), negative[0], 0.0); }
  let n = rawN / len;
  let origin = negative[0];
  var positiveMin = dot(n, positive[0] - origin);
  for (var i = 1u; i < positiveCount; i++) { positiveMin = min(positiveMin, dot(n, positive[i] - origin)); }
  var support = negative[0];
  var negativeMax = 0.0;
  for (var i = 1u; i < negativeCount; i++) {
    let projection = dot(n, negative[i] - origin);
    if (projection > negativeMax) {
      negativeMax = projection;
      support = negative[i];
    }
  }
  let gap = positiveMin - negativeMax;
  return Separator(gap > 0.0, n, support, gap);
}

fn certifyUnoriented(axis: vec3f, positive: array<vec3f, 3>, positiveCount: u32,
                     negative: array<vec3f, 3>, negativeCount: u32) -> Separator {
  let forward = certify(axis, positive, positiveCount, negative, negativeCount);
  if (forward.valid) { return forward; }
  return certify(-axis, positive, positiveCount, negative, negativeCount);
}

fn featureCross(u: vec3f, v: vec3f) -> vec3f {
  let u2 = dot(u, u);
  let v2 = dot(v, v);
  if (u2 <= SMALL * SMALL || v2 <= SMALL * SMALL) { return vec3f(0.0); }
  let c = cross(u, v);
  let c2 = dot(c, c);
  if (c2 <= 1e-8 * u2 * v2) { return vec3f(0.0); }
  return c / sqrt(c2);
}

fn closestOnSegment(p: vec3f, a: vec3f, b: vec3f) -> vec3f {
  let d = b - a;
  let d2 = dot(d, d);
  if (d2 <= SMALL * SMALL) { return a; }
  if (dot(p - a, p - a) <= dot(p - b, p - b)) { return a + clamp(dot(p - a, d) / d2, 0.0, 1.0) * d; }
  return b - clamp(dot(p - b, -d) / d2, 0.0, 1.0) * d;
}

fn vtSeparator(v: vec3f, a: vec3f, b: vec3f, c: vec3f, eps: f32) -> Separator {
  let positive = array<vec3f, 3>(v, v, v);
  let negative = array<vec3f, 3>(a, b, c);
  var best = certifyUnoriented(v - triangleClosest(a, b, c, v).point, positive, 1u, negative, 3u);
  if (best.valid && best.gap >= 2.0 * eps) { return best; }
  if (!best.valid) { best = Separator(false, vec3f(0.0), a, 0.0); }
  let faceNormal = featureCross(b - a, c - a);
  var axes = array<vec3f, 4>(faceNormal, cross(faceNormal, b - a), cross(faceNormal, c - a), cross(faceNormal, c - b));
  for (var i = 0u; i < 4u; i++) {
    let candidate = certifyUnoriented(axes[i], positive, 1u, negative, 3u);
    if (candidate.valid && candidate.gap > best.gap) { best = candidate; }
  }
  return best;
}

fn eeSeparator(a0: vec3f, a1: vec3f, b0: vec3f, b1: vec3f, eps: f32) -> Separator {
  let positive = array<vec3f, 3>(a0, a1, a1);
  let negative = array<vec3f, 3>(b0, b1, b1);
  let da = a1 - a0;
  let db = b1 - b0;
  let st = segmentClosest(a0, a1, b0, b1, SMALL * SMALL);
  let axis0 = a0 + st.x * da - b0 - st.y * db;
  var best = certifyUnoriented(axis0, positive, 2u, negative, 2u);
  if (best.valid && best.gap >= 2.0 * eps) { return best; }
  if (!best.valid) { best.gap = 0.0; }
  let da2 = dot(da, da);
  let db2 = dot(db, db);
  var axes = array<vec3f, 7>(
    featureCross(db, da),
    a0 - closestOnSegment(a0, b0, b1),
    a1 - closestOnSegment(a1, b0, b1),
    closestOnSegment(b0, a0, a1) - b0,
    closestOnSegment(b1, a0, a1) - b1,
    vec3f(0.0),
    vec3f(0.0),
  );
  if (da2 > SMALL * SMALL) { axes[5] = axis0 - dot(axis0, da) / da2 * da; }
  if (db2 > SMALL * SMALL) { axes[6] = axis0 - dot(axis0, db) / db2 * db; }
  for (var i = 0u; i < 7u; i++) {
    let candidate = certifyUnoriented(axes[i], positive, 2u, negative, 2u);
    if (candidate.valid && candidate.gap > best.gap) { best = candidate; }
  }
  return best;
}

fn planeTruncation(v: vec3f, dv: vec3f, n: vec3f, plane: vec3f, minDistance: f32) -> f32 {
  let s0 = dot(n, v - plane) - minDistance;
  let s1 = s0 + dot(n, dv);
  if (s0 < 0.0) {
    if (s1 >= s0) { return 1.0; }
    return 0.0;
  }
  if (s1 >= 0.0) { return 1.0; }
  return clamp(s0 / (s0 - s1) * ${DAT_GAMMA}, 0.0, 1.0);
}

fn maxAbs(v: vec3f) -> f32 { return max(abs(v.x), max(abs(v.y), abs(v.z))); }

/** Fraction of its displacement each of the pair's four corners may take. */
fn pairFractions(isVt: bool, p: array<vec3f, 4>, d: array<vec3f, 4>) -> vec4f {
  if (dot(d[0], d[0]) == 0.0 && dot(d[1], d[1]) == 0.0 && dot(d[2], d[2]) == 0.0 && dot(d[3], d[3]) == 0.0) {
    return vec4f(1.0);
  }
  let magnitude = max(max(1.0, maxAbs(p[0])), max(maxAbs(p[1]), max(maxAbs(p[2]), maxAbs(p[3]))));
  let eps = max(1e-6, 4.0 * 1.1920929e-7 * magnitude);
  var sep: Separator;
  var positiveApproach = 0.0;
  var negativeApproach = 0.0;
  var signs = vec4f(1.0, -1.0, -1.0, -1.0);
  if (isVt) {
    sep = vtSeparator(p[0], p[1], p[2], p[3], eps);
    positiveApproach = max(-dot(sep.n, d[0]), 0.0);
    negativeApproach = max(max(dot(sep.n, d[1]), dot(sep.n, d[2])), max(dot(sep.n, d[3]), 0.0));
  } else {
    sep = eeSeparator(p[0], p[1], p[2], p[3], eps);
    signs = vec4f(1.0, 1.0, -1.0, -1.0);
    positiveApproach = max(max(-dot(sep.n, d[0]), -dot(sep.n, d[1])), 0.0);
    negativeApproach = max(max(dot(sep.n, d[2]), dot(sep.n, d[3])), 0.0);
  }
  if (!(sep.gap > 0.0)) { return vec4f(1.0); }
  var ratio = 0.5;
  if (sep.gap >= 2.0 * eps) {
    let total = positiveApproach + negativeApproach;
    if (total > 0.0) { ratio = negativeApproach / total; }
    let lo = max(0.05, eps / sep.gap);
    ratio = clamp(ratio, lo, 1.0 - lo);
  }
  let plane = sep.support + (ratio * sep.gap) * sep.n;
  return vec4f(
    planeTruncation(p[0], d[0], signs.x * sep.n, plane, eps),
    planeTruncation(p[1], d[1], signs.y * sep.n, plane, eps),
    planeTruncation(p[2], d[2], signs.z * sep.n, plane, eps),
    planeTruncation(p[3], d[3], signs.w * sep.n, plane, eps),
  );
}
`;
var constants = (layout) => `
const N = ${layout.vertexCount}u;
const F = ${layout.faceCount}u;
const NF = ${layout.vertexCount + layout.faceCount}u;
const ROWS = ${layout.rows}u;
const BLOCKS = ${layout.blocks}u;
const TABLE_SIZE = array<u32, 2>(${layout.tables[0]}u, ${layout.tables[1]}u);
const TABLE_BASE = array<u32, 2>(0u, ${layout.tables[0]}u);
const VE_OFFSETS = ${layout.veOffsets}u;
const VE_LIST = ${layout.veList}u;
/** Flags in the first id of a pair: an edge-edge pair; its two edges are stored in swapped order. */
const EDGE_PAIR = 0x80000000u;
const SWAPPED = 0x40000000u;
const ID_MASK = 0x3fffffffu;
`;
var FACE = `
struct Face { idx: vec4u, dm: vec4f, area: vec4f }
`;
var GRID = `
fn bucketOf(cell: vec3i, table: u32) -> u32 {
  let c = bitcast<vec3u>(cell);
  var h = (c.x * 0x9e3779b1u) ^ (c.y * 0x85ebca6bu) ^ (c.z * 0xc2b2ae35u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  return TABLE_BASE[table] + ((h ^ (h >> 13u)) & (TABLE_SIZE[table] - 1u));
}

/** Cell of a triangle: by the centre of its bounding box. */
fn faceCell(t: vec4u) -> vec3i {
  let a = pos[t.x].xyz;
  let b = pos[t.y].xyz;
  let c = pos[t.z].xyz;
  return vec3i(floor(0.5 * (min(a, min(b, c)) + max(a, max(b, c))) * params.cell));
}

/** Cell of an edge: by its midpoint. */
fn edgeCell(e: vec2u) -> vec3i {
  return vec3i(floor(0.5 * (pos[e.x].xyz + pos[e.y].xyz) * params.cell));
}
`;
var GRID_INPUTS = `
/** A triangle or edge in its bucket: its cell and the next item + 1, and a ball around it (centre, radius). */
struct Cell { at: vec4i, ball: vec4f }
@group(0) @binding(1) var<storage, read> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read> faces: array<Face>;
@group(0) @binding(3) var<storage, read> edges: array<vec2u>;
`;
var gridBuildShader = (layout) => PARAMS + constants(layout) + FACE + GRID_INPUTS + `
@group(0) @binding(4) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> cells: array<Cell>;
${GRID}
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let item = gid.x;
  if (item >= ROWS - N) { return; }
  var cell: vec3i;
  var bucket: u32;
  var ball: vec4f;
  if (item < F) {
    let t = faces[item].idx;
    let a = pos[t.x];
    let b = pos[t.y];
    let c = pos[t.z];
    let low = min(a.xyz, min(b.xyz, c.xyz));
    let high = max(a.xyz, max(b.xyz, c.xyz));
    cell = faceCell(t);
    bucket = bucketOf(cell, 0u);
    ball = vec4f(0.5 * (low + high), 0.5 * (distance(low, high) + max(a.w, max(b.w, c.w))));
  } else {
    let e = edges[item - F];
    let a = pos[e.x];
    let b = pos[e.y];
    cell = edgeCell(e);
    bucket = bucketOf(cell, 1u);
    ball = vec4f(0.5 * (a.xyz + b.xyz), 0.5 * (distance(a.xyz, b.xyz) + max(a.w, b.w)));
  }
  cells[item] = Cell(vec4i(cell, i32(atomicExchange(&heads[bucket], item + 1u))), ball);
}
`;
var queryShader = (layout) => PARAMS + constants(layout) + FACE + GRID_INPUTS + `
@group(0) @binding(4) var<storage, read> heads: array<u32>;
@group(0) @binding(5) var<storage, read> cells: array<Cell>;
@group(0) @binding(6) var<storage, read> adj: array<u32>;
@group(0) @binding(7) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> scratch: array<u32>;
${GRID}
${CONTACT_MATH}
/** The contact filter: b is a itself or, with two rings, one of a's graph neighbours. */
fn near(a: u32, b: u32) -> bool {
  if (params.rings < 1.5) { return a == b; }
  let end = adj[params.nbOffsets + a + 1u];
  for (var e = adj[params.nbOffsets + a]; e < end; e++) {
    if (adj[params.nbList + e] == b) { return true; }
  }
  return false;
}

fn vertexTriangle(v: u32, t: vec4u) -> bool {
  // A vertex's own triangles are always within reach: turn them away before their corners are read.
  if (v == t.x || v == t.y || v == t.z) { return false; }
  let radius = 0.5 * (pos[v].w + max(pos[t.x].w, max(pos[t.y].w, pos[t.z].w)));
  let radiusSq = radius * radius;
  let p = pos[v].xyz;
  let a = pos[t.x].xyz;
  let b = pos[t.y].xyz;
  let c = pos[t.z].xyz;
  let gap = max(max(min(a, min(b, c)) - p, p - max(a, max(b, c))), vec3f(0.0));
  if (dot(gap, gap) >= radiusSq) { return false; }
  if (near(v, t.x) || near(v, t.y) || near(v, t.z)) { return false; }
  let d = p - triangleClosest(a, b, c, p).point;
  return dot(d, d) < radiusSq;
}

fn edgeEdge(first: vec2u, second: vec2u) -> bool {
  // Likewise the edges that share an end with this one.
  if (first.x == second.x || first.x == second.y || first.y == second.x || first.y == second.y) { return false; }
  let radius = 0.5 * (max(pos[first.x].w, pos[first.y].w) + max(pos[second.x].w, pos[second.y].w));
  let radiusSq = radius * radius;
  let a0 = pos[first.x].xyz;
  let a1 = pos[first.y].xyz;
  let b0 = pos[second.x].xyz;
  let b1 = pos[second.y].xyz;
  let gap = max(max(min(a0, a1) - max(b0, b1), min(b0, b1) - max(a0, a1)), vec3f(0.0));
  if (dot(gap, gap) >= radiusSq) { return false; }
  if (near(first.x, second.x) || near(first.x, second.y) || near(first.y, second.x) || near(first.y, second.y)) {
    return false;
  }
  let st = segmentClosest(a0, a1, b0, b1, SMALL * SMALL);
  let d = (a0 + st.x * (a1 - a0)) - (b0 + st.y * (b1 - b0));
  return dot(d, d) < radiusSq;
}

/** Add the element on the other side of a pair to a row. */
fn append(row: u32, other: u32) {
  let k = atomicAdd(&counts[row], 1u);
  if (k < params.rowCapacity) { scratch[row * params.rowCapacity + k] = other; }
}

const BALL_SLACK = 1.001;
/** The most cells a row looks at along an axis, less one: what two reaches come to, and a bound when positions are not finite. */
const MAX_SPAN = ${Math.ceil(4 * CELLS_PER_REACH)};

/** A vertex at p (xyz, and its query radius) against the triangles of cell c. */
fn vertexCell(row: u32, p: vec4f, c: vec3i) {
  var at = heads[bucketOf(c, 0u)];
  while (at != 0u) {
    let face = at - 1u;
    let item = cells[face];
    at = u32(item.at.w);
    // Different cells can share a bucket; keep only the cell that was asked for.
    if (any(item.at.xyz != c)) { continue; }
    // Out of reach of the triangle's ball (with room for rounding): not a pair.
    let reach = (item.ball.w + 0.5 * p.w) * BALL_SLACK;
    let away = p.xyz - item.ball.xyz;
    if (dot(away, away) >= reach * reach) { continue; }
    if (vertexTriangle(row, faces[face].idx)) {
      append(row, face);
      append(N + face, row);
    }
  }
}

/** An edge against the edges of cell c; in its own cell (home) only against those after it. */
fn edgeCellPairs(own: u32, edge: vec2u, middle: vec3f, half: f32, c: vec3i, home: bool) {
  var at = heads[bucketOf(c, 1u)];
  while (at != 0u) {
    let other = at - 1u - F;
    let item = cells[at - 1u];
    at = u32(item.at.w);
    if (any(item.at.xyz != c) || (home && other <= own)) { continue; }
    let reach = (item.ball.w + half) * BALL_SLACK;
    let away = middle - item.ball.xyz;
    if (dot(away, away) >= reach * reach) { continue; }
    // Lower edge index first, as the CPU reference does.
    let theirs = edges[other];
    var hit: bool;
    if (own < other) { hit = edgeEdge(edge, theirs); } else { hit = edgeEdge(theirs, edge); }
    if (hit) {
      append(NF + own, other);
      append(NF + other, own);
    }
  }
}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let row = gid.x;
  if (row < N) {
    let p = pos[row];
    // params.reach is for the largest radius on both sides; this side has its own.
    let reach = params.reach - 0.5 * (params.queryRadius - p.w);
    let low = vec3i(floor((p.xyz - reach) * params.cell));
    let span = clamp(vec3i(floor((p.xyz + reach) * params.cell)) - low, vec3i(0), vec3i(MAX_SPAN));
    for (var z = 0; z <= span.z; z++) {
      for (var y = 0; y <= span.y; y++) {
        for (var x = 0; x <= span.x; x++) { vertexCell(row, p, low + vec3i(x, y, z)); }
      }
    }
  } else if (row >= NF && row < ROWS) {
    // Each pair of edges is found once, from the edge whose cell comes first in (z, y, x) order:
    // an edge looks at its own cell and at those after it.
    let own = row - NF;
    let edge = edges[own];
    let a = pos[edge.x].xyz;
    let b = pos[edge.y].xyz;
    let radius = max(pos[edge.x].w, pos[edge.y].w);
    let middle = 0.5 * (a + b);
    let half = 0.5 * (distance(a, b) + radius);
    // No edge is taken to be longer than the longest the cells allow for.
    let extent = min(0.5 * abs(b - a), vec3f(params.reach)) + params.reach - 0.5 * (params.queryRadius - radius);
    let low = vec3i(floor((middle - extent) * params.cell));
    let span = clamp(vec3i(floor((middle + extent) * params.cell)) - low, vec3i(0), vec3i(MAX_SPAN));
    let cell = clamp(edgeCell(edge) - low, vec3i(0), span);
    for (var z = cell.z; z <= span.z; z++) {
      let level = z == cell.z;
      for (var y = select(0, cell.y, level); y <= span.y; y++) {
        let ahead = level && y == cell.y;
        for (var x = select(0, cell.x, ahead); x <= span.x; x++) {
          edgeCellPairs(own, edge, middle, half, low + vec3i(x, y, z), ahead && x == cell.x);
        }
      }
    }
  }
}
`;
var blockSumShader = (layout) => PARAMS + constants(layout) + `
@group(0) @binding(1) var<storage, read> counts: array<u32>;
@group(0) @binding(2) var<storage, read_write> blocks: array<vec2u>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let block = gid.x;
  if (block >= BLOCKS) { return; }
  var sum = 0u;
  var longest = 0u;
  for (var row = block * ${BLOCK}u; row < min((block + 1u) * ${BLOCK}u, ROWS); row++) {
    longest = max(longest, counts[row]);
    sum += min(counts[row], params.rowCapacity);
  }
  blocks[block] = vec2u(sum, longest);
}
`;
var blockPrefixShader = (layout) => constants(layout) + `
@group(0) @binding(1) var<storage, read_write> blocks: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> rows: array<u32>;
@group(0) @binding(3) var<storage, read_write> info: array<u32>;
@group(0) @binding(4) var<storage, read> pairs: array<vec4u>;

@compute @workgroup_size(1)
fn main() {
  let capacity = arrayLength(&pairs);
  var sum = 0u;
  var wanted = 0u;
  var longest = 0u;
  for (var block = 0u; block < BLOCKS; block++) {
    let entry = blocks[block];
    blocks[block].x = sum;
    wanted += entry.x;
    longest = max(longest, entry.y);
    sum = min(sum + entry.x, capacity);
  }
  rows[ROWS] = sum;
  info[0] = (sum + ${WORKGROUP - 1}u) / ${WORKGROUP}u;
  info[1] = 1u;
  info[2] = 1u;
  info[3] = wanted;
  info[4] = longest;
  info[5] += 1u; // detections run, for measuring
}
`;
var compactShader = (layout) => PARAMS + constants(layout) + FACE + `
@group(0) @binding(1) var<storage, read> counts: array<u32>;
@group(0) @binding(2) var<storage, read> blocks: array<vec2u>;
@group(0) @binding(3) var<storage, read> scratch: array<u32>;
@group(0) @binding(4) var<storage, read> faces: array<Face>;
@group(0) @binding(5) var<storage, read> edges: array<vec2u>;
@group(0) @binding(6) var<storage, read_write> rows: array<u32>;
@group(0) @binding(7) var<storage, read_write> pairs: array<vec4u>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let row = gid.x;
  if (row >= ROWS) { return; }
  let capacity = arrayLength(&pairs);
  let block = row / ${BLOCK}u;
  var begin = blocks[block].x;
  for (var before = block * ${BLOCK}u; before < row; before++) { begin += min(counts[before], params.rowCapacity); }
  begin = min(begin, capacity);
  rows[row] = begin;
  let count = min(min(counts[row], params.rowCapacity), capacity - begin);
  for (var k = 0u; k < count; k++) {
    let other = scratch[row * params.rowCapacity + k];
    var ids: vec4u;
    if (row < N) {
      ids = vec4u(row, faces[other].idx.xyz);
    } else if (row < NF) {
      ids = vec4u(other, faces[row - N].idx.xyz);
    } else {
      // The row's own edge is stored first; the math wants the lower edge index first.
      let own = row - NF;
      var flags = EDGE_PAIR;
      if (own > other) { flags |= SWAPPED; }
      let edge = edges[own];
      ids = vec4u(edge.x | flags, edge.y, edges[other]);
    }
    pairs[begin + k] = ids;
  }
}
`;
var PAIR_IDS = `
struct PairIds { ids: vec4u, edges: bool, swapped: bool }
fn pairIds(stored: vec4u) -> PairIds {
  let ids = vec4u(stored.x & ID_MASK, stored.yzw);
  let edgePair = (stored.x & EDGE_PAIR) != 0u;
  if ((stored.x & SWAPPED) != 0u) { return PairIds(ids.zwxy, edgePair, true); }
  return PairIds(ids, edgePair, false);
}
`;
var forEachPair = (visit) => `
  {
    let end = rows[i + 1u];
    for (var pair = rows[i]; pair < end; pair++) { let corner = 0u; ${visit} }
  }
  {
    let last = adj[params.vfOffsets + i + 1u];
    for (var e = adj[params.vfOffsets + i]; e < last; e++) {
      let entry = adj[params.vfList + e];
      let row = N + (entry >> 2u);
      let corner = 1u + (entry & 3u);
      let end = rows[row + 1u];
      for (var pair = rows[row]; pair < end; pair++) { ${visit} }
    }
  }
  {
    let last = adj[VE_OFFSETS + i + 1u];
    for (var e = adj[VE_OFFSETS + i]; e < last; e++) {
      let entry = adj[VE_LIST + e];
      let row = NF + (entry >> 1u);
      let corner = entry & 1u;
      let end = rows[row + 1u];
      for (var pair = rows[row]; pair < end; pair++) { ${visit} }
    }
  }
`;
var carryShader = (layout) => constants(layout) + `
@group(0) @binding(1) var<storage, read> rows: array<u32>;
@group(0) @binding(2) var<storage, read> pairs: array<vec4u>;
@group(0) @binding(3) var<storage, read> rowsOld: array<u32>;
@group(0) @binding(4) var<storage, read> pairsOld: array<vec4u>;
@group(0) @binding(5) var<storage, read> pairSlide: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> pairCarried: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let row = gid.x;
  if (row >= ROWS) { return; }
  let capacity = arrayLength(&pairs);
  let first = rowsOld[row];
  let last = min(rowsOld[row + 1u], capacity);
  let end = min(rows[row + 1u], capacity);
  for (var pair = rows[row]; pair < end; pair++) {
    let ids = pairs[pair];
    var slide = vec3f(0.0);
    for (var old = first; old < last; old++) {
      if (all(pairsOld[old] == ids)) { slide = pairSlide[old].xyz; break; }
    }
    pairCarried[pair] = vec4f(slide, 0.0);
  }
}
`;
var PAIR_TOUCH = `
struct Touch { separation: vec3f, weights: vec4f, relative: vec3f }
fn pairTouch(pair: u32, ids: vec4u, edgePair: bool) -> Touch {
  let x0 = cand[ids.x].xyz;
  let x1 = cand[ids.y].xyz;
  let x2 = cand[ids.z].xyz;
  let x3 = cand[ids.w].xyz;
  var separation: vec3f;
  var weights: vec4f;
  if (!edgePair) {
    let hit = triangleClosest(x1, x2, x3, x0);
    separation = x0 - hit.point;
    weights = vec4f(1.0, -hit.bary);
  } else {
    let st = segmentClosest(x0, x1, x2, x3, ${EDGE_EPS});
    separation = (x0 + st.x * (x1 - x0)) - (x2 + st.y * (x3 - x2));
    weights = vec4f(1.0 - st.x, st.x, st.y - 1.0, -st.y);
  }
  var relative = weights.x * (x0 - pos[ids.x].xyz) + weights.y * (x1 - pos[ids.y].xyz)
    + weights.z * (x2 - pos[ids.z].xyz) + weights.w * (x3 - pos[ids.w].xyz);
  if (params.stick > 0.5) { relative += pairCarried[pair].xyz; }
  return Touch(separation, weights, relative);
}
`;
var pairForceShader = (layout) => PARAMS + constants(layout) + CONTACT_MATH + PAIR_IDS + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read> pos: array<vec4f>;
@group(0) @binding(3) var<storage, read> pairs: array<vec4u>;
@group(0) @binding(4) var<storage, read> pairCarried: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> pairOut: array<vec4f>;
` + PAIR_TOUCH + `
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let pair = gid.x;
  if (pair >= arrayLength(&pairs)) { return; }
  let stored = pairIds(pairs[pair]);
  let touch = pairTouch(pair, stored.ids, stored.edges);
  var weights = touch.weights;
  let distance = length(touch.separation);
  let radius = params.clothRadius;
  var force = vec3f(0.0);
  if (distance < radius) {
    let penetration = radius - distance;
    var load = params.clothStiffness * (penetration / radius) * penetration;
    var normal = vec3f(0.0);
    if (distance > 0.0) { normal = touch.separation / distance; } else { load = 0.0; }
    let tangent = touch.relative - dot(touch.relative, normal) * normal;
    let slip = length(tangent);
    let frictionLoad = params.friction * load;
    let ratio = min(slip / params.frictionEpsilon, 1.0);
    var derivative = frictionLoad;
    if (slip < params.frictionEpsilon) { derivative = frictionLoad * ratio * (2.0 - ratio); }
    force = -load * normal;
    if (slip > 0.0) {
      let slipGradient = derivative * (tangent / slip);
      force += slipGradient - dot(slipGradient, normal) * normal;
    }
  }
  if (stored.swapped) { weights = weights.zwxy; }
  pairOut[2u * pair] = vec4f(force, 0.0);
  pairOut[2u * pair + 1u] = weights;
}
`;
var pairSettleShader = (layout) => PARAMS + HEALTHY + constants(layout) + CONTACT_MATH + PAIR_IDS + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read> pos: array<vec4f>;
@group(0) @binding(3) var<storage, read> pairs: array<vec4u>;
@group(0) @binding(4) var<storage, read> pairCarried: array<vec4f>;
@group(0) @binding(5) var<storage, read> glob: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> pairSlide: array<vec4f>;
` + PAIR_TOUCH + `
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let pair = gid.x;
  if (pair >= arrayLength(&pairs)) { return; }
  let stored = pairIds(pairs[pair]);
  let touch = pairTouch(pair, stored.ids, stored.edges);
  let distance = length(touch.separation);
  var slide = vec3f(0.0);
  if (distance < params.clothRadius && distance > 0.0 && healthy(glob[0].x, glob[2].x)) {
    let normal = touch.separation / distance;
    slide = touch.relative - dot(touch.relative, normal) * normal;
    let slid = length(slide);
    if (slid > params.frictionEpsilon) { slide *= params.frictionEpsilon / slid; }
  }
  pairSlide[pair] = vec4f(slide, 0.0);
}
`;
var contactGatherShader = (layout) => PARAMS + constants(layout) + `
@group(0) @binding(1) var<storage, read> adj: array<u32>;
@group(0) @binding(2) var<storage, read> rows: array<u32>;
@group(0) @binding(3) var<storage, read> pairOut: array<vec4f>;
@group(0) @binding(4) var<storage, read> vstatic: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> raw: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount || vstatic[2u * i].w > 0.5) { return; }
  var total = vec3f(0.0);
  ${forEachPair("total += pairOut[2u * pair + 1u][corner] * pairOut[2u * pair].xyz;")}
  raw[i] = vec4f(raw[i].xyz + total, 0.0);
}
`;
var pairPlaneShader = (layout) => PARAMS + constants(layout) + CONTACT_MATH + SEPARATORS + PAIR_IDS + `
@group(0) @binding(1) var<storage, read> origin: array<vec4f>;
@group(0) @binding(2) var<storage, read> proposed: array<vec4f>;
@group(0) @binding(3) var<storage, read> pairs: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> pairOut: array<vec4f>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let pair = gid.x;
  if (pair >= arrayLength(&pairs)) { return; }
  let stored = pairIds(pairs[pair]);
  let ids = stored.ids;
  let p = array<vec3f, 4>(origin[ids.x].xyz, origin[ids.y].xyz, origin[ids.z].xyz, origin[ids.w].xyz);
  let d = array<vec3f, 4>(proposed[ids.x].xyz - p[0], proposed[ids.y].xyz - p[1],
                          proposed[ids.z].xyz - p[2], proposed[ids.w].xyz - p[3]);
  var fractions = pairFractions(!stored.edges, p, d);
  if (stored.swapped) { fractions = fractions.zwxy; }
  pairOut[2u * pair] = fractions;
}
`;
var REFRESH_ARGS = { vertices: 0, clear: 12, rows: 24, blocks: 36, once: 48, pairs: 60 };
var REFRESH_BYTES = 72;
function refreshArgs(layout) {
  const groups = (count) => [Math.ceil(count / WORKGROUP), 1, 1];
  return new Uint32Array([
    ...groups(layout.vertexCount),
    ...groups(Math.max(layout.tables[0] + layout.tables[1], layout.rows)),
    ...groups(layout.rows),
    ...groups(layout.blocks),
    1,
    1,
    1,
    0,
    1,
    1
  ]);
}
var refreshShader = (layout) => PARAMS + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> args: array<u32>;
@group(0) @binding(3) var<storage, read_write> info: array<u32>;

var<workgroup> reached: atomic<u32>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(local_invocation_index) lid: u32) {
  var mine = 0u;
  for (var i = lid; i < params.vertexCount; i += ${WORKGROUP}u) {
    if (cand[i].w > 0.5) { mine++; }
  }
  atomicAdd(&reached, mine);
  workgroupBarrier();
  if (lid != 0u) { return; }
  let count = atomicLoad(&reached);
  let on = min(count, 1u);
  info[6] += count; // vertices that asked for a detection, for measuring
  let full = array<u32, 5>(${[...refreshArgs(layout)].filter((_, i) => i % 3 === 0).slice(0, 5).map((v) => v + "u").join(", ")});
  for (var k = 0u; k < 6u; k++) {
    var count = 0u;
    if (k < 5u) { count = on * full[k]; }
    args[3u * k] = count;
    args[3u * k + 1u] = 1u;
    args[3u * k + 2u] = 1u;
  }
}
`;
var refreshPairsShader = `
@group(0) @binding(1) var<storage, read> info: array<u32>;
@group(0) @binding(2) var<storage, read_write> args: array<u32>;

@compute @workgroup_size(1)
fn main() {
  args[${REFRESH_ARGS.pairs / 4}] = args[${REFRESH_ARGS.once / 4}] * info[0];
}
`;
var snapshotShader = (iteration) => PARAMS + `
@group(0) @binding(1) var<storage, read> cand: array<vec4f>;
@group(0) @binding(2) var<storage, read> proposed: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> reference: array<vec4f>;
${iteration ? "@group(0) @binding(4) var<storage, read> lastUpdate: array<vec4f>;" : ""}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  let ahead = proposed[i].xyz - cand[i].xyz${iteration ? " + lastUpdate[i].xyz" : ""};
  let needed = (${TRAVEL_MARGIN} * length(ahead) + ${TRAVEL_GAIN} * params.dt) / ${0.5 * DAT_GAMMA};
  reference[i] = vec4f(cand[i].xyz, min(params.queryRadius, max(params.radiusFloor, needed)));
}
`;
var gridClearShader = `
@group(0) @binding(1) var<storage, read_write> heads: array<u32>;
@group(0) @binding(2) var<storage, read_write> counts: array<u32>;

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i < arrayLength(&heads)) { heads[i] = 0u; }
  if (i < arrayLength(&counts)) { counts[i] = 0u; }
}
`;
var truncateShader = (layout, prepare) => PARAMS + constants(layout) + `
@group(0) @binding(1) var<storage, read> reference: array<vec4f>;
@group(0) @binding(2) var<storage, read> proposed: array<vec4f>;
@group(0) @binding(3) var<storage, read> adj: array<u32>;
@group(0) @binding(4) var<storage, read> rows: array<u32>;
@group(0) @binding(5) var<storage, read> pairOut: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> cand: array<vec4f>;
${prepare ? "" : `@group(0) @binding(7) var<storage, read_write> lastUpdate: array<vec4f>;
@group(0) @binding(8) var<storage, read> vstatic: array<vec4f>;`}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.vertexCount) { return; }
  let point = cand[i].xyz;
  var fraction = 1.0;
  if (params.contact > 0u && params.truncation > 0.5) {
    ${forEachPair("fraction = min(fraction, pairOut[2u * pair][corner]);")}
  }
  let direction = (proposed[i].xyz - point) * fraction;
  let offset = point - reference[i].xyz;
  // Without cloth-cloth contact, or without truncation, a budget nothing can reach.
  var radius = 1e15;
  if (params.contact > 0u && params.truncation > 0.5) { radius = ${0.5 * DAT_GAMMA} * reference[i].w; }
  let a = dot(direction, direction);
  var budget = 1.0;
  if (length(offset + direction) > radius && a > 0.0) {
    let b = 2.0 * dot(offset, direction);
    let c = dot(offset, offset) - radius * radius;
    let disc = sqrt(max(b * b - 4.0 * a * c, 0.0));
    var root = (-b + disc) / max(2.0 * a, 1e-30);
    if (b >= 0.0) { root = -2.0 * c / max(b + disc, 1e-30); }
    budget = clamp(root, 0.0, 1.0);
  }
  let moved = direction * budget;
  var reached = 0.0;
  if (budget < 1.0 || length(offset + moved) >= ${REFRESH_AT} * radius) { reached = 1.0; }
  cand[i] = vec4f(point + moved, reached);
  ${prepare ? "" : `var applied = moved;
  if (vstatic[2u * i].w > 0.5) { applied = vec3f(0.0); }
  lastUpdate[i] = vec4f(applied, 0.0);`}
}
`;

// src/gpu/solver.ts
function toHalf(values) {
  const out = new Uint16Array(values.length);
  const bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
  for (let i = 0;i < values.length; i++) {
    const x = bits[i];
    const sign = x >>> 16 & 32768;
    const exponent = (x >>> 23 & 255) - 112;
    const mantissa = x & 8388607;
    if (exponent >= 31)
      out[i] = sign | 31744;
    else if (exponent <= 0)
      out[i] = exponent < -10 ? sign : sign | ((mantissa | 8388608) >> 1 - exponent) + 4096 >> 13;
    else
      out[i] = (sign | exponent << 10 | mantissa >> 13) + (mantissa >> 12 & 1);
  }
  return out;
}
function packWeights(weights) {
  const t = (name) => weights.tensors[name].data;
  const packer = (unit) => {
    const chunks = [];
    let cursor = 0;
    return {
      push(data) {
        const at2 = cursor / unit;
        chunks.push(data);
        cursor += data.length;
        return at2;
      },
      finish() {
        const data = new Float32Array(cursor);
        let at2 = 0;
        for (const chunk of chunks) {
          data.set(chunk, at2);
          at2 += chunk.length;
        }
        return data;
      }
    };
  };
  const vecs = packer(4), mats = packer(16);
  const rows = (name, outSize, inSize) => {
    const padded = Math.ceil(inSize / 4) * 4;
    const data = new Float32Array(outSize * padded);
    const source = t(name);
    for (let n = 0;n < outSize; n++)
      data.set(source.subarray(n * inSize, (n + 1) * inSize), n * padded);
    return vecs.push(data);
  };
  const vector = (name) => {
    const source = t(name);
    const data = new Float32Array(Math.ceil(source.length / 4) * 4);
    data.set(source);
    return vecs.push(data);
  };
  const blocks = (name, outSize, inSize) => {
    const outQuads = outSize / 4, inQuads = inSize / 4;
    const data = new Float32Array(outQuads * inQuads * 16);
    const source = t(name);
    for (let m = 0;m < outQuads; m++) {
      for (let k = 0;k < inQuads; k++) {
        for (let column = 0;column < 4; column++) {
          for (let row = 0;row < 4; row++) {
            data[(m * inQuads + k) * 16 + column * 4 + row] = source[(4 * m + row) * inSize + 4 * k + column];
          }
        }
      }
    }
    return mats.push(data);
  };
  const W = weights.width;
  const offsets = {
    quads: W / 4,
    vecs: {
      w1: rows("input_encoder.0.weight", W, 9),
      b1: vector("input_encoder.0.bias"),
      b2: vector("input_encoder.2.bias"),
      n1g: vector("blocks.0.norm1.weight"),
      n1b: vector("blocks.0.norm1.bias"),
      bp: vector("blocks.0.projection.bias"),
      n2g: vector("blocks.0.norm2.weight"),
      n2b: vector("blocks.0.norm2.bias"),
      b3: vector("blocks.0.mlp.0.bias"),
      b4: vector("blocks.0.mlp.2.bias"),
      ong: vector("output_norm.weight"),
      onb: vector("output_norm.bias"),
      bd1: vector("direction_head.0.bias"),
      d2: rows("direction_head.2.weight", 3, W),
      bd2: vector("direction_head.2.bias"),
      bs1: vector("scale_head.0.bias"),
      s2: rows("scale_head.2.weight", 3, W),
      bs2: vector("scale_head.2.bias")
    },
    mats: {
      w2: blocks("input_encoder.2.weight", W, W),
      p: blocks("blocks.0.projection.weight", W, W),
      w3: blocks("blocks.0.mlp.0.weight", 4 * W, W),
      w4: blocks("blocks.0.mlp.2.weight", W, 4 * W),
      d1: blocks("direction_head.0.weight", W, W),
      s1: blocks("scale_head.0.weight", W, W)
    }
  };
  return { mats: mats.finish(), vecs: vecs.finish(), offsets };
}
function toVec4(xyz) {
  const count = xyz.length / 3;
  const out = new Float32Array(count * 4);
  for (let i = 0;i < count; i++) {
    out[4 * i] = xyz[3 * i];
    out[4 * i + 1] = xyz[3 * i + 1];
    out[4 * i + 2] = xyz[3 * i + 2];
  }
  return out;
}
var PAIR_BUFFERS = ["pairs", "pairOut", "scratch", "pairsOld", "pairSlide", "pairCarried"];
var BODY_BUFFERS = ["bodyFrom", "bodyTo", "bodyFaces", "bodyNodes", "bodyNodes1"];
var MAX_PAIRS = 65535 * WORKGROUP;
var TIMED_PASSES = 256;
var STRETCH_MARGIN = 1.25;
var OBSERVED_MARGIN = 1.1;

class GpuSolver {
  device;
  model;
  weights;
  kind = "webgpu";
  vertexCount;
  half;
  buffers = {};
  prepare;
  finish;
  begin;
  smooth;
  physics = [];
  network = [];
  detection = [];
  pairForce;
  carry;
  pairSettle;
  slidesKept = false;
  contactGather;
  planeIteration;
  truncatePrepare;
  refresh;
  refreshPairs;
  snapshot;
  gridClear;
  refreshOn;
  truncateIteration;
  bodyQuery;
  bodyMesh = null;
  bodyVersion = -1;
  bodyLatest = 1;
  bodyScratch = new ArrayBuffer(0);
  layout;
  pairCapacity = 0;
  rowCapacity = 0;
  wanted = 0;
  longestRow = 0;
  contactOn = false;
  queryRadius = 0;
  meanEdge;
  longestRest;
  longestSeen = 0;
  latest = null;
  staging = [];
  stagingMade = [];
  epoch = 0;
  paramsData = new ArrayBuffer(PARAMS_BYTES);
  vstatic;
  adjacencyOffsets;
  readChain = Promise.resolve();
  disposed = false;
  profiling = false;
  profile = { substeps: 0 };
  timing;
  detections = 0;
  reached = 0;
  constructor(device, model, weights, positions, half = device.features.has("shader-f16")) {
    this.device = device;
    this.model = model;
    this.weights = weights;
    if (half && !device.features.has("shader-f16"))
      throw new Error("three-drape: float16 needs a device with the shader-f16 feature");
    this.half = half;
    const n = this.vertexCount = model.vertexCount;
    const lengths = edgeLengths(model);
    this.meanEdge = lengths.mean;
    this.longestRest = lengths.longest;
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const create = (name, data, usage = storage) => {
      const size = typeof data === "number" ? data : data.byteLength;
      const buffer = device.createBuffer({ label: `drape-${name}`, size: Math.max(16, Math.ceil(size / 4) * 4), usage });
      if (typeof data !== "number")
        device.queue.writeBuffer(buffer, 0, data);
      this.buffers[name] = buffer;
      return buffer;
    };
    this.vstatic = new Float32Array(n * 8);
    for (let v = 0;v < n; v++) {
      this.vstatic.set([positions[3 * v], positions[3 * v + 1], positions[3 * v + 2], model.pinned[v]], 8 * v);
      this.vstatic[8 * v + 4] = model.vertexArea[v];
    }
    const faceData = new ArrayBuffer(model.faceCount * 48);
    const faceInts = new Uint32Array(faceData), faceFloats = new Float32Array(faceData);
    for (let f = 0;f < model.faceCount; f++) {
      faceInts.set(model.faces.subarray(3 * f, 3 * f + 3), 12 * f);
      faceFloats.set(model.dmInverse.subarray(4 * f, 4 * f + 4), 12 * f + 4);
      faceFloats[12 * f + 8] = model.faceArea[f];
    }
    const hingeData = new ArrayBuffer(Math.max(model.hingeCount, 1) * 32);
    const hingeInts = new Uint32Array(hingeData), hingeFloats = new Float32Array(hingeData);
    for (let h = 0;h < model.hingeCount; h++) {
      hingeInts.set(model.hinges.subarray(4 * h, 4 * h + 4), 8 * h);
      hingeFloats[8 * h + 4] = model.hingeLength[h];
    }
    const edgeCount = model.edges.length / 2;
    const edgeOffsets = new Uint32Array(n + 1);
    for (let i = 0;i < model.edges.length; i++)
      edgeOffsets[model.edges[i] + 1]++;
    for (let v = 0;v < n; v++)
      edgeOffsets[v + 1] += edgeOffsets[v];
    const edgeCursor = edgeOffsets.slice(0, n);
    const vertexEdges = new Uint32Array(model.edges.length);
    for (let i = 0;i < model.edges.length; i++)
      vertexEdges[edgeCursor[model.edges[i]]++] = i;
    const tables = [
      model.vertexFaceOffsets,
      model.vertexHingeOffsets,
      model.neighborOffsets,
      model.vertexFaces,
      model.vertexHinges,
      model.neighbors,
      edgeOffsets,
      vertexEdges
    ];
    const adjacency = new Uint32Array(tables.reduce((sum, table) => sum + table.length, 0));
    this.adjacencyOffsets = [];
    let at2 = 0;
    for (const table of tables) {
      this.adjacencyOffsets.push(at2);
      adjacency.set(table, at2);
      at2 += table.length;
    }
    const packed = packWeights(weights);
    const vec4Bytes = n * 16;
    create("params", PARAMS_BYTES, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    create("pos", toVec4(positions));
    for (const name of ["vel", "rawVel", "inertial", "cand", "raw", "lastGradient", "lastUpdate", "direction", "proposed"]) {
      create(name, vec4Bytes);
    }
    create("vstatic", this.vstatic);
    create("faces", new Uint32Array(faceData));
    create("hinges", new Uint32Array(hingeData));
    create("adj", adjacency);
    create("elem", (3 * model.faceCount + 4 * model.hingeCount) * 16);
    create("stat", STAT_PARTS * 16);
    create("glob", new Float32Array(16));
    create("best", vec4Bytes);
    create("mats", half ? toHalf(packed.mats) : packed.mats);
    create("vecs", packed.vecs);
    const padded = Math.ceil(n / DENSE_TILE) * DENSE_TILE;
    const actBytes = half ? 8 : 16, Q = weights.width / 4;
    for (const name of ["encoded", "h0", "normed", "mean", "residual", "mlpIn", "mlpOut", "outNorm", "head"]) {
      create(name, padded * Q * actBytes);
    }
    create("mlpHidden", padded * 4 * Q * actBytes);
    create("pool", POOL_BINS * Q * 16);
    create("pooled", Q * 16);
    create("scaleHidden", Q * 16);
    const layout = this.layout = contactLayout(model, this.adjacencyOffsets[6], this.adjacencyOffsets[7]);
    const { rows } = layout;
    create("edges", edgeCount ? model.edges : 8);
    create("heads", (layout.tables[0] + layout.tables[1]) * 4);
    create("cells", (model.faceCount + edgeCount) * 32);
    create("counts", rows * 4);
    create("blocks", layout.blocks * 8);
    create("rows", (rows + 1) * 4);
    create("rowsOld", (rows + 1) * 4);
    create("cinfo", 32, storage | GPUBufferUsage.INDIRECT);
    create("reference", n * 16);
    create("refresh", REFRESH_BYTES, storage | GPUBufferUsage.INDIRECT);
    create("bodyContact", (n + model.faceCount) * 64);
    for (const name of BODY_BUFFERS)
      create(name, 64);
    this.writeLogScale();
    const perVertex = [Math.ceil(n / WORKGROUP), 1];
    const once = [1, 1];
    const stage = (name, code, bound, groups) => {
      const module = device.createShaderModule({ label: `drape-${name}`, code });
      const pipeline = device.createComputePipeline({
        label: `drape-${name}`,
        layout: "auto",
        compute: { module, entryPoint: "main" }
      });
      const made = { pipeline, bound, bindGroup: null, groups, params: /\bparams\./.test(code) };
      if (!bound.some((key) => PAIR_BUFFERS.includes(key)))
        this.bind(made);
      return made;
    };
    const o = packed.offsets;
    const dense = (name, input, output, layer, residual) => stage(name, denseShader({ ...layer, residual: residual !== undefined, half }), [input, "mats", "vecs", output, ...residual ? [residual] : []], [Math.ceil(padded / DENSE_TILE / 16), Math.ceil(layer.outQuads / DENSE_OUTPUTS / 4)]);
    const norm = (name, input, output, gamma, beta) => stage(name, normShader(gamma, beta, half, Q), [input, "vecs", output], perVertex);
    this.prepare = stage("prepare", prepareShader, ["pos", "vel", "vstatic", "adj", "faces", "inertial", "proposed", "bodyContact"], perVertex);
    this.finish = stage("finish", finishShader, ["cand", "pos", "rawVel", "glob", "best", "bodyContact"], perVertex);
    this.begin = stage("begin", beginShader, ["glob"], once);
    this.smooth = stage("smooth", smoothShader, ["rawVel", "adj", "vstatic", "vel"], perVertex);
    this.physics = [
      stage("element", elementShader, ["cand", "faces", "hinges", "elem", "pos", "bodyContact"], [Math.ceil(Math.max(model.faceCount, model.hingeCount) / WORKGROUP), 1]),
      stage("gradient", gradientShader, ["cand", "inertial", "pos", "vstatic", "adj", "elem", "raw", "bodyContact"], perVertex)
    ];
    this.bodyQuery = stage("bodyQuery", bodyQueryShader, ["pos", ...BODY_BUFFERS, "bodyContact", "faces"], [Math.ceil((n + model.faceCount) / WORKGROUP), 1]);
    this.network = [
      stage("reduce", reduceShader, ["raw", "stat"], once),
      stage("rms", rmsShader, ["stat", "glob"], once),
      stage("keep", keepShader, ["glob", "cand", "best"], perVertex),
      stage("encode", encodeShader(o, half), ["raw", "lastGradient", "lastUpdate", "glob", "vecs", "encoded"], perVertex),
      dense("encoder2", "encoded", "h0", { inQuads: Q, outQuads: Q, mat: o.mats.w2, bias: o.vecs.b2, activation: "none" }),
      norm("norm1", "h0", "normed", o.vecs.n1g, o.vecs.n1b),
      stage("gather", gatherShader(half, Q), ["normed", "adj", "mean"], [Math.ceil(n / WORKGROUP), Q]),
      dense("projection", "mean", "residual", { inQuads: Q, outQuads: Q, mat: o.mats.p, bias: o.vecs.bp, activation: "none" }, "h0"),
      norm("norm2", "residual", "mlpIn", o.vecs.n2g, o.vecs.n2b),
      dense("mlp1", "mlpIn", "mlpHidden", { inQuads: Q, outQuads: 4 * Q, mat: o.mats.w3, bias: o.vecs.b3, activation: "gelu" }),
      dense("mlp2", "mlpHidden", "mlpOut", { inQuads: 4 * Q, outQuads: Q, mat: o.mats.w4, bias: o.vecs.b4, activation: "none" }, "residual"),
      norm("outputNorm", "mlpOut", "outNorm", o.vecs.ong, o.vecs.onb),
      dense("direction1", "outNorm", "head", { inQuads: Q, outQuads: Q, mat: o.mats.d1, bias: o.vecs.bd1, activation: "silu" }),
      stage("direction2", directionShader(o, half), ["head", "vecs", "direction"], perVertex),
      stage("pool", poolShader(half, Q), ["outNorm", "pool"], [Q, 1]),
      stage("poolMean", poolMeanShader(Q), ["pool", "pooled"], once),
      stage("scaleHidden", scaleHiddenShader(o, half), ["pooled", "mats", "vecs", "scaleHidden"], once),
      stage("scale", scaleShader(o), ["scaleHidden", "vecs", "glob"], once),
      stage("apply", applyShader, ["direction", "glob", "vstatic", "raw", "cand", "proposed", "lastGradient"], perVertex)
    ];
    const perRow = [Math.ceil(rows / WORKGROUP), 1];
    const grid = ["reference", "faces", "edges"];
    this.detection = [
      stage("gridBuild", gridBuildShader(layout), [...grid, "heads", "cells"], perRow),
      stage("query", queryShader(layout), [...grid, "heads", "cells", "adj", "counts", "scratch"], perRow),
      stage("blockSum", blockSumShader(layout), ["counts", "blocks"], [Math.ceil(layout.blocks / WORKGROUP), 1]),
      stage("blockPrefix", blockPrefixShader(layout), ["blocks", "rows", "cinfo", "pairs"], once),
      stage("compact", compactShader(layout), ["counts", "blocks", "scratch", "faces", "edges", "rows", "pairs"], perRow)
    ];
    this.carry = stage("carry", carryShader(layout), ["rows", "pairs", "rowsOld", "pairsOld", "pairSlide", "pairCarried"], perRow);
    this.pairForce = stage("pairForce", pairForceShader(layout), ["cand", "pos", "pairs", "pairCarried", "pairOut"], once);
    this.pairSettle = stage("pairSettle", pairSettleShader(layout), ["cand", "pos", "pairs", "pairCarried", "glob", "pairSlide"], once);
    this.contactGather = stage("contactGather", contactGatherShader(layout), ["adj", "rows", "pairOut", "vstatic", "raw"], perVertex);
    this.planeIteration = stage("planeIteration", pairPlaneShader(layout), ["cand", "proposed", "pairs", "pairOut"], once);
    this.truncatePrepare = stage("truncatePrepare", truncateShader(layout, true), ["reference", "proposed", "adj", "rows", "pairOut", "cand"], perVertex);
    this.truncateIteration = stage("truncateIteration", truncateShader(layout, false), ["reference", "proposed", "adj", "rows", "pairOut", "cand", "lastUpdate", "vstatic"], perVertex);
    this.refresh = stage("refresh", refreshShader(layout), ["cand", "refresh", "cinfo"], once);
    this.refreshPairs = stage("refreshPairs", refreshPairsShader, ["cinfo", "refresh"], once);
    this.snapshot = [
      stage("snapshotStart", snapshotShader(false), ["cand", "proposed", "reference"], perVertex),
      stage("snapshotIteration", snapshotShader(true), ["cand", "proposed", "reference", "lastUpdate"], perVertex)
    ];
    this.gridClear = stage("gridClear", gridClearShader, ["heads", "counts"], once);
    this.refreshOn = refreshArgs(layout);
    this.growPairs(Math.max(8 * rows, 16384), 64);
  }
  bind(stage) {
    const entries = stage.bound.map((key, index) => ({ binding: index + 1, resource: { buffer: this.buffers[key] } }));
    if (stage.params)
      entries.unshift({ binding: 0, resource: { buffer: this.buffers.params } });
    stage.bindGroup = this.device.createBindGroup({ layout: stage.pipeline.getBindGroupLayout(0), entries });
  }
  growPairs(count, perRow) {
    count = Math.min(count, MAX_PAIRS);
    if (count <= this.pairCapacity && perRow <= this.rowCapacity)
      return;
    const grown = (from, to) => {
      let capacity = Math.max(from, 16);
      while (capacity < to)
        capacity *= 2;
      return capacity;
    };
    this.pairCapacity = Math.min(grown(this.pairCapacity, count), MAX_PAIRS);
    this.rowCapacity = grown(this.rowCapacity, perRow);
    const sizes = {
      pairs: this.pairCapacity * 16,
      pairOut: this.pairCapacity * 32,
      scratch: this.layout.rows * this.rowCapacity * 4,
      pairsOld: this.pairCapacity * 16,
      pairSlide: this.pairCapacity * 16,
      pairCarried: this.pairCapacity * 16
    };
    this.slidesKept = false;
    for (const name of PAIR_BUFFERS) {
      this.buffers[name]?.destroy();
      this.buffers[name] = this.device.createBuffer({
        label: `drape-${name}`,
        size: sizes[name],
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
      });
    }
    for (const stage of [
      ...this.detection,
      this.carry,
      this.pairForce,
      this.pairSettle,
      this.contactGather,
      this.planeIteration,
      this.truncatePrepare,
      this.truncateIteration
    ]) {
      if (stage.bound.some((key) => PAIR_BUFFERS.includes(key)))
        this.bind(stage);
    }
  }
  uploadBody(frame) {
    const { body } = frame;
    const { queue } = this.device;
    if (body !== this.bodyMesh) {
      const sizes = {
        bodyFrom: body.vertexCount * 16,
        bodyTo: body.vertexCount * 16,
        bodyFaces: body.faces.length / 3 * 16,
        bodyNodes: body.nodeCount * 32,
        bodyNodes1: body.nodeCount * 32
      };
      let grown = false;
      for (const name of BODY_BUFFERS) {
        if (this.buffers[name].size >= sizes[name])
          continue;
        this.buffers[name].destroy();
        this.buffers[name] = this.device.createBuffer({
          label: `drape-${name}`,
          size: sizes[name],
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        });
        grown = true;
      }
      if (grown)
        this.bind(this.bodyQuery);
      const faces = new Uint32Array(body.faces.length / 3 * 4);
      for (let t = 0;t < body.faces.length / 3; t++)
        faces.set(body.faces.subarray(3 * t, 3 * t + 3), 4 * t);
      queue.writeBuffer(this.buffers.bodyFaces, 0, faces);
      this.bodyMesh = body;
      this.bodyVersion = -1;
    }
    if (body.version === this.bodyVersion)
      return;
    const chained = body.chained && this.bodyVersion >= 0 && body.version === this.bodyVersion + 1;
    this.bodyVersion = body.version;
    const write = (pose, slot) => {
      const nodeBytes = body.nodeCount * 32, vertexBytes = body.vertexCount * 16;
      if (this.bodyScratch.byteLength < Math.max(nodeBytes, vertexBytes)) {
        this.bodyScratch = new ArrayBuffer(Math.max(nodeBytes, vertexBytes));
      }
      const floats = new Float32Array(this.bodyScratch), words = new Uint32Array(this.bodyScratch);
      const { boxes: source, links, nodeMargins } = body;
      for (let node = 0, o = 8 * pose;node < body.nodeCount; node++, o += 16) {
        const n = 8 * node;
        floats[n] = source[o];
        floats[n + 1] = source[o + 1];
        floats[n + 2] = source[o + 2];
        floats[n + 4] = source[o + 4];
        floats[n + 5] = source[o + 5];
        floats[n + 6] = source[o + 6];
        words[n + 3] = links[2 * node] | links[2 * node + 1] << 24;
        floats[n + 7] = nodeMargins[node];
      }
      queue.writeBuffer(this.buffers[slot ? "bodyNodes1" : "bodyNodes"], 0, this.bodyScratch, 0, nodeBytes);
      const positions = pose ? frame.to : frame.from, margins = body.margins;
      for (let v = 0;v < body.vertexCount; v++) {
        floats[4 * v] = positions[3 * v];
        floats[4 * v + 1] = positions[3 * v + 1];
        floats[4 * v + 2] = positions[3 * v + 2];
        floats[4 * v + 3] = margins[v];
      }
      queue.writeBuffer(this.buffers[slot ? "bodyTo" : "bodyFrom"], 0, this.bodyScratch, 0, vertexBytes);
    };
    if (chained) {
      this.bodyLatest = 1 - this.bodyLatest;
      write(1, this.bodyLatest);
    } else {
      write(0, 0);
      write(1, 1);
      this.bodyLatest = 1;
    }
  }
  get contacts() {
    return { count: this.contactOn ? this.wanted / 2 : 0, queryRadius: this.queryRadius };
  }
  static async create(device, model, weights, positions, half) {
    device.pushErrorScope("validation");
    const solver = new GpuSolver(device, model, weights, positions, half);
    const error = await device.popErrorScope();
    if (error) {
      solver.dispose();
      throw new Error(`three-drape: WebGPU setup failed: ${error.message}`);
    }
    return solver;
  }
  writeLogScale() {
    const log = Math.log(this.weights.initialScale);
    this.device.queue.writeBuffer(this.buffers.glob, 0, new Float32Array([1000000000000000000000000000000, 0, 0, 0, log, log, log, 0, 1000000000000000000000000000000, log, 0, 0]));
  }
  writeParams(params, material, colliders, frame) {
    if (colliders.length > MAX_COLLIDERS)
      throw new Error(`three-drape: at most ${MAX_COLLIDERS} colliders are supported`);
    const f = new Float32Array(this.paramsData), u = new Uint32Array(this.paramsData);
    const { model } = this;
    const settings = contactSettings(this.meanEdge, params.selfContactQueryRadius, params.selfContactRadius);
    const longest = Math.max(STRETCH_MARGIN * this.longestRest, OBSERVED_MARGIN * this.longestSeen);
    this.queryRadius = settings.radius;
    this.contactOn = params.selfContact;
    const mu = material.stretchStiffness;
    const bulk = material.areaStiffness + material.stretchStiffness;
    f.set([...params.gravity, params.velocitySmoothing, ...params.wind, params.windDrag], 0);
    f.set([
      params.dt,
      params.damping ? Math.exp(-params.damping * params.dt) : 1,
      material.density,
      mu,
      bulk,
      (bulk * (0.0000000001 - 1) - mu) / 0.0000000002,
      material.bendStiffness,
      material.friction,
      params.contactRadius,
      params.contactStiffness,
      params.frictionEps * params.dt,
      model.freeCount,
      params.selfContactRadius,
      params.selfContactStiffness,
      settings.floor,
      params.selfContactTruncation ? 1 : 0,
      settings.radius,
      CELLS_PER_REACH / ((settings.radius + 0.5 * longest) * 1.001),
      (settings.radius + 0.5 * longest) * 1.001,
      settings.rings,
      frame?.start ?? 0,
      frame?.end ?? 0,
      frame ? bodyReach(params.contactRadius, frame.travel, frame.body.maxMargin) : 0,
      frame ? 2 - this.bodyLatest : 0,
      params.adaptiveStart ? Math.hypot(...params.gravity) * params.dt * params.dt : 0,
      params.frictionStick ? 1 : 0,
      stepScaleCap(params.selfContact, settings.budget, this.meanEdge, params.selfContactQueryRadius, params.selfContactRadius),
      params.triangleContact ? 1 : 0
    ], 8);
    u.set([
      model.vertexCount,
      model.faceCount,
      model.hingeCount,
      colliders.length,
      ...this.adjacencyOffsets.slice(0, 6),
      params.selfContact ? 1 : 0,
      this.rowCapacity
    ], 36);
    for (let c = 0;c < MAX_COLLIDERS; c++) {
      const collider = colliders[c];
      f.set(collider ? [...collider.a, collider.r, ...collider.motion, collider.kind] : [0, 0, 0, 0, 0, 0, 0, 0 /* None */], 48 + 8 * c);
    }
    this.device.queue.writeBuffer(this.buffers.params, 0, this.paramsData);
  }
  step(params, material, colliders, frame) {
    if (frame && !frame.body.nodeCount)
      frame = undefined;
    this.growPairs(this.wanted / 0.7, this.longestRow / 0.7);
    if (frame)
      this.uploadBody(frame);
    this.writeParams(params, material, colliders, frame);
    const contact = params.selfContact;
    const sticking = contact && !!params.frictionStick && params.selfContactStiffness !== 0;
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(this.buffers.pos, 0, this.buffers.cand, 0, this.buffers.pos.size);
    if (contact)
      this.device.queue.writeBuffer(this.buffers.refresh, 0, this.refreshOn);
    if (sticking) {
      const { pairs, pairsOld, rows, rowsOld } = this.buffers;
      if (this.slidesKept) {
        encoder.copyBufferToBuffer(pairs, 0, pairsOld, 0, pairs.size);
        encoder.copyBufferToBuffer(rows, 0, rowsOld, 0, rows.size);
      } else {
        encoder.clearBuffer(rowsOld);
      }
    }
    this.slidesKept = sticking;
    const timing = this.profiling ? this.timer() : undefined;
    const timed = [];
    const begin = (name) => {
      const k = timed.length;
      if (!timing || k >= TIMED_PASSES)
        return encoder.beginComputePass();
      timed.push(name);
      return encoder.beginComputePass({ timestampWrites: { querySet: timing.set, beginningOfPassWriteIndex: 2 * k, endOfPassWriteIndex: 2 * k + 1 } });
    };
    let pass = begin("begin");
    const section = (name) => {
      if (!timing)
        return;
      pass.end();
      pass = begin(name);
    };
    const run = (stage) => {
      pass.setPipeline(stage.pipeline);
      pass.setBindGroup(0, stage.bindGroup);
      pass.dispatchWorkgroups(stage.groups[0], stage.groups[1]);
    };
    const runPairs = (stage) => {
      pass.setPipeline(stage.pipeline);
      pass.setBindGroup(0, stage.bindGroup);
      pass.dispatchWorkgroupsIndirect(this.buffers.cinfo, 0);
    };
    const runIf = (stage, args) => {
      pass.setPipeline(stage.pipeline);
      pass.setBindGroup(0, stage.bindGroup);
      pass.dispatchWorkgroupsIndirect(this.buffers.refresh, args);
    };
    const [gridBuild, query, blockSum, blockPrefix, compact] = this.detection;
    const detect = (iteration) => {
      section("detect: grids");
      runIf(this.snapshot[iteration ? 1 : 0], REFRESH_ARGS.vertices);
      runIf(this.gridClear, REFRESH_ARGS.clear);
      runIf(gridBuild, REFRESH_ARGS.rows);
      section("detect: query");
      runIf(query, REFRESH_ARGS.rows);
      section("detect: pack");
      runIf(blockSum, REFRESH_ARGS.blocks);
      runIf(blockPrefix, REFRESH_ARGS.once);
      runIf(compact, REFRESH_ARGS.rows);
      if (sticking)
        runIf(this.carry, REFRESH_ARGS.rows);
    };
    if (frame && params.contactStiffness !== 0)
      run(this.bodyQuery);
    run(this.begin);
    run(this.prepare);
    const planes = contact && params.selfContactTruncation;
    if (contact) {
      for (let round = 0;round < START_ROUNDS; round++) {
        if (round > 0)
          run(this.refresh);
        detect(false);
        section("start: planes");
        run(this.refreshPairs);
        if (planes)
          runIf(this.planeIteration, REFRESH_ARGS.pairs);
        section("start: truncate");
        runIf(this.truncatePrepare, REFRESH_ARGS.vertices);
      }
    } else {
      run(this.truncatePrepare);
    }
    for (let iteration = 0;iteration < params.iterations; iteration++) {
      section("physics");
      this.physics.forEach(run);
      if (contact && params.selfContactStiffness !== 0) {
        section("pair forces");
        runPairs(this.pairForce);
        run(this.contactGather);
      }
      section("network");
      this.network.forEach(run);
      if (planes) {
        section("planes");
        runPairs(this.planeIteration);
      }
      section("truncate");
      run(this.truncateIteration);
      if (planes && iteration + 1 < params.iterations) {
        run(this.refresh);
        detect(true);
      }
    }
    section("finish");
    if (sticking)
      runPairs(this.pairSettle);
    run(this.finish);
    run(this.smooth);
    pass.end();
    let times;
    if (timing && timed.length) {
      times = timing.free.pop();
      if (!times) {
        times = this.device.createBuffer({ size: 16 * TIMED_PASSES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        timing.made.push(times);
      }
      encoder.resolveQuerySet(timing.set, 0, 2 * timed.length, timing.resolved, 0);
      encoder.copyBufferToBuffer(timing.resolved, 0, times, 0, 16 * timed.length);
    }
    this.device.queue.submit([encoder.finish()]);
    if (timing && times) {
      const buffer = times;
      buffer.mapAsync(GPUMapMode.READ).then(() => {
        const stamps = new BigInt64Array(buffer.getMappedRange(0, 16 * timed.length));
        timed.forEach((name, k) => {
          const ms = Number(stamps[2 * k + 1] - stamps[2 * k]) / 1e6;
          if (ms >= 0 && ms < 1000)
            this.profile[name] = (this.profile[name] ?? 0) + ms;
        });
        this.profile.substeps++;
        buffer.unmap();
        timing.free.push(buffer);
      }, () => {});
    }
    this.latest = null;
  }
  timer() {
    if (this.timing || !this.device.features.has("timestamp-query"))
      return this.timing;
    const set = this.device.createQuerySet({ type: "timestamp", count: 2 * TIMED_PASSES });
    const resolved = this.device.createBuffer({ size: 16 * TIMED_PASSES, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    return this.timing = { set, resolved, free: [], made: [] };
  }
  readPositions() {
    if (this.latest)
      return this.latest;
    const { pos, cinfo } = this.buffers;
    const bytes = this.vertexCount * 16;
    let staging = this.staging.pop();
    if (!staging) {
      staging = this.device.createBuffer({ size: bytes + 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      this.stagingMade.push(staging);
    }
    const buffer = staging;
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(pos, 0, buffer, 0, bytes);
    encoder.copyBufferToBuffer(cinfo, 0, buffer, bytes, 32);
    this.device.queue.submit([encoder.finish()]);
    const epoch = this.epoch;
    const mapped = buffer.mapAsync(GPUMapMode.READ);
    const read = this.readChain.then(async () => {
      await mapped;
      const range = buffer.getMappedRange();
      const data = new Float32Array(range, 0, this.vertexCount * 4);
      const info = new Uint32Array(range, bytes, 8);
      const wanted = info[3], longestRow = info[4], detections = info[5], reached = info[6];
      const out = new Float32Array(this.vertexCount * 3);
      for (let v = 0;v < this.vertexCount; v++) {
        out[3 * v] = data[4 * v];
        out[3 * v + 1] = data[4 * v + 1];
        out[3 * v + 2] = data[4 * v + 2];
      }
      buffer.unmap();
      this.staging.push(buffer);
      if (epoch !== this.epoch)
        return out;
      this.wanted = wanted;
      this.longestRow = longestRow;
      this.detections = detections;
      this.reached = reached;
      const { edges } = this.model;
      let longest = 0;
      for (let e = 0;e < edges.length; e += 2) {
        const a = 3 * edges[e], b = 3 * edges[e + 1];
        longest = Math.max(longest, (out[a] - out[b]) ** 2 + (out[a + 1] - out[b + 1]) ** 2 + (out[a + 2] - out[b + 2]) ** 2);
      }
      this.longestSeen = Math.sqrt(longest);
      return out;
    });
    this.readChain = read.catch(() => {
      return;
    });
    return this.latest = read;
  }
  setPinTargets(targets) {
    for (let v = 0;v < this.vertexCount; v++)
      this.vstatic.set(targets.subarray(3 * v, 3 * v + 3), 8 * v);
    this.device.queue.writeBuffer(this.buffers.vstatic, 0, this.vstatic);
  }
  reset(positions, velocities) {
    const { queue } = this.device;
    const zeros = new Float32Array(this.vertexCount * 4);
    queue.writeBuffer(this.buffers.pos, 0, toVec4(positions));
    const given = velocities ? toVec4(velocities) : null;
    if (given)
      for (let i = 0;i < given.length; i += 4)
        given[i + 3] = -given[i + 1];
    queue.writeBuffer(this.buffers.vel, 0, given ?? zeros);
    for (const name of ["lastGradient", "lastUpdate"])
      queue.writeBuffer(this.buffers[name], 0, zeros);
    queue.writeBuffer(this.buffers.bodyContact, 0, new Float32Array((this.vertexCount + this.model.faceCount) * 16));
    this.setPinTargets(positions);
    this.writeLogScale();
    this.slidesKept = false;
    this.wanted = this.longestRow = 0;
    this.longestSeen = 0;
    this.latest = null;
    this.epoch++;
  }
  dispose() {
    if (this.disposed)
      return;
    this.disposed = true;
    for (const buffer of [...Object.values(this.buffers), ...this.stagingMade])
      buffer.destroy();
    if (this.timing) {
      this.timing.set.destroy();
      for (const buffer of [this.timing.resolved, ...this.timing.made])
        buffer.destroy();
    }
  }
}

// src/model.ts
function buildCsr(count, owners, values) {
  const offsets = new Uint32Array(count + 1);
  for (let i = 0;i < owners.length; i++)
    offsets[owners[i] + 1]++;
  for (let i = 0;i < count; i++)
    offsets[i + 1] += offsets[i];
  const cursor = offsets.slice(0, count);
  const list = new Uint32Array(owners.length);
  for (let i = 0;i < owners.length; i++)
    list[cursor[owners[i]]++] = values[i];
  return { offsets, list };
}
function buildModel(rest, faces, pinned) {
  const vertexCount = rest.length / 3;
  const faceCount = faces.length / 3;
  if (!Number.isInteger(vertexCount) || !Number.isInteger(faceCount)) {
    throw new Error("three-drape: positions must be xyz triples and faces index triples");
  }
  const dmInverse = new Float32Array(faceCount * 4);
  const faceArea = new Float32Array(faceCount);
  const vertexArea = new Float32Array(vertexCount);
  for (let f = 0;f < faceCount; f++) {
    const i = faces[3 * f] * 3, j = faces[3 * f + 1] * 3, k = faces[3 * f + 2] * 3;
    const ax = rest[j] - rest[i], ay = rest[j + 1] - rest[i + 1], az = rest[j + 2] - rest[i + 2];
    const bx = rest[k] - rest[i], by = rest[k + 1] - rest[i + 1], bz = rest[k + 2] - rest[i + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const crossLength = Math.hypot(cx, cy, cz);
    const area = 0.5 * crossLength;
    if (!(area > 0.000000000001))
      throw new Error(`three-drape: face ${f} has zero rest area`);
    const aLength = Math.hypot(ax, ay, az);
    const e0x = ax / aLength, e0y = ay / aLength, e0z = az / aLength;
    const nx = cx / crossLength, ny = cy / crossLength, nz = cz / crossLength;
    let e1x = ny * e0z - nz * e0y, e1y = nz * e0x - nx * e0z, e1z = nx * e0y - ny * e0x;
    const e1Length = Math.hypot(e1x, e1y, e1z);
    e1x /= e1Length;
    e1y /= e1Length;
    e1z /= e1Length;
    const m00 = e0x * ax + e0y * ay + e0z * az, m01 = e0x * bx + e0y * by + e0z * bz;
    const m10 = e1x * ax + e1y * ay + e1z * az, m11 = e1x * bx + e1y * by + e1z * bz;
    const det = m00 * m11 - m01 * m10;
    dmInverse[4 * f] = m11 / det;
    dmInverse[4 * f + 1] = -m01 / det;
    dmInverse[4 * f + 2] = -m10 / det;
    dmInverse[4 * f + 3] = m00 / det;
    faceArea[f] = area;
    for (let c = 0;c < 3; c++)
      vertexArea[faces[3 * f + c]] += area / 3;
  }
  const edgeFaces = new Map;
  for (let f = 0;f < faceCount; f++) {
    for (let c = 0;c < 3; c++) {
      const a = faces[3 * f + c], b = faces[3 * f + (c + 1) % 3];
      const key = Math.min(a, b) * vertexCount + Math.max(a, b);
      const list = edgeFaces.get(key);
      if (list)
        list.push(f);
      else
        edgeFaces.set(key, [f]);
    }
  }
  const keys = [...edgeFaces.keys()].sort((x, y) => x - y);
  const edges = new Uint32Array(keys.length * 2);
  const hingeIds = [];
  const hingeLengths = [];
  keys.forEach((key, e) => {
    const lo = Math.floor(key / vertexCount), hi = key % vertexCount;
    edges[2 * e] = lo;
    edges[2 * e + 1] = hi;
    const pair = edgeFaces.get(key);
    if (pair.length > 2)
      throw new Error("three-drape: cloth edges must belong to at most two triangles");
    if (pair.length === 2) {
      const opposite = pair.map((f) => {
        for (let c = 0;c < 3; c++) {
          const v = faces[3 * f + c];
          if (v !== lo && v !== hi)
            return v;
        }
        throw new Error("three-drape: degenerate face");
      });
      hingeIds.push(opposite[0], opposite[1], lo, hi);
      hingeLengths.push(Math.hypot(rest[3 * hi] - rest[3 * lo], rest[3 * hi + 1] - rest[3 * lo + 1], rest[3 * hi + 2] - rest[3 * lo + 2]));
    }
  });
  const hinges = Uint32Array.from(hingeIds);
  const hingeCount = hinges.length / 4;
  const owners = [];
  const values = [];
  for (let e = 0;e < keys.length; e++) {
    owners.push(edges[2 * e + 1], edges[2 * e]);
    values.push(edges[2 * e], edges[2 * e + 1]);
  }
  for (let v = 0;v < vertexCount; v++) {
    owners.push(v);
    values.push(v);
  }
  const graph = buildCsr(vertexCount, owners, values);
  const faceOwners = new Uint32Array(faceCount * 3);
  const faceValues = new Uint32Array(faceCount * 3);
  for (let f = 0;f < faceCount; f++) {
    for (let c = 0;c < 3; c++) {
      faceOwners[3 * f + c] = faces[3 * f + c];
      faceValues[3 * f + c] = f * 4 + c;
    }
  }
  const vertexFaces = buildCsr(vertexCount, faceOwners, faceValues);
  const hingeOwners = new Uint32Array(hingeCount * 4);
  const hingeValues = new Uint32Array(hingeCount * 4);
  for (let h = 0;h < hingeCount; h++) {
    for (let c = 0;c < 4; c++) {
      hingeOwners[4 * h + c] = hinges[4 * h + c];
      hingeValues[4 * h + c] = h * 4 + c;
    }
  }
  const vertexHinges = buildCsr(vertexCount, hingeOwners, hingeValues);
  const pinMask = pinned ? Uint8Array.from(pinned, (p) => p ? 1 : 0) : new Uint8Array(vertexCount);
  let freeCount = 0;
  for (let v = 0;v < vertexCount; v++)
    freeCount += pinMask[v] ? 0 : 1;
  return {
    vertexCount,
    faceCount,
    hingeCount,
    rest: Float32Array.from(rest),
    faces: Uint32Array.from(faces),
    edges,
    hinges,
    hingeLength: Float32Array.from(hingeLengths),
    dmInverse,
    faceArea,
    vertexArea,
    pinned: pinMask,
    freeCount,
    neighborOffsets: graph.offsets,
    neighbors: graph.list,
    vertexFaceOffsets: vertexFaces.offsets,
    vertexFaces: vertexFaces.list,
    vertexHingeOffsets: vertexHinges.offsets,
    vertexHinges: vertexHinges.list
  };
}

// src/weights.ts
function parseWeights(buffer) {
  const bytes = new Uint8Array(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== "NEDO") {
    throw new Error("three-drape: not a three-drape weights file");
  }
  const headerLength = new DataView(buffer).getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + headerLength)));
  const floats = new Float32Array(buffer.slice(8 + headerLength));
  if (!(header.config.width > 0) || header.config.width % 8 !== 0 || header.config.depth !== 1) {
    throw new Error("three-drape: the network must have depth 1 and a width that is a multiple of 8");
  }
  const tensors = {};
  for (const [name, info] of Object.entries(header.tensors)) {
    const size = info.shape.reduce((a, b) => a * b, 1);
    tensors[name] = { shape: info.shape, data: floats.subarray(info.offset, info.offset + size) };
  }
  return { width: header.config.width, initialScale: header.config.initial_scale, tensors };
}
async function loadWeights(url) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`three-drape: could not fetch weights from ${url} (${response.status})`);
  return parseWeights(await response.arrayBuffer());
}
// src/smooth.ts
import { BufferAttribute, BufferGeometry, Mesh } from "three";

class SmoothSurface {
  source;
  mesh;
  rows;
  sources;
  weights;
  representative;
  coarse;
  constructor(source, levels = 1) {
    this.source = source;
    const geometry = source.geometry;
    const position = geometry.getAttribute("position");
    const welded = new Map;
    const map = new Uint32Array(position.count);
    const representative = [];
    for (let i = 0;i < position.count; i++) {
      const key = `${position.getX(i)},${position.getY(i)},${position.getZ(i)}`;
      let id = welded.get(key);
      if (id === undefined) {
        id = representative.length;
        welded.set(key, id);
        representative.push(i);
      }
      map[i] = id;
    }
    this.representative = Uint32Array.from(representative);
    this.coarse = new Float32Array(3 * representative.length);
    const index = geometry.getIndex();
    const corners = index ? index.count : position.count;
    let faces = [];
    for (let c = 0;c + 2 < corners; c += 3) {
      const a = map[index ? index.getX(c) : c], b = map[index ? index.getX(c + 1) : c + 1], d = map[index ? index.getX(c + 2) : c + 2];
      if (a !== b && b !== d && d !== a)
        faces.push(a, b, d);
    }
    let vertices = representative.map((_, v) => new Map([[v, 1]]));
    for (let level = 0;level < Math.max(0, Math.round(levels)); level++) {
      const next = subdivide(vertices.length, faces);
      vertices = next.rows.map((row) => {
        const combined = new Map;
        for (const [vertex, weight] of row) {
          for (const [from, share] of vertices[vertex])
            combined.set(from, (combined.get(from) ?? 0) + weight * share);
        }
        return combined;
      });
      faces = next.faces;
    }
    this.rows = new Uint32Array(vertices.length + 1);
    vertices.forEach((row, v) => this.rows[v + 1] = this.rows[v] + row.size);
    this.sources = new Uint32Array(this.rows[vertices.length]);
    this.weights = new Float32Array(this.rows[vertices.length]);
    vertices.forEach((row, v) => {
      let at2 = this.rows[v];
      for (const [from, weight] of row) {
        this.sources[at2] = from;
        this.weights[at2++] = weight;
      }
    });
    const fine = new BufferGeometry;
    fine.setAttribute("position", new BufferAttribute(new Float32Array(3 * vertices.length), 3));
    fine.setIndex(new BufferAttribute(Uint32Array.from(faces), 1));
    this.mesh = new Mesh(fine, source.material);
    this.mesh.castShadow = source.castShadow;
    this.mesh.receiveShadow = source.receiveShadow;
    this.mesh.frustumCulled = source.frustumCulled;
    this.mesh.matrixAutoUpdate = false;
    this.update();
  }
  update(positions) {
    const from = positions ?? this.source.geometry.getAttribute("position").array;
    const { coarse, representative, rows, sources, weights } = this;
    for (let w = 0;w < representative.length; w++) {
      const i = 3 * representative[w];
      coarse[3 * w] = from[i];
      coarse[3 * w + 1] = from[i + 1];
      coarse[3 * w + 2] = from[i + 2];
    }
    const attribute = this.mesh.geometry.getAttribute("position");
    const out = attribute.array;
    for (let v = 0;v + 1 < rows.length; v++) {
      let x = 0, y = 0, z = 0;
      for (let k = rows[v];k < rows[v + 1]; k++) {
        const from2 = 3 * sources[k], weight = weights[k];
        x += weight * coarse[from2];
        y += weight * coarse[from2 + 1];
        z += weight * coarse[from2 + 2];
      }
      out[3 * v] = x;
      out[3 * v + 1] = y;
      out[3 * v + 2] = z;
    }
    attribute.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
    this.source.updateWorldMatrix(true, false);
    this.mesh.matrix.copy(this.source.matrixWorld);
    if (this.mesh.parent) {
      this.mesh.parent.updateWorldMatrix(true, false);
      this.mesh.matrix.premultiply(this.mesh.parent.matrixWorld.clone().invert());
    }
    this.mesh.matrixWorldNeedsUpdate = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}
function subdivide(vertexCount, faces) {
  const edges = new Map;
  const edge = (a, b, opposite) => {
    const key = Math.min(a, b) * vertexCount + Math.max(a, b);
    let found = edges.get(key);
    if (!found)
      edges.set(key, found = { id: vertexCount + edges.size, a, b, opposite: [] });
    found.opposite.push(opposite);
    return found.id;
  };
  const fine = [];
  for (let f = 0;f + 2 < faces.length; f += 3) {
    const a = faces[f], b = faces[f + 1], c = faces[f + 2];
    const ab = edge(a, b, c), bc = edge(b, c, a), ca = edge(c, a, b);
    fine.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const neighbours = Array.from({ length: vertexCount }, () => []);
  const border = Array.from({ length: vertexCount }, () => []);
  const rows = new Array(vertexCount + edges.size);
  for (const { id, a, b, opposite } of edges.values()) {
    neighbours[a].push(b);
    neighbours[b].push(a);
    if (opposite.length === 2) {
      rows[id] = new Map([[a, 3 / 8], [b, 3 / 8]]);
      for (const corner of opposite)
        rows[id].set(corner, (rows[id].get(corner) ?? 0) + 1 / 8);
    } else {
      border[a].push(b);
      border[b].push(a);
      rows[id] = new Map([[a, 1 / 2], [b, 1 / 2]]);
    }
  }
  for (let v = 0;v < vertexCount; v++) {
    const around = neighbours[v];
    if (border[v].length === 2) {
      rows[v] = new Map([[v, 3 / 4]]);
      for (const other of border[v])
        rows[v].set(other, (rows[v].get(other) ?? 0) + 1 / 8);
    } else if (border[v].length || around.length < 3) {
      rows[v] = new Map([[v, 1]]);
    } else {
      const share = around.length === 3 ? 3 / 16 : 3 / (8 * around.length);
      rows[v] = new Map([[v, 1 - around.length * share]]);
      for (const other of around)
        rows[v].set(other, share);
    }
  }
  return { rows, faces: fine };
}
// src/cut.ts
function cutAlong(vertexCount, faces, path) {
  const key = (a, b) => a < b ? a * vertexCount + b : b * vertexCount + a;
  const facesOf = Array.from({ length: vertexCount }, () => []);
  const facesOn = new Map;
  const faceCount = Math.floor(faces.length / 3);
  for (let f = 0;f < faceCount; f++) {
    for (let k = 0;k < 3; k++) {
      const a = faces[3 * f + k], b = faces[3 * f + (k + 1) % 3];
      facesOf[a].push(f);
      const on = facesOn.get(key(a, b));
      if (on)
        on.push(f);
      else
        facesOn.set(key(a, b), [f]);
    }
  }
  const runs = (f, a, b) => {
    for (let k = 0;k < 3; k++)
      if (faces[3 * f + k] === a && faces[3 * f + (k + 1) % 3] === b)
        return true;
    return false;
  };
  const cut = new Set;
  for (let i = 0;i + 1 < path.length; i++)
    if (facesOn.has(key(path[i], path[i + 1])))
      cut.add(key(path[i], path[i + 1]));
  const onBorder = (v) => facesOf[v].some((f) => {
    for (let k = 0;k < 3; k++) {
      const a = faces[3 * f + k], b = faces[3 * f + (k + 1) % 3];
      if ((a === v || b === v) && facesOn.get(key(a, b)).length < 2)
        return true;
    }
    return false;
  });
  const out = Uint32Array.from(faces);
  const source = Array.from({ length: vertexCount }, (_, v) => v);
  const done = new Set;
  for (let i = 0;i < path.length; i++) {
    const v = path[i];
    if (done.has(v))
      continue;
    done.add(v);
    const end = i === 0 || i === path.length - 1;
    if (end && !onBorder(v))
      continue;
    const left = new Set;
    const queue = [];
    const seed = (a, b) => {
      for (const f of facesOn.get(key(a, b)) ?? []) {
        if (runs(f, a, b) && !left.has(f)) {
          left.add(f);
          queue.push(f);
        }
      }
    };
    if (i > 0 && cut.has(key(path[i - 1], v)))
      seed(path[i - 1], v);
    if (i + 1 < path.length && cut.has(key(v, path[i + 1])))
      seed(v, path[i + 1]);
    while (queue.length) {
      const f = queue.pop();
      for (let k = 0;k < 3; k++) {
        const w = faces[3 * f + k];
        if (w === v || cut.has(key(v, w)))
          continue;
        for (const other of facesOn.get(key(v, w))) {
          if (!left.has(other)) {
            left.add(other);
            queue.push(other);
          }
        }
      }
    }
    if (!left.size || left.size === new Set(facesOf[v]).size)
      continue;
    const copy = source.length;
    source.push(v);
    for (const f of left)
      for (let k = 0;k < 3; k++)
        if (faces[3 * f + k] === v)
          out[3 * f + k] = copy;
  }
  return { faces: out, source: Uint32Array.from(source) };
}
function splitEdges(vertexCount, faces, edges) {
  const out = Array.from(faces);
  for (let i = 0;2 * i + 1 < edges.length; i++) {
    const a = edges[2 * i], b = edges[2 * i + 1], added = vertexCount + i;
    const count = out.length;
    for (let f = 0;f < count; f += 3) {
      for (let k = 0;k < 3; k++) {
        const x = out[f + k], y = out[f + (k + 1) % 3], z = out[f + (k + 2) % 3];
        if (!(x === a && y === b || x === b && y === a))
          continue;
        out[f] = x;
        out[f + 1] = added;
        out[f + 2] = z;
        out.push(added, y, z);
        break;
      }
    }
  }
  return Uint32Array.from(out);
}
// src/layers.ts
import { GreaterEqualStencilFunc, KeepStencilOp, ReplaceStencilOp } from "three";
function layerGarments(meshes, renderOrder = 1) {
  const count = meshes.length;
  meshes.forEach((mesh, index) => {
    const rank = index + 1;
    mesh.renderOrder = renderOrder + count - rank;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      material.stencilWrite = true;
      material.stencilRef = rank;
      material.stencilFunc = GreaterEqualStencilFunc;
      material.stencilFail = KeepStencilOp;
      material.stencilZFail = KeepStencilOp;
      material.stencilZPass = ReplaceStencilOp;
    }
  });
}

// src/index.ts
class SphereCollider {
  radius;
  center = new Vector3;
  previous = new Vector3;
  constructor(center, radius) {
    this.radius = radius;
    this.center.copy(center);
    this.previous.copy(center);
  }
}

class PlaneCollider {
  offset;
  normal = new Vector3;
  constructor(normal, offset) {
    this.offset = offset;
    this.normal.copy(normal).normalize();
  }
}

class MeshCollider {
  mesh;
  triangles;
  margin;
  vertexMargin;
  applied = null;
  constructor(mesh, margin, triangles, vertexMargin = null) {
    this.mesh = mesh;
    this.triangles = triangles;
    this.margin = margin;
    this.vertexMargin = vertexMargin;
  }
}
function sampleMesh(mesh, positions, offset) {
  mesh.updateWorldMatrix(true, false);
  const skinned = mesh.isSkinnedMesh ? mesh : null;
  if (skinned) {
    for (const bone of skinned.skeleton.bones)
      bone.updateWorldMatrix(true, false);
    skinned.bindMatrixInverse.copy(skinned.bindMode === "detached" ? skinned.bindMatrix : skinned.matrixWorld).invert();
  }
  const geometry = mesh.geometry;
  const count = geometry.getAttribute("position").count;
  const morphed = !!geometry.morphAttributes.position?.length;
  if (skinned && !morphed) {
    const { bind, bones, weights } = skinData(skinned);
    const boneCount = skinned.skeleton.bones.length;
    const palette = new Float32Array(16 * boneCount);
    for (let b = 0;b < boneCount; b++) {
      scratch.multiplyMatrices(skinned.skeleton.bones[b].matrixWorld, skinned.skeleton.boneInverses[b]).toArray(palette, 16 * b);
    }
    const out = scratch.multiplyMatrices(mesh.matrixWorld, skinned.bindMatrixInverse).elements;
    for (let i = 0;i < count; i++) {
      const x = bind[3 * i], y = bind[3 * i + 1], z = bind[3 * i + 2];
      let sx = 0, sy = 0, sz = 0;
      for (let k = 4 * i;k < 4 * i + 4; k++) {
        const weight = weights[k];
        if (weight === 0)
          continue;
        const m = 16 * bones[k];
        sx += weight * (palette[m] * x + palette[m + 4] * y + palette[m + 8] * z + palette[m + 12]);
        sy += weight * (palette[m + 1] * x + palette[m + 5] * y + palette[m + 9] * z + palette[m + 13]);
        sz += weight * (palette[m + 2] * x + palette[m + 6] * y + palette[m + 10] * z + palette[m + 14]);
      }
      positions[offset + 3 * i] = out[0] * sx + out[4] * sy + out[8] * sz + out[12];
      positions[offset + 3 * i + 1] = out[1] * sx + out[5] * sy + out[9] * sz + out[13];
      positions[offset + 3 * i + 2] = out[2] * sx + out[6] * sy + out[10] * sz + out[14];
    }
    return;
  }
  const point = new Vector3;
  for (let i = 0;i < count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    positions[offset + 3 * i] = point.x;
    positions[offset + 3 * i + 1] = point.y;
    positions[offset + 3 * i + 2] = point.z;
  }
}
var scratch = new Matrix4;
var skinCache = new WeakMap;
function skinData(mesh) {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position"), skinIndex = geometry.getAttribute("skinIndex"), skinWeight = geometry.getAttribute("skinWeight");
  const version = position.version + skinIndex.version + skinWeight.version;
  let data = skinCache.get(geometry);
  if (!data || data.version !== version || data.bind.length !== 3 * position.count) {
    const count = position.count;
    data = { version, bind: new Float32Array(3 * count), bones: new Uint16Array(4 * count), weights: new Float32Array(4 * count) };
    const point = new Vector3;
    for (let i = 0;i < count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).toArray(data.bind, 3 * i);
      for (let k = 0;k < 4; k++) {
        data.bones[4 * i + k] = skinIndex.getComponent(i, k);
        data.weights[4 * i + k] = skinWeight.getComponent(i, k);
      }
    }
    skinCache.set(geometry, data);
  }
  return data;
}

class DrapeCloth {
  mesh;
  model;
  solver;
  vertexMap;
  initial;
  solverIndex;
  pinnedAll;
  material;
  contactRadius;
  pinsDirty = false;
  pinTargets;
  pinApplied;
  toLocal = new Matrix4;
  solverStart;
  constructor(mesh, model, solver, vertexMap, initial, material, solverIndex, pinnedAll) {
    this.mesh = mesh;
    this.model = model;
    this.solver = solver;
    this.vertexMap = vertexMap;
    this.initial = initial;
    this.solverIndex = solverIndex;
    this.pinnedAll = pinnedAll;
    this.material = material;
    this.pinTargets = Float32Array.from(initial);
    this.pinApplied = Float32Array.from(initial);
    this.solverStart = this.compact(initial);
  }
  compact(all, out = new Float32Array(3 * this.model.vertexCount)) {
    for (let w = 0;w < this.solverIndex.length; w++) {
      const v = this.solverIndex[w];
      if (v >= 0)
        out.set(all.subarray(3 * w, 3 * w + 3), 3 * v);
    }
    return out;
  }
  get vertexCount() {
    return this.model.vertexCount;
  }
  setPinPosition(index, position) {
    const v = this.vertexMap[index];
    if (!this.pinnedAll[v])
      throw new Error(`three-drape: vertex ${index} is not pinned`);
    this.pinTargets.set([position.x, position.y, position.z], 3 * v);
    this.pinsDirty = true;
  }
  reset(velocities) {
    this.pinTargets.set(this.initial);
    this.pinApplied.set(this.initial);
    this.pinsDirty = false;
    this.solver.reset(this.solverStart, velocities && this.compact(velocities));
    this.write(this.solverStart);
  }
  pinFrames(substeps) {
    if (!this.pinsDirty)
      return null;
    this.pinsDirty = false;
    const from = this.pinApplied, to = this.pinTargets;
    const index = this.solverIndex, count = 3 * this.model.vertexCount;
    const frames = Array.from({ length: substeps }, (_, s) => {
      const t = (s + 1) / substeps, frame = new Float32Array(count);
      for (let w = 0;w < index.length; w++) {
        const v = 3 * index[w], o = 3 * w;
        if (v < 0)
          continue;
        frame[v] = from[o] + (to[o] - from[o]) * t;
        frame[v + 1] = from[o + 1] + (to[o + 1] - from[o + 1]) * t;
        frame[v + 2] = from[o + 2] + (to[o + 2] - from[o + 2]) * t;
      }
      return frame;
    });
    this.pinApplied.set(to);
    return frames;
  }
  write(positions) {
    const attribute = this.mesh.geometry.getAttribute("position");
    const local = this.toLocal.copy(this.mesh.matrixWorld).invert().elements;
    for (let i = 0;i < this.vertexMap.length; i++) {
      const w = this.vertexMap[i], v = this.solverIndex[w];
      const source = v >= 0 ? positions : this.pinApplied, o = v >= 0 ? 3 * v : 3 * w;
      const x = source[o], y = source[o + 1], z = source[o + 2];
      attribute.setXYZ(i, local[0] * x + local[4] * y + local[8] * z + local[12], local[1] * x + local[5] * y + local[9] * z + local[13], local[2] * x + local[6] * y + local[10] * z + local[14]);
    }
    attribute.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
  }
}
function extractCloth(mesh, tolerance) {
  mesh.updateWorldMatrix(true, false);
  const geometry = mesh.geometry;
  const attribute = geometry.getAttribute("position");
  if (!attribute)
    throw new Error("three-drape: mesh geometry has no position attribute");
  const count = attribute.count;
  const vertexMap = new Uint32Array(count);
  const welded = [];
  const seen = new Map;
  const point = new Vector3;
  for (let i = 0;i < count; i++) {
    point.fromBufferAttribute(attribute, i);
    const key = `${Math.round(point.x / tolerance)},${Math.round(point.y / tolerance)},${Math.round(point.z / tolerance)}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = welded.length / 3;
      seen.set(key, id);
      point.applyMatrix4(mesh.matrixWorld);
      welded.push(point.x, point.y, point.z);
    }
    vertexMap[i] = id;
  }
  const index = geometry.getIndex();
  const corners = index ? index.count : count;
  const faces = [];
  for (let c = 0;c + 2 < corners; c += 3) {
    const a = vertexMap[index ? index.getX(c) : c];
    const b = vertexMap[index ? index.getX(c + 1) : c + 1];
    const d = vertexMap[index ? index.getX(c + 2) : c + 2];
    if (a !== b && b !== d && a !== d)
      faces.push(a, b, d);
  }
  return { rest: Float32Array.from(welded), faces: Uint32Array.from(faces), vertexMap };
}
function simulatedPart(rest, faces, pinned) {
  const count = rest.length / 3, faceCount = faces.length / 3;
  const active = new Uint8Array(faceCount);
  const edgeActive = new Set;
  const edgeKey = (a, b) => a < b ? a * count + b : b * count + a;
  for (let f = 0;f < faceCount; f++) {
    const [a, b, c] = faces.subarray(3 * f, 3 * f + 3);
    if (pinned[a] && pinned[b] && pinned[c])
      continue;
    active[f] = 1;
    edgeActive.add(edgeKey(a, b)).add(edgeKey(b, c)).add(edgeKey(c, a));
  }
  const solverIndex = new Int32Array(count).fill(-1);
  const keptFaces = [], keptRest = [], keptPinned = [];
  for (let f = 0;f < faceCount; f++) {
    const [a, b, c] = faces.subarray(3 * f, 3 * f + 3);
    if (!active[f] && !edgeActive.has(edgeKey(a, b)) && !edgeActive.has(edgeKey(b, c)) && !edgeActive.has(edgeKey(c, a)))
      continue;
    for (const w of [a, b, c]) {
      if (solverIndex[w] < 0) {
        solverIndex[w] = keptPinned.length;
        keptRest.push(rest[3 * w], rest[3 * w + 1], rest[3 * w + 2]);
        keptPinned.push(pinned[w]);
      }
      keptFaces.push(solverIndex[w]);
    }
  }
  if (!keptFaces.length || keptFaces.length === faces.length) {
    return { rest, faces, pinned, solverIndex: Int32Array.from({ length: count }, (_, w) => w) };
  }
  return { rest: Float32Array.from(keptRest), faces: Uint32Array.from(keptFaces), pinned: Uint8Array.from(keptPinned), solverIndex };
}

class Drape {
  backend;
  weights;
  device;
  precision;
  params;
  cloths = [];
  colliders = [];
  meshColliders = [];
  body = null;
  bodyFrom = new Float32Array(0);
  bodyTo = new Float32Array(0);
  bodySignature = "";
  bodyMoved = false;
  bodyPlaced = false;
  maxSubsteps = 8;
  lastStepMs = 0;
  lastSubsteps = 0;
  maxPending = 2;
  pending = Promise.resolve();
  pendingCount = 0;
  constructor(backend, weights, device, params, precision) {
    this.backend = backend;
    this.weights = weights;
    this.device = device;
    this.precision = precision;
    this.params = { ...DEFAULT_PARAMS, ...params };
  }
  static async create(options) {
    const source = options.weights;
    const weights = typeof source === "string" || source instanceof URL ? await loadWeights(source) : source instanceof ArrayBuffer ? parseWeights(source) : source;
    const wanted = options.backend ?? "auto";
    let device = options.device ?? null;
    if (!device && wanted !== "cpu") {
      const adapter = await globalThis.navigator?.gpu?.requestAdapter({ powerPreference: "high-performance" });
      const features = adapter?.features.has("shader-f16") && options.precision !== "float32" ? ["shader-f16"] : [];
      if (options.profile && adapter?.features.has("timestamp-query"))
        features.push("timestamp-query");
      device = await adapter?.requestDevice({ requiredFeatures: features }) ?? null;
      if (!device && wanted === "webgpu")
        throw new Error("three-drape: WebGPU is not available in this browser");
      if (!device)
        console.warn("three-drape: WebGPU is not available; using the CPU solver, which is only usable for tiny meshes");
    }
    const backend = device && wanted !== "cpu" ? "webgpu" : "cpu";
    const half = backend === "webgpu" && options.precision !== "float32" && device.features.has("shader-f16");
    if (backend === "webgpu" && options.precision === "float16" && !half) {
      throw new Error("three-drape: float16 needs the shader-f16 WebGPU feature, which this device does not have");
    }
    return new Drape(backend, weights, device, options.params ?? {}, half ? "float16" : "float32");
  }
  async addCloth(mesh, options = {}) {
    const { rest, faces, vertexMap } = extractCloth(mesh, options.weldTolerance ?? 0.00001);
    const pinned = new Uint8Array(rest.length / 3);
    if (typeof options.pin === "function") {
      const point = new Vector3;
      for (let i = 0;i < vertexMap.length; i++) {
        point.fromArray(rest, 3 * vertexMap[i]);
        if (options.pin(point, i))
          pinned[vertexMap[i]] = 1;
      }
    } else if (options.pin) {
      for (let i = 0;i < options.pin.length; i++)
        pinned[vertexMap[options.pin[i]]] = 1;
    }
    const part = simulatedPart(rest, faces, pinned);
    const model = buildModel(part.rest, part.faces, part.pinned);
    const solver = this.backend === "webgpu" ? await GpuSolver.create(this.device, model, this.weights, part.rest, this.precision === "float16") : new CpuSolver(model, this.weights, part.rest);
    const welded = (values) => {
      const out = new Float32Array(rest.length);
      for (let i = 0;i < vertexMap.length; i++) {
        for (let c = 0;c < 3; c++)
          out[3 * vertexMap[i] + c] = values[3 * i + c];
      }
      return out;
    };
    const { start } = options;
    const cloth = new DrapeCloth(mesh, model, solver, vertexMap, start ? welded(start.positions) : rest, { ...DEFAULT_MATERIAL, ...options.material }, part.solverIndex, pinned);
    cloth.contactRadius = options.contactRadius;
    if (start)
      cloth.reset(start.velocities && welded(start.velocities));
    this.cloths.push(cloth);
    return cloth;
  }
  removeCloth(cloth) {
    const at2 = this.cloths.indexOf(cloth);
    if (at2 >= 0)
      this.cloths.splice(at2, 1);
    cloth.solver.dispose();
  }
  placeColliders() {
    this.bodyPlaced = true;
  }
  addSphere(center, radius) {
    return this.addCollider(new SphereCollider(center, radius));
  }
  addPlane(normal = new Vector3(0, 1, 0), offset = 0) {
    return this.addCollider(new PlaneCollider(normal, offset));
  }
  addCollider(collider) {
    if (this.colliders.length >= MAX_COLLIDERS)
      throw new Error(`three-drape: at most ${MAX_COLLIDERS} colliders are supported`);
    this.colliders.push(collider);
    return collider;
  }
  removeCollider(collider) {
    const list = collider instanceof MeshCollider ? this.meshColliders : this.colliders;
    const at2 = list.indexOf(collider);
    if (at2 >= 0)
      list.splice(at2, 1);
  }
  addMesh(mesh, options = {}) {
    const collider = new MeshCollider(mesh, options.margin ?? 0, options.triangles, options.vertexMargin ?? null);
    this.meshColliders.push(collider);
    return collider;
  }
  setMargins(rebuilt = false) {
    const body = this.body;
    let offset = 0, changed = false;
    for (const collider of this.meshColliders) {
      const { mesh, margin, vertexMargin, applied } = collider;
      const count = mesh.geometry.getAttribute("position").count;
      if (rebuilt || !applied || applied.margin !== margin || applied.vertexMargin !== vertexMargin) {
        for (let i = 0;i < count; i++)
          body.margins[offset + i] = Math.max(margin + (vertexMargin?.[i] ?? 0), 0);
        collider.applied = { margin, vertexMargin };
        changed = true;
      }
      offset += count;
    }
    if (changed)
      fitMargins(body);
  }
  sampleBody() {
    if (!this.meshColliders.length) {
      this.body = null;
      this.bodySignature = "";
      return;
    }
    const signature = this.meshColliders.map(({ mesh }) => {
      const geometry = mesh.geometry;
      mesh.updateWorldMatrix(true, false);
      const mirrored = mesh.matrixWorld.determinant() < 0;
      return `${mesh.uuid}:${geometry.uuid}:${geometry.getAttribute("position").count}:${geometry.getIndex()?.count ?? 0}:${mirrored}`;
    }).join("|");
    const rebuilt = signature !== this.bodySignature || !this.body;
    let total = 0;
    for (const { mesh } of this.meshColliders)
      total += mesh.geometry.getAttribute("position").count;
    const to = rebuilt ? new Float32Array(3 * total) : this.bodyFrom;
    const from = rebuilt ? to : this.bodyTo;
    let offset = 0;
    const faces = [];
    for (const { mesh, triangles } of this.meshColliders) {
      const geometry = mesh.geometry;
      const count = geometry.getAttribute("position").count;
      sampleMesh(mesh, to, 3 * offset);
      if (rebuilt) {
        const index = geometry.getIndex();
        const corners = index ? index.count : count;
        const order = mesh.matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
        for (let c = 0;c + 2 < corners; c += 3) {
          const corner = (k) => index ? index.getX(c + k) : c + k;
          if (triangles && !triangles(corner(0), corner(1), corner(2)))
            continue;
          for (const k of order)
            faces.push(offset + corner(k));
        }
      }
      offset += count;
    }
    let travel = 0;
    if (this.bodyPlaced && !rebuilt) {
      from.set(to);
      refitBody(this.body, from, to);
      this.bodyMoved = true;
      this.setMargins();
      this.bodyFrom = from;
      this.bodyTo = to;
      this.bodyPlaced = false;
      return { body: this.body, from, to, travel: 0 };
    }
    this.bodyPlaced = false;
    if (rebuilt) {
      this.body = buildBody(to, faces);
      this.bodySignature = signature;
      this.bodyFrom = Float32Array.from(to);
      this.bodyTo = to;
      this.setMargins(true);
      return { body: this.body, from: this.bodyFrom, to, travel: 0 };
    }
    for (let i = 0;i < to.length; i += 3) {
      travel = Math.max(travel, (to[i] - from[i]) ** 2 + (to[i + 1] - from[i + 1]) ** 2 + (to[i + 2] - from[i + 2]) ** 2);
    }
    travel = Math.sqrt(travel);
    if (travel > 0 || this.bodyMoved)
      refitBody(this.body, from, to, true);
    this.bodyMoved = travel > 0;
    this.setMargins();
    this.bodyFrom = from;
    this.bodyTo = to;
    return { body: this.body, from, to, travel };
  }
  step(seconds = this.params.dt) {
    if (this.pendingCount >= Math.max(1, this.maxPending))
      return this.pending;
    const started = performance.now();
    const substeps = Math.max(1, Math.min(this.maxSubsteps, Math.round(seconds / this.params.dt)));
    const colliders = Array.from({ length: substeps }, (_, s) => this.colliders.map((collider) => this.colliderData(collider, (s + 1) / substeps, substeps)));
    for (const collider of this.colliders) {
      if (collider instanceof SphereCollider)
        collider.previous.copy(collider.center);
    }
    const sampled = this.sampleBody();
    const frames = sampled && Array.from({ length: substeps }, (_, s) => ({
      body: sampled.body,
      from: sampled.from,
      to: sampled.to,
      start: s / substeps,
      end: (s + 1) / substeps,
      travel: sampled.travel / substeps
    }));
    const cloths = [...this.cloths];
    const pins = cloths.map((cloth) => cloth.pinFrames(substeps));
    const params = { ...this.params };
    for (let s = 0;s < substeps; s++) {
      for (const [c, cloth] of cloths.entries()) {
        if (pins[c])
          cloth.solver.setPinTargets(pins[c][s]);
        const own = cloth.contactRadius === undefined ? params : { ...params, contactRadius: cloth.contactRadius };
        cloth.solver.step(own, cloth.material, colliders[s], frames?.[s]);
      }
    }
    const reads = cloths.map((cloth) => cloth.solver.readPositions());
    const before = this.pending;
    this.pendingCount++;
    this.pending = (async () => {
      await before.catch(() => {
        return;
      });
      const positions = await Promise.all(reads);
      cloths.forEach((cloth, c) => this.cloths.includes(cloth) && cloth.write(positions[c]));
      this.lastStepMs = performance.now() - started;
      this.lastSubsteps = substeps;
    })().finally(() => {
      this.pendingCount--;
    });
    return this.pending;
  }
  colliderData(collider, fraction, substeps) {
    if (collider instanceof PlaneCollider) {
      return { kind: 2 /* Plane */, a: collider.normal.toArray(), r: collider.offset, motion: [0, 0, 0] };
    }
    const travel = new Vector3().subVectors(collider.center, collider.previous);
    const center = collider.previous.clone().addScaledVector(travel, fraction);
    return {
      kind: 1 /* Sphere */,
      a: center.toArray(),
      r: collider.radius,
      motion: travel.divideScalar(substeps).toArray()
    };
  }
  dispose() {
    for (const cloth of this.cloths.splice(0))
      cloth.solver.dispose();
  }
}
export {
  splitEdges,
  parseWeights,
  loadWeights,
  layerGarments,
  cutAlong,
  SphereCollider,
  SmoothSurface,
  PlaneCollider,
  MeshCollider,
  MAX_COLLIDERS,
  DrapeCloth,
  Drape,
  DEFAULT_PARAMS,
  DEFAULT_MATERIAL
};
