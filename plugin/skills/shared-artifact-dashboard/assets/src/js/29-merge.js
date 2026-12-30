/* Merging what two people, or two pages, wrote into the same field. */
function withoutViewFields(o) {
  var c = Object.assign({}, o);
  delete c._n;
  delete c._dup;
  delete c._base;
  return c;
}
/* ---------- comparing values ---------- */
function canonicalText(v) {
  if (Array.isArray(v)) {
    return '[' + v.map(canonicalText).join(',') + ']';
  }
  if (v && typeof v === 'object') {
    return (
      '{' +
      Object.keys(v)
        .filter(function (k) {
          return k !== '_n' && k !== '_base' && v[k] !== undefined;
        })
        .sort()
        .map(function (k) {
          return JSON.stringify(k) + ':' + canonicalText(v[k]);
        })
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(v === undefined ? null : v);
}
function isSame(a, b) {
  return canonicalText(a) === canonicalText(b);
}
function isKnownValue(e, k, v) {
  return (e.b[k] || []).some(function (x) {
    return isSame(x, v);
  });
}
/* free text and lists (files, labels) can hold the work of two people; in any other field the later change wins.
     b[k][0] is the last value the database was seen to have: what both sides started from */
function canMerge(k, v) {
  return !!MERGED_TEXT_FIELDS[k] || Array.isArray(v);
}
function mergeList(base, mine, theirs) {
  function has(l, x) {
    return l.some(function (y) {
      return isSame(y, x);
    });
  }
  if (!Array.isArray(base)) {
    base = [];
  }
  if (!Array.isArray(theirs)) {
    theirs = [];
  }
  return theirs
    .filter(function (x) {
      return !has(base, x) || has(mine, x);
    })
    .concat(
      mine.filter(function (x) {
        return !has(base, x) && !has(theirs, x);
      }),
    );
}
/* theirs already holds what this person changed (every line or entry added is there, every one taken out is not): it was written on top of it, and nothing is to be combined */
function isBuiltOn(base, mine, theirs) {
  function parts(v) {
    return Array.isArray(v) ? v.map(canonicalText) : splitLines(v || '');
  }
  function n(l, x) {
    return l.filter(function (y) {
      return y === x;
    }).length;
  }
  var B = parts(base);
  var M = parts(mine);
  var H = parts(theirs);
  var moved = true;
  var at = 0;
  var x = changedRange(B, M);
  var y = changedRange(B, H);
  /* a text that is still the common start where this person changed it: they did not see the change, also when they added the same words elsewhere */
  if (!Array.isArray(mine) && rangesAreApart(x, y)) {
    return false;
  }
  if (
    !B.concat(M).every(function (entry) {
      var m = n(M, entry);
      var d = m - n(B, entry);
      if (d) {
        moved = false;
      }
      return !d || (d > 0 ? n(H, entry) >= m : n(H, entry) <= m);
    })
  ) {
    return false;
  }
  /* only the order was changed: theirs has to follow it */
  if (moved) {
    H.forEach(function (entry) {
      if (entry === M[at]) {
        at++;
      }
    });
  }
  return !moved || at === M.length;
}
function mergeField(e, k, theirs) {
  var b = (e.b[k] || [])[0];
  if (isBuiltOn(b, e.d[k], theirs)) {
    return theirs;
  }
  return MERGED_TEXT_FIELDS[k]
    ? mergeThreeWays(String(b || ''), String(e.d[k] || ''), String(theirs || '')).text
    : mergeList(b, e.d[k], theirs);
}
/* a text is already kept for this document: the two are combined */
function joinKeptTexts(was, n) {
  if (!was) {
    return n;
  }
  Object.keys(was.d).forEach(function (k) {
    if (!(k in n.d)) {
      n.d[k] = was.d[k];
      n.b[k] = was.b[k];
    } else if (canMerge(k, n.d[k])) {
      n.d[k] = mergeField(was, k, n.d[k]);
      n.b[k] = (was.b[k] || []).concat(n.b[k] || []);
    }
  });
  if (was.log) {
    n.log = was.log.concat(n.log || []);
  }
  n.name = n.name || was.name;
  return n;
}
/* line merge of two edits of one text. Different places: both are kept. Same lines: conflict:true, and a person decides */
function changedRange(a, b) {
  var p = 0;
  var s = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) {
    p++;
  }
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) {
    s++;
  }
  return { from: p, to: a.length - s, put: b.slice(p, b.length - s) };
}
function splitLines(t) {
  t = String(t == null ? '' : t);
  return t === '' ? [] : t.split('\n');
}
function rangesAreApart(x, y) {
  return x.to < y.from || y.to < x.from;
}
/* two pages that combine the same two texts must come to the same order, or each takes the other's for something new: by the words, not by whose they are */
function mergeThreeWays(base, mine, theirs) {
  var B = splitLines(base);
  var x = changedRange(B, splitLines(mine));
  var y = changedRange(B, splitLines(theirs));
  mine = String(mine);
  theirs = String(theirs);
  if (mine === theirs) {
    return { text: mine };
  }
  if (mine === String(base)) {
    return { text: theirs };
  }
  if (theirs === String(base)) {
    return { text: mine };
  }
  /* one side was written on top of the other: it already holds the lines the other one added */
  function holds(t, put) {
    var j = '\n' + t.join('\n') + '\n';
    var p = '\n' + put.join('\n') + '\n';
    return put.join('').trim() !== '' && j.indexOf(p) >= 0 && ('\n' + B.join('\n') + '\n').indexOf(p) < 0;
  }
  if (!rangesAreApart(x, y)) {
    if (holds(splitLines(theirs), x.put)) {
      return { text: theirs };
    }
    if (holds(splitLines(mine), y.put)) {
      return { text: mine };
    }
  }
  function first(a, b) {
    return a.join('\n') < b.join('\n');
  }
  /* both changed the same lines: one version of those lines, and the other under it */
  if (!(x.to <= y.from || y.to <= x.from)) {
    var f = Math.min(x.from, y.from);
    var to = Math.max(x.to, y.to);
    var part = function (h) {
      return B.slice(f, h.from).concat(h.put, B.slice(h.to, to));
    };
    var v = part(x);
    var w = part(y);
    var vf = first(v, w);
    return {
      conflict: true,
      text: B.slice(0, f)
        .concat(vf ? v : w, vf ? w : v, B.slice(to))
        .join('\n'),
    };
  }
  var yFirst = y.from < x.from || (y.from === x.from && y.to <= x.from && (x.to > x.from || first(y.put, x.put)));
  var a = yFirst ? y : x;
  var b = yFirst ? x : y;
  return { text: B.slice(0, a.from).concat(a.put, B.slice(a.to, b.from), b.put, B.slice(b.to)).join('\n') };
}
