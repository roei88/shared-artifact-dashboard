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
function hash(text) {
  var high = 0xdeadbeef;
  var low = 0x41c6ce57;
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909);
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909);
  return (4294967296 * (2097151 & low) + (high >>> 0)).toString(36);
}
function isAllConfirmed() {
  return ['items', 'releases', 'log', 'projects'].every(function (name) {
    return isConfirmed[name] && liveDocs[name];
  });
}
function confirmedData() {
  return { items: liveDocs.items, releases: liveDocs.releases, log: liveDocs.log, projects: liveDocs.projects };
}
function dataSignature(data) {
  return hash(
    canonicalText(
      ['items', 'releases', 'projects', 'log'].map(function (name) {
        return (data[name] || []).slice().sort(byId);
      }),
    ),
  );
}
async function zip(text) {
  if (!window.CompressionStream) {
    return {
      z: '',
      t: text.replace(/[\u0080-\uffff]/g, function (character) {
        return '\\u' + ('000' + character.charCodeAt(0).toString(16)).slice(-4);
      }),
    };
  }
  var bytes = new Uint8Array(
    await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
  );
  var binary = '';
  for (var i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  }
  return { z: 'gzip', t: btoa(binary) };
}
async function unzip(method, text) {
  if (!method) {
    return text;
  }
  var binary = atob(text);
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
async function makeBackup(kind) {
  if (!db || !canWrite) {
    throw new Error(T('msg.no_permission'));
  }
  if (!isAllConfirmed()) {
    throw new Error(T('load.not_confirmed'));
  }
  var data = confirmedData();
  var sig = dataSignature(data);
  var at = nowIso();
  var id = 'b' + at.replace(/[^0-9]/g, '').slice(0, 14) + Math.random().toString(36).slice(2, 5);
  var packed = await zip(JSON.stringify(Object.assign({ format: 'board-backup/2', at: at }, data)));
  var count = Math.ceil(packed.t.length / BK_PART);
  /* parts first, the index entry last: a copy that was cut in the middle is never listed */
  var ref = db.collection('backups').doc(id);
  var part = function (index) {
    return db.collection('backup_parts').doc(id + '.' + index);
  };
  var k = 0;
  var meta = {
    at: at,
    day: today(),
    kind: kind,
    by: kind === 'auto' ? T('person.auto') : viewerName(),
    sig: sig,
    z: packed.z,
    parts: count,
    size: packed.t.length,
    counts: {
      items: data.items.length,
      releases: data.releases.length,
      log: data.log.length,
      projects: data.projects.length,
    },
  };
  try {
    for (; k < count; k++) {
      await retry(function () {
        return part(k).set({ b: id, n: k, d: packed.t.slice(k * BK_PART, (k + 1) * BK_PART) });
      });
    }
    await retry(function () {
      return ref.set(meta);
    });
  } catch (error) {
    /* no parts stay behind that no copy names: nothing would ever remove them */
    try {
      await ref.delete();
      for (; k >= 0; k--) {
        await part(k).delete();
      }
    } catch (ignored) {}
    throw error;
  }
  logStep('backup ' + kind + ' ' + id + ' (' + Math.round(packed.t.length / 1024) + ' KB)');
  return Object.assign({ id: id }, meta);
}
function week(at) {
  var date = new Date(at);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay());
  return date.getTime();
}
function backupsToDelete(list) {
  var newest = list.slice().sort(function (first, second) {
    return String(second.at).localeCompare(String(first.at));
  });
  var keep = {};
  var auto = newest.filter(function (copy) {
    return copy.kind === 'auto';
  });
  var weeks = {};
  var weekCount = 0;
  auto.slice(0, BACKUPS_TO_KEEP.daily).forEach(function (copy) {
    keep[copy.id] = 1;
  });
  auto.forEach(function (copy) {
    var start = week(copy.at);
    if (!weeks[start] && weekCount < BACKUPS_TO_KEEP.weekly) {
      weeks[start] = 1;
      weekCount++;
      keep[copy.id] = 1;
    }
  });
  newest
    .filter(function (copy) {
      return copy.kind === 'manual';
    })
    .slice(0, BACKUPS_TO_KEEP.manual)
    .forEach(function (copy) {
      keep[copy.id] = 1;
    });
  newest
    .filter(function (copy) {
      return copy.kind === 'before';
    })
    .slice(0, BACKUPS_TO_KEEP.before)
    .forEach(function (copy) {
      keep[copy.id] = 1;
    });
  return newest.filter(function (copy) {
    return !keep[copy.id];
  });
}
async function listBackups() {
  var snapshot = await withTimeout(db.collection('backups').get(), 15000);
  backupList = snapshot.docs
    .map(function (doc) {
      return Object.assign({ id: doc.id }, doc.data());
    })
    .sort(function (first, second) {
      return String(second.at).localeCompare(String(first.at));
    });
  return backupList;
}
async function pruneBackups() {
  var out = backupsToDelete(await listBackups());
  for (var k = 0; k < out.length; k++) {
    var copy = out[k];
    await db.collection('backups').doc(copy.id).delete();
    for (var j = 0; j < (copy.parts || 0); j++) {
      await db
        .collection('backup_parts')
        .doc(copy.id + '.' + j)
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
      var snapshot = await ref.get();
      var state = (snapshot.exists && snapshot.data()) || {};
      if (state.day !== day) {
        var sig = dataSignature(confirmedData());
        if (state.sig !== sig) {
          await makeBackup('auto');
        } else {
          logStep('backup skipped - nothing changed since ' + state.day);
        }
        await ref.set({ day: day, sig: sig, at: nowIso() });
        await pruneBackups();
      }
      saveSetting('bk_day', day);
      if (backupList) {
        renderBackups();
      }
    }
  } catch (error) {
    logStep('daily backup failed: ' + ((error && error.code) || (error && error.message) || 'error'));
  }
  backupBusy = false;
}
async function loadBackup(copy) {
  var text = '';
  for (var k = 0; k < (copy.parts || 0); k++) {
    var snapshot = await withTimeout(
      db
        .collection('backup_parts')
        .doc(copy.id + '.' + k)
        .get(),
      15000,
    );
    if (!snapshot.exists) {
      throw new Error(T('backup.part_missing', { n: k + 1 }));
    }
    text += snapshot.data().d;
  }
  return cleanBackup(JSON.parse(await unzip(copy.z, text)));
}
function cleanBackup(data) {
  if (!data || !Array.isArray(data.items) || !Array.isArray(data.releases)) {
    throw new Error(T('backup.not_ours'));
  }
  var ok = function (doc) {
    return doc && typeof doc === 'object' && typeof doc.id === 'string' && /^[A-Za-z0-9_.~:@+-]{1,190}$/.test(doc.id);
  };
  return {
    at: data.at || data.exportedAt || '',
    items: data.items.filter(ok).map(function (doc) {
      var copy = withoutViewFields(doc);
      delete copy.key;
      return copy;
    }),
    releases: data.releases.filter(ok).map(withoutViewFields),
    projects: (data.projects || []).filter(ok).map(withoutViewFields),
    log: (data.log || []).filter(ok).map(withoutViewFields),
  };
}
var backupDue = null;
