/* ---------- files ---------- */
function fileType(f) {
  if (f.type && !/;/.test(f.type) && f.type !== 'application/octet-stream') {
    return f.type;
  }
  var n = (f.name || '').toLowerCase();
  if (/\.txt$/.test(n)) {
    return 'text/plain';
  }
  if (/\.pdf$/.test(n)) {
    return 'application/pdf';
  }
  if (/\.(jpe?g)$/.test(n)) {
    return 'image/jpeg';
  }
  if (/\.png$/.test(n)) {
    return 'image/png';
  }
  if (/\.heic$/.test(n)) {
    return 'image/heic';
  }
  if (/\.mp4$/.test(n)) {
    return 'video/mp4';
  }
  if (/\.mov$/.test(n)) {
    return 'video/quicktime';
  }
  return f.type || 'application/octet-stream';
}
/* a photo from a phone can hold the place and the device: drawing it again leaves only the picture, the right way up */
async function removePhotoDetails(f) {
  if (fileType(f) !== 'image/jpeg') {
    return f;
  }
  var b = await createImageBitmap(f);
  var c = document.createElement('canvas');
  c.width = b.width;
  c.height = b.height;
  c.getContext('2d').drawImage(b, 0, 0);
  return await new Promise(function (ok, no) {
    c.toBlob(
      function (x) {
        x ? ok(x) : no(new Error('image'));
      },
      'image/jpeg',
      0.92,
    );
  });
}
/* failed: given by a form that stays open for a file that did not go up, and filled with the file and the reason. A file that did go up is remembered on it, so another try does not send it twice */
async function uploadAll(fileList, failed) {
  var out = [];
  function no(f, why, said) {
    if (failed) {
      failed.push({ f: f, why: why });
    } else {
      toast(said || why);
    }
  }
  for (var i = 0; i < fileList.length; i++) {
    var f = fileList[i];
    if (f.up) {
      out.push(f.up);
      continue;
    }
    if (/\.zip$/i.test(f.name)) {
      no(f, T('files.no_zip'));
      continue;
    }
    if (!assets) {
      no(f, T('files.no_permission'));
      continue;
    }
    try {
      var r = await assets.upload(await removePhotoDetails(f), { type: fileType(f) });
      out.push((f.up = { id: r.id, name: f.name, type: r.contentType }));
    } catch (e) {
      var why;
      if ((e && e.code) === 'unsupported_type') {
        why = /^video\//.test(fileType(f)) ? T('files.not_accepted_video') : T('files.not_accepted');
      } else {
        why = T('files.why_code', { why: (e && e.code) || (e && e.message) || T('common.error') });
      }
      no(f, why, T('files.upload_failed', { name: f.name }));
    }
  }
  return out;
}
/* files: inside claude.ai a link that opens a new tab is blocked ("this link cannot be opened here"),
     so images open in an in-page viewer and other files download through the downloads capability */
function isImage(f) {
  return /^image\//.test(f.type || '');
}
function isVideo(f) {
  return /^video\//.test(f.type || '');
}
var blobProbed = {};
var blobProbeN = 0;
var assetUrl = {};
function blobUrl(id) {
  return assetUrl[id] || '/_blob/' + encodeURIComponent(id).replace(/\./g, '');
}
function requestFileAccess(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  if (!document.requestStorageAccess) {
    logStep('storage access: not supported');
    return;
  }
  document.requestStorageAccess().then(
    function () {
      logStep('storage access granted');
      blobProbed = {};
      blobProbeN = 0;
      renderAll();
      toast(T('files.retrying'));
    },
    function (er) {
      logStep('storage access refused: ' + ((er && er.name) || '') + ' ' + ((er && er.message) || '').slice(0, 80));
      toast(T('files.denied'));
    },
  );
}
function mediaFailed(node, f, kind) {
  var ph = el('span', 'fbroken', kind === 'video' ? T('files.video_failed') : T('files.image_failed'));
  ph.title = T('files.phone_hint');
  if (document.requestStorageAccess) {
    ph.appendChild(el('span', 'fbroken-act', T('files.tap')));
    ph.setAttribute('role', 'button');
    ph.tabIndex = 0;
    onClick(ph, requestFileAccess);
    ph.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        requestFileAccess(e);
      }
    });
  }
  if (node.parentNode) {
    node.parentNode.replaceChild(ph, node);
  }
  if (blobProbed[f.id]) {
    return;
  }
  blobProbed[f.id] = 1;
  if (++blobProbeN > 3) {
    return;
  }
  logStep('media failed ' + kind + ' ' + f.id.slice(0, 8) + ' (' + (f.type || '?') + ')');
  try {
    fetch(blobUrl(f.id), { method: 'GET', cache: 'no-store' }).then(
      function (r) {
        logStep('blob probe ' + f.id.slice(0, 8) + ': http ' + r.status + ' ' + (r.headers.get('content-type') || ''));
      },
      function (e) {
        logStep('blob probe ' + f.id.slice(0, 8) + ': network error ' + ((e && e.message) || ''));
      },
    );
  } catch (e) {
    logStep('blob probe throw');
  }
}
function fileTitle(f) {
  return String(f.name || '').replace(/\.(jpe?g|png|gif|webp|heic)$/i, '');
}
async function downloadFile(f) {
  if (!downloadsApi) {
    toast(T('files.no_download'));
    return;
  }
  try {
    var r = await fetch(blobUrl(f.id));
    if (!r.ok) {
      throw { code: 'http ' + r.status };
    }
    var bl = await r.blob();
    await downloadsApi.save({ filename: f.name || 'file-' + f.id, data: bl });
    toast(T('files.saved'));
  } catch (e) {
    toast(
      (e && e.code) === 'declined'
        ? T('files.download_cancelled')
        : T('files.download_failed', { why: (e && e.code) || T('common.error') }),
    );
  }
}
function renderFiles(files) {
  var box = el('div', 'files');
  var list = files || [];
  var imgs = list.filter(isImage);
  list.forEach(function (f) {
    var b = el('button', isImage(f) ? 'fimg' : 'ffile');
    if (isImage(f)) {
      var im = document.createElement('img');
      im.addEventListener('error', function () {
        mediaFailed(im, f, 'image');
      });
      im.src = blobUrl(f.id);
      im.alt = '';
      im.loading = 'lazy';
      b.appendChild(im);
      var t = fileTitle(f);
      if (t) {
        b.appendChild(el('span', 'fname', t));
      }
      b.dataset.fid = f.id;
      b.setAttribute('aria-label', T('files.zoom', { title: t ? ': ' + t : '' }));
      b.title = T('files.zoom_tip');
      onClick(b, function (e) {
        e.stopPropagation();
        openViewer(imgs, imgs.indexOf(f), b);
      });
    } else if (isVideo(f)) {
      b = el('div', 'fvid');
      var v = document.createElement('video');
      v.controls = true;
      v.preload = 'metadata';
      v.setAttribute('playsinline', '');
      v.addEventListener('error', function () {
        mediaFailed(v, f, 'video');
      });
      v.src = blobUrl(f.id);
      b.appendChild(v);
      b.appendChild(el('span', 'fname', f.name || ''));
    } else {
      b.textContent = T('files.file', { name: f.name || T('files.unnamed') });
      b.title = T('files.download_tip');
      onClick(b, function (e) {
        e.stopPropagation();
        downloadFile(f);
      });
    }
    box.appendChild(b);
  });
  return box;
}
