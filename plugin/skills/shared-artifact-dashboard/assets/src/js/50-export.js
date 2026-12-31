/* ---------- export & backup ---------- */
function itemFields(item) {
  return [
    [T('field.type'), TYPE_LABELS[item.type]],
    [T('field.sev'), item.type === 'request' ? '' : SEVERITY_LABELS[item.sev]],
    [T('field.status'), STATUS_LABELS[item.status]],
    [T('field.owner'), OWNER_LABELS[item.owner]],
    [T('field.opened_by'), openedBy(item)],
    [T('field.branch'), item.branch || ''],
    [T('field.blockedBy'), joinKeys(blockersOf(item))],
    [T('field.pkg'), item.pkg !== 'general' ? PACKAGE_LABELS[item.pkg] : ''],
    [T('field.labels'), labelsOf(item).join(', ')],
    [T('field.due'), item.due ? formatDate(item.due) + (isOverdue(item) ? ' ' + T('export.overdue') : '') : ''],
    [T('field.screen'), item.screen],
    [T('field.device'), item.device],
    [T('files.kind'), item.where],
    [T('field.reporters'), (item.reporters || 1) > 1 ? item.reporters : ''],
    [T('field.created'), formatTime(item.createdAt)],
    [T('field.updated'), formatTime(item.updatedAt)],
  ].filter(function (field) {
    return field[1];
  });
}
function exportSections() {
  var out = [];
  sortedReleases()
    .reverse()
    .forEach(function (release) {
      out.push([
        release.id,
        T('export.release', {
          name: release.name,
          status: RELEASE_STATUS_LABELS[release.status],
          due: release.targetDate ? T('export.release_due', { date: formatDate(release.targetDate) }) : '',
        }),
      ]);
    });
  out.push([NO_RELEASE, T('rel.none')]);
  return out;
}
function mdText(value, joint) {
  return String(value).replace(/[\r\n\u2028\u2029]+/g, joint || ' ');
}
// a task as a line with a box, and under it its fields and texts
function addMdTask(lines, item, isDone) {
  var fields = itemFields(item)
    .map(function (field) {
      return field[0] + ': ' + field[1];
    })
    .join(' | ');
  lines.push(
    '',
    '- [' + (isDone ? 'x' : ' ') + '] **' + keyOf(item) + ' ' + (item.title || '') + '**',
    '  - ' + fields,
  );
  if (item.desc) {
    lines.push('  - ' + T('export.desc', { text: mdText(item.desc) }));
  }
  if (item.answer) {
    lines.push('  - ' + T('export.answer', { text: mdText(item.answer, ' / ') }));
  }
  if (item.note) {
    lines.push('  - ' + T('export.note', { text: mdText(item.note) }));
  }
}
// one version: its tasks by column, then what still waits for an answer
function addMdRelease(lines, section) {
  var tasks = itemsOf(section[0]).filter(function (item) {
    return !item.archived;
  });
  if (!tasks.length) {
    return;
  }
  var progress = progressOf(section[0]);
  lines.push('', '## ' + T('export.progress', { name: section[1], done: progress.done, total: progress.total }));
  COLUMNS.forEach(function (column) {
    var inColumn = tasks
      .filter(function (item) {
        return column[2].indexOf(item.status) >= 0 && !isWaiting(item);
      })
      .sort(SORTS.sev);
    if (!inColumn.length) {
      return;
    }
    lines.push('', '### ' + column[1] + ' (' + inColumn.length + ')');
    inColumn.forEach(function (item) {
      addMdTask(lines, item, column[0] === 'done');
    });
  });
  var waiting = tasks.filter(isWaiting);
  if (!waiting.length) {
    return;
  }
  lines.push('', '### ' + T('export.waiting', { n: waiting.length }));
  waiting.forEach(function (item) {
    var asked = item.owner !== 'none' ? ' (' + T('req.to', { name: OWNER_LABELS[item.owner] }) + ')' : '';
    lines.push('- ' + keyOf(item) + ' ' + item.title + asked);
  });
}
function addMdArchive(lines) {
  var archived = items.filter(function (item) {
    return item.archived;
  });
  if (!archived.length) {
    return;
  }
  lines.push('', '## ' + T('export.archive', { n: archived.length }));
  archived.forEach(function (item) {
    lines.push('- ' + keyOf(item) + ' ' + item.title);
  });
}
function addMdLog(lines) {
  var entries = logs.slice().sort(function (first, second) {
    return String(second.at).localeCompare(String(first.at));
  });
  if (!entries.length) {
    return;
  }
  lines.push('', '## ' + T('export.log'), '');
  entries.forEach(function (entry) {
    var said = '- ' + formatTime(entry.at) + ' · ' + authorOf(entry) + ' · ' + entry.action;
    var task = (entry.key ? ' ' + entry.key : '') + (entry.title ? ' "' + entry.title + '"' : '');
    var details = entry.details ? ' · ' + mdText(entry.details).slice(0, 200) : '';
    lines.push(said + task + details);
  });
}
function exportMd() {
  var lines = [
    '# ' + T('board.title', { name: currentProject().name }),
    '',
    T('export.at', { at: formatTime(nowIso()) }) +
      (BOARD_URL ? ' · ' + BOARD_URL : '') +
      (liveDocs.items ? '' : ' · ' + T('export.copy', { at: cacheAtText() })),
  ];
  var active = activeRelease();
  var live = releasedRelease();
  lines.push('', T('export.versions', { dev: active ? active.name : '-', live: live ? live.name : '-' }));
  exportSections().forEach(function (section) {
    addMdRelease(lines, section);
  });
  addMdArchive(lines);
  addMdLog(lines);
  return lines.join('\n') + '\n';
}
function exportTxt() {
  return exportMd()
    .replace(/\*\*/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/^(\s*)- \[( |x)\] /gm, function (whole, indent, mark) {
      return indent + (mark === 'x' ? '[V] ' : '[ ] ');
    });
}
function escapeHtml(text) {
  return String(text == null ? '' : text).replace(/[&<>"]/g, function (character) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character];
  });
}
function exportHtml() {
  var html = [
    '<div class="xp-doc"><h1>' +
      T('board.title', { name: escapeHtml(currentProject().name) }) +
      '</h1><p class="xp-meta">' +
      T('export.at', { at: escapeHtml(formatTime(nowIso())) }) +
      '</p>',
  ];
  exportSections().forEach(function (section) {
    var its = itemsOf(section[0]).filter(function (item) {
      return !item.archived;
    });
    if (!its.length) {
      return;
    }
    var progress = progressOf(section[0]);
    html.push('<h2>' + escapeHtml(section[1]) + ' · ' + progress.done + '/' + progress.total + '</h2>');
    COLUMNS.forEach(function (column) {
      var inColumn = its
        .filter(function (item) {
          return column[2].indexOf(item.status) >= 0;
        })
        .sort(SORTS.sev);
      if (!inColumn.length) {
        return;
      }
      html.push('<h3>' + escapeHtml(column[1]) + ' (' + inColumn.length + ')</h3>');
      inColumn.forEach(function (item) {
        html.push(
          '<div class="xp-item sev' +
            (item.type === 'request' ? 4 : +item.sev || 4) +
            '"><div class="xp-t"><b>' +
            escapeHtml(keyOf(item)) +
            '</b> ' +
            escapeHtml(item.title) +
            '</div><div class="xp-f">' +
            itemFields(item)
              .map(function (field) {
                return escapeHtml(field[0]) + ': ' + escapeHtml(field[1]);
              })
              .join(' · ') +
            '</div>' +
            (item.desc ? '<div class="xp-d">' + escapeHtml(item.desc) + '</div>' : '') +
            (item.answer
              ? '<div class="xp-d">' + T('export.answer', { text: escapeHtml(item.answer) }) + '</div>'
              : '') +
            '</div>',
        );
      });
    });
  });
  html.push('</div>');
  return html.join('');
}
function timestampForFile() {
  var now = new Date();
  return (
    now.getFullYear() +
    '-' +
    String(now.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(now.getDate()).padStart(2, '0') +
    '_' +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0')
  );
}
// the two libraries of the PDF come when it is first asked for
async function loadPdfLibraries() {
  if (!window.html2canvas) {
    await loadScript(
      'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
      'BNaRQnYJYiPSqHHDb58B0yaPfCu+Wgds8Gp/gU33kqBtgNS4tSPHuGibyoeqMV/TJlSKda6FXzoEyYGjTe+vXA==',
    );
  }
  if (!(window.jspdf && window.jspdf.jsPDF)) {
    await loadScript(
      'https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js',
      'plOdviVmws4Y3JAvbnpfKb2hVxKM1lCwsi3vmElYRj+tiDLffZ4FVUj5a8vyKJ9pIgl8JCAHEJ4D1iUKBecswg==',
    );
  }
}
// the export as one tall picture
async function drawExport() {
  var host = document.createElement('div');
  host.className = 'xp-host';
  host.innerHTML = exportHtml();
  document.body.appendChild(host);
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }
  // a browser draws at most 65,535 pixels in one direction, and gives an empty picture without an error above that
  var canvas = await window.html2canvas(host, {
    scale: Math.min(2, 65e3 / host.offsetHeight),
    backgroundColor: '#ffffff',
  });
  host.remove();
  return canvas;
}
// the picture cut into A4 pages
function pdfPages(canvas) {
  var pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  var margin = 24;
  var width = pdf.internal.pageSize.getWidth() - 2 * margin;
  var scale = width / canvas.width;
  var sliceHeight = Math.floor((pdf.internal.pageSize.getHeight() - 2 * margin) / scale);
  var top = 0;
  while (top < canvas.height) {
    var height = Math.min(sliceHeight, canvas.height - top);
    var slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = height;
    slice.getContext('2d').drawImage(canvas, 0, top, canvas.width, height, 0, 0, canvas.width, height);
    if (top) {
      pdf.addPage();
    }
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, width, height * scale);
    top += height;
  }
  return pdf;
}
async function exportPdf() {
  var message = $('xp-msg');
  message.textContent = T('export.making_pdf');
  try {
    await loadPdfLibraries();
    var pdf = pdfPages(await drawExport());
    if (!downloadsApi) {
      message.textContent = T('export.no_save');
      return;
    }
    await downloadsApi.save({
      filename: symbolOf(currentProjectId).toLowerCase() + '-board_' + timestampForFile() + '.pdf',
      data: pdf.output('arraybuffer'),
    });
    message.textContent = T('export.pdf_saved');
  } catch (error) {
    message.textContent =
      (error && error.code) === 'declined'
        ? T('export.cancelled')
        : T('export.pdf_failed', { why: (error && (error.code || error.message)) || T('common.error') });
    var host = document.querySelector('.xp-host');
    if (host) {
      host.remove();
    }
  }
}
async function saveFile(name, data, msgId) {
  var msg = $(msgId);
  if (!downloadsApi) {
    msg.textContent = T('export.no_save');
    return;
  }
  try {
    await downloadsApi.save({ filename: name, data: data });
    msg.textContent = T('files.saved');
  } catch (error) {
    msg.textContent =
      (error && error.code) === 'declined'
        ? T('export.cancelled')
        : T('export.failed', { why: (error && error.code) || T('common.error') });
  }
}
function copyAll() {
  var text = exportMd();
  var msg = $('xp-msg');
  var box = $('xp-box');
  function fb() {
    box.hidden = false;
    box.value = text;
    box.focus();
    box.select();
    msg.textContent = T('export.select');
  }
  try {
    navigator.clipboard.writeText(text).then(function () {
      msg.textContent = T('export.copied', { n: text.length });
    }, fb);
  } catch (error) {
    fb();
  }
}
/* a spreadsheet runs a text that starts like a formula */
function csvCell(value) {
  value = (value == null ? '' : String(value)).replace(/\r\n?/g, '\n');
  if (/^\s*[=+@\-\uff1d\uff0b\uff0d\uff20]/.test(value) || /^[\t\n]/.test(value)) {
    value = "'" + value;
  }
  // always quoted: a list separator differs from one spreadsheet to another
  return '"' + value.replace(/"/g, '""') + '"';
}
// the columns of the spreadsheet: the heading, and the name of the value in csvValues()
function csvColumns() {
  return [
    [T('field.key'), 'key'],
    [T('field.release'), 'release'],
    [T('field.type'), 'type'],
    [T('field.title'), 'title'],
    [T('field.desc'), 'desc'],
    [T('field.answer'), 'answer'],
    [T('field.sev'), 'sev'],
    [T('field.status'), 'status'],
    [T('field.owner'), 'owner'],
    [T('field.opened_by'), 'openedBy'],
    [T('field.branch'), 'branch'],
    [T('field.blockedBy'), 'blockedBy'],
    [T('field.labels'), 'labels'],
    [T('field.pkg'), 'pkg'],
    [T('field.screen'), 'screen'],
    [T('field.device'), 'device'],
    [T('field.reporters'), 'reporters'],
    [T('field.due'), 'due'],
    [T('card.archived'), 'archived'],
    [T('field.created'), 'createdAt'],
    [T('field.updated'), 'updatedAt'],
    [T('field.note'), 'note'],
  ];
}
// a task as the spreadsheet shows it
function csvValues(item) {
  return Object.assign({}, item, {
    key: keyOf(item),
    release: releaseName(item.release || NO_RELEASE),
    type: TYPE_LABELS[item.type],
    sev: SEVERITY_LABELS[item.sev],
    status: STATUS_LABELS[item.status],
    owner: OWNER_LABELS[item.owner],
    openedBy: openedBy(item),
    blockedBy: joinKeys(blockersOf(item)),
    labels: labelsOf(item).join(', '),
    pkg: PACKAGE_LABELS[item.pkg],
    archived: item.archived ? T('common.yes') : T('common.no'),
    createdAt: formatTime(item.createdAt),
    updatedAt: formatTime(item.updatedAt),
  });
}
function backupCsv() {
  var columns = csvColumns();
  var rows = [
    columns.map(function (column) {
      return column[0];
    }),
  ];
  items
    .slice()
    .sort(SORTS.key)
    .forEach(function (item) {
      var values = csvValues(item);
      rows.push(
        columns.map(function (column) {
          return values[column[1]];
        }),
      );
    });
  return (
    '\ufeff' +
    rows
      .map(function (row) {
        return row.map(csvCell).join(',');
      })
      .join('\r\n')
  );
}
/* the full copy: every project, version, task and log entry, in the form that "restore from file" reads */
function backupJson() {
  return JSON.stringify(
    {
      format: 'board-backup/2',
      url: BOARD_URL,
      at: nowIso(),
      exportedBy: viewerName(),
      projects: projects.map(withoutViewFields),
      releases: allReleases.map(withoutViewFields),
      items: allItems.map(function (item) {
        var copy = withoutViewFields(item);
        copy.key = keyOf(item);
        return copy;
      }),
      log: allLogs.map(withoutViewFields),
    },
    null,
    2,
  );
}
