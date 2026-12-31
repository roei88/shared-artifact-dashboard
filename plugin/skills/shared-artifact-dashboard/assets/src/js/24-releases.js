// Versions: their order and names, and making, releasing, archiving and deleting one.
function sortedReleases() {
  return releases.slice().sort(function (first, second) {
    return (first.order || 0) - (second.order || 0);
  });
}
function activeRelease() {
  var active = sortedReleases().filter(function (release) {
    return release.status === 'active';
  });
  return active[active.length - 1] || null;
}
function releasedRelease() {
  var released = sortedReleases().filter(function (release) {
    return release.status === 'released';
  });
  return released[released.length - 1] || null;
}
function releaseName(id) {
  if (!id || id === NO_RELEASE) {
    return T('rel.none');
  }
  var release = releases.filter(function (candidate) {
    return candidate.id === id;
  })[0];
  return release ? T('rel.name', { name: release.name }) : id;
}
function releaseForNewTask() {
  var release = releases.filter(function (candidate) {
    return candidate.id === selectedRelease;
  })[0];
  if (release && (release.status === 'released' || release.status === 'archived')) {
    var active = activeRelease();
    return active ? active.id : NO_RELEASE;
  }
  return selectedRelease;
}
function releaseChoices(own) {
  var choices = {};
  sortedReleases()
    .filter(function (release) {
      return release.status !== 'archived' || release.id === own;
    })
    .forEach(function (release) {
      choices[release.id] = T('rel.name_status', { name: release.name, status: RELEASE_STATUS_LABELS[release.status] });
    });
  choices[NO_RELEASE] = T('rel.none');
  return choices;
}
// a task whose version was deleted (while someone else was adding it, for example) belongs to no version; otherwise no
// view would show it
function releaseIdOf(item) {
  return releases.some(function (release) {
    return release.id === item.release;
  })
    ? item.release
    : NO_RELEASE;
}
function itemsOf(rid) {
  return items.filter(function (item) {
    return releaseIdOf(item) === rid;
  });
}
function nextName(name) {
  var parts = String(name || '1.0')
    .split('.')
    .map(Number);
  if (parts.length < 2) {
    parts.push(0);
  }
  parts[1] = (parts[1] || 0) + 1;
  return parts[0] + '.' + parts[1];
}
function byId(first, second) {
  return String(first.id).localeCompare(String(second.id));
}
// the new version as it is stored, or null when the name cannot be used (and the person is told why)
function newRelease(name) {
  var cleanName = String(name)
    .trim()
    .replace(/[^0-9A-Za-z._-]/g, '');
  if (!cleanName) {
    toast(T('rel.bad_name'));
    return null;
  }
  var id = currentProjectId === MAIN_PROJECT.id ? cleanName : currentProjectId + '~' + cleanName;
  if (
    releases.some(function (other) {
      return other.id === id || other.name === cleanName;
    })
  ) {
    toast(T('rel.exists'));
    return null;
  }
  var lastOrder = 0;
  releases.forEach(function (other) {
    if ((other.order || 0) > lastOrder) {
      lastOrder = other.order;
    }
  });
  return {
    id: id,
    name: cleanName,
    project: currentProjectId,
    status: 'planned',
    order: lastOrder + 1,
    targetDate: '',
    releasedAt: '',
    notes: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}
// true when the version is in the database
async function saveNewRelease(release) {
  var id = release.id;
  var local = readUnsaved();
  if (local.deletedRel && local.deletedRel[id]) {
    delete local.deletedRel[id];
    writeUnsaved(local);
  }
  try {
    var fields = Object.assign({}, release);
    delete fields.id;
    if ((await withTimeout(db.collection('releases').doc(id).get(), 15000)).exists) {
      toast(T('rel.exists'));
      return false;
    }
    forgetEdits('releases', id); // what still waited here was for a deleted version with this name
    rememberEdit('releases', id, release, null);
    await retry(function () {
      return db.collection('releases').doc(id).set(fields);
    });
    markSaved('releases', id, fields);
    logEvent(T('action.rel_created'), 'releases', release, '');
  } catch (error) {
    forgetEdits('releases', id);
    refresh();
    toast(T('rel.create_failed'), 9000);
    logStep('release set failed ' + ((error && error.code) || ''));
    return false;
  }
  return true;
}
// makes the tasks of the template; returns how many of them were made and how many there are
async function addTemplateTasks(releaseId, name) {
  var rows = CONFIG.releaseTemplate.map(function (row) {
    return [row[0], row[1].split('{v}').join(name), row[2].split('{v}').join(name), row[3]];
  });
  var made = 0;
  for (var k = 0; k < rows.length; k++) {
    try {
      await createItem(
        { type: rows[k][0], title: rows[k][1], desc: rows[k][2], owner: rows[k][3], release: releaseId, sev: 3 },
        T('action.from_template'),
      );
      made++;
    } catch (error) {
      logStep('template item failed ' + ((error && error.code) || ''));
    }
  }
  return { made: made, total: rows.length };
}
async function createRelease(name, withTemplate) {
  var release = newRelease(name);
  if (!release || !(await saveNewRelease(release))) {
    return;
  }
  selectedRelease = release.id;
  var tasks = withTemplate ? await addTemplateTasks(release.id, release.name) : null;
  refresh();
  scheduleMirror();
  if (tasks && tasks.made < tasks.total) {
    toast(T('rel.created_partly', { name: release.id, made: tasks.made, total: tasks.total }), 9000);
    return;
  }
  toast(T('rel.created', { name: release.id }));
}
async function releaseVersion(release, moveTo) {
  var open = itemsOf(release.id).filter(function (item) {
    return OPEN_STATUSES[item.status] && !item.archived;
  });
  // the open tasks move first: a version is released only when none of them is left behind by a refused write
  if (moveTo) {
    for (var k = 0; k < open.length; k++) {
      if ((await updateDoc('items', open[k].id, { release: moveTo }, T('action.moved_next'))) === false) {
        return;
      }
    }
  }
  var released = { status: 'released', releasedAt: today() };
  if ((await updateDoc('releases', release.id, released, T('action.rel_released'))) === false) {
    return;
  }
  if (moveTo) {
    var following = releases.filter(function (candidate) {
      return candidate.id === moveTo;
    })[0];
    if (following && following.status === 'planned') {
      await updateDoc('releases', following.id, { status: 'active' }, T('action.rel_active'));
    }
  }
}
var ICON_DEL =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.6 6.8v4.4M9.4 6.8v4.4"/></svg>';
var ICON_ARC =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="3.5" rx="1"/><path d="M2.8 6v7.5h10.4V6M6.3 8.8h3.4"/></svg>';
async function archiveRelease(release, on) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  if (on) {
    var nIt = items.filter(function (item) {
      return item.release === release.id && !item.archived;
    }).length;
    if (
      !(await confirmBox({
        title: T('rel.archive_title', { name: release.name }),
        text: T('rel.archive_text', { n: nIt }),
        ok: T('common.archive_yes'),
        danger: true,
      }))
    ) {
      return;
    }
  }
  if (on) {
    if (selectedRelease === release.id) {
      var active = activeRelease();
      var others = sortedReleases().filter(function (candidate) {
        return candidate.status !== 'archived' && candidate.id !== release.id;
      });
      selectedRelease = NO_RELEASE;
      if (active && active.id !== release.id) {
        selectedRelease = active.id;
      } else if (others.length) {
        selectedRelease = others[others.length - 1].id;
      }
    }
    var ok1 = await updateDoc(
      'releases',
      release.id,
      { status: 'archived', prevStatus: release.status },
      T('action.rel_archived'),
    );
    if (ok1 !== false) {
      toast(T('rel.archived', { name: release.name }), 8000);
    }
  } else {
    var back = release.prevStatus && release.prevStatus !== 'archived' ? release.prevStatus : 'released';
    var ok2 = await updateDoc('releases', release.id, { status: back }, T('action.rel_restored'));
    if (ok2 !== false) {
      toast(T('rel.restored', { name: release.name, status: RELEASE_STATUS_LABELS[back] }));
    }
  }
}
async function deleteRelease(release, withItems) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  var its = items.filter(function (item) {
    return item.release === release.id;
  });
  var count = its.length;
  if (withItems) {
    its.forEach(function (item) {
      markDeleted(item.id);
    });
  }
  markReleaseDeleted(release.id);
  var active = activeRelease();
  selectedRelease = active && active.id !== release.id ? active.id : NO_RELEASE;
  if (!withItems) {
    for (var k = 0; k < its.length; k++) {
      if ((await updateDoc('items', its[k].id, { release: '' }, T('action.moved_none'))) === false) {
        unmarkDeleted('releases', release.id);
        selectedRelease = release.id;
        refresh();
        toast(T('rel.delete_failed', { why: T('common.error') }), 9000);
        return;
      }
    }
  }
  refresh();
  // each log entry follows its own deletion, so the log is right also when it stops half way
  try {
    if (withItems) {
      for (var j = 0; j < its.length; j++) {
        await db.collection('items').doc(its[j].id).delete();
        logEvent(T('action.deleted'), 'items', its[j], T('log.with_release', { name: release.name }));
      }
    }
    await db.collection('releases').doc(release.id).delete();
    var outcome = '';
    if (count) {
      outcome = withItems ? T('log.tasks_deleted', { n: count }) : T('log.tasks_moved', { n: count });
    }
    logEvent(T('action.rel_deleted'), 'releases', release, outcome);
    refresh();
    scheduleMirror();
    toast(T('rel.deleted', { name: release.name }));
  } catch (error) {
    if (withItems) {
      its.slice(j || 0).forEach(function (item) {
        unmarkDeleted('items', item.id);
      });
    }
    unmarkDeleted('releases', release.id);
    refresh();
    toast(T('rel.delete_failed', { why: (error && error.message) || T('common.error') }), 6000);
  }
}
