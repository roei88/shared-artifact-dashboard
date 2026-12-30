/* ---------- export & backup ---------- */
function itemFields(i) {
  return [
    [T('field.type'), TYPE_LABELS[i.type]],
    [T('field.sev'), i.type === 'request' ? '' : SEVERITY_LABELS[i.sev]],
    [T('field.status'), STATUS_LABELS[i.status]],
    [T('field.owner'), OWNER_LABELS[i.owner]],
    [T('field.opened_by'), openedBy(i)],
    [T('field.branch'), i.branch || ''],
    [T('field.blockedBy'), joinKeys(blockersOf(i))],
    [T('field.pkg'), i.pkg !== 'general' ? PACKAGE_LABELS[i.pkg] : ''],
    [T('field.labels'), labelsOf(i).join(', ')],
    [T('field.due'), i.due ? formatDate(i.due) + (isOverdue(i) ? ' ' + T('export.overdue') : '') : ''],
    [T('field.screen'), i.screen],
    [T('field.device'), i.device],
    [T('files.kind'), i.where],
    [T('field.reporters'), (i.reporters || 1) > 1 ? i.reporters : ''],
    [T('field.created'), formatTime(i.createdAt)],
    [T('field.updated'), formatTime(i.updatedAt)],
  ].filter(function (f) {
    return f[1];
  });
}
function exportSections() {
  var out = [];
  sortedReleases()
    .reverse()
    .forEach(function (r) {
      out.push([
        r.id,
        T('export.release', {
          name: r.name,
          status: RELEASE_STATUS_LABELS[r.status],
          due: r.targetDate ? T('export.release_due', { date: formatDate(r.targetDate) }) : '',
        }),
      ]);
    });
  out.push([NO_RELEASE, T('rel.none')]);
  return out;
}
function exportMd() {
  var L = [
    '# ' + T('board.title', { name: currentProject().name }),
    '',
    T('export.at', { at: formatTime(nowIso()) }) +
      (BOARD_URL ? ' · ' + BOARD_URL : '') +
      (liveDocs.items ? '' : ' · ' + T('export.copy', { at: cacheAtText() })),
  ];
  var a = activeRelease();
  var l = releasedRelease();
  L.push('', T('export.versions', { dev: a ? a.name : '-', live: l ? l.name : '-' }));
  exportSections().forEach(function (s) {
    var its = itemsOf(s[0]).filter(function (i) {
      return !i.archived;
    });
    if (!its.length) {
      return;
    }
    var p = progressOf(s[0]);
    L.push('', '## ' + T('export.progress', { name: s[1], done: p.done, total: p.total }));
    COLUMNS.forEach(function (g) {
      var gi = its
        .filter(function (i) {
          return g[2].indexOf(i.status) >= 0 && !isWaiting(i);
        })
        .sort(SORTS.sev);
      if (!gi.length) {
        return;
      }
      L.push('', '### ' + g[1] + ' (' + gi.length + ')');
      gi.forEach(function (i) {
        L.push(
          '',
          '- [' + (g[0] === 'done' ? 'x' : ' ') + '] **' + keyOf(i) + ' ' + (i.title || '') + '**',
          '  - ' +
            itemFields(i)
              .map(function (f) {
                return f[0] + ': ' + f[1];
              })
              .join(' | '),
        );
        if (i.desc) {
          L.push('  - ' + T('export.desc', { text: String(i.desc).replace(/\n+/g, ' ') }));
        }
        if (i.answer) {
          L.push('  - ' + T('export.answer', { text: String(i.answer).replace(/\n+/g, ' / ') }));
        }
        if (i.note) {
          L.push('  - ' + T('export.note', { text: String(i.note).replace(/\n+/g, ' ') }));
        }
      });
    });
    var w = its.filter(isWaiting);
    if (w.length) {
      L.push('', '### ' + T('export.waiting', { n: w.length }));
      w.forEach(function (i) {
        L.push(
          '- ' +
            keyOf(i) +
            ' ' +
            i.title +
            (i.owner !== 'none' ? ' (' + T('req.to', { name: OWNER_LABELS[i.owner] }) + ')' : ''),
        );
      });
    }
  });
  var arc = items.filter(function (i) {
    return i.archived;
  });
  if (arc.length) {
    L.push('', '## ' + T('export.archive', { n: arc.length }));
    arc.forEach(function (i) {
      L.push('- ' + keyOf(i) + ' ' + i.title);
    });
  }
  var lg = logs.slice().sort(function (first, second) {
    return String(second.at).localeCompare(String(first.at));
  });
  if (lg.length) {
    L.push('', '## ' + T('export.log'), '');
    lg.forEach(function (e) {
      L.push(
        '- ' +
          formatTime(e.at) +
          ' · ' +
          authorOf(e) +
          ' · ' +
          e.action +
          (e.key ? ' ' + e.key : '') +
          (e.title ? ' "' + e.title + '"' : '') +
          (e.details ? ' · ' + String(e.details).replace(/\n+/g, ' ').slice(0, 200) : ''),
      );
    });
  }
  return L.join('\n') + '\n';
}
function exportTxt() {
  return exportMd()
    .replace(/\*\*/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/^(\s*)- \[( |x)\] /gm, function (m, sp, x) {
      return sp + (x === 'x' ? '[V] ' : '[ ] ');
    });
}
function escapeHtml(t) {
  return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}
