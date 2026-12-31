// The sender of a board's sign-in codes: a Google Apps Script web app in your own Gmail account.
// Deploy > New deployment > Web app; execute as: Me; who has access: Anyone. The secret keeps others out.
function doPost(e) {
  var asked = JSON.parse(e.postData.contents);
  if (asked.secret !== '{SECRET}') {
    return ContentService.createTextOutput('no');
  }
  MailApp.sendEmail(asked.to, asked.subject, asked.text);
  return ContentService.createTextOutput('ok');
}
