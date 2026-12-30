/* The variables the files of the page share. This file is code only: the data lives in the shared database and reaches every
   open page live; the page never republishes itself. */
var projects = []; // the projects, as the database holds them
var allItems = []; // the tasks of every project
var allReleases = []; // the versions of every project
var allLogs = []; // the log entries of every project
var noDb = false; // the page has no database: nothing can be saved
var db = null; // the database of the artifact, once it has answered
var assets = null; // its store of attached files
var perms = null; // what the database says this viewer may do
var myId = null; // the id of this viewer
var canWrite = false; // this viewer may change the board
var cacheShown = false; // the saved copy was drawn before the database answered
var loadNote = false; // the status line says that the board is still loading
var liveDocs = { items: null, releases: null, log: null }; // what the database last answered, per collection; null before an answer
var isConfirmed = {}; // per collection: that answer came from the database itself
var livePending = {}; // per collection: that answer holds a change of this page still on its way
var staleShown = false; // the screen says that it shows the saved copy
var downloadsApi = null; // the save-a-file capability, when the host has one
var USER_IDS = CONFIG.userIds; // user id -> the name of an owner, from the config
var items = []; // the tasks of the current project
var releases = []; // its versions
var logs = []; // its log entries
var selectedRelease = ''; // the version that is shown
var selAuto = ''; // the version the page chose itself; another one is a choice of the viewer
var view = 'board'; // 'board' or 'list'
var filter = 'open'; // the chosen status filter
var special = ''; // a count that was clicked, 'blocker' or 'late'; '' for none
var typeFilter = ''; // the chosen type; '' for all
var extraFilters = { own: '', sev: '', pkg: '', src: '' }; // the further filters; '' for all
var sortBy = 'manual'; // the order of the list
var query = ''; // what is typed in the search field
var lastNew = null; // the id of the task that was just made, for a few seconds
var sb0 = readSetting('sort'); // the order that this viewer saved
if (/^(manual|key|urgency|sev|due|updated)$/.test(sb0 || '')) {
  sortBy = sb0;
}
var MIRROR_DOC = CONFIG.mirrorDoc; // the Google Doc that holds a live copy, from the config
var mcpApi = null; // the viewer's connectors, when the host has them
var mirrorTimer = null; // the wait before the copy is written
var mirrorBusy = false; // the copy is being written
var diagState = { start: new Date().toISOString(), steps: [] }; // what the page did, for the diagnostics
var openDetails = {}; // task id -> its details are open
var sticky = {}; // task id -> the view in which it stays although a filter would hide it
var pendingRender = false; // the page is to be drawn again when the typing ends
var logWho = ''; // whose entries the log shows; '' for everyone
var pendingPanel = { inbox: false, relpanel: false }; // panels that are to be drawn again when the typing ends
var inboxSeg = readSetting('inbox_seg') === 'done' ? 'done' : 'wait'; // the part of the requests tab: 'wait' or 'done'
var snapshotCounts = {}; // per collection: how many answers came, and of which kind