function exportHtml() {
  var h = [
    '<div class="xp-doc"><h1>' +
      T('board.title', { name: escapeHtml(currentProject().name) }) +
      '</h1><p class="xp-meta">' +
      T('export.at', { at: escapeHtml(formatTime(nowIso())) }) +
      '</p>',
  ];
  exportSections().forEach(function (s) {
    var its = itemsOf(s[0]).filter(function (i) {
      return !i.archived;
    });
    if (!its.length) {
      return;
    }
    var p = progressOf(s[0]);
    h.push('<h2>' + escapeHtml(s[1]) + ' · ' + p.done + '/' + p.total + '</h2>');
    COLUMNS.forEach(function (g) {
      var gi = its
        .filter(function (i) {
          return g[2].indexOf(i.status) >= 0;
        })
        .sort(SORTS.sev);
      if (!gi.length) {
        return;
      }
      h.push('<h3>' + escapeHtml(g[1]) + ' (' + gi.length + ')</h3>');
      gi.forEach(function (i) {
        h.push(
          '<div class="xp-item sev' +
            (i.type === 'request' ? 4 : +i.sev || 4) +
            '"><div class="xp-t"><b>' +
            escapeHtml(keyOf(i)) +
            '</b> ' +
            escapeHtml(i.title) +
            '</div><div class="xp-f">' +
            itemFields(i)
              .map(function (f) {
                return escapeHtml(f[0]) + ': ' + escapeHtml(f[1]);
              })
              .join(' · ') +
            '</div>' +
            (i.desc ? '<div class="xp-d">' + escapeHtml(i.desc) + '</div>' : '') +
            (i.answer ? '<div class="xp-d">' + T('export.answer', { text: escapeHtml(i.answer) }) + '</div>' : '') +
            '</div>',
        );
      });
    });
  });
  h.push('</div>');
  return h.join('');
}
function timestampForFile() {
  var d = new Date();
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0') +
    '_' +
    String(d.getHours()).padStart(2, '0') +
    String(d.getMinutes()).padStart(2, '0')
  );
}
async function exportPdf() {
  var msg = $('xp-msg');
  msg.textContent = T('export.making_pdf');
  try {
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
    var host = document.createElement('div');
    host.className = 'xp-host';
    host.innerHTML = exportHtml();
    document.body.appendChild(host);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    /* a browser draws at most 65,535 pixels in one direction, and gives an empty picture without an error above that */
    var canvas = await window.html2canvas(host, {
      scale: Math.min(2, 65e3 / host.offsetHeight),
      backgroundColor: '#ffffff',
    });
    host.remove();
    var pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
    var pw = pdf.internal.pageSize.getWidth();
    var ph = pdf.internal.pageSize.getHeight();
    var m = 24;
    var imgW = pw - 2 * m;
    var scale = imgW / canvas.width;
    var sliceH = Math.floor((ph - 2 * m) / scale);
    var y = 0;
    var first = true;
    while (y < canvas.height) {
      var hh = Math.min(sliceH, canvas.height - y);
      var c = document.createElement('canvas');
      c.width = canvas.width;
      c.height = hh;
      c.getContext('2d').drawImage(canvas, 0, y, canvas.width, hh, 0, 0, canvas.width, hh);
      if (!first) {
        pdf.addPage();
      }
      pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', m, m, imgW, hh * scale);
      first = false;
      y += hh;
    }
    if (!downloadsApi) {
      msg.textContent = T('export.no_save');
      return;
    }
    await downloadsApi.save({
      filename: symbolOf(currentProjectId).toLowerCase() + '-board_' + timestampForFile() + '.pdf',
      data: pdf.output('arraybuffer'),
    });
    msg.textContent = T('export.pdf_saved');
  } catch (e) {
    msg.textContent =
      (e && e.code) === 'declined'
        ? T('export.cancelled')
        : T('export.pdf_failed', { why: (e && (e.code || e.message)) || T('common.error') });
    var x = document.querySelector('.xp-host');
    if (x) {
      x.remove();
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
  } catch (e) {
    msg.textContent =
      (e && e.code) === 'declined'
        ? T('export.cancelled')
        : T('export.failed', { why: (e && e.code) || T('common.error') });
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
  } catch (e) {
    fb();
  }
}
/* a spreadsheet runs a text that starts like a formula */
function csvCell(v) {
  v = v == null ? '' : String(v);
  if (/^[=+@\t\r-]/.test(v)) {
    v = "'" + v;
  }
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}
function backupCsv() {
  var cols = [
    [
      T('field.key'),
      function (i) {
        return keyOf(i);
      },
    ],
    [
      T('field.release'),
      function (i) {
        return releaseName(i.release || NO_RELEASE);
      },
    ],
    [
      T('field.type'),
      function (i) {
        return TYPE_LABELS[i.type];
      },
    ],
    [T('field.title'), 'title'],
    [T('field.desc'), 'desc'],
    [T('field.answer'), 'answer'],
    [
      T('field.sev'),
      function (i) {
        return SEVERITY_LABELS[i.sev];
      },
    ],
    [
      T('field.status'),
      function (i) {
        return STATUS_LABELS[i.status];
      },
    ],
    [
      T('field.owner'),
      function (i) {
        return OWNER_LABELS[i.owner];
      },
    ],
    [
      T('field.opened_by'),
      function (i) {
        return openedBy(i);
      },
    ],
    [T('field.branch'), 'branch'],
    [
      T('field.blockedBy'),
      function (i) {
        return joinKeys(blockersOf(i));
      },
    ],
    [
      T('field.labels'),
      function (i) {
        return labelsOf(i).join(', ');
      },
    ],
    [
      T('field.pkg'),
      function (i) {
        return PACKAGE_LABELS[i.pkg];
      },
    ],
    [T('field.screen'), 'screen'],
    [T('field.device'), 'device'],
    [T('field.reporters'), 'reporters'],
    [T('field.due'), 'due'],
    [
      T('card.archived'),
      function (i) {
        return i.archived ? T('common.yes') : T('common.no');
      },
    ],
    [
      T('field.created'),
      function (i) {
        return formatTime(i.createdAt);
      },
    ],
    [
      T('field.updated'),
      function (i) {
        return formatTime(i.updatedAt);
      },
    ],
    [T('field.note'), 'note'],
  ];
  var rows = [
    cols.map(function (c) {
      return c[0];
    }),
  ];
  items
    .slice()
    .sort(SORTS.key)
    .forEach(function (i) {
      rows.push(
        cols.map(function (c) {
          return typeof c[1] === 'function' ? c[1](i) : i[c[1]];
        }),
      );
    });
  return (
    '﻿' +
    rows
      .map(function (r) {
        return r.map(csvCell).join(',');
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
      items: allItems.map(function (i) {
        var c = withoutViewFields(i);
        c.key = keyOf(i);
        return c;
      }),
      log: allLogs.map(withoutViewFields),
    },
    null,
    2,
  );
}
