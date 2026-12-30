/* ---------- backups ----------
     1. every edit is in the database the moment it is saved; 2. once a day the first open page stores a full compressed copy next to the data
     (collection "backups" + "backup_parts"); 3. a readable copy goes to a Google Doc outside this board; 4. a JSON file on request.
     Copies are compared with the live data and restored item by item. The page itself never carries data. */
var BACKUPS_TO_KEEP = { daily: 14, weekly: 8, manual: 10, before: 5 };
var BK_PART = 200000;
var tabId = 't' + newId();
var backupBusy = false;
var backupList = null;
var backupOpen = null;
function hash(s) {
  var a = 0xdeadbeef;
  var b = 0x41c6ce57;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
function isAllConfirmed() {
  return ['items', 'releases', 'log', 'projects'].every(function (c) {
    return isConfirmed[c] && liveDocs[c];
  });
}
function confirmedData() {
  return { items: liveDocs.items, releases: liveDocs.releases, log: liveDocs.log, projects: liveDocs.projects };
}
function dataSignature(d) {
  return hash(
    canonicalText(
      ['items', 'releases', 'projects', 'log'].map(function (c) {
        return (d[c] || []).slice().sort(byId);
      }),
    ),
  );
}
async function zip(t) {
  if (!window.CompressionStream) {
    return {
      z: '',
      t: t.replace(/[\u0080-\uffff]/g, function (c) {
        return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
      }),
    };
  }
  var b = new Uint8Array(
    await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
  );
  var s = '';
  for (var i = 0; i < b.length; i += 32768) {
    s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
  }
  return { z: 'gzip', t: btoa(s) };
}
async function unzip(z, t) {
  if (!z) {
    return t;
  }
  var s = atob(t);
  var b = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) {
    b[i] = s.charCodeAt(i);
  }
  return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
async function makeBackup(kind) {
  if (!db || !canWrite) {
    throw new Error(T('msg.no_permission'));
  }
  if (!isAllConfirmed()) {
    throw new Error(T('load.not_confirmed'));
  }
  var d = confirmedData();
  var sig = dataSignature(d);
  var at = nowIso();
  var id = 'b' + at.replace(/[^0-9]/g, '').slice(0, 14) + Math.random().toString(36).slice(2, 5);
  var q = await zip(JSON.stringify(Object.assign({ format: 'board-backup/2', at: at }, d)));
  var n = Math.ceil(q.t.length / BK_PART);
  /* parts first, the index entry last: a copy that was cut in the middle is never listed */
  var ref = db.collection('backups').doc(id);
  var part = function (j) {
    return db.collection('backup_parts').doc(id + '.' + j);
  };
  var k = 0;
  var meta = {
    at: at,
    day: today(),
    kind: kind,
    by: kind === 'auto' ? T('person.auto') : viewerName(),
    sig: sig,
    z: q.z,
    parts: n,
    size: q.t.length,
    counts: { items: d.items.length, releases: d.releases.length, log: d.log.length, projects: d.projects.length },
  };
  try {
    for (; k < n; k++) {
      await retry(function () {
        return part(k).set({ b: id, n: k, d: q.t.slice(k * BK_PART, (k + 1) * BK_PART) });
      });
    }
    await retry(function () {
      return ref.set(meta);
    });
  } catch (e) {
    /* no parts stay behind that no copy names: nothing would ever remove them */
    try {
      await ref.delete();
      for (; k >= 0; k--) {
        await part(k).delete();
      }
    } catch (x) {}
    throw e;
  }
  logStep('backup ' + kind + ' ' + id + ' (' + Math.round(q.t.length / 1024) + ' KB)');
  return Object.assign({ id: id }, meta);
}
function week(at) {
  var t = new Date(at);
  t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() - t.getDay());
  return t.getTime();
}
function backupsToDelete(list) {
  var L = list.slice().sort(function (a, b) {
    return String(b.at).localeCompare(String(a.at));
  });
  var keep = {};
  var auto = L.filter(function (m) {
    return m.kind === 'auto';
  });
  var wk = {};
  var w = 0;
  auto.slice(0, BACKUPS_TO_KEEP.daily).forEach(function (m) {
    keep[m.id] = 1;
  });
  auto.forEach(function (m) {
    var k = week(m.at);
    if (!wk[k] && w < BACKUPS_TO_KEEP.weekly) {
      wk[k] = 1;
      w++;
      keep[m.id] = 1;
    }
  });
  L.filter(function (m) {
    return m.kind === 'manual';
  })
    .slice(0, BACKUPS_TO_KEEP.manual)
    .forEach(function (m) {
      keep[m.id] = 1;
    });
  L.filter(function (m) {
    return m.kind === 'before';
  })
    .slice(0, BACKUPS_TO_KEEP.before)
    .forEach(function (m) {
      keep[m.id] = 1;
    });
  return L.filter(function (m) {
    return !keep[m.id];
  });
}
async function listBackups() {
  var s = await withTimeout(db.collection('backups').get(), 15000);
  backupList = s.docs
    .map(function (d) {
      return Object.assign({ id: d.id }, d.data());
    })
    .sort(function (a, b) {
      return String(b.at).localeCompare(String(a.at));
    });
  return backupList;
}
async function pruneBackups() {
  var out = backupsToDelete(await listBackups());
  for (var k = 0; k < out.length; k++) {
    var m = out[k];
    await db.collection('backups').doc(m.id).delete();
    for (var j = 0; j < (m.parts || 0); j++) {
      await db
        .collection('backup_parts')
        .doc(m.id + '.' + j)
        .delete();
    }
  }
  if (out.length) {
    logStep('old backups removed: ' + out.length);
    await listBackups();
  }
}
/* once a day, by whichever page is open first: a short lease makes sure only one of them does it; nothing is stored when nothing changed */
async function dailyBackup() {
  if (backupBusy || !db || !canWrite || !isAllConfirmed()) {
    return;
  }
  var day = today();
  if (readSetting('bk_day') === day) {
    return;
  }
  backupBusy = true;
  try {
    var ref = db.collection('board_state').doc('backup');
    var got = await ref.acquire({ holder: tabId, ttlMs: 60000 });
    if (got && got.acquired) {
      var s = await ref.get();
      var st = (s.exists && s.data()) || {};
      if (st.day !== day) {
        var sig = dataSignature(confirmedData());
        if (st.sig !== sig) {
          await makeBackup('auto');
        } else {
          logStep('backup skipped - nothing changed since ' + st.day);
        }
        await ref.set({ day: day, sig: sig, at: nowIso() });
        await pruneBackups();
      }
      saveSetting('bk_day', day);
      if (backupList) {
        renderBackups();
      }
    }
  } catch (e) {
    logStep('daily backup failed: ' + ((e && e.code) || (e && e.message) || 'error'));
  }
  backupBusy = false;
}
async function loadBackup(m) {
  var t = '';
  for (var k = 0; k < (m.parts || 0); k++) {
    var s = await withTimeout(
      db
        .collection('backup_parts')
        .doc(m.id + '.' + k)
        .get(),
      15000,
    );
    if (!s.exists) {
      throw new Error(T('backup.part_missing', { n: k + 1 }));
    }
    t += s.data().d;
  }
  return cleanBackup(JSON.parse(await unzip(m.z, t)));
}
function cleanBackup(d) {
  if (!d || !Array.isArray(d.items) || !Array.isArray(d.releases)) {
    throw new Error(T('backup.not_ours'));
  }
  var ok = function (x) {
    return x && typeof x === 'object' && typeof x.id === 'string' && /^[A-Za-z0-9_.~:@+-]{1,190}$/.test(x.id);
  };
  return {
    at: d.at || d.exportedAt || '',
    items: d.items.filter(ok).map(function (x) {
      var c = withoutViewFields(x);
      delete c.key;
      return c;
    }),
    releases: d.releases.filter(ok).map(withoutViewFields),
    projects: (d.projects || []).filter(ok).map(withoutViewFields),
    log: (d.log || []).filter(ok).map(withoutViewFields),
  };
}
var backupDue = null;
