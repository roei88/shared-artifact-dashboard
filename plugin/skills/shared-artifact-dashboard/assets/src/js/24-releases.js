/* ---------- releases ---------- */
function relSorted() {
  return releases.slice().sort(function (a, b) {
    return (a.order || 0) - (b.order || 0);
  });
}
function activeRel() {
  var a = relSorted().filter(function (r) {
    return r.status === 'active';
  });
  return a[a.length - 1] || null;
}
function liveRel() {
  var a = relSorted().filter(function (r) {
    return r.status === 'released';
  });
  return a[a.length - 1] || null;
}
function relName(id) {
  if (!id || id === NOREL) {
    return T('rel.none');
  }
  var r = releases.filter(function (x) {
    return x.id === id;
  })[0];
  return r ? T('rel.name', { name: r.name }) : id;
}
function newTaskRel() {
  var r = releases.filter(function (x) {
    return x.id === selRel;
  })[0];
  if (r && (r.status === 'released' || r.status === 'archived')) {
    var a = activeRel();
    return a ? a.id : NOREL;
  }
  return selRel;
}
function relMap(own) {
  var m = {};
  relSorted()
    .filter(function (r) {
      return r.status !== 'archived' || r.id === own;
    })
    .forEach(function (r) {
      m[r.id] = T('rel.name_status', { name: r.name, status: RST[r.status] });
    });
  m[NOREL] = T('rel.none');
  return m;
}
/* a task whose version was deleted (while someone else was adding it, for example) belongs to no version; otherwise no view would show it */
function relOf(i) {
  return releases.some(function (r) {
    return r.id === i.release;
  })
    ? i.release
    : NOREL;
}
function itemsOf(rid) {
  return items.filter(function (i) {
    return relOf(i) === rid;
  });
}
function nextName(n) {
  var p = String(n || '1.0')
    .split('.')
    .map(Number);
  if (p.length < 2) {
    p.push(0);
  }
  p[1] = (p[1] || 0) + 1;
  return p[0] + '.' + p[1];
}

/* ---------- comparing values ---------- */
function canon(v) {
  if (Array.isArray(v)) {
    return '[' + v.map(canon).join(',') + ']';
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
          return JSON.stringify(k) + ':' + canon(v[k]);
        })
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(v === undefined ? null : v);
}
function byId(a, b) {
  return String(a.id).localeCompare(String(b.id));
}
