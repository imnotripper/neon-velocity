// NEON VELOCITY — tiny seeded random helper (mulberry32).
// One small deterministic generator used for the grid shuffle, the AI skill
// spread and the spark spray, so a seeded run replays exactly.
var NV = globalThis.NV || (globalThis.NV = {});

NV.makeRng = function (seed) {
  var s = (seed >>> 0) || 1;
  function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    var t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next: next,
    range: function (lo, hi) { return lo + (hi - lo) * next(); },
    // Whole number in [lo, hi] inclusive.
    int: function (lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
    pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
    // Restart the sequence from a new seed (replay support).
    reset: function (seed) { s = (seed >>> 0) || 1; },
    // Fisher-Yates shuffle, in place, driven by this generator.
    shuffle: function (arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(next() * (i + 1));
        var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      return arr;
    }
  };
};
