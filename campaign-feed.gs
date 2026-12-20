// Paste this entire file into the Apps Script project attached to the Campaigns spreadsheet.
// Run setupCampaignFeed once from the editor, then deploy as a web app.
function setupCampaignFeed() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!sheet || !sheet.getSheetByName('Campaigns')) {
    throw new Error('Open Apps Script from the Fiondell Campaigns spreadsheet.');
  }
  PropertiesService.getScriptProperties().setProperty('CAMPAIGN_SHEET_ID', sheet.getId());
}

function normalized_(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function driveImageId_(value) {
  const text = String(value || '').trim();
  const match = text.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:[/?#]|$)/i) ||
    text.match(/^https:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([A-Za-z0-9_-]+)(?:[&#]|$)/i);
  return match ? match[1] : '';
}

function publicCampaigns_() {
  const id = PropertiesService.getScriptProperties().getProperty('CAMPAIGN_SHEET_ID');
  if (!id) throw new Error('Run setupCampaignFeed first.');
  const tab = SpreadsheetApp.openById(id).getSheetByName('Campaigns');
  if (!tab) throw new Error('Campaigns tab not found.');
  const data = tab.getDataRange().getDisplayValues();
  const headers = data[0].map(normalized_);
  const required = ['campaign name', 'status', 'visibility', 'sessions played', 'players',
    'genre', 'gameplay focus', 'setting', 'premise', 'description',
    'start date', 'last session', 'campaign image url'];
  const index = {};
  required.forEach(function (name) {
    if (headers.indexOf(name) < 0 || headers.indexOf(name) !== headers.lastIndexOf(name)) {
      throw new Error('Missing or ambiguous header.');
    }
    index[name] = headers.indexOf(name);
  });
  const result = [];
  data.slice(1).forEach(function (row) {
    const get = function (key) { return String(row[index[key]] || '').trim(); };
    const visibility = normalized_(get('visibility'));
    // Deny by default: blank, Hidden, and unknown values are never published.
    if (visibility !== 'visible' && visibility !== 'public') return;
    const name = get('campaign name');
    const statusKey = normalized_(get('status'));
    const statuses = {'ongoing':'Ongoing', 'on pause':'On pause', 'paused':'On pause', 'completed':'Completed'};
    const status = Object.prototype.hasOwnProperty.call(statuses,statusKey) ? statuses[statusKey] : '';
    if (!name || !status) return;
    const imageURL = get('campaign image url');
    const imageId = driveImageId_(imageURL);
    // Drive links are served by a separate allowlisted operation, not shared publicly.
    const externalImage = !imageId && /^https:\/\/[^/@\s]+(?:\/|$)/i.test(imageURL) &&
      !/^https:\/\/(?:drive|docs)\.google\.com(?:\/|$)/i.test(imageURL) ? imageURL : '';
    result.push({
      name: name, status: status, players: get('players'), sessions: get('sessions played'),
      genre: get('genre'), focus: get('gameplay focus'), setting: get('setting'),
      premise: get('premise'), description: get('description'), startDate: get('start date'),
      lastSession: get('last session'), imageId: imageId, imageURL: externalImage
    });
  });
  return result;
}

function cover_(id, rows) {
  // Always recheck visibility against the CURRENT sheet before touching Drive.
  if (!/^[A-Za-z0-9_-]{10,150}$/.test(id) || !rows.some(function (row) { return row.imageId === id; })) {
    return {ok:false, error:'Cover unavailable.'};
  }
  try {
    const file = DriveApp.getFileById(id);
    const type = file.getMimeType();
    if (['image/png','image/jpeg','image/webp','image/gif'].indexOf(type) < 0 ||
        file.getSize() > 8 * 1024 * 1024) return {ok:false, error:'Cover unavailable.'};
    return {ok:true, image:'data:' + type + ';base64,' + Utilities.base64Encode(file.getBlob().getBytes())};
  } catch (error) {
    return {ok:false, error:'Cover unavailable.'};
  }
}

function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const callback = params.callback || '';
  // Only the site's simple generated identifier is accepted, not arbitrary JavaScript.
  const callbackValid = /^fdCampaign_[0-9]+_[0-9]+$/.test(callback);
  let result;
  try {
    if (callback && !callbackValid) {
      result = {ok:false, error:'Invalid callback.'};
    } else {
      const rows = publicCampaigns_();
      result = params.mode === 'cover'
        ? cover_(String(params.id || ''), rows)
        : {ok:true, campaigns:rows};
    }
  } catch (error) {
    result = {ok:false, error:'Campaign feed unavailable.'};
  }
  const json = JSON.stringify(result).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  return ContentService.createTextOutput(callbackValid ? callback + '(' + json + ');' : json)
    .setMimeType(callbackValid ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}

