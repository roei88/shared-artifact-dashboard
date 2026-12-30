/* ---------- releases ---------- */
function sortedReleases() {
  return releases.slice().sort(function (a, b) {
    return (a.order || 0) - (b.order || 0);
  });
}
function activeRelease() {
  var a = sortedReleases().filter(function (r) {
    return r.status === 'active';
  });
  return a[a.length - 1] || null;
}
function releasedRelease() {
  var a = sortedReleases().filter(function (r) {
    return r.status === 'released';
  });
  return a[a.length - 1] || null;
}
function releaseName(id) {
  if (!id || id === NO_RELEASE) {
    return T('rel.none');
  }
  var r = releases.filter(function (x) {
    return x.id === id;
  })[0];
  return r ? T('rel.name', { name: r.name }) : id;
}
function releaseForNewTask() {
  var r = releases.filter(function (x) {
    return x.id === selectedRelease;
  })[0];
  if (r && (r.status === 'released' || r.status === 'archived')) {
    var a = activeRelease();
    return a ? a.id : NO_RELEASE;
  }
  return selectedRelease;
}
function releaseChoices(own) {
  var m = {};
  sortedReleases()
    .filter(function (r) {
      return r.status !== 'archived' || r.id === own;
    })
    .forEach(function (r) {
      m[r.id] = T('rel.name_status', { name: r.name, status: RELEASE_STATUS_LABELS[r.status] });
    });
  m[NO_RELEASE] = T('rel.none');
  return m;
}
/* a task whose version was deleted (while someone else was adding it, for example) belongs to no version; otherwise no view would show it */
function releaseIdOf(i) {
  return releases.some(function (r) {
    return r.id === i.release;
  })
    ? i.release
    : NO_RELEASE;
}
function itemsOf(rid) {
  return items.filter(function (i) {
    return releaseIdOf(i) === rid;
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
function byId(a, b) {
  return String(a.id).localeCompare(String(b.id));
}
