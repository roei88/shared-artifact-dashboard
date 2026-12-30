// live copy outside the artifact (Google Doc)
function signature() {
  var newest = '';
  items.concat(releases).forEach(function (record) {
    if (String(record.updatedAt || '') > newest) {
      newest = String(record.updatedAt || '');
    }
  });
  return newest + '|' + items.length + '|' + logs.length;
}
function docEnd(answer) {
  if (typeof answer === 'string') {
    try {
      answer = JSON.parse(answer);
    } catch (error) {
      return 0;
    }
  }
  var content = answer && (answer.content || answer);
  var tabs = content && content.tabs;
  var body = (tabs && tabs[0] && tabs[0].documentTab && tabs[0].documentTab.body) || (content && content.body);
  var arr = body && body.content;
  return arr && arr.length ? arr[arr.length - 1].endIndex : 0;
}
function scheduleMirror() {
  if (!mcpApi || !MIRROR_DOC || currentProjectId !== MAIN_PROJECT.id) {
    return;
  }
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(mirrorNow, 6000);
}
async function mirrorNow() {
  // only the main project, and only from confirmed data: otherwise look again later
  if (!mcpApi) {
    return;
  }
  if (mirrorBusy || currentProjectId !== MAIN_PROJECT.id || !isAllConfirmed()) {
    clearTimeout(mirrorTimer);
    mirrorTimer = setTimeout(mirrorNow, 6000);
    return;
  }
  var sig = signature();
  if (readSetting('mirror_sig') === sig) {
    return;
  }
  mirrorBusy = true;
  try {
    var text = exportMd();
    var reply = await mcpApi.callTool('Google Docs', 'read_doc', { documentId: MIRROR_DOC });
    var end = docEnd(reply && 'payload' in reply ? reply.payload : reply);
    var reqs = [];
    if (end > 2) {
      reqs.push({ deleteContentRange: { range: { startIndex: 1, endIndex: end - 1 } } });
    }
    reqs.push({ insertText: { location: { index: 1 }, text: text } });
    reqs.push({
      updateParagraphStyle: {
        range: { startIndex: 1, endIndex: 1 + text.length },
        paragraphStyle: { direction: RTL ? 'RIGHT_TO_LEFT' : 'LEFT_TO_RIGHT', alignment: 'START' },
        fields: 'direction,alignment',
      },
    });
    await mcpApi.callTool('Google Docs', 'update_doc', { documentId: MIRROR_DOC, requests: reqs });
    saveSetting('mirror_sig', sig);
    logStep('mirror ok (' + text.length + ' chars)');
    showSyncState(T('sync.mirrored', { state: liveDocs.items ? T('sync.connected') : T('sync.copy') }));
  } catch (error) {
    logStep(
      'mirror ' +
        ((error && error.code) || 'error') +
        (error && error.message ? ': ' + String(error.message).slice(0, 80) : ''),
    );
  }
  mirrorBusy = false;
}
function startMirror() {
  window.claude.use('mcp').then(function (connectors) {
    mcpApi = connectors;
    logStep('use mcp: ' + (connectors ? 'ok' : 'null'));
    scheduleMirror();
  });
}
