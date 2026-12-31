// Files of a task: preparing, uploading, showing and downloading them.
// a file's name as it is shown and saved: no control characters, and no marks that turn the order of letters around,
// by which "gpj.exe" reads as a picture; at most 200 whole letters
function cleanFileName(name) {
  var clean = String(name == null ? '' : name).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069\u2028\u2029]/gu, '');
  return Array.from(clean).slice(0, 200).join('');
}
function fileType(file) {
  if (file.type && !/;/.test(file.type) && file.type !== 'application/octet-stream') {
    return file.type;
  }
  var name = (file.name || '').toLowerCase();
  if (/\.txt$/.test(name)) {
    return 'text/plain';
  }
  if (/\.pdf$/.test(name)) {
    return 'application/pdf';
  }
  if (/\.(jpe?g)$/.test(name)) {
    return 'image/jpeg';
  }
  if (/\.png$/.test(name)) {
    return 'image/png';
  }
  if (/\.heic$/.test(name)) {
    return 'image/heic';
  }
  if (/\.mp4$/.test(name)) {
    return 'video/mp4';
  }
  if (/\.mov$/.test(name)) {
    return 'video/quicktime';
  }
  return file.type || 'application/octet-stream';
}
// a photo from a phone can hold the place and the device: drawing it again leaves only the picture, the right way up
async function removePhotoDetails(file) {
  if (fileType(file) !== 'image/jpeg') {
    return file;
  }
  var bitmap = await createImageBitmap(file);
  var canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  return await new Promise(function (ok, reject) {
    canvas.toBlob(
      function (blob) {
        blob ? ok(blob) : reject(new Error('image'));
      },
      'image/jpeg',
      0.92,
    );
  });
}
// why a file did not go up, in words of the person; the code stays for a reason that has no words
function uploadWhy(error, file) {
  var code = (error && error.code) || '';
  if (code === 'unsupported_type') {
    return /^video\//.test(fileType(file)) ? T('files.not_accepted_video') : T('files.not_accepted');
  }
  if (code === 'too_large') {
    return T('files.why_big', { size: (file.size / 1e6).toFixed(1) });
  }
  if (/permission|signed_out|removed|forbidden/.test(code)) {
    return T('files.no_permission');
  }
  if (/unavailable|offline|network|timeout/.test(code)) {
    return T('files.why_offline');
  }
  if (/resting|rate|quota|exhausted|limit/.test(code)) {
    return T('files.why_limit');
  }
  return T('files.why_code', { why: code || (error && error.message) || T('common.error') });
}
// failed: given by a form that stays open for a file that did not go up, and filled with the file and the reason. A
// file that did go up is remembered on it, so another try does not send it twice
async function uploadAll(fileList, failed) {
  var out = [];
  function no(file, why, said) {
    if (failed) {
      failed.push({ f: file, why: why });
    } else {
      toast(said || why, 9000);
    }
  }
  for (var i = 0; i < fileList.length; i++) {
    var file = fileList[i];
    if (file.up) {
      out.push(file.up);
      continue;
    }
    if (/\.zip$/i.test(file.name)) {
      no(file, T('files.no_zip'));
      continue;
    }
    if (!assets) {
      no(file, T('files.no_permission'));
      continue;
    }
    try {
      var result = await assets.upload(await removePhotoDetails(file), { type: fileType(file) });
      out.push((file.up = { id: result.id, name: cleanFileName(file.name), type: result.contentType }));
    } catch (error) {
      var why = uploadWhy(error, file);
      no(file, why, T('files.upload_failed', { name: file.name }) + '. ' + why);
    }
  }
  return out;
}
// files: inside claude.ai a link that opens a new tab is blocked ("this link cannot be opened here"), so images open in
// an in-page viewer and other files download through the downloads capability
function isImage(file) {
  return /^image\//.test(file.type || '');
}
function isVideo(file) {
  return /^video\//.test(file.type || '');
}
var blobProbed = {};
var blobProbeN = 0;
var assetUrl = {};
function blobUrl(id) {
  return assetUrl[id] || '/_blob/' + encodeURIComponent(id).replace(/\./g, '');
}
function requestFileAccess(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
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
    function (error) {
      logStep(
        'storage access refused: ' +
          ((error && error.name) || '') +
          ' ' +
          ((error && error.message) || '').slice(0, 80),
      );
      toast(T('files.denied'));
    },
  );
}
function mediaFailed(node, file, kind) {
  var placeholder = el('span', 'fbroken', kind === 'video' ? T('files.video_failed') : T('files.image_failed'));
  placeholder.title = T('files.phone_hint');
  if (document.requestStorageAccess) {
    placeholder.appendChild(el('span', 'fbroken-act', T('files.tap')));
    placeholder.setAttribute('role', 'button');
    placeholder.tabIndex = 0;
    onClick(placeholder, requestFileAccess);
    placeholder.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        requestFileAccess(event);
      }
    });
  }
  if (node.parentNode) {
    node.parentNode.replaceChild(placeholder, node);
  }
  if (blobProbed[file.id]) {
    return;
  }
  blobProbed[file.id] = 1;
  if (++blobProbeN > 3) {
    return;
  }
  logStep('media failed ' + kind + ' ' + file.id.slice(0, 8) + ' (' + (file.type || '?') + ')');
  try {
    fetch(blobUrl(file.id), { method: 'GET', cache: 'no-store' }).then(
      function (result) {
        logStep(
          'blob probe ' +
            file.id.slice(0, 8) +
            ': http ' +
            result.status +
            ' ' +
            (result.headers.get('content-type') || ''),
        );
      },
      function (event) {
        logStep('blob probe ' + file.id.slice(0, 8) + ': network error ' + ((event && event.message) || ''));
      },
    );
  } catch (error) {
    logStep('blob probe throw');
  }
}
function fileTitle(file) {
  return String(file.name || '').replace(/\.(jpe?g|png|gif|webp|heic)$/i, '');
}
async function downloadFile(file) {
  if (!downloadsApi) {
    toast(T('files.no_download'));
    return;
  }
  try {
    var result = await fetch(blobUrl(file.id));
    if (!result.ok) {
      throw { code: 'http ' + result.status };
    }
    var blob = await result.blob();
    await downloadsApi.save({ filename: file.name || 'file-' + file.id, data: blob });
    toast(T('files.saved'));
  } catch (error) {
    toast(
      (error && error.code) === 'declined'
        ? T('files.download_cancelled')
        : T('files.download_failed', { why: (error && error.code) || T('common.error') }),
    );
  }
}
// the bytes are deleted only when no other task names them
function fileStillNamed(id, itemId) {
  return (
    allItems.some(function (other) {
      return (
        other.id !== itemId &&
        (other.files || []).some(function (file) {
          return file.id === id;
        })
      );
    }) || JSON.stringify(CONFIG).indexOf(id) >= 0
  );
}
// first off the task, then out of the storage: a task never names a file that is gone. A storage that refuses gets the
// file back on the task, so it can be tried again
async function deleteFile(item, file) {
  var name = file.name || T('files.unnamed');
  var yes = await confirmBox({
    title: T('files.delete_title'),
    text: T('files.delete_text', { name: name }),
    ok: T('files.delete'),
    danger: true,
  });
  if (!yes) {
    return;
  }
  var rest = (latestItem(item).files || []).filter(function (other) {
    return other.id !== file.id;
  });
  if (!(await updateDoc('items', item.id, { files: rest }, T('action.file_deleted')))) {
    return;
  }
  if (fileStillNamed(file.id, item.id)) {
    return;
  }
  try {
    await assets.delete(file.id);
  } catch (error) {
    logStep('file delete ' + ((error && error.code) || error));
    await updateDoc('items', item.id, { files: (latestItem(item).files || []).concat(file) }, T('action.files_added'));
    toast(T('files.delete_failed', { name: name }), 9000);
  }
}
// a delete button beside a file, for who may change the task
function withDelete(node, file, item) {
  if (!item || !canWrite || !assets || !assets['delete']) {
    return node;
  }
  var box = el('span', 'fwrap');
  var button = el('button', 'fdel', '\u00d7');
  button.title = T('files.delete_named', { name: file.name || T('files.unnamed') });
  button.setAttribute('aria-label', button.title);
  onClick(button, function (event) {
    event.stopPropagation();
    deleteFile(item, file);
  });
  box.append(node, button);
  return box;
}
function renderFiles(files, item) {
  var box = el('div', 'files');
  var list = files || [];
  var imgs = list.filter(isImage);
  list.forEach(function (file) {
    var button = el('button', isImage(file) ? 'fimg' : 'ffile');
    if (isImage(file)) {
      var image = document.createElement('img');
      image.addEventListener('error', function () {
        mediaFailed(image, file, 'image');
      });
      image.src = blobUrl(file.id);
      image.alt = '';
      image.loading = 'lazy';
      button.appendChild(image);
      var title = fileTitle(file);
      if (title) {
        button.appendChild(el('span', 'fname', title));
      }
      button.dataset.fid = file.id;
      button.setAttribute('aria-label', T('files.zoom', { title: title ? ': ' + title : '' }));
      button.title = T('files.zoom_tip');
      onClick(button, function (event) {
        event.stopPropagation();
        openViewer(imgs, imgs.indexOf(file), button);
      });
    } else if (isVideo(file)) {
      button = el('div', 'fvid');
      var video = document.createElement('video');
      video.controls = true;
      video.preload = 'metadata';
      video.setAttribute('playsinline', '');
      video.addEventListener('error', function () {
        mediaFailed(video, file, 'video');
      });
      video.src = blobUrl(file.id);
      button.appendChild(video);
      button.appendChild(el('span', 'fname', file.name || ''));
    } else {
      button.textContent = T('files.file', { name: file.name || T('files.unnamed') });
      button.title = T('files.download_tip');
      onClick(button, function (event) {
        event.stopPropagation();
        downloadFile(file);
      });
    }
    box.appendChild(withDelete(button, file, item));
  });
  return box;
}
