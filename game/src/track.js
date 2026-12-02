// NEON VELOCITY — track geometry.
// The centreline is a closed Catmull-Rom spline through the control points
// in config.js, sampled into a dense polyline with an arc-length table.
// Everything else (physics, AI, checkpoints, minimap) works off this table:
//   pointAt(s)        centreline point at arc length s (wraps)
//   tangentAt(s)      direction of travel at s
//   nearest(x, y)     { s, dist, side } — closest centreline sample, the
//                     signed distance from it and which side the point is on
//   checkpoints       arc lengths of the lap gates, evenly spaced
// The start line sits at s = 0 on the long bottom straight.
var NV = globalThis.NV || (globalThis.NV = {});

NV.buildTrack = function (cfg) {
  var pts = cfg.trackPoints;
  var n = pts.length;

  // Closed Catmull-Rom through the control points, 24 samples per segment.
  var raw = [];
  function cr(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2 * p1) + (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }
  for (var i = 0; i < n; i++) {
    var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (var k = 0; k < 24; k++) {
      var t = k / 24;
      raw.push({ x: cr(p0[0], p1[0], p2[0], p3[0], t), y: cr(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }

  // Rotate the samples so s = 0 lands on the start straight: the sample
  // nearest to the first control point's neighbourhood on the bottom straight
  // (lowest y in screen terms is the top; the straight is the max-y run, so
  // pick the sample closest to the midpoint of the first two control points,
  // which sit on that straight).
  var anchorX = (pts[0][0] + pts[1][0]) / 2;
  var anchorY = (pts[0][1] + pts[1][1]) / 2;
  var startIdx = 0, best = Infinity;
  for (var s0 = 0; s0 < raw.length; s0++) {
    var dx = raw[s0].x - anchorX, dy = raw[s0].y - anchorY;
    var d = dx * dx + dy * dy;
    if (d < best) { best = d; startIdx = s0; }
  }
  var samples = raw.slice(startIdx).concat(raw.slice(0, startIdx));

  // Arc-length table.
  var cum = [0];
  for (var i2 = 1; i2 <= samples.length; i2++) {
    var a = samples[i2 - 1], b = samples[i2 % samples.length];
    cum.push(cum[i2 - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  var length = cum[samples.length];
  var count = samples.length;

  function wrapS(s) {
    s = s % length;
    return s < 0 ? s + length : s;
  }
  function indexAt(s) {
    s = wrapS(s);
    // Binary search the arc-length table.
    var lo = 0, hi = count;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cum[mid + 1] < s) lo = mid + 1; else hi = mid;
    }
    return lo % count;
  }
  function pointAt(s) {
    var i = indexAt(s);
    var j = (i + 1) % count;
    var segLen = cum[i + 1] - cum[i] || 1;
    var f = (wrapS(s) - cum[i]) / segLen;
    f = Math.max(0, Math.min(1, f));
    return {
      x: samples[i].x + (samples[j].x - samples[i].x) * f,
      y: samples[i].y + (samples[j].y - samples[i].y) * f
    };
  }
  function tangentAt(s) {
    var p1 = pointAt(s - 2), p2 = pointAt(s + 2);
    var dx = p2.x - p1.x, dy = p2.y - p1.y;
    var m = Math.hypot(dx, dy) || 1;
    return { x: dx / m, y: dy / m, angle: Math.atan2(dy, dx) };
  }
  // Curvature ahead: the turn angle between the direction now and the
  // direction `ahead` px further on. The AI brakes on this.
  function turnAhead(s, ahead) {
    var a0 = tangentAt(s).angle, a1 = tangentAt(s + ahead).angle;
    var d = a1 - a0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  // Precompute each sample's road angle once, so nearest() and the AI can
  // read a direction without re-deriving it from neighbouring points.
  var sampleAngle = [];
  for (var a = 0; a < count; a++) {
    var pa = samples[(a - 1 + count) % count], pb = samples[(a + 1) % count];
    sampleAngle.push(Math.atan2(pb.y - pa.y, pb.x - pa.x));
  }

  // Nearest centreline sample. Coarse scan every 4th sample, then refine
  // around the winner — fast enough per frame for 8 cars.
  function nearest(x, y) {
    var bi = 0, bd = Infinity;
    for (var i = 0; i < count; i += 4) {
      var ddx = samples[i].x - x, ddy = samples[i].y - y;
      var dd = ddx * ddx + ddy * ddy;
      if (dd < bd) { bd = dd; bi = i; }
    }
    for (var j = -4; j <= 4; j++) {
      var idx = (bi + j + count) % count;
      var ex = samples[idx].x - x, ey = samples[idx].y - y;
      var ed = ex * ex + ey * ey;
      if (ed < bd) { bd = ed; bi = idx; }
    }
    var p = samples[bi];
    var ang = sampleAngle[bi];
    var tan = { x: Math.cos(ang), y: Math.sin(ang), angle: ang };
    // Signed lateral offset: positive = left of travel direction.
    var rx = x - p.x, ry = y - p.y;
    var side = rx * -tan.y + ry * tan.x;
    return { s: cum[bi], dist: Math.sqrt(bd), side: side, index: bi };
  }

  var checkpoints = [];
  for (var c = 0; c < cfg.checkpointCount; c++) {
    checkpoints.push((c * length) / cfg.checkpointCount);
  }

  return {
    samples: samples,
    cum: cum,
    length: length,
    count: count,
    halfWidth: cfg.trackHalfWidth,
    checkpoints: checkpoints,
    pointAt: pointAt,
    tangentAt: tangentAt,
    turnAhead: turnAhead,
    nearest: nearest,
    wrapS: wrapS
  };
};
