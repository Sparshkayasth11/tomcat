const SPREADSHEET_ID = '';

const SHEET_NAMES = {
  USERS: 'Users',
  STUDENTS_DB: 'Students_DB',
  STUDENT_PROFILE: 'Student_Profile',
  STUDENT_PERFORMANCE: 'Student_Performance',
  ASSIGN_SUBJECTS: 'Assign_Subjects',
  ASSIGN_SUB: 'Assign_Sub',
  SUBJECTS: 'Subjects',
  SUBJECT_DATA: 'Subject_Data',
  MATERIALS: 'Materials',
  SCHEME_SYLLABUS: 'Scheme_Syllabus',
  DAILY_PROGRESS: 'Daily_Progress',
  DPR: 'DPR',
  MENTORS: 'Mentors',
  HOD: 'HOD',
  REGISTRATIONS: 'Registrations',
  ANNOUNCEMENTS: 'Announcements',
  TASKS: 'Tasks',
  PROFILE_REQUESTS: 'Profile_Requests',
  PROFILE_FILES: 'Student_Files',
  TIMETABLE: 'Timetable',
  EVENTS: 'Events',
  PROJECTS: 'Projects',
  ACADEMIC_CALENDAR: 'Academic_Calendar',
  TP: 'TP',
  CO_PO_PSO: 'CO_PO_PSO',
  COURSES_ASSIGNED: 'Courses_Assigned',
  COURSE_PROGRESS: 'Course_Progress',
  COURSE_COMPLETIONS: 'Course_Completions',
  COURSE_CONTENT: 'Course_Content',
  COURSES: 'Courses',
  EXAM_FORM_CONFIG: 'EXAM_FORM_CONFIG',
  EXAM_FORM_STATUS: 'EXAM_FORM_STATUS'
};

const MENTOR_HEADERS_ = ['Sem', 'Name', 'Role', 'Email', 'Phone', 'Cabin', 'Photo_URL'];
const EXAM_FORM_HEADERS_ = ['Timestamp', 'Semester', 'EnrollmentNo', 'StudentName', 'SubjectCode',
  'SubjectName', 'FacultyName', 'FacultyEmail', 'AssignmentDone', 'QuizDone', 'PracticalDone', 'FacultyForwarded',
  'FacultyBy', 'MentorLocked', 'MentorBy', 'HodForwarded', 'HodBy', 'CurrentStage'];
const EXAM_FORM_CONFIG_HEADERS_ = ['Timestamp', 'Semester', 'Enabled', 'UpdatedBy'];

const RICH_LINK_SHEETS_ = [
  'Subject_Data',
  'Materials',
  'Scheme_Syllabus',
  'Announcements',
  'Timetable',
  'Events',
  'Projects',
  'Academic_Calendar',
  'TP'
];

const CACHE_PREFIX = 'JNCT_AUTH_';
const SHEET_CACHE_PREFIX = 'JNCT_SH_V9_';
const SHEET_CACHE_TTL = 180;
const MEMORY_SHEET_CACHE_ = {};
let memoDb_ = null;
const SHEET_ALIASES_ = {
  Assign_Subjects: ['Assign Subjects'],
  Courses_Assigned: ['Courses Assigned', 'Course_Assigned', 'Course Assigned', 'Assigned_Courses'],
  Courses: ['Course_Catalog', 'Online_Courses', 'Online Courses'],
  Assign_Sub: ['Assign Sub', 'Assign Subject', 'Assign_Subject', 'Subject_Assignment', 'Subject Assignment'],
  Subjects: ['Subject', 'Subject_List', 'Subject List'],
  Subject_Data: ['Subject Data'],
  Student_Profile: ['Student Profile'],
  Student_Performance: ['Student Performance'],
  Mentors: ['Mentor_Assignments', 'Mentor_Assignment', 'Mentor'],
  HOD: ['Head_of_Department', 'Head of Department'],
  Profile_Requests: ['Profile Requests', 'Student_Profile_Requests'],
  Student_Files: ['Student Files', 'Profile_Files'],
  Announcements: ['Announcement', 'Notices', 'Notice'],
  Tasks: ['Task', 'Faculty_Tasks', 'Faculty Tasks'],
  Daily_Progress: ['Daily Progress'],
  DPR: ['Faculty_DPR', 'Faculty DPR']
};

const PUBLIC_READ_ACTIONS = [
  'getPublicStudyResources',
  'getSchemeSyllabus',
  'getPublicMaterials',
  'getStudyMaterials',
  'getStudyMaterialsData',
  'registerStudyVisitor',
  'saveRegistration',
  'getPortalResources',
  'getMaterials',
  'getSubjectMaterials',
  'getPortalSection',
  'getTimetable',
  'getEvents',
  'getProjects',
  'getAcademicCalendar',
  'getTP',
  'getCoPoPso',
  'bootstrap',
];

const COURSE_ACTIONS = [
  'getCourses',
  'getCourseWeek',
  'submitQuiz',
  'saveCourseCompletion'
];

function doGet(e) {
  return handleRequest_(e, 'GET');
}

function doPost(e) {
  return handleRequest_(e, 'POST');
}

function handleRequest_(e, method) {
  let action = '';
  try {
    const params = (e && e.parameter) || {};
    let body = {};

    if (method === 'POST' && e && e.postData && e.postData.contents) {
      const raw = String(e.postData.contents).trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            body = parsed;
          }
        } catch (err) {
          body = {};
        }
      }
    }

    let nested = {};
    if (body.payload && typeof body.payload === 'object') {
      nested = body.payload;
    } else if (typeof body.payload === 'string' && body.payload.trim()) {
      try {
        nested = JSON.parse(body.payload);
      } catch (err) {
        nested = {};
      }
    } else if (params.payload && typeof params.payload === 'string' && params.payload.trim()) {
      try {
        nested = JSON.parse(params.payload);
      } catch (err) {
        nested = {};
      }
    }

    const data = Object.assign({}, params, body, nested);
    action = String(data.action || params.action || '').trim();

    if (!action || action === 'status' || action === 'ping') {
      return sendJson_({
        success: true,
        status: 'success',
        message: 'JNCT LMS API Online',
        build: 'full-merged-v7-exact-lms-sheets'
      });
    }

    if (PUBLIC_READ_ACTIONS.indexOf(action) !== -1) {
      const publicOutput = dispatchAction_(action, data, null);
      return sendJson_(Object.assign({ action: action }, publicOutput));
    }

    const token = String(data.token || params.token || body.token || nested.token || '').trim();
    const session = readSession_(token);

    if (COURSE_ACTIONS.indexOf(action) !== -1) {
      const courseOutput = handleCourseAction_(action, e, session);
      return sendJson_(Object.assign({ action: action }, courseOutput));
    }

    const output = dispatchAction_(action, data, session);
    return sendJson_(Object.assign({ action: action }, output));
  } catch (err) {
    const msg = errorMessage_(err);
    return sendJson_({
      success: false,
      ok: false,
      status: 'error',
      action: action,
      message: msg,
      error: msg,
      details: errorDetails_(err),
      stack: err && err.stack ? String(err.stack) : ''
    });
  }
}

function errorMessage_(err) {
  if (err && err.message) return String(err.message);
  return String(err);
}

function errorDetails_(err) {
  if (!err) return '';
  if (err.details) return String(err.details);
  return err.name ? String(err.name) : '';
}

function sendJson_(obj) {
  const payload = obj && typeof obj === 'object' ? obj : { success: false, message: 'Empty response' };
  if (typeof payload.success !== 'boolean') {
    payload.success = String(payload.status || '').toLowerCase() === 'success';
  }
  payload.ok = payload.success;
  if (!payload.success && !payload.error) payload.error = payload.message || 'The request failed.';
  if (!payload.status) {
    payload.status = payload.success ? 'success' : 'error';
  }
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function openDb_() {
  if (!memoDb_) {
    let propertySpreadsheetId = '';
    try {
      propertySpreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || '';
    } catch (err) {
      propertySpreadsheetId = '';
    }
    const configuredId = String(SPREADSHEET_ID || propertySpreadsheetId).trim();
    if (configuredId) {
      try {
        memoDb_ = SpreadsheetApp.openById(configuredId);
      } catch (err) {
        throw new Error('Could not open configured spreadsheet ' + configuredId + ': ' + errorMessage_(err));
      }
    } else {
      try {
        memoDb_ = SpreadsheetApp.getActiveSpreadsheet();
      } catch (err) {
        throw new Error('No spreadsheet is configured. Set the SPREADSHEET_ID script property or bind this script to a spreadsheet: ' +
          errorMessage_(err));
      }
      if (!memoDb_) {
        throw new Error('No active spreadsheet is available. Set the SPREADSHEET_ID script property in Apps Script project settings.');
      }
    }
  }
  return memoDb_;
}

function norm_(val) {
  return String(val === undefined || val === null ? '' : val).trim().toLowerCase();
}

function headerKey_(value) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normIdentity_(value) {
  return headerKey_(value);
}

function normSemester_(value) {
  const text = norm_(value);
  if (!text || /^(all|all semesters|all semester)$/.test(text)) return 'all';
  const match = text.match(/\d+/);
  return match ? String(Number(match[0])) : text;
}

function sheetNameKey_(value) {
  return headerKey_(value).replace(/s$/, '');
}

function findExistingSheet_(sheetName) {
  const ss = openDb_();
  const candidates = [sheetName].concat(SHEET_ALIASES_[sheetName] || []);
  const accepted = {};
  candidates.forEach(name => { accepted[sheetNameKey_(name)] = true; });
  const matches = ss.getSheets().filter(sh => accepted[sheetNameKey_(sh.getName())]);
  if (!matches.length) return null;
  const canonical = matches.find(sh => sh.getName() === sheetName);
  if (canonical && canonical.getLastRow() > 1) return canonical;
  const populated = matches.find(sh => sh.getLastRow() > 1);
  if (populated) return populated;
  return canonical || matches[0];
}

function chooseWriteSheet_(primaryName, fallbackName) {
  const primary = findExistingSheet_(primaryName);
  if (primary) return primary.getName();
  const fallback = fallbackName ? findExistingSheet_(fallbackName) : null;
  return fallback ? fallback.getName() : primaryName;
}

function invalidateSheetCache_(sheetName) {
  if (sheetName) {
    delete MEMORY_SHEET_CACHE_[sheetName];
    try {
      CacheService.getScriptCache().remove(SHEET_CACHE_PREFIX + sheetName);
    } catch (err) {}
  } else {
    Object.keys(MEMORY_SHEET_CACHE_).forEach(k => delete MEMORY_SHEET_CACHE_[k]);
    try {
      const cache = CacheService.getScriptCache();
      const keys = Object.keys(SHEET_NAMES).map(k => SHEET_CACHE_PREFIX + SHEET_NAMES[k]);
      cache.removeAll(keys);
    } catch (err) {}
  }
}

function getSheetSafe_(name, headers) {
  const ss = openDb_();
  let sh = findExistingSheet_(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (headers && headers.length) {
      sh.appendRow(headers);
    }
    invalidateSheetCache_(name);
  } else if (headers && headers.length && sh.getLastRow() === 0) {
    sh.appendRow(headers);
    invalidateSheetCache_(name);
  } else if (headers && headers.length && sh.getLastRow() >= 1) {
    const lastCol = Math.max(1, sh.getLastColumn());
    const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
    const existingLower = existing.map(headerKey_);
    let added = false;
    headers.forEach(h => {
      if (existingLower.indexOf(headerKey_(h)) === -1) {
        sh.getRange(1, existing.length + 1).setValue(h);
        existing.push(h);
        existingLower.push(headerKey_(h));
        added = true;
      }
    });
    if (added) invalidateSheetCache_(name);
  }
  return sh;
}

function mentorSourceValue_(row, headers, keys) {
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
    const wanted = headerKey_(keys[keyIndex]);
    for (let columnIndex = 0; columnIndex < headers.length; columnIndex++) {
      if (headerKey_(headers[columnIndex]) !== wanted) continue;
      const value = row[columnIndex];
      if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
  }
  return '';
}

function ensureMentorSheet_() {
  const sheet = findExistingSheet_(SHEET_NAMES.MENTORS) ||
    openDb_().insertSheet(SHEET_NAMES.MENTORS);
  const lastRow = sheet.getLastRow();
  const lastColumn = Math.max(1, sheet.getLastColumn());
  const grid = lastRow > 0 ? sheet.getRange(1, 1, lastRow, lastColumn).getValues() : [];
  const sourceHeaders = grid.length
    ? grid[0].map((value, index) => String(value || '').trim() || MENTOR_HEADERS_[index] || '')
    : [];
  const values = [MENTOR_HEADERS_];

  for (let rowIndex = 1; rowIndex < lastRow; rowIndex++) {
    const sourceRow = grid[rowIndex];
    const sem = String(mentorSourceValue_(sourceRow, sourceHeaders, ['sem', 'semester']) || '')
      .replace(/[^0-9]/g, '');
    values.push([
      sem,
      mentorSourceValue_(sourceRow, sourceHeaders, ['mentorName', 'mentor_name', 'name', 'facultyName', 'faculty_name']),
      mentorSourceValue_(sourceRow, sourceHeaders, ['role']),
      mentorSourceValue_(sourceRow, sourceHeaders, ['email', 'facultyEmail']),
      mentorSourceValue_(sourceRow, sourceHeaders, ['phone', 'mobile']),
      mentorSourceValue_(sourceRow, sourceHeaders, ['cabin', 'office']),
      mentorSourceValue_(sourceRow, sourceHeaders, ['photoUrl', 'photo'])
    ]);
  }

  sheet.getRange(1, 1, values.length, MENTOR_HEADERS_.length).setValues(values);
  if (lastRow > 0 && lastColumn > MENTOR_HEADERS_.length) {
    sheet.getRange(1, MENTOR_HEADERS_.length + 1, lastRow, lastColumn - MENTOR_HEADERS_.length).clearContent();
  }
  invalidateSheetCache_(SHEET_NAMES.MENTORS);
  return sheet;
}

function extractUrl_(rawVal) {
  if (!rawVal) return '';
  if (typeof rawVal === 'object' && typeof rawVal.getUrl === 'function') {
    return String(rawVal.getUrl() || '').trim();
  }
  const str = String(rawVal).trim();
  const match = str.match(/https?:\/\/[^\s"'<>)]+/i);
  return match ? match[0] : str;
}

function materialLink_(row, rawValue) {
  const candidate = extractUrl_(rawValue);
  if (/^https?:\/\//i.test(candidate)) return candidate;
  const fileId = val_(row, ['driveFileId', 'fileId', 'googleDriveId', 'driveId']);
  return fileId ? 'https://drive.google.com/open?id=' + encodeURIComponent(fileId) : '';
}

function extractHyperlinkFormulaUrl_(formula, grid) {
  const match = String(formula || '').match(/HYPERLINK\s*\(\s*("(?:[^"]|"")*"|[^,;]+)/i);
  if (!match) return '';
  let target = String(match[1] || '').trim();
  if (target.charAt(0) === '"') {
    target = target.slice(1, -1).replace(/""/g, '"');
  } else {
    const ref = target.match(/(?:^|!)\$?([A-Z]+)\$?(\d+)$/i);
    if (ref) {
      let column = 0;
      ref[1].toUpperCase().split('').forEach(letter => {
        column = column * 26 + letter.charCodeAt(0) - 64;
      });
      const rowIndex = Number(ref[2]) - 1;
      target = grid && grid[rowIndex] ? String(grid[rowIndex][column - 1] || '') : '';
    }
  }
  const url = extractUrl_(target);
  return /^https?:\/\//i.test(url) ? url : '';
}

function parseBool_(val) {
  if (typeof val === 'boolean') return val;
  const s = String(val === undefined || val === null ? '' : val).trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === '1' || s === 'new';
}

function readRows_(sheetName, headers) {
  if (Object.prototype.hasOwnProperty.call(MEMORY_SHEET_CACHE_, sheetName)) {
    return MEMORY_SHEET_CACHE_[sheetName].map(r => Object.assign({}, r));
  }

  try {
    const cached = CacheService.getScriptCache().get(SHEET_CACHE_PREFIX + sheetName);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        MEMORY_SHEET_CACHE_[sheetName] = parsed;
        return parsed.map(r => Object.assign({}, r));
      }
    }
  } catch (err) {}

  const existingSh = findExistingSheet_(sheetName);
  if (!existingSh && (!headers || !headers.length)) {
    MEMORY_SHEET_CACHE_[sheetName] = [];
    return [];
  }

  const sh = existingSh || getSheetSafe_(sheetName, headers);
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    MEMORY_SHEET_CACHE_[sheetName] = [];
    return [];
  }

  const grid = sh.getRange(1, 1, lastRow, lastCol).getValues();
  let richGrid = null;
  let formulaGrid = null;
  if (RICH_LINK_SHEETS_.indexOf(sheetName) !== -1) {
    try {
      const range = sh.getRange(1, 1, lastRow, lastCol);
      richGrid = range.getRichTextValues();
      formulaGrid = range.getFormulas();
    } catch (err) {
      richGrid = null;
      formulaGrid = null;
    }
  }

  const cols = grid[0].map((h, idx) => {
    const clean = String(h || '').trim();
    if (clean) return clean;
    return (headers && headers[idx]) ? String(headers[idx]).trim() : ('col_' + idx);
  });

  const list = [];
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    const hasValue = row.some(cell => cell !== '' && cell !== null && String(cell).trim() !== '');
    if (!hasValue) continue;

    const item = { _rowIndex: r + 1 };
    for (let c = 0; c < cols.length; c++) {
      const key = cols[c] || ('col_' + c);
      let cellVal = row[c] !== undefined && row[c] !== null ? row[c] : '';

      if (richGrid && richGrid[r] && richGrid[r][c]) {
        const rich = richGrid[r][c];
        const directUrl = typeof rich.getLinkUrl === 'function' ? rich.getLinkUrl() : '';
        if (directUrl) {
          cellVal = directUrl;
        } else if (typeof rich.getRuns === 'function') {
          const runs = rich.getRuns() || [];
          for (let i = 0; i < runs.length; i++) {
            const runUrl = typeof runs[i].getLinkUrl === 'function' ? runs[i].getLinkUrl() : '';
            if (runUrl) {
              cellVal = runUrl;
              break;
            }
          }
        }
      }
      if ((!cellVal || !/^https?:\/\//i.test(String(cellVal))) &&
          formulaGrid && formulaGrid[r] && formulaGrid[r][c]) {
        const formulaUrl = extractHyperlinkFormulaUrl_(formulaGrid[r][c], grid);
        if (formulaUrl) cellVal = formulaUrl;
      }

      item[key] = cellVal;
    }
    list.push(item);
  }

  MEMORY_SHEET_CACHE_[sheetName] = list;
  try {
    const serialized = JSON.stringify(list);
    if (serialized.length < 95000) {
      CacheService.getScriptCache().put(SHEET_CACHE_PREFIX + sheetName, serialized, SHEET_CACHE_TTL);
    }
  } catch (err) {}

  return list.map(r => Object.assign({}, r));
}

function upsertRow_(sheetName, headers, rowObj, matchFn) {
  const sh = getSheetSafe_(sheetName, headers);
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(sh.getLastColumn(), headers.length);
  const cols = lastRow >= 1
    ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map((h, idx) => String(h || headers[idx] || ('col_' + idx)).trim())
    : headers.slice();

  let matchedRowIndex = -1;
  if (lastRow >= 2 && typeof matchFn === 'function') {
    const existingRows = readRows_(sheetName, headers);
    for (let i = 0; i < existingRows.length; i++) {
      if (matchFn(existingRows[i])) {
        matchedRowIndex = existingRows[i]._rowIndex;
        break;
      }
    }
  }

  const values = cols.map(colName => {
    const keyLower = headerKey_(colName);
    for (const k in rowObj) {
      if (Object.prototype.hasOwnProperty.call(rowObj, k) && headerKey_(k) === keyLower) {
        return rowObj[k] !== undefined && rowObj[k] !== null ? rowObj[k] : '';
      }
    }
    return '';
  });

  if (matchedRowIndex > 1) {
    sh.getRange(matchedRowIndex, 1, 1, values.length).setValues([values]);
    invalidateSheetCache_(sheetName);
    return { updated: true, rowIndex: matchedRowIndex };
  }

  sh.appendRow(values);
  invalidateSheetCache_(sheetName);
  return { updated: false, rowIndex: sh.getLastRow() };
}

function val_(obj, keys) {
  if (!obj || typeof obj !== 'object') return '';
  const map = {};
  Object.keys(obj).forEach(k => {
    map[headerKey_(k)] = obj[k];
  });
  for (let i = 0; i < keys.length; i++) {
    const k = headerKey_(keys[i]);
    if (Object.prototype.hasOwnProperty.call(map, k)) {
      const v = map[k];
      if (v !== '' && v !== null && v !== undefined) {
        return String(v).trim();
      }
    }
  }
  return '';
}

function getUsersAll_() {
  const candidates = [SHEET_NAMES.USERS, SHEET_NAMES.STUDENT_PROFILE, SHEET_NAMES.STUDENTS_DB];
  const all = [];
  const seenSheets = {};
  candidates.forEach(name => {
    const sheet = findExistingSheet_(name);
    if (!sheet || seenSheets[sheet.getName()]) return;
    seenSheets[sheet.getName()] = true;
    const rows = readRows_(sheet.getName());
    rows.forEach(r => all.push(r));
  });
  return all;
}

function findStudentDetails_(enrollmentOrId, nameHint) {
  const targetId = norm_(enrollmentOrId);
  const targetName = norm_(nameHint);
  const sheets = [SHEET_NAMES.STUDENT_PROFILE, SHEET_NAMES.STUDENTS_DB, SHEET_NAMES.USERS];

  for (let s = 0; s < sheets.length; s++) {
    if (!findExistingSheet_(sheets[s])) continue;
    const rows = readRows_(sheets[s]);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const ids = [
        val_(r, ['enrollment', 'enrollmentno', 'enrollmentnumber', 'enroll', 'rollno', 'rollnumber', 'studentid', 'studentnumber']),
        val_(r, ['loginid', 'login_id', 'id', 'username', 'user'])
      ].map(norm_).filter(Boolean);

      const rName = norm_(val_(r, ['name', 'fullname', 'full_name', 'studentname']));
      if ((targetId && ids.indexOf(targetId) !== -1) || (!targetId && targetName && rName === targetName)) {
        const out = Object.assign({}, r);
        Object.keys(out).forEach(key => {
          if (key === '_rowIndex' || /password|token|secret/i.test(key)) delete out[key];
        });
        if (!out.name && !out.Name) {
          out.name = val_(r, ['name', 'fullname', 'studentname']);
        }
        if (!out.enrollment && !out.Enrollment) {
          out.enrollment = val_(r, ['enrollment', 'enrollmentno', 'enrollmentnumber', 'studentid', 'studentnumber', 'loginid', 'id']) || enrollmentOrId;
        }
        if (!out.semester && !out.Sem && !out.sem) {
          out.semester = val_(r, ['semester', 'sem']) || '5';
        }
        return out;
      }
    }
  }

  return {
    enrollment: enrollmentOrId || '',
    name: nameHint || '',
    semester: '5'
  };
}

function getProfileData_(session, p) {
  const id = val_(p, ['loginid', 'login_id', 'enrollment', 'enrollmentno', 'id', 'userid', 'user_id']) ||
    (session ? (session.loginId || session.enrollment || session.id) : '');
  const roleHint = (val_(p, ['role', 'userrole']) || (session ? session.role : '')).toUpperCase();

  if (roleHint === 'STUDENT') {
    const stu = findStudentDetails_(id, val_(p, ['name']) || (session ? session.name : ''));
    return Object.assign({ role: 'STUDENT' }, stu);
  }

  const users = getUsersAll_();
  const target = norm_(id);
  const match = users.find(u => {
    const ids = [
      val_(u, ['loginid', 'login_id', 'id', 'username', 'user']),
      val_(u, ['enrollment', 'enrollmentno', 'enrollment_no']),
      val_(u, ['email', 'mail'])
    ].map(norm_).filter(Boolean);
    return target && ids.indexOf(target) !== -1;
  });

  if (match) {
    const out = Object.assign({}, match);
    delete out._rowIndex;
    delete out.password;
    delete out.Password;
    out.loginId = val_(out, ['loginid', 'id', 'username']) || id;
    out.name = val_(out, ['name', 'fullname']) || (session && session.name) || '';
    out.role = val_(out, ['role', 'userrole']) || roleHint;
    out.email = val_(out, ['email', 'mail']) || (session && session.email) || getFacultyEmailForUser_(out);
    return out;
  }

  if (session) {
    const sessCopy = Object.assign({}, session);
    delete sessCopy.token;
    return sessCopy;
  }

  return { id: id, role: roleHint || 'USER' };
}

function createSession_(userRow) {
  const token = Utilities.getUuid();
  const id = val_(userRow, ['loginid', 'login_id', 'id', 'username', 'user', 'enrollment', 'email']);
  const name = val_(userRow, ['name', 'fullname', 'full_name', 'studentname']) || id;
  const role = (val_(userRow, ['role', 'userrole', 'type']) || 'STUDENT').toUpperCase();
  const studentDetails = role === 'STUDENT' ? findStudentDetails_(id, name) : {};
  const enrollment = val_(userRow, ['enrollment', 'enrollmentno', 'enrollment_no', 'loginid', 'id']) ||
    val_(studentDetails, ['enrollment', 'enrollmentno', 'studentid', 'studentnumber']) || id;
  const email = val_(userRow, ['email', 'mail']) ||
    (role === 'FACULTY' ? getFacultyEmailForUser_(userRow) : '');
  const semester = val_(userRow, ['semester', 'sem']) || val_(studentDetails, ['semester', 'sem']) || '5';
  const branch = val_(userRow, ['branch', 'department', 'dept']) ||
    val_(studentDetails, ['branch', 'department', 'dept']) || 'CSE - AI&DS';

  const sess = {
    token: token,
    id: id,
    loginId: id,
    enrollment: enrollment,
    name: name,
    fullName: name,
    role: role,
    userRole: role,
    email: email,
    semester: semester,
    sem: semester,
    branch: branch,
    department: branch
  };

  try {
    CacheService.getScriptCache().put(CACHE_PREFIX + token, JSON.stringify(sess), 21600);
  } catch (err) {}
  return sess;
}

function readSession_(token) {
  if (!token) return null;
  try {
    const raw = CacheService.getScriptCache().get(CACHE_PREFIX + token);
    const session = raw ? JSON.parse(raw) : null;
    if (session && session.role === 'FACULTY' && !session.email) {
      session.email = getFacultyEmailForUser_(session);
      if (session.email) CacheService.getScriptCache().put(CACHE_PREFIX + token, JSON.stringify(session), 21600);
    }
    return session;
  } catch (err) {
    return null;
  }
}

function getFacultyEmailForUser_(user) {
  const loginId = normIdentity_(val_(user, ['loginid', 'id', 'username', 'user']));
  const name = normIdentity_(val_(user, ['name', 'fullname', 'facultyname']));
  const directEmail = val_(user, ['email', 'mail', 'facultyemail']);
  if (directEmail) return directEmail;
  if (!loginId && !name) return '';

  const facultyRows = readRows_(SHEET_NAMES.DAILY_PROGRESS)
    .concat(readRows_(SHEET_NAMES.SUBJECT_DATA));
  for (let i = 0; i < facultyRows.length; i++) {
    const row = facultyRows[i];
    const rowId = normIdentity_(val_(row, ['loginid', 'facultyid', 'teacherid', 'employeeid', 'userid']));
    const rowName = normIdentity_(val_(row, ['facultyname', 'teachername', 'instructor', 'name']));
    const rowEmail = val_(row, ['facultyemail', 'email', 'teacheremail']);
    const idMatches = loginId && rowId && loginId === rowId;
    const nameMatches = name && rowName && (name.indexOf(rowName) !== -1 || rowName.indexOf(name) !== -1);
    if (rowEmail && (idMatches || nameMatches)) return rowEmail;
  }

  const assignedCodes = readRows_(SHEET_NAMES.SUBJECTS).map(formatSubject_).filter(subject => {
    const subjectIdentity = [subject.facultyId, subject.facultyName, subject.facultyEmail].map(normIdentity_).filter(Boolean);
    return subjectIdentity.some(value => value === loginId || value === name ||
      (name && value.indexOf(name) !== -1) || (loginId && value.indexOf(loginId) !== -1));
  }).map(subject => normIdentity_(subject.code)).filter(Boolean);
  if (!assignedCodes.length) return '';

  const assignmentRows = readRows_(SHEET_NAMES.ASSIGN_SUBJECTS)
    .concat(readRows_(SHEET_NAMES.ASSIGN_SUB));
  const matchedEmails = assignmentRows.filter(row =>
    assignedCodes.indexOf(normIdentity_(val_(row, ['subjectcode', 'subcode', 'code']))) !== -1
  ).map(row => val_(row, ['facultyemail', 'email'])).filter(Boolean);
  const uniqueEmails = matchedEmails.filter((email, index) =>
    matchedEmails.findIndex(item => normIdentity_(item) === normIdentity_(email)) === index
  );
  return uniqueEmails.length === 1 ? uniqueEmails[0] : '';
}

function getMentorData_(p) {
  const semester = normSemester_(val_(p, ['sem', 'semester']));
  const users = getUsersAll_();
  const mentorRows = readRows_(SHEET_NAMES.MENTORS);
  const mentors = mentorRows.map(row => {
    const email = val_(row, ['mentoremail', 'facultyemail', 'email', 'teacheremail']);
    const loginId = val_(row, ['mentorid', 'facultyid', 'loginid', 'employeeid']);
    const user = users.find(candidate =>
      (email && normIdentity_(val_(candidate, ['email', 'facultyemail'])) === normIdentity_(email)) ||
      (loginId && normIdentity_(val_(candidate, ['loginid', 'id', 'username'])) === normIdentity_(loginId))
    ) || {};
    const sem = val_(row, ['sem', 'semester']);
    return {
      sem: sem,
      semester: sem,
      name: val_(row, ['mentorname', 'facultyname', 'name']) || val_(user, ['name', 'fullname']),
      email: email || val_(user, ['email', 'mail']),
      phone: val_(row, ['phone', 'mobile', 'contact']) || val_(user, ['phone', 'mobile', 'contact']),
      desig: val_(row, ['designation', 'desig', 'role']) || val_(user, ['designation', 'desig', 'role']),
      role: val_(row, ['role', 'designation', 'desig']) || 'Class Mentor',
      cabin: val_(row, ['cabin', 'room', 'office']) || val_(user, ['cabin', 'room', 'office']),
      qualification: val_(row, ['qualification', 'qualifications']) || val_(user, ['qualification', 'qualifications']),
      message: val_(row, ['message', 'note', 'notes', 'remark']) || val_(user, ['message', 'note', 'notes', 'about']),
      note: val_(row, ['note', 'notes', 'remark'])
    };
  }).filter(mentor =>
    (semester === 'all' || !mentor.sem || normSemester_(mentor.sem) === semester) &&
    (mentor.name || mentor.email)
  );

  const student = findStudentDetails_(
    val_(p, ['loginId', 'enrollmentNo', 'enrollment', 'id']),
    val_(p, ['name'])
  );
  const directMentor = {
    sem: val_(student, ['mentorsem', 'mentorsemester', 'semester', 'sem']),
    name: val_(student, ['mentorname', 'mentor']),
    email: val_(student, ['mentoremail']),
    phone: val_(student, ['mentorphone', 'mentormobile']),
    role: 'Class Mentor'
  };
  if ((directMentor.name || directMentor.email) &&
      !mentors.some(mentor => normIdentity_(mentor.email) === normIdentity_(directMentor.email))) {
    directMentor.semester = directMentor.sem;
    mentors.push(directMentor);
  }

  const mentor = mentors.find(item =>
    semester === 'all' || !item.sem || normSemester_(item.sem) === semester
  ) || null;
  const hodRows = readRows_(SHEET_NAMES.HOD).concat(users.filter(user =>
    /^(HOD|HEAD OF DEPARTMENT)$/.test(val_(user, ['role', 'userrole']).toUpperCase())
  ));
  const hod = hodRows.map(user => publicPersonRecord_(user, 'HOD')).filter(Boolean);

  return { mentor: mentor, mentors: mentors, hod: hod };
}

function getStudentPerformanceRows_(enrollmentOrId, semFilter, nameHint) {
  if (!findExistingSheet_(SHEET_NAMES.STUDENT_PERFORMANCE)) return [];

  const rows = readRows_(SHEET_NAMES.STUDENT_PERFORMANCE);
  if (!rows.length) return [];

  const targetId = norm_(enrollmentOrId);
  const targetName = norm_(nameHint);
  const targetSem = normSemester_(semFilter);

  const list = [];
  for (let r = 0; r < rows.length; r++) {
    const item = rows[r];
    const keys = Object.keys(item).filter(k => k !== '_rowIndex');
    const colA = keys[0] ? String(item[keys[0]] || '').trim() : '';
    const colB = keys[1] ? String(item[keys[1]] || '').trim() : '';
    const colC = keys[2] ? String(item[keys[2]] || '').trim() : '';
    const colD = keys[3] ? String(item[keys[3]] || '').trim() : '';
    const colE = keys[4] ? String(item[keys[4]] || '').trim() : '';
    const colF = keys[5] ? String(item[keys[5]] || '').trim() : '';

    const rowEnroll = (val_(item, [
      'enrollment', 'enrollmentno', 'enroll', 'rollno', 'rollnumber', 'studentid', 'studentnumber', 'id', 'loginid'
    ]) || colA).trim();
    const rowName = val_(item, ['studentname', 'student_name', 'name', 'fullname']).trim();
    const rowSem = val_(item, ['sem', 'semester']).trim();
    const rowSubCode = (val_(item, ['sub-code', 'sub_code', 'subcode', 'subjectcode', 'subject_code', 'code']) || colB).trim();
    const rowSubName = (val_(item, ['sub-name', 'sub_name', 'subname', 'subjectname', 'subject_name', 'subject', 'name', 'title']) || colC).trim();
    const att = val_(item, ['att', 'attendance', 'att_pct', 'att%']) || colD;
    const mst1 = val_(item, ['mst1', 'mst_1', 'mst-1', 'mid1', 'mid_1']) || colE;
    const mst2 = val_(item, ['mst2', 'mst_2', 'mst-2', 'mid2', 'mid_2']) || colF;

    const assignments = [1, 2, 3, 4, 5].map(n => val_(item, [
      'a' + n, 'assignment' + n, 'assign' + n, 'assignment' + n + 'marks', 'assignment' + n + 'score'
    ]));
    const quizzes = [1, 2, 3, 4, 5].map(n => val_(item, [
      'q' + n, 'quiz' + n, 'quiz' + n + 'marks', 'quiz' + n + 'score'
    ]));
    const labs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => val_(item, [
      'l' + n, 'lab' + n, 'exp' + n, 'lab' + n + 'marks', 'lab' + n + 'score'
    ]));
    assignments[0] = assignments[0] || val_(item, ['assignment', 'assignments', 'assignmentmarks']);
    quizzes[0] = quizzes[0] || val_(item, ['quiz', 'quizzes', 'quizmarks']);
    labs[0] = labs[0] || val_(item, ['lab', 'labs', 'labmarks']);
    const totalMarks = val_(item, ['marks', 'totalmarks', 'finalmarks']);

    if (targetId) {
      if (norm_(rowEnroll) !== targetId) continue;
    } else if (targetName) {
      if (norm_(rowName) !== targetName) continue;
    }

    if (targetSem !== 'all' && rowSem && normSemester_(rowSem) !== targetSem) {
      continue;
    }

    list.push(Object.assign({}, item, {
      enrollment: rowEnroll,
      studentName: rowName,
      sem: rowSem || semFilter || '5',
      semester: rowSem || semFilter || '5',
      subjectCode: rowSubCode,
      subCode: rowSubCode,
      code: rowSubCode,
      subjectName: rowSubName || rowSubCode,
      subName: rowSubName || rowSubCode,
      name: rowSubName || rowSubCode,
      att: att,
      attendance: att,
      marks: totalMarks,
      mst1: mst1,
      mst2: mst2,
      assignments: assignments,
      quizzes: quizzes,
      labs: labs,
      A1: assignments[0], A2: assignments[1], A3: assignments[2], A4: assignments[3], A5: assignments[4],
      Q1: quizzes[0], Q2: quizzes[1], Q3: quizzes[2], Q4: quizzes[3], Q5: quizzes[4],
      L1: labs[0], L2: labs[1], L3: labs[2], L4: labs[3], L5: labs[4],
      L6: labs[5], L7: labs[6], L8: labs[7], L9: labs[8], L10: labs[9]
    }));
  }

  return list;
}

function buildStudentBundle_(session, p) {
  const enroll = val_(p, ['enrollment', 'enrollmentno', 'enrollment_no', 'id', 'loginid']) || (session ? (session.enrollment || session.id) : '');
  const nameHint = val_(p, ['name', 'studentname']) || (session ? session.name : '');
  const semFilter = val_(p, ['sem', 'semester']) || (session ? session.semester : '');

  const details = findStudentDetails_(enroll, nameHint);
  const effectiveSem = semFilter || details.semester || details.Sem || details.sem || '5';
  const performance = getStudentPerformanceRows_(enroll || details.enrollment, effectiveSem, nameHint || details.name);

  const mergedDetails = Object.assign({
    name: (session && session.name) || details.name || '',
    enrollment: enroll || details.enrollment || '',
    semester: effectiveSem,
    Sem: effectiveSem,
    branch: (session && session.branch) || details.branch || 'CSE - AI&DS',
    att: val_(details, ['att', 'attendance']),
    days: val_(details, ['days', 'dayspresent', 'days_present']),
    sgpa: val_(details, ['sgpa', 'currentsgpa', 'current_sgpa']),
    cgpa: val_(details, ['cgpa'])
  }, details);

  return {
    details: mergedDetails,
    performance: performance,
    marks: performance,
    records: performance
  };
}

function formatSubject_(s) {
  const code = val_(s, ['code', 'subjectcode', 'subject_code', 'subcode', 'coursecode', 'courseid', 'course_id', 'subjectid', 'id']);
  const name = val_(s, ['name', 'subjectname', 'subject_name', 'subjecttitle', 'coursetitle', 'course_name', 'coursename', 'title']) || code;
  const sem = val_(s, ['sem', 'semester']);
  const facultyId = val_(s, ['facultyid', 'loginid', 'teacherid', 'employeeid', 'userid']);
  const facultyName = val_(s, ['facultyname', 'faculty', 'instructor', 'teachername', 'instructorname', 'assignedfaculty']);
  const facultyEmail = val_(s, ['facultyemail', 'email', 'teacheremail', 'instructoremail']);

  return Object.assign({}, s, {
    code: code,
    subjectCode: code,
    name: name,
    subjectName: name,
    title: name,
    sem: sem,
    semester: sem,
    facultyId: facultyId,
    facultyName: facultyName,
    facultyEmail: facultyEmail
  });
}

function formatMaterial_(m) {
  const id = val_(m, ['id', 'matid', 'materialid']) || ('MAT-' + Math.random().toString(36).slice(2, 7));
  const sem = val_(m, ['sem', 'semester']);
  const subjectCode = val_(m, ['subjectcode', 'subcode', 'coursecode', 'code', 'subject', 'subjectname', 'coursename']);
  const category = val_(m, ['category', 'type', 'materialtype', 'resourceType', 'section']) || 'Other Materials';
  const title = val_(m, ['title', 'name', 'topic', 'filename', 'filetitle', 'materialname']) || 'Study Material';
  const rawLink = val_(m, [
    'link', 'url', 'file', 'fileurl', 'filelink', 'driveurl', 'drivelink', 'attachment',
    'attachmenturl', 'materialurl', 'resourceurl', 'documenturl', 'googleDriveUrl'
  ]);
  const link = materialLink_(m, rawLink);
  const uploadedBy = val_(m, ['uploadedby', 'uploaded_by', 'facultyname', 'by']);
  const timestamp = val_(m, ['timestamp', 'date', 'createdat']);
  const facultyEmail = val_(m, ['facultyemail', 'email', 'teacheremail']);
  const description = val_(m, ['description', 'details', 'remark', 'notes']);

  return Object.assign({}, m, {
    id: id,
    sem: sem,
    semester: sem,
    subjectCode: subjectCode,
    code: subjectCode,
    category: category,
    type: category,
    title: title,
    name: title,
    link: link,
    url: link,
    driveLink: link,
    uploadedBy: uploadedBy,
    timestamp: timestamp,
    facultyEmail: facultyEmail,
    description: description
  });
}

function getMaterialRows_(p) {
  const rows = readRows_(SHEET_NAMES.SUBJECT_DATA)
    .concat(readRows_(SHEET_NAMES.MATERIALS, [
      'id', 'timestamp', 'sem', 'subjectCode', 'category', 'title', 'link', 'uploadedBy'
    ]));
  const sem = normSemester_(val_(p, ['sem', 'semester']));
  const subCode = normIdentity_(val_(p, ['subjectCode', 'subject', 'code', 'sub']));
  const facultyEmail = normIdentity_(val_(p, ['facultyEmail', 'email']));
  const items = rows.map(formatMaterial_).filter(item => item.link);
  const seen = {};
  return items.filter(item => {
    const key = [
      normIdentity_(item.subjectCode),
      norm_(item.category),
      norm_(item.title),
      norm_(item.link)
    ].join('|');
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  }).filter(item => {
    if (sem !== 'all' && item.sem && normSemester_(item.sem) !== sem) return false;
    if (subCode && subCode !== 'all' && normIdentity_(item.subjectCode).indexOf(subCode) === -1) return false;
    if (facultyEmail && normIdentity_(item.facultyEmail) && normIdentity_(item.facultyEmail) !== facultyEmail) return false;
    const category = norm_(val_(p, ['category', 'type']));
    return !category || category === 'all' || norm_(item.category) === category;
  });
}

function formatSchemeSyllabus_(row) {
  const id = val_(row, ['id', 'schid', 'syllabusid']) || ('SCH-' + Math.random().toString(36).slice(2, 7));
  const branchRaw = val_(row, ['branch', 'dept', 'department']).toUpperCase();
  let branch = branchRaw;
  if (branchRaw.indexOf('AIML') !== -1 || branchRaw.indexOf('AI & ML') !== -1 || branchRaw.indexOf('AI/ML') !== -1) {
    branch = 'AIML';
  } else if (branchRaw.indexOf('AIDS') !== -1 || branchRaw.indexOf('AI & DS') !== -1 || branchRaw.indexOf('AI/DS') !== -1 || branchRaw.indexOf('DATA SCIENCE') !== -1) {
    branch = 'AIDS';
  }

  const sem = val_(row, ['sem', 'semester']);
  const type = val_(row, ['type', 'category', 'kind']) || 'Syllabus';
  const title = val_(row, ['title', 'name', 'label']) || (sem ? (sem + ' Sem ' + branch + ' ' + type) : type);
  const rawLink = val_(row, ['link', 'url', 'filelink', 'file_link', 'drivelink', 'drive_link']);
  const link = extractUrl_(rawLink);
  const isNew = parseBool_(val_(row, ['isnew', 'is_new', 'new', 'badge']));

  return Object.assign({}, row, {
    id: id,
    branch: branch,
    sem: sem,
    semester: sem,
    type: type,
    title: title,
    name: title,
    link: link,
    url: link,
    driveLink: link,
    isNew: isNew
  });
}

function formatAnnouncement_(a) {
  const id = val_(a, ['id', 'annid', 'noticeid', 'announcementid']) || ('ANN-' + Math.random().toString(36).slice(2, 7));
  const title = val_(a, ['title', 'subject', 'heading', 'notice', 'announcementtitle']) || 'Announcement';
  const message = val_(a, ['message', 'body', 'content', 'description', 'details', 'announcement', 'announcementmessage']) || '';
  const postedBy = val_(a, ['postedby', 'by', 'author', 'assignedby', 'facultyname', 'teachername', 'createdby']) || 'Department';
  const date = val_(a, ['date', 'createdat', 'timestamp', 'posteddate', 'announcementdate']) || new Date().toISOString().slice(0, 10);
  const link = extractUrl_(val_(a, ['link', 'url']) || '');
  const sem = val_(a, ['sem', 'semester']) || 'ALL';
  const facultyEmail = val_(a, ['facultyemail', 'email']);

  return Object.assign({}, a, {
    id: id,
    title: title,
    message: message,
    content: message,
    postedBy: postedBy,
    by: postedBy,
    facultyEmail: facultyEmail,
    date: date,
    link: link,
    sem: sem
  });
}

function formatTask_(t) {
  const id = val_(t, ['id', 'taskid', 'task_id']) || ('TSK-' + Math.random().toString(36).slice(2, 7));
  const title = val_(t, ['title', 'task', 'tasktitle', 'name', 'description', 'taskdescription']) || 'Task';
  const description = val_(t, ['description', 'taskdescription', 'details', 'instructions']) || '';
  const assignedBy = val_(t, ['assignedby', 'assigned_by', 'from', 'createdby', 'postedby']) || 'Department';
  const dueDate = val_(t, ['duedate', 'due_date', 'due', 'deadline']) || 'Not set';
  const status = val_(t, ['status', 'state']) || 'Pending';
  const assigneeEmail = val_(t, ['facultyemail', 'assigneeemail', 'assignedtoemail', 'email']) || '';
  const assignee = val_(t, ['assignee', 'assignedto', 'loginid', 'enrollment', 'facultyid']) || assigneeEmail;
  const faculty = val_(t, ['facultyname', 'teachername', 'faculty', 'assignee']) || assigneeEmail;
  const sem = val_(t, ['sem', 'semester']) || 'ALL';
  const date = val_(t, ['date', 'createdat', 'timestamp']) || '';

  return Object.assign({}, t, {
    id: id,
    title: title,
    assignedBy: assignedBy,
    AssignedBy: assignedBy,
    dueDate: dueDate,
    DueDate: dueDate,
    due: dueDate,
    Due: dueDate,
    status: status,
    Status: status,
    assignee: assignee,
    faculty: faculty,
    email: assigneeEmail,
    description: description,
    sem: sem,
    date: date,
    created: date,
    submittedAt: val_(t, ['submittedat', 'submitted']),
    text: val_(t, ['submissiontext', 'submission', 'text']),
    link: val_(t, ['submissionlink'])
  });
}

function formatDpr_(r) {
  const id = val_(r, ['id', 'dprid', 'reportid']) || ('DPR-' + Math.random().toString(36).slice(2, 7));
  const date = val_(r, ['date', 'createdat', 'timestamp', 'reportdate']) || '';
  const sem = val_(r, ['sem', 'semester']) || '';
  const subject = val_(r, ['subjectcode', 'subject', 'code', 'sub', 'coursecode']) || '';
  const lecture = val_(r, ['lecture', 'time', 'room', 'period', 'timeroom', 'lecturetime']) || '';
  const topics = val_(r, ['topics', 'topic', 'top', 'description', 'topicscovered', 'content']) || '';
  const facultyId = val_(r, ['facultyid', 'loginid', 'teacherid', 'employeeid', 'userid']) || '';
  const facultyName = val_(r, ['facultyname', 'faculty', 'by', 'name', 'teachername', 'instructor']) || '';
  const facultyEmail = val_(r, ['facultyemail', 'email', 'teacheremail']) || '';
  const subjectName = val_(r, ['subjectname', 'subname', 'coursename']);
  const remark = val_(r, ['remark', 'remarks', 'comment']);

  return Object.assign({}, r, {
    id: id,
    date: date,
    sem: sem,
    semester: sem,
    subject: subject,
    subjectCode: subject,
    code: subject,
    sub: subject,
    subName: subjectName,
    subjectName: subjectName,
    lecture: lecture,
    time: lecture,
    topics: topics,
    topic: topics,
    facultyId: facultyId,
    facultyName: facultyName,
    faculty: facultyName || facultyEmail,
    email: facultyEmail || facultyId || facultyName,
    facultyEmail: facultyEmail,
    remark: remark
  });
}

function formatGenericPortalRow_(row) {
  const link = extractUrl_(val_(row, ['link', 'url', 'filelink', 'file_link', 'drivelink', 'drive_link']));
  const title = val_(row, ['title', 'name', 'subject', 'topic', 'event', 'project']) || 'Item';
  const sem = val_(row, ['sem', 'semester']) || '';
  const branch = val_(row, ['branch', 'department', 'dept']) || '';
  const date = val_(row, ['date', 'duedate', 'timestamp']) || '';
  return Object.assign({}, row, {
    title: title,
    name: title,
    sem: sem,
    semester: sem,
    branch: branch,
    date: date,
    link: link,
    url: link
  });
}

function getSchemeSyllabusItems_(p) {
  const branchFilter = val_(p, ['branch', 'dept', 'department']).toUpperCase();
  const semFilter = norm_(val_(p, ['sem', 'semester']));
  const typeFilter = norm_(val_(p, ['type', 'category']));

  return readRows_(SHEET_NAMES.SCHEME_SYLLABUS, ['id', 'branch', 'sem', 'type', 'title', 'link', 'isNew'])
    .map(formatSchemeSyllabus_)
    .filter(item => {
      if (!item.link) return false;
      if (branchFilter && branchFilter !== 'ALL' && String(item.branch).toUpperCase() !== branchFilter) return false;
      if (semFilter && semFilter !== 'all' && norm_(item.sem) !== semFilter) return false;
      if (typeFilter && typeFilter !== 'all' && norm_(item.type) !== typeFilter) return false;
      return true;
    });
}

function getPublicMaterialsItems_(p) {
  return getMaterialRows_(p);
}

function materialMatchesSubject_(material, subjectCode, subjectName) {
  const rowValue = normIdentity_(val_(material, ['subjectCode', 'subCode', 'courseCode', 'code', 'subject', 'subjectName', 'courseName']));
  if (!rowValue) return false;
  return [subjectCode, subjectName].map(normIdentity_).filter(Boolean).some(value =>
    rowValue === value || rowValue.indexOf(value) !== -1 || value.indexOf(rowValue) !== -1
  );
}

function resolveSheetNameForSection_(section) {
  const key = String(section || '').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const map = {
    timetable: SHEET_NAMES.TIMETABLE,
    events: SHEET_NAMES.EVENTS,
    projects: SHEET_NAMES.PROJECTS,
    academic_calendar: SHEET_NAMES.ACADEMIC_CALENDAR,
    academicalendar: SHEET_NAMES.ACADEMIC_CALENDAR,
    calendar: SHEET_NAMES.ACADEMIC_CALENDAR,
    tp: SHEET_NAMES.TP,
    t_and_p: SHEET_NAMES.TP,
    t_p: SHEET_NAMES.TP,
    training_placement: SHEET_NAMES.TP,
    co_po_pso: SHEET_NAMES.CO_PO_PSO,
    copopso: SHEET_NAMES.CO_PO_PSO,
    scheme_syllabus: SHEET_NAMES.SCHEME_SYLLABUS,
    materials: SHEET_NAMES.MATERIALS,
    subject_data: SHEET_NAMES.SUBJECT_DATA,
    announcements: SHEET_NAMES.ANNOUNCEMENTS,
    tasks: SHEET_NAMES.TASKS,
    dpr: SHEET_NAMES.DPR,
    daily_progress: SHEET_NAMES.DAILY_PROGRESS,
    subjects: SHEET_NAMES.SUBJECTS,
    assign_subjects: SHEET_NAMES.ASSIGN_SUBJECTS,
    assign_sub: SHEET_NAMES.ASSIGN_SUB,
    student_profile: SHEET_NAMES.STUDENT_PROFILE,
    student_performance: SHEET_NAMES.STUDENT_PERFORMANCE
  };
  return map[key] || String(section || '').trim();
}

function sessionRole_(session) {
  const role = String(session && (session.role || session.userRole) || '').trim().toUpperCase();
  const compact = role.replace(/[^A-Z]/g, '');
  if (compact === 'HEADOFDEPARTMENT') return 'HOD';
  if (compact === 'ADMINISTRATOR') return 'ADMIN';
  return role;
}

function isHodAdminSession_(session) {
  return /^(HOD|ADMIN)$/.test(sessionRole_(session));
}

function requireHodAdmin_(session) {
  if (!isHodAdminSession_(session)) {
    throw new Error('Only HOD or Admin can perform this action.');
  }
}

function cleanFacultyRecord_(row, fallbackRole) {
  const role = String(val_(row, ['role', 'userrole', 'designation', 'type']) || fallbackRole || '').trim();
  const name = val_(row, ['name', 'fullname', 'facultyname', 'mentorname', 'teachername', 'instructor']);
  const email = val_(row, ['email', 'mail', 'facultyemail', 'mentoremail', 'teacheremail']).toLowerCase();
  const loginId = val_(row, ['loginid', 'login_id', 'id', 'username', 'facultyid', 'employeeid']);
  const phone = val_(row, ['phone', 'mobile', 'contact', 'contactnumber']);
  const excludedTitle = /RGPV|UNIT-|Lab-|Assignment|Quiz|Notes|Paper|Syllabus|BT_/i;
  if (!name || /^STUDENT$/i.test(role) || excludedTitle.test(name)) return null;
  return {
    name: name,
    email: email,
    loginId: loginId,
    id: loginId,
    phone: phone,
    role: role
  };
}

function publicPersonRecord_(row, fallbackRole) {
  const faculty = cleanFacultyRecord_(row, fallbackRole);
  if (!faculty) return null;
  return {
    name: faculty.name,
    email: faculty.email,
    phone: faculty.phone,
    role: faculty.role,
    desig: val_(row, ['designation', 'desig', 'role']) || faculty.role,
    cabin: val_(row, ['cabin', 'room', 'office']),
    qualification: val_(row, ['qualification', 'qualifications']),
    message: val_(row, ['message', 'note', 'notes', 'about']),
    sem: val_(row, ['sem', 'semester']),
    semester: val_(row, ['sem', 'semester'])
  };
}

function getFacultyList_() {
  const records = [];
  getUsersAll_().forEach(row => {
    const record = cleanFacultyRecord_(row);
    if (record) records.push(record);
  });
  [SHEET_NAMES.MENTORS, SHEET_NAMES.HOD, SHEET_NAMES.SUBJECTS,
    SHEET_NAMES.ASSIGN_SUBJECTS, SHEET_NAMES.ASSIGN_SUB].forEach(sheetName => {
    readRows_(sheetName).forEach(row => {
      const record = cleanFacultyRecord_(row, sheetName === SHEET_NAMES.MENTORS
        ? 'Class Mentor' : sheetName === SHEET_NAMES.HOD ? 'HOD' : 'FACULTY');
      if (record) records.push(record);
    });
  });
  const seen = {};
  return records.filter(record => {
    const key = normIdentity_(record.email || record.loginId || record.name);
    if (!key || seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function mentorSemestersForSession_(session) {
  if (!session) return [];
  const email = normIdentity_(session.email);
  const loginId = normIdentity_(session.loginId || session.id);
  const rows = getMentorData_({}).mentors || [];
  return rows.filter(row =>
    (email && normIdentity_(row.email) === email) ||
    (loginId && normIdentity_(val_(row, ['mentorid', 'facultyid', 'loginid'])) === loginId)
  ).map(row => normSemester_(row.sem || row.semester)).filter(sem => /^[1-8]$/.test(sem))
    .filter((sem, index, list) => list.indexOf(sem) === index);
}

function canManageStudentSemester_(session, semester) {
  if (isHodAdminSession_(session)) return true;
  const role = sessionRole_(session);
  return role === 'FACULTY' && mentorSemestersForSession_(session).indexOf(normSemester_(semester)) >= 0;
}

function getStudyMaterialsData_(p) {
  const subjects = readRows_(SHEET_NAMES.SUBJECTS).map(formatSubject_);
  const materials = getMaterialRows_(p || {});
  const mentorData = getMentorData_(p || {});
  const hodRows = readRows_(SHEET_NAMES.HOD).concat(getUsersAll_().filter(row =>
    /^(HOD|HEAD OF DEPARTMENT)$/.test(val_(row, ['role', 'userrole', 'designation']).toUpperCase())
  )).map(row => publicPersonRecord_(row, 'HOD')).filter(Boolean);
  const uniqueHod = hodRows.filter((row, index, list) =>
    list.findIndex(item => normIdentity_(item.email || item.name) === normIdentity_(row.email || row.name)) === index
  );
  return {
    subjects: subjects,
    materials: materials,
    general: { mentors: mentorData.mentors, hod: uniqueHod },
    mentor: mentorData.mentor,
    mentors: mentorData.mentors,
    hod: uniqueHod
  };
}

function updateRowFields_(sheetName, rowIndex, changes) {
  const sheet = findExistingSheet_(sheetName);
  if (!sheet || !rowIndex || rowIndex < 2) throw new Error('The requested sheet row was not found.');
  const lastColumn = sheet.getLastColumn();
  if (!lastColumn) throw new Error('The requested sheet has no headers.');
  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(value => String(value || '').trim());
  const rowRange = sheet.getRange(rowIndex, 1, 1, lastColumn);
  const values = rowRange.getValues()[0];
  const changeMap = {};
  Object.keys(changes || {}).forEach(key => { changeMap[headerKey_(key)] = changes[key]; });
  let updated = false;
  headers.forEach((header, index) => {
    const key = headerKey_(header);
    if (Object.prototype.hasOwnProperty.call(changeMap, key)) {
      values[index] = changeMap[key] === null || changeMap[key] === undefined ? '' : changeMap[key];
      updated = true;
    }
  });
  if (!updated) throw new Error('No matching columns were found to update.');
  rowRange.setValues([values]);
  invalidateSheetCache_(sheetName);
}

function profileFieldIsProtected_(key) {
  return /^(password|pass|pwd|token|role|userrole|loginid|username|id|enrollment|enrollmentno|enrollmentnumber|studentid|rollno|semester|sem|branch|department|createdat|updatedat|timestamp)$/i
    .test(String(key || '').replace(/[^a-z0-9]/gi, ''));
}

function profileFieldIsEditable_(key, label, group) {
  const keyName = headerKey_(key);
  const labelName = headerKey_(label);
  const names = [keyName, labelName];
  const has = pattern => names.some(name => pattern.test(name));

  if (names.indexOf('bloodgroup') >= 0) return true;
  if (has(/^(skillcertification(name)?|certificationagency(name)?|durationofthecourse|durationofcourse)$/) ||
      (group === 'Skills' && has(/^(courseduration|certificationduration)$/))) return true;
  if (has(/^(aadhar|aadharnumber|aadhaar|aadhaarnumber|pan|pannumber|email|emailid|studentemail|studentemailid|studentcontact(number)?|studentphone(number)?|studentmobile(number)?|studentwhatsapp(number)?|parents?contact(number)?|parents?phone(number)?|parents?mobile(number)?)$/)) return true;
  if (group === 'Address' && has(/^(city|state|pincode|postalcode|zipcode)$/)) return true;
  if (has(/^(permanentaddress|currentaddress|gapinstudies|dreamcompany)$/)) return true;
  return false;
}

function profileFields_(details) {
  const values = {};
  const meta = [];
  Object.keys(details || {}).forEach(key => {
    const value = details[key];
    if (key.charAt(0) === '_' || profileFieldIsProtected_(key) ||
        (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')) return;
    values[key] = value;
    const label = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    const group = /father|mother|parent|guardian|family/.test(normalized) ? 'Family'
      : /10th|tenth|ssc|highschool|class10/.test(normalized) ? '10th'
      : /12th|twelfth|hsc|intermediate|class12/.test(normalized) ? '12th'
      : /diploma|polytechnic/.test(normalized) ? 'Diploma'
      : /postgraduation|undergraduation|graduation|degree|pgcourse|ugcourse/.test(normalized) ? 'PG'
      : /entrance|jee|cet/.test(normalized) ? 'Entrance'
      : /sgpa|cgpa|backlog|semesterresult|academic/.test(normalized) ? 'Academic'
      : /skill|certificate|achievement|sport/.test(normalized) ? 'Skills'
      : /address|city|state|pincode|postalcode/.test(normalized) ? 'Address'
      : /career|placement|internship|company|job/.test(normalized) ? 'Career'
      : /aadhar|aadhaar|mobile|phone|email|contact|identity/.test(normalized) ? 'Contact'
      : 'Basic';
    meta.push({ k: key, l: label, g: group, e: profileFieldIsEditable_(key, label, group) });
  });
  return { values: values, meta: meta };
}

function findStudentRecordRow_(enrollment) {
  const target = normIdentity_(enrollment);
  const candidates = [SHEET_NAMES.STUDENT_PROFILE, SHEET_NAMES.STUDENTS_DB, SHEET_NAMES.USERS];
  for (let i = 0; i < candidates.length; i++) {
    const sheet = findExistingSheet_(candidates[i]);
    if (!sheet) continue;
    const row = readRows_(sheet.getName()).find(item =>
      normIdentity_(val_(item, ['enrollment', 'enrollmentno', 'enrollmentnumber', 'studentid', 'studentnumber',
        'rollno', 'loginid', 'id', 'username'])) === target &&
      (!val_(item, ['role', 'userrole']) || /^STUDENT$/i.test(val_(item, ['role', 'userrole'])))
    );
    if (row) return { sheetName: sheet.getName(), row: row };
  }
  return null;
}

function parseJsonObject_(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value || '{}'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    return {};
  }
}

function formatProfileRequest_(row) {
  const changes = parseJsonObject_(val_(row, ['changes']));
  return {
    id: val_(row, ['id', 'requestid']),
    enr: val_(row, ['enrollment', 'enrollmentno', 'studentid']),
    name: val_(row, ['studentname', 'name']),
    sem: val_(row, ['sem', 'semester']),
    date: val_(row, ['date', 'timestamp', 'submittedat']),
    status: val_(row, ['status']) || 'Pending',
    remark: val_(row, ['remark', 'remarks']),
    changes: Object.keys(changes).map(key => ({
      k: key,
      l: changes[key] && changes[key].l || key,
      old: changes[key] && changes[key].old || '',
      nw: changes[key] && changes[key].nw || ''
    }))
  };
}

function formatProfileFile_(row) {
  return {
    id: val_(row, ['id', 'fileid']),
    enr: val_(row, ['enrollment', 'enrollmentno', 'studentid']),
    sem: val_(row, ['sem', 'semester']),
    cat: val_(row, ['category', 'cat', 'type']),
    title: val_(row, ['title', 'name']),
    link: val_(row, ['link', 'url']),
    date: val_(row, ['date', 'timestamp', 'uploadedat']),
    status: val_(row, ['status']) || 'Pending',
    by: val_(row, ['reviewedby']),
    remark: val_(row, ['remark', 'remarks'])
  };
}

function profileRequestsForStudent_(enrollment) {
  return readRows_(SHEET_NAMES.PROFILE_REQUESTS).filter(row =>
    normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid'])) === normIdentity_(enrollment)
  ).map(formatProfileRequest_).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function profileFilesForStudent_(enrollment) {
  return readRows_(SHEET_NAMES.PROFILE_FILES).filter(row =>
    normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid'])) === normIdentity_(enrollment)
  ).map(formatProfileFile_).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function studentProfileForClient_(enrollment, nameHint) {
  const detail = findStudentDetails_(enrollment, nameHint);
  const fields = profileFields_(detail);
  const requests = profileRequestsForStudent_(enrollment);
  const files = profileFilesForStudent_(enrollment);
  return {
    enr: val_(detail, ['enrollment', 'enrollmentno', 'studentid', 'loginid', 'id']) || enrollment,
    name: val_(detail, ['name', 'fullname', 'studentname']) || nameHint || '',
    sem: val_(detail, ['semester', 'sem']) || '5',
    role: 'STUDENT',
    values: fields.values,
    meta: fields.meta,
    files: files,
    request: requests.find(item => item.status === 'Pending') || requests[0] || null,
    requests: requests
  };
}

function profileRequestForReview_(id) {
  return readRows_(SHEET_NAMES.PROFILE_REQUESTS).find(row =>
    normIdentity_(val_(row, ['id', 'requestid'])) === normIdentity_(id)
  ) || null;
}

function profileFileForReview_(id) {
  return readRows_(SHEET_NAMES.PROFILE_FILES).find(row =>
    normIdentity_(val_(row, ['id', 'fileid'])) === normIdentity_(id)
  ) || null;
}

function shareProfileFileWithReviewers_(file, semester, ownerEmail) {
  const emails = [];
  getMentorData_({ sem: semester }).mentors.forEach(row => {
    if (row.email) emails.push(row.email);
  });
  getFacultyList_().filter(row => /^(HOD|HEAD OF DEPARTMENT)$/i.test(row.role))
    .forEach(row => { if (row.email) emails.push(row.email); });
  emails.map(email => String(email).trim().toLowerCase())
    .filter((email, index, list) => email && email !== String(ownerEmail || '').toLowerCase()
      && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && list.indexOf(email) === index)
    .forEach(email => file.addViewer(email));
}

function examFormSem_(value) {
  const sem = normSemester_(value);
  if (!/^[1-8]$/.test(sem)) throw new Error('Select a semester from 1 to 8.');
  return sem;
}

function examFormIdentity_(value) {
  return normIdentity_(value);
}

function examFormStage_(records) {
  if (records.length && records.every(row => parseBool_(row.HodForwarded))) return 'Completed';
  if (records.length && records.every(row => parseBool_(row.MentorLocked))) return 'Ready for HOD';
  if (records.length && records.every(row => parseBool_(row.FacultyForwarded))) return 'Ready for Mentor';
  return 'Waiting for Faculty';
}

function examFormSubjects_(sem) {
  const all = readRows_(SHEET_NAMES.ASSIGN_SUBJECTS).concat(readRows_(SHEET_NAMES.ASSIGN_SUB))
    .concat(readRows_(SHEET_NAMES.SUBJECTS));
  const seen = {};
  return all.map(formatSubject_).filter(subject => {
    const code = String(subject.code || '').trim().toUpperCase();
    if (!code || normSemester_(subject.sem) !== sem) return false;
    const key = examFormIdentity_(code);
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function examFormStudents_(sem) {
  const sheets = [SHEET_NAMES.STUDENTS_DB, SHEET_NAMES.STUDENT_PROFILE, SHEET_NAMES.USERS];
  const seen = {};
  const students = [];
  sheets.forEach(sheetName => {
    readRows_(sheetName).forEach(row => {
      const role = val_(row, ['role', 'userrole', 'accountrole', 'usertype']).toUpperCase();
      const enrollment = val_(row, ['enrollment', 'enrollmentno', 'enrollmentnumber', 'enroll',
        'rollno', 'rollnumber', 'studentid', 'studentnumber', 'loginid', 'id']);
      const rowSem = normSemester_(val_(row, ['semester', 'sem', 'semesterno']));
      if (!enrollment || (role && role !== 'STUDENT') || rowSem !== sem) return;
      const key = examFormIdentity_(enrollment);
      if (seen[key]) return;
      seen[key] = true;
      students.push({
        enrollment: enrollment,
        name: val_(row, ['name', 'fullname', 'studentname']) || enrollment,
        sem: sem
      });
    });
  });
  return students;
}

function examFormConfig_() {
  const rows = readRows_(SHEET_NAMES.EXAM_FORM_CONFIG, EXAM_FORM_CONFIG_HEADERS_);
  const config = {};
  rows.forEach(row => {
    const sem = normSemester_(val_(row, ['semester', 'sem']));
    if (/^[1-8]$/.test(sem)) config[sem] = parseBool_(val_(row, ['enabled']));
  });
  return config;
}

function examFormEnsureSheets_() {
  getSheetSafe_(SHEET_NAMES.EXAM_FORM_CONFIG, EXAM_FORM_CONFIG_HEADERS_);
  getSheetSafe_(SHEET_NAMES.EXAM_FORM_STATUS, EXAM_FORM_HEADERS_);
}

function examFormEnsureRows_(sem) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const subjects = examFormSubjects_(sem);
    const students = examFormStudents_(sem);
    const sheet = getSheetSafe_(SHEET_NAMES.EXAM_FORM_STATUS, EXAM_FORM_HEADERS_);
    const saved = readRows_(SHEET_NAMES.EXAM_FORM_STATUS, EXAM_FORM_HEADERS_);
    const existing = {};
    saved.forEach(row => {
      existing[examFormIdentity_(val_(row, ['enrollmentno', 'enrollment'])) + '|' +
        examFormIdentity_(val_(row, ['subjectcode']))] = true;
    });
    const missing = [];
    students.forEach(student => subjects.forEach(subject => {
      const key = examFormIdentity_(student.enrollment) + '|' + examFormIdentity_(subject.code);
      if (existing[key]) return;
      existing[key] = true;
      missing.push({
        Timestamp: Utilities.formatDate(new Date(), 'Asia/Kolkata', 'M/d/yyyy HH:mm:ss'),
        Semester: sem,
        EnrollmentNo: student.enrollment,
        StudentName: student.name,
        SubjectCode: subject.code,
        SubjectName: subject.name,
        FacultyName: subject.facultyName || '',
        FacultyEmail: subject.facultyEmail || '',
        AssignmentDone: false,
        QuizDone: false,
        PracticalDone: false,
        FacultyForwarded: false,
        FacultyBy: '',
        MentorLocked: false,
        MentorBy: '',
        HodForwarded: false,
        HodBy: '',
        CurrentStage: 'Waiting for Faculty'
      });
    }));
    if (!missing.length) return;
    let lastColumn = sheet.getLastColumn();
    if (!lastColumn) {
      sheet.getRange(1, 1, 1, EXAM_FORM_HEADERS_.length).setValues([EXAM_FORM_HEADERS_]);
      lastColumn = EXAM_FORM_HEADERS_.length;
    }
    let headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0]
      .map(value => String(value || '').trim());
    EXAM_FORM_HEADERS_.forEach(header => {
      if (headers.some(existingHeader => headerKey_(existingHeader) === headerKey_(header))) return;
      lastColumn++;
      sheet.getRange(1, lastColumn).setValue(header);
      headers.push(header);
    });
    const values = missing.map(record => headers.map(header => {
      const key = headerKey_(header);
      const field = Object.keys(record).find(name => headerKey_(name) === key);
      return field ? record[field] : '';
    }));
    sheet.getRange(sheet.getLastRow() + 1, 1, values.length, lastColumn).setValues(values);
    invalidateSheetCache_(SHEET_NAMES.EXAM_FORM_STATUS);
  } finally {
    lock.releaseLock();
  }
}

function examFormAssignmentForSession_(session, sem, code) {
  if (!session || sessionRole_(session) !== 'FACULTY') return false;
  const email = examFormIdentity_(session.email);
  const ids = [session.loginId, session.id].map(examFormIdentity_).filter(Boolean);
  return examFormSubjects_(sem).some(subject =>
    examFormIdentity_(subject.code) === examFormIdentity_(code) &&
    ((email && email === examFormIdentity_(subject.facultyEmail)) ||
      ids.indexOf(examFormIdentity_(subject.facultyId)) >= 0)
  );
}

function examFormCanMentor_(session, sem) {
  return sessionRole_(session) === 'FACULTY' &&
    mentorSemestersForSession_(session).indexOf(sem) >= 0;
}

function examFormCurrentRows_(sem) {
  const subjects = examFormSubjects_(sem);
  const students = examFormStudents_(sem);
  const saved = readRows_(SHEET_NAMES.EXAM_FORM_STATUS, EXAM_FORM_HEADERS_);
  const byKey = {};
  saved.forEach(row => {
    if (normSemester_(val_(row, ['semester'])) !== sem) return;
    byKey[examFormIdentity_(val_(row, ['enrollmentno', 'enrollment'])) + '|' +
      examFormIdentity_(val_(row, ['subjectcode']))] = row;
  });
  const records = [];
  students.forEach(student => subjects.forEach(subject => {
    const key = examFormIdentity_(student.enrollment) + '|' + examFormIdentity_(subject.code);
    const existing = byKey[key] || {};
    records.push(Object.assign({}, existing, {
      Semester: sem,
      EnrollmentNo: student.enrollment,
      StudentName: student.name,
      SubjectCode: subject.code,
      SubjectName: subject.name,
      FacultyName: subject.facultyName || '',
      FacultyEmail: subject.facultyEmail || '',
      AssignmentDone: parseBool_(existing.AssignmentDone),
      QuizDone: parseBool_(existing.QuizDone),
      PracticalDone: parseBool_(existing.PracticalDone),
      FacultyForwarded: parseBool_(existing.FacultyForwarded),
      FacultyBy: val_(existing, ['facultyby']),
      MentorLocked: parseBool_(existing.MentorLocked),
      MentorBy: val_(existing, ['mentorby']),
      HodForwarded: parseBool_(existing.HodForwarded),
      HodBy: val_(existing, ['hodby'])
    }));
  }));
  return records;
}

function examFormSaveRecord_(record) {
  const saved = Object.assign({}, record, {
    Timestamp: Utilities.formatDate(new Date(), 'Asia/Kolkata', 'M/d/yyyy HH:mm:ss'),
    CurrentStage: record.CurrentStage || examFormStage_([record])
  });
  upsertRow_(SHEET_NAMES.EXAM_FORM_STATUS, EXAM_FORM_HEADERS_, saved, row =>
    normSemester_(val_(row, ['semester'])) === normSemester_(saved.Semester) &&
    examFormIdentity_(val_(row, ['enrollmentno', 'enrollment'])) === examFormIdentity_(saved.EnrollmentNo) &&
    examFormIdentity_(val_(row, ['subjectcode'])) === examFormIdentity_(saved.SubjectCode)
  );
  return saved;
}

function getExamFormStatus_(p, session) {
  try {
    examFormEnsureSheets_();
    return getExamFormStatusUnsafe_(p, session);
  } catch (err) {
    const message = errorMessage_(err);
    return {
      success: false,
      ok: false,
      status: 'error',
      action: 'getExamFormData',
      message: message,
      error: message,
      details: errorDetails_(err),
      stack: err && err.stack ? String(err.stack) : ''
    };
  }
}

function getExamFormStatusUnsafe_(p, session) {
  if (!session) throw new Error('Please log in to view exam form status.');
  const role = sessionRole_(session);
  let sem = examFormSem_(val_(p, ['sem', 'semester']) ||
    (role === 'STUDENT' ? val_(findStudentDetails_(session.enrollment || session.loginId || session.id, session.name), ['semester', 'sem']) : ''));
  examFormEnsureRows_(sem);
  if (role === 'STUDENT') {
    const ownEnrollment = examFormIdentity_(session.enrollment || session.loginId || session.id);
    const profile = findStudentDetails_(session.enrollment || session.loginId || session.id, session.name);
    sem = examFormSem_(val_(profile, ['semester', 'sem']) || sem);
    const records = examFormCurrentRows_(sem).filter(row => examFormIdentity_(row.EnrollmentNo) === ownEnrollment);
    return { semester: sem, enabled: examFormConfig_()[sem] === true, records: records, stage: examFormStage_(records) };
  }
  if (isHodAdminSession_(session)) {
    const records = examFormCurrentRows_(sem);
    return { semester: sem, enabled: examFormConfig_()[sem] === true, config: examFormConfig_(), records: records };
  }
  if (role !== 'FACULTY') throw new Error('You are not allowed to view exam form status.');
  if (examFormCanMentor_(session, sem)) {
    const records = examFormCurrentRows_(sem);
    const assignedSubjectCodes = examFormSubjects_(sem).filter(subject =>
      examFormAssignmentForSession_(session, sem, subject.code)
    ).map(subject => subject.code);
    return { semester: sem, enabled: examFormConfig_()[sem] === true,
      assignedSubjectCodes: assignedSubjectCodes, records: records };
  }
  const allowedCodes = examFormSubjects_(sem).filter(subject =>
    examFormAssignmentForSession_(session, sem, subject.code)
  ).map(subject => examFormIdentity_(subject.code));
  if (!allowedCodes.length) throw new Error('You are not assigned to a subject in this semester.');
  const records = examFormCurrentRows_(sem).filter(row =>
    allowedCodes.indexOf(examFormIdentity_(row.SubjectCode)) >= 0
  );
  return { semester: sem, enabled: examFormConfig_()[sem] === true, records: records };
}

function changeExamForm_(action, p, session) {
  const sem = examFormSem_(val_(p, ['sem', 'semester']));
  if (action === 'setExamSemester') {
    requireHodAdmin_(session);
    const enabled = parseBool_(val_(p, ['enabled']));
    const updatedBy = session.name || session.email || session.loginId || '';
    const now = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'M/d/yyyy HH:mm:ss');
    upsertRow_(SHEET_NAMES.EXAM_FORM_CONFIG, EXAM_FORM_CONFIG_HEADERS_, {
      Timestamp: now, Semester: sem, Enabled: enabled, UpdatedBy: updatedBy
    }, row => normSemester_(val_(row, ['semester', 'sem'])) === sem);
    return { success: true, status: 'success', enabled: enabled };
  }
  const enrollment = String(val_(p, ['enrollmentno', 'enrollment', 'enr']) || '').trim();
  const code = String(val_(p, ['subjectcode', 'code']) || '').trim().toUpperCase();
  const rows = examFormCurrentRows_(sem);
  const studentRows = rows.filter(row => examFormIdentity_(row.EnrollmentNo) === examFormIdentity_(enrollment));
  if (!studentRows.length || !enrollment) throw new Error('Student or semester subjects were not found.');
  const config = examFormConfig_();
  if (action !== 'setExamSemester' && config[sem] !== true) throw new Error('This semester is disabled by the HOD.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (action === 'setExamFacultyStatus') {
      if (!examFormAssignmentForSession_(session, sem, code)) {
        throw new Error('You can only update your assigned subjects.');
      }
      const record = studentRows.find(row => examFormIdentity_(row.SubjectCode) === examFormIdentity_(code));
      if (!record) throw new Error('This subject is not assigned for the selected student.');
      if (record.MentorLocked || record.HodForwarded) throw new Error('This form is locked and can no longer be changed by faculty.');
      const field = String(val_(p, ['field']) || '').toLowerCase();
      const value = parseBool_(val_(p, ['value']));
      if (field === 'forward') {
        record.FacultyForwarded = value;
        if (value) record.FacultyBy = session.name || session.email || session.loginId || '';
      } else if (['assignmentdone', 'quizdone', 'practicaldone'].indexOf(field) >= 0) {
        record[field === 'assignmentdone' ? 'AssignmentDone' : field === 'quizdone' ? 'QuizDone' : 'PracticalDone'] = value;
      } else throw new Error('Unknown faculty status field.');
    } else if (action === 'lockExamForm') {
      if (!examFormCanMentor_(session, sem)) throw new Error('Only this semester mentor may lock student forms.');
      if (!studentRows.length || !studentRows.every(row => row.FacultyForwarded)) {
        throw new Error('All subjects must be forwarded by faculty before mentor locking.');
      }
      studentRows.forEach(record => {
        if (record.HodForwarded) return;
        record.MentorLocked = true;
        record.MentorBy = session.name || session.email || session.loginId || '';
      });
    } else if (action === 'forwardExamFormHod') {
      requireHodAdmin_(session);
      if (!studentRows.length || !studentRows.every(row => row.MentorLocked)) {
        throw new Error('The mentor must lock this student form before HOD forwarding.');
      }
      studentRows.forEach(record => {
        record.HodForwarded = true;
        record.HodBy = session.name || session.email || session.loginId || '';
      });
    } else throw new Error('Unknown exam form action.');
    const currentStage = examFormStage_(studentRows);
    studentRows.forEach(record => {
      record.CurrentStage = currentStage;
      examFormSaveRecord_(record);
    });
  } finally {
    lock.releaseLock();
  }
  return { success: true, status: 'success', message: 'Exam form status saved.' };
}

function dispatchAction_(action, p, session) {
  const examActionAliases = {
    getExamFormData: 'getExamFormStatus',
    saveExamFormConfig: 'setExamSemester',
    updateExamFormForward: 'setExamFacultyStatus',
    forwardByMentor: 'lockExamForm',
    forwardByHod: 'forwardExamFormHod'
  };
  const examAction = examActionAliases[action] || action;
  if (examAction === 'getExamFormStatus') return getExamFormStatus_(p || {}, session);
  if (examAction === 'setExamFacultyStatus' || examAction === 'lockExamForm' ||
      examAction === 'forwardExamFormHod' || examAction === 'setExamSemester') {
    return changeExamForm_(examAction, p || {}, session);
  }
  if (action === 'logout') {
    const requestToken = String(val_(p, ['token']) || '').trim();
    if (requestToken) {
      try { CacheService.getScriptCache().remove(CACHE_PREFIX + requestToken); } catch (err) {}
    }
    return { success: true, status: 'success', message: 'Logged out.' };
  }

  if (action === 'getFacultyList') {
    requireHodAdmin_(session);
    const faculty = getFacultyList_();
    return { success: true, status: 'success', faculty: faculty, faculties: faculty, items: faculty, data: faculty };
  }

  if (action === 'getMentorsAndHod') {
    const studyData = getStudyMaterialsData_(p || {});
    return {
      success: true,
      status: 'success',
      mentor: studyData.mentor,
      mentors: studyData.mentors,
      hod: studyData.hod,
      items: studyData.mentors,
      data: {
        mentor: studyData.mentor,
        mentors: studyData.mentors,
        hod: studyData.hod
      }
    };
  }

  if (action === 'getStudyMaterialsData' || action === 'getStudyMaterials') {
    const studyData = getStudyMaterialsData_(p || {});
    return Object.assign({ success: true, status: 'success' }, studyData, { data: studyData });
  }

  if (action === 'registerStudyVisitor' || action === 'saveRegistration') {
    const name = String(val_(p, ['name']) || '').trim();
    const college = String(val_(p, ['college', 'collegeName']) || '').trim();
    const email = String(val_(p, ['email']) || '').trim().toLowerCase();
    if (!name || !college || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, status: 'error', message: 'Enter a name, college, and valid email address.' };
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const headers = ['Timestamp', 'Name', 'College', 'Email', 'Visits', 'Last_Seen'];
      invalidateSheetCache_(SHEET_NAMES.REGISTRATIONS);
      const rows = readRows_(SHEET_NAMES.REGISTRATIONS, headers);
      const existing = rows.find(row => normIdentity_(val_(row, ['email'])) === normIdentity_(email));
      const now = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'M/d/yyyy HH:mm:ss');
      const visits = Math.max(0, Number(val_(existing, ['visits'])) || 0) + 1;
      upsertRow_(SHEET_NAMES.REGISTRATIONS, headers, Object.assign({}, existing || {}, {
        Timestamp: existing && val_(existing, ['timestamp']) || now,
        Name: name,
        College: college,
        Email: email,
        Visits: visits,
        Last_Seen: now
      }), row => normIdentity_(val_(row, ['email'])) === normIdentity_(email));
      return { success: true, status: 'success', visits: visits, lastSeen: now, message: 'Registration saved.' };
    } finally {
      lock.releaseLock();
    }
  }

  if (action === 'saveMentor') {
    requireHodAdmin_(session);
    const sem = normSemester_(val_(p, ['sem', 'semester']));
    const name = String(val_(p, ['mentorName', 'mentor_name', 'name', 'facultyName', 'faculty_name']) || '').trim();
    const email = String(val_(p, ['email', 'facultyEmail']) || '').trim().toLowerCase();
    const phone = String(val_(p, ['phone', 'mobile']) || '').trim();
    if (!/^[1-8]$/.test(sem) || !name || !email) {
      return { success: false, status: 'error', message: 'Select a semester and faculty member.' };
    }
    const mentorSheet = ensureMentorSheet_();
    const role = String(val_(p, ['role']) || 'Class Mentor').trim();
    let matchedRowIndex = 0;
    let existingValues = [];
    const lastRow = mentorSheet.getLastRow();
    if (lastRow >= 2) {
      const semesterValues = mentorSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let index = 0; index < semesterValues.length; index++) {
        const existingSem = String(semesterValues[index][0] || '').replace(/[^0-9]/g, '');
        if (existingSem === sem) {
          matchedRowIndex = index + 2;
          existingValues = mentorSheet.getRange(matchedRowIndex, 1, 1, MENTOR_HEADERS_.length).getValues()[0];
          break;
        }
      }
    }
    const row = [
      sem,
      name,
      role,
      email,
      phone,
      String(val_(p, ['cabin']) || existingValues[5] || '').trim(),
      String(val_(p, ['photoUrl', 'photo_url']) || existingValues[6] || '').trim()
    ];
    let updated = false;
    let rowIndex;
    if (matchedRowIndex > 0) {
      mentorSheet.getRange(matchedRowIndex, 1, 1, MENTOR_HEADERS_.length).setValues([row]);
      updated = true;
      rowIndex = matchedRowIndex;
    } else {
      mentorSheet.appendRow(row);
      rowIndex = mentorSheet.getLastRow();
    }
    invalidateSheetCache_(SHEET_NAMES.MENTORS);
    return {
      success: true,
      status: 'success',
      updated: updated,
      rowIndex: rowIndex,
      mentor: { sem: sem, name: name, role: role, email: email, phone: phone, cabin: row[5], photoUrl: row[6] },
      message: 'Mentor saved.'
    };
  }

  if (action === 'assignSubject') {
    requireHodAdmin_(session);
    const sem = normSemester_(val_(p, ['sem', 'semester']));
    const code = String(val_(p, ['code', 'subjectCode']) || '').trim().toUpperCase();
    const name = String(val_(p, ['name', 'subjectName']) || '').trim();
    const facultyEmail = String(val_(p, ['facultyEmail', 'email']) || '').trim().toLowerCase();
    const facultyName = String(val_(p, ['facultyName', 'faculty']) || '').trim();
    if (!/^[1-8]$/.test(sem) || !code || !name || !facultyEmail || !facultyName) {
      return { success: false, status: 'error', message: 'Semester, subject code, subject name, and faculty are required.' };
    }
    const subjectHeaders = ['Code', 'Name', 'Sem', 'FacultyId', 'FacultyName', 'FacultyEmail'];
    const currentSubject = readRows_(SHEET_NAMES.SUBJECTS).find(row =>
      normSemester_(val_(row, ['sem', 'semester'])) === sem &&
      normIdentity_(val_(row, ['code', 'subjectCode', 'subCode'])) === normIdentity_(code)
    ) || {};
    upsertRow_(SHEET_NAMES.SUBJECTS, subjectHeaders, Object.assign({}, currentSubject, {
      Code: code,
      Name: name,
      Sem: sem,
      FacultyId: val_(currentSubject, ['facultyId', 'loginId']) || '',
      FacultyName: facultyName,
      FacultyEmail: facultyEmail
    }), row => normSemester_(val_(row, ['sem', 'semester'])) === sem &&
      normIdentity_(val_(row, ['code', 'subjectCode', 'subCode'])) === normIdentity_(code));

    const assignmentHeaders = ['Semester', 'SubjectCode', 'SubjectName', 'FacultyEmail', 'FacultyName', 'FacultyId'];
    const currentAssignment = readRows_(SHEET_NAMES.ASSIGN_SUBJECTS).find(row =>
      normSemester_(val_(row, ['sem', 'semester'])) === sem &&
      normIdentity_(val_(row, ['subjectCode', 'code', 'subCode'])) === normIdentity_(code) &&
      normIdentity_(val_(row, ['facultyEmail', 'email'])) === normIdentity_(facultyEmail)
    ) || {};
    upsertRow_(SHEET_NAMES.ASSIGN_SUBJECTS, assignmentHeaders, Object.assign({}, currentAssignment, {
      Semester: sem,
      SubjectCode: code,
      SubjectName: name,
      FacultyEmail: facultyEmail,
      FacultyName: facultyName
    }), row => normSemester_(val_(row, ['sem', 'semester'])) === sem &&
      normIdentity_(val_(row, ['subjectCode', 'code', 'subCode'])) === normIdentity_(code) &&
      normIdentity_(val_(row, ['facultyEmail', 'email'])) === normIdentity_(facultyEmail));
    invalidateSheetCache_(SHEET_NAMES.SUBJECTS);
    invalidateSheetCache_(SHEET_NAMES.ASSIGN_SUBJECTS);
    invalidateSheetCache_(SHEET_NAMES.ASSIGN_SUB);
    return { success: true, status: 'success', message: 'Subject assigned.' };
  }

  if (action === 'getAllSubjects') {
    requireHodAdmin_(session);
    const sem = normSemester_(val_(p, ['sem', 'semester']));
    const subjects = readRows_(SHEET_NAMES.SUBJECTS)
      .concat(readRows_(SHEET_NAMES.ASSIGN_SUBJECTS), readRows_(SHEET_NAMES.ASSIGN_SUB))
      .map(formatSubject_).filter(subject =>
      sem === 'all' || !sem || !subject.sem || normSemester_(subject.sem) === sem
    ).filter((subject, index, list) => list.findIndex(candidate =>
      normIdentity_(candidate.code) === normIdentity_(subject.code) &&
      normSemester_(candidate.sem) === normSemester_(subject.sem)
    ) === index);
    return { success: true, status: 'success', subjects: subjects, items: subjects, data: subjects };
  }

  if (action === 'changePassword') {
    if (!session || !session.loginId) {
      return { success: false, status: 'error', message: 'Please log in again before changing your password.' };
    }
    const currentPassword = String(val_(p, ['currentPassword', 'oldPassword', 'currPassword', 'oldPwd', 'password']) || '').trim();
    const newPassword = String(val_(p, ['newPassword', 'password_new', 'newPwd']) || '').trim();
    const confirmPassword = String(val_(p, ['confirmPassword', 'repeatPassword']) || '').trim();
    const confirmationProvided = Object.keys(p || {}).some(key =>
      ['confirmpassword', 'repeatpassword'].indexOf(headerKey_(key)) >= 0
    );
    if (!currentPassword || !newPassword.trim() || newPassword.length < 8) {
      return { success: false, status: 'error', message: 'Enter your current password and a new password of at least 8 characters.' };
    }
    if (confirmationProvided && newPassword !== confirmPassword) {
      return { success: false, status: 'error', message: 'New passwords do not match.' };
    }

    const normalizeCredentialId = (value, type) =>
      type === 'enrollment' ? normIdentity_(value) : norm_(value);
    const addCredentialId = (list, type, value) => {
      const normalized = normalizeCredentialId(value, type);
      if (normalized) list.push({ type: type, value: normalized });
    };
    const requestEnrollment = val_(p, ['enrollment', 'rollNo', 'rollNumber']);
    const requestEmail = val_(p, ['email']);
    const requestUsername = val_(p, ['username', 'userName', 'userId', 'loginId', 'login_id', 'id']);
    const requestedIdentity = requestEnrollment
      ? { type: 'enrollment', value: normalizeCredentialId(requestEnrollment, 'enrollment') }
      : requestEmail
        ? { type: 'email', value: normalizeCredentialId(requestEmail, 'email') }
        : requestUsername
          ? { type: /@/.test(String(requestUsername)) ? 'email' : 'username',
              value: normalizeCredentialId(requestUsername, /@/.test(String(requestUsername)) ? 'email' : 'username') }
          : null;
    const sessionIds = [];
    addCredentialId(sessionIds, 'enrollment', session.enrollment);
    addCredentialId(sessionIds, 'email', session.email);
    addCredentialId(sessionIds, 'username', session.loginId);
    addCredentialId(sessionIds, 'username', session.username);
    addCredentialId(sessionIds, 'username', session.id);
    [session.loginId, session.username, session.id].forEach(value => {
      if (/@/.test(String(value || ''))) addCredentialId(sessionIds, 'email', value);
    });
    if (!sessionIds.length) {
      return { success: false, status: 'error', message: 'Please log in again before changing your password.' };
    }
    const matchesCredentialId = (ids, target) => !target || ids.some(id =>
      id.type === target.type && id.value === target.value
    );

    let matchedSessionAccount = false;
    let matchedRequestedAccount = false;
    const matchedRows = [];
    const credentialSheets = [];
    [SHEET_NAMES.USERS, SHEET_NAMES.STUDENTS_DB].forEach(sheetName => {
      const sheet = findExistingSheet_(sheetName);
      if (sheet && credentialSheets.indexOf(sheet.getName()) < 0) credentialSheets.push(sheet.getName());
    });

    credentialSheets.forEach(sheetName => {
      const sheet = findExistingSheet_(sheetName);
      if (!sheet || sheet.getLastColumn() < 1) return;
      invalidateSheetCache_(sheetName);
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      let passwordColumn = headers.findIndex(header => headerKey_(header) === 'password');
      if (passwordColumn < 0) {
        passwordColumn = headers.findIndex(header =>
          ['pass', 'pwd', 'userpassword', 'studentpassword'].indexOf(headerKey_(header)) >= 0
        );
      }
      const rows = readRows_(sheetName);
      rows.forEach(row => {
        const rowIds = [];
        addCredentialId(rowIds, 'enrollment',
          val_(row, ['enrollment', 'enrollmentno', 'enrollmentnumber', 'studentid', 'rollNo', 'rollNumber']));
        addCredentialId(rowIds, 'email', val_(row, ['email', 'mail', 'userEmail']));
        addCredentialId(rowIds, 'username', val_(row, ['username', 'userId', 'loginId', 'login_id', 'id', 'user']));
        const matchesSession = sessionIds.some(id => matchesCredentialId(rowIds, id));
        if (!matchesSession) return;
        matchedSessionAccount = true;
        if (matchesCredentialId(rowIds, requestedIdentity)) matchedRequestedAccount = true;
        matchedRows.push({
          sheet: sheet,
          row: row,
          passwordColumn: passwordColumn
        });
      });
    });

    if (!matchedSessionAccount) {
      return { success: false, status: 'error', message: 'The user account was not found.' };
    }
    if (requestedIdentity && !matchedRequestedAccount) {
      return { success: false, status: 'error', message: 'The user identifier does not match the logged-in account.' };
    }
    if (!matchedRows.length) {
      return { success: false, status: 'error', message: 'No matching user account was found.' };
    }

    const passwordRows = matchedRows.filter(match => match.passwordColumn >= 0);
    if (!passwordRows.length) {
      return { success: false, status: 'error', message: 'No password column was found for the matching user.' };
    }
    const currentPasswordMatches = passwordRows.some(match => {
      const storedPassword = match.sheet.getRange(match.row._rowIndex, match.passwordColumn + 1).getValue();
      return String(storedPassword === null || storedPassword === undefined ? '' : storedPassword).trim() === currentPassword;
    });
    if (!currentPasswordMatches) {
      return { success: false, status: 'error', message: 'Error: The current password is incorrect.' };
    }

    matchedRows.forEach(match => {
      let passwordColumn = match.passwordColumn;
      if (passwordColumn < 0) {
        passwordColumn = match.sheet.getLastColumn();
        match.sheet.getRange(1, passwordColumn + 1).setValue('Password');
      }
      match.sheet.getRange(match.row._rowIndex, passwordColumn + 1).setValue(newPassword);
      invalidateSheetCache_(match.sheet.getName());
    });
    return { success: true, status: 'success', message: 'Password updated successfully.' };
  }

  if (action === 'login' || action === 'verifyLogin') {
    const loginId = norm_(val_(p, [
      'username', 'loginid', 'login_id', 'enrollment', 'id', 'email', 'user', 'userid', 'user_id'
    ]));
    const password = String(val_(p, ['password', 'pass', 'pwd', 'user_password', 'student_password']) || '').trim();
    const users = getUsersAll_();

    const found = users.find(u => {
      const ids = [
        val_(u, ['loginid', 'login_id']),
        val_(u, ['id']),
        val_(u, ['username', 'user']),
        val_(u, ['enrollment', 'enrollmentno', 'enrollment_no']),
        val_(u, ['email', 'mail'])
      ].map(norm_).filter(Boolean);

      const pass = String(val_(u, ['password', 'pass', 'pwd', 'user_password', 'student_password']) || '').trim();
      return ids.indexOf(loginId) !== -1 && pass === password;
    });

    if (!found) {
      return {
        success: false,
        status: 'error',
        message: 'Invalid ID/Enrollment or password.'
      };
    }

    const sess = createSession_(found);
    const studentBundle = buildStudentBundle_(sess, p);

    return {
      success: true,
      status: 'success',
      token: sess.token,
      user: sess,
      student: studentBundle,
      performance: studentBundle.performance
    };
  }

  if (action === 'getMyProfile') {
    if (!session) throw new Error('Please log in to view your profile.');
    const profile = sessionRole_(session) === 'STUDENT'
      ? studentProfileForClient_(session.enrollment || session.loginId || session.id, session.name)
      : getProfileData_(session, p);
    return {
      success: true,
      status: 'success',
      profile: profile,
      user: profile,
      data: profile
    };
  }

  if (action === 'getProfileRequests') {
    if (!isHodAdminSession_(session) && sessionRole_(session) !== 'FACULTY') {
      throw new Error('Only HOD, Admin, or a class mentor can review student profiles.');
    }
    const allowedSemesters = isHodAdminSession_(session) ? null : mentorSemestersForSession_(session);
    const requests = readRows_(SHEET_NAMES.PROFILE_REQUESTS).map(formatProfileRequest_).filter(request =>
      request.status === 'Pending' &&
      (!allowedSemesters || allowedSemesters.indexOf(normSemester_(request.sem)) >= 0)
    ).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return { success: true, status: 'success', items: requests, data: requests };
  }

  if (action === 'getStudentProfile') {
    if (!session || !/^(HOD|ADMIN|FACULTY)$/.test(sessionRole_(session))) {
      throw new Error('Only HOD, Admin, or an assigned class mentor can view student profiles.');
    }
    const enrollment = String(val_(p, ['enr', 'enrollment', 'enrollmentNo', 'studentId']) || '').trim();
    if (!enrollment) throw new Error('Enter a student enrollment number.');
    const profile = studentProfileForClient_(enrollment, '');
    if (!canManageStudentSemester_(session, profile.sem)) {
      throw new Error('You are not assigned to manage this student profile.');
    }
    return Object.assign({ success: true, status: 'success' }, profile, { data: profile });
  }

  if (action === 'saveProfileChanges') {
    if (!session || sessionRole_(session) !== 'STUDENT') {
      throw new Error('Only students can submit profile changes.');
    }
    const enrollment = session.enrollment || session.loginId || session.id;
    const profile = studentProfileForClient_(enrollment, session.name);
    const submitted = p && p.changes && typeof p.changes === 'object' && !Array.isArray(p.changes)
      ? p.changes : {};
    const changes = {};
    Object.keys(submitted).forEach(key => {
      const field = profile.meta.find(item => headerKey_(item.k) === headerKey_(key));
      if (!field || !field.e) throw new Error('The field "' + key + '" cannot be edited.');
      const next = String(submitted[key] === null || submitted[key] === undefined ? '' : submitted[key]).trim();
      if (next.length > 2000) throw new Error('Profile values must be 2000 characters or fewer.');
      const previous = profile.values[field.k] === null || profile.values[field.k] === undefined
        ? '' : String(profile.values[field.k]);
      if (next !== previous) changes[field.k] = { old: previous, nw: next, l: field.l };
    });
    if (!Object.keys(changes).length) throw new Error('No profile changes were provided.');
    const headers = ['Id', 'Enrollment', 'StudentName', 'Sem', 'Date', 'Status', 'Changes', 'Remark', 'ReviewedBy'];
    const pending = readRows_(SHEET_NAMES.PROFILE_REQUESTS).find(row =>
      normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid'])) === normIdentity_(enrollment) &&
      /^pending$/i.test(val_(row, ['status']))
    ) || {};
    const id = val_(pending, ['id', 'requestid']) || ('PFR-' + Utilities.getUuid());
    const row = Object.assign({}, pending, {
      Id: id,
      Enrollment: enrollment,
      StudentName: profile.name,
      Sem: profile.sem,
      Date: new Date().toISOString(),
      Status: 'Pending',
      Changes: JSON.stringify(changes),
      Remark: '',
      ReviewedBy: ''
    });
    upsertRow_(SHEET_NAMES.PROFILE_REQUESTS, headers, row, current =>
      val_(current, ['id', 'requestid']) === id
    );
    return { success: true, status: 'success', id: id, message: 'Profile changes submitted for approval.' };
  }

  if (action === 'uploadStudentFile') {
    if (!session || sessionRole_(session) !== 'STUDENT') {
      throw new Error('Only students can upload profile files.');
    }
    const enrollment = session.enrollment || session.loginId || session.id;
    const profile = studentProfileForClient_(enrollment, session.name);
    const category = String(val_(p, ['cat', 'category', 'type']) || 'Other').trim();
    const title = String(val_(p, ['title', 'name']) || '').trim();
    let link = extractUrl_(val_(p, ['link', 'url']) || '');
    if (!title || title.length > 150) throw new Error('Enter a title of 150 characters or fewer.');
    if (link && !/^https:\/\//i.test(link)) throw new Error('The link must start with https://.');
    const encoded = String(val_(p, ['data', 'fileData']) || '');
    if (encoded) {
      const fileName = String(val_(p, ['fname', 'fileName']) || title).replace(/[\\/:*?"<>|]/g, '_');
      let mime = String(val_(p, ['mime', 'mimeType']) || '').toLowerCase();
      const allowedMime = ['application/pdf', 'image/jpeg', 'image/png'];
      const extension = fileName.toLowerCase().split('.').pop();
      const inferredMime = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }[extension] || '';
      if (allowedMime.indexOf(mime) < 0) mime = inferredMime;
      if (allowedMime.indexOf(mime) < 0) throw new Error('Only PDF, JPG, and PNG files are supported.');
      if (encoded.length > 5600000) throw new Error('Files must be 4 MB or smaller.');
      const bytes = Utilities.base64Decode(encoded);
      if (bytes.length > 4 * 1024 * 1024) throw new Error('Files must be 4 MB or smaller.');
      const file = DriveApp.createFile(Utilities.newBlob(bytes, mime, fileName));
      try {
        shareProfileFileWithReviewers_(file, profile.sem, session.email);
        link = file.getUrl();
      } catch (error) {
        file.setTrashed(true);
        throw new Error('Could not share the uploaded file with your mentor/HOD: ' + error.message);
      }
    }
    if (!link) throw new Error('Choose a file or provide a secure HTTPS link.');
    const id = 'PF-' + Utilities.getUuid();
    const date = new Date().toISOString();
    const row = {
      Id: id,
      Enrollment: enrollment,
      StudentName: profile.name,
      Sem: profile.sem,
      Category: category,
      Title: title,
      Link: link,
      Date: date,
      Status: 'Pending',
      ReviewedBy: '',
      Remark: ''
    };
    upsertRow_(SHEET_NAMES.PROFILE_FILES,
      ['Id', 'Enrollment', 'StudentName', 'Sem', 'Category', 'Title', 'Link', 'Date', 'Status', 'ReviewedBy', 'Remark'],
      row, existing => normIdentity_(val_(existing, ['id'])) === normIdentity_(id));
    return { success: true, status: 'success', id: id, link: link, message: 'Profile file uploaded.' };
  }

  if (action === 'reviewProfileRequest') {
    if (!session || !/^(HOD|ADMIN|FACULTY)$/.test(sessionRole_(session))) {
      throw new Error('Only HOD, Admin, or a class mentor can review profile requests.');
    }
    const id = String(val_(p, ['id', 'requestId']) || '').trim();
    const decision = String(val_(p, ['decision', 'status']) || '').trim();
    const remark = String(val_(p, ['remark', 'remarks']) || '').trim();
    if (!/^(Approved|Rejected)$/i.test(decision)) throw new Error('Choose Approved or Rejected.');
    if (/^Rejected$/i.test(decision) && !remark) throw new Error('A reason is required to reject a profile request.');
    const request = profileRequestForReview_(id);
    if (!request) throw new Error('The profile request was not found.');
    const sem = val_(request, ['sem', 'semester']);
    if (!canManageStudentSemester_(session, sem)) throw new Error('You are not assigned to review this student profile.');
    const changes = parseJsonObject_(val_(request, ['changes']));
    if (/^Approved$/i.test(decision)) {
      const enrollment = val_(request, ['enrollment', 'enrollmentno', 'studentid']);
      const studentProfile = studentProfileForClient_(enrollment, val_(request, ['studentname']));
      const studentRecord = findStudentRecordRow_(enrollment);
      if (!studentRecord) throw new Error('The student record was not found.');
      const updates = {};
      Object.keys(changes).forEach(key => {
        const field = studentProfile.meta.find(item => headerKey_(item.k) === headerKey_(key));
        if (profileFieldIsProtected_(key) || !field || !field.e) {
          throw new Error('A locked student field cannot be changed.');
        }
        updates[field.k] = changes[key] && changes[key].nw !== undefined ? changes[key].nw : '';
      });
      if (Object.keys(updates).length) updateRowFields_(studentRecord.sheetName, studentRecord.row._rowIndex, updates);
    }
    getSheetSafe_(SHEET_NAMES.PROFILE_REQUESTS,
      ['Id', 'Enrollment', 'StudentName', 'Sem', 'Date', 'Status', 'Changes', 'Remark', 'ReviewedBy']);
    updateRowFields_(SHEET_NAMES.PROFILE_REQUESTS, request._rowIndex, {
      Status: /^Approved$/i.test(decision) ? 'Approved' : 'Rejected',
      Remark: remark,
      ReviewedBy: session.name || session.email || session.loginId || '',
      ReviewedAt: new Date().toISOString()
    });
    return { success: true, status: 'success', message: 'Profile request ' + decision.toLowerCase() + '.' };
  }

  if (action === 'reviewFile') {
    if (!session || !/^(HOD|ADMIN|FACULTY)$/.test(sessionRole_(session))) {
      throw new Error('Only HOD, Admin, or a class mentor can review profile files.');
    }
    const id = String(val_(p, ['id', 'fileId']) || '').trim();
    const decision = String(val_(p, ['decision', 'status']) || '').trim();
    const remark = String(val_(p, ['remark', 'remarks']) || '').trim();
    if (!/^(Verified|Rejected)$/i.test(decision)) throw new Error('Choose Verified or Rejected.');
    if (/^Rejected$/i.test(decision) && !remark) throw new Error('A reason is required to reject a file.');
    const file = profileFileForReview_(id);
    if (!file) throw new Error('The profile file was not found.');
    if (!canManageStudentSemester_(session, val_(file, ['sem', 'semester']))) {
      throw new Error('You are not assigned to review this student file.');
    }
    getSheetSafe_(SHEET_NAMES.PROFILE_FILES,
      ['Id', 'Enrollment', 'StudentName', 'Sem', 'Category', 'Title', 'Link', 'Date', 'Status', 'ReviewedBy', 'Remark', 'ReviewedAt']);
    updateRowFields_(SHEET_NAMES.PROFILE_FILES, file._rowIndex, {
      Status: /^Verified$/i.test(decision) ? 'Verified' : 'Rejected',
      Remark: remark,
      ReviewedBy: session.name || session.email || session.loginId || '',
      ReviewedAt: new Date().toISOString()
    });
    return { success: true, status: 'success', message: 'Profile file ' + decision.toLowerCase() + '.' };
  }

  if (action === 'getStudentPerformance') {
    const bundle = buildStudentBundle_(session, p);
    return {
      success: true,
      status: 'success',
      student: bundle,
      details: bundle.details,
      performance: bundle.performance,
      marks: bundle.performance,
      items: bundle.performance,
      data: bundle
    };
  }

  if (action === 'getSchemeSyllabus') {
    const schemeSyllabus = getSchemeSyllabusItems_(p);
    return {
      success: true,
      status: 'success',
      publicAccess: true,
      schemeSyllabus: schemeSyllabus,
      items: schemeSyllabus,
      data: schemeSyllabus
    };
  }

  if (action === 'getPublicMaterials') {
    const materials = getPublicMaterialsItems_(p);
    return {
      success: true,
      status: 'success',
      publicAccess: true,
      materials: materials,
      items: materials,
      data: materials
    };
  }

  if (action === 'getPublicStudyResources') {
    const schemeSyllabus = getSchemeSyllabusItems_({});
    const materials = getPublicMaterialsItems_({});
    return {
      success: true,
      status: 'success',
      publicAccess: true,
      schemeSyllabus: schemeSyllabus,
      materials: materials,
      items: {
        schemeSyllabus: schemeSyllabus,
        materials: materials
      },
      data: {
        schemeSyllabus: schemeSyllabus,
        materials: materials
      }
    };
  }

  if (
    action === 'getPortalSection' ||
    action === 'getPortalResources' ||
    action === 'getTimetable' ||
    action === 'getEvents' ||
    action === 'getProjects' ||
    action === 'getAcademicCalendar' ||
    action === 'getTP' ||
    action === 'getCoPoPso'
  ) {
    const sectionName = action === 'getPortalSection' || action === 'getPortalResources'
      ? val_(p, ['section', 'tab', 'sheet'])
      : action.replace(/^get/i, '');
    const sheetName = resolveSheetNameForSection_(sectionName);
    const rows = readRows_(sheetName, ['id', 'branch', 'sem', 'title', 'date', 'link', 'status', 'notes'])
      .map(formatGenericPortalRow_);
    return {
      success: true,
      status: 'success',
      publicAccess: true,
      section: sectionName,
      items: rows,
      data: rows
    };
  }

  if (action === 'bootstrap') {
    const sem = normSemester_(val_(p, ['sem', 'semester']) || (session ? session.semester : ''));
    const subjects = readRows_(SHEET_NAMES.SUBJECTS, ['code', 'name', 'sem', 'facultyId', 'facultyName', 'facultyEmail'])
      .map(formatSubject_)
      .filter(s => sem === 'all' || !s.sem || normSemester_(s.sem) === sem);
    const materials = getPublicMaterialsItems_(p);
    return {
      success: true,
      status: 'success',
      subjects: subjects,
      materials: materials,
      items: materials,
      data: materials
    };
  }

  if (action === 'addMaterial' || action === 'submitMaterial') {
    if (!session || !/^(FACULTY|HOD|ADMIN)$/.test(sessionRole_(session))) {
      throw new Error('Please log in with a faculty account before uploading materials.');
    }
    const id = val_(p, ['id']) || ('MAT-' + Date.now());
    const timestamp = val_(p, ['timestamp']) || new Date().toISOString().slice(0, 10);
    const subjectCode = val_(p, ['subjectCode', 'code', 'subject', 'sub']);
    const assignedSubject = readRows_(SHEET_NAMES.SUBJECTS).map(formatSubject_).find(subject =>
      normIdentity_(subject.code) === normIdentity_(subjectCode)
    ) || {};
    const sem = val_(p, ['sem', 'semester']) || assignedSubject.sem || session.semester || '';
    const subjectName = val_(p, ['subjectName', 'subName']) || assignedSubject.name || '';
    const category = val_(p, ['category', 'type', 'cat']) || 'Other Materials';
    const title = val_(p, ['title', 'name', 'topic']) || subjectCode || 'Study Material';
    const cleanLink = materialLink_(p, val_(p, ['link', 'url', 'driveLink', 'fileUrl']));
    const facultyEmail = val_(p, ['facultyEmail', 'email']) || (session ? session.email : '');
    const description = val_(p, ['description', 'details']) || '';
    const uploadedBy = val_(p, ['uploadedBy', 'facultyName']) || (session ? session.name : 'Faculty');
    const targetSheet = chooseWriteSheet_(SHEET_NAMES.SUBJECT_DATA, SHEET_NAMES.MATERIALS);
    const isSubjectData = sheetNameKey_(targetSheet) === sheetNameKey_(SHEET_NAMES.SUBJECT_DATA);
    const headers = isSubjectData
      ? ['Timestamp', 'FacultyEmail', 'FacultyName', 'Semester', 'SubjectCode', 'SubjectName', 'Category', 'Title', 'Link', 'Description']
      : ['id', 'timestamp', 'sem', 'subjectCode', 'category', 'title', 'link', 'uploadedBy', 'facultyEmail', 'description'];
    const rowObj = {
      id: id,
      timestamp: timestamp,
      Timestamp: timestamp,
      sem: sem,
      Semester: sem,
      subjectCode: subjectCode,
      SubjectCode: subjectCode,
      subjectName: subjectName,
      SubjectName: subjectName,
      category: category,
      Category: category,
      title: title,
      Title: title,
      link: cleanLink,
      Link: cleanLink,
      uploadedBy: uploadedBy,
      facultyEmail: facultyEmail,
      FacultyEmail: facultyEmail,
      facultyName: uploadedBy,
      FacultyName: uploadedBy,
      description: description,
      Description: description
    };

    upsertRow_(targetSheet, headers, rowObj, existing => {
      const exId = norm_(val_(existing, ['id']));
      if (exId && exId === norm_(id)) return true;
      return normIdentity_(val_(existing, ['subjectcode', 'code'])) === normIdentity_(subjectCode) &&
        norm_(val_(existing, ['category', 'type'])) === norm_(category) &&
        norm_(val_(existing, ['link', 'url'])) === norm_(cleanLink);
    });
    invalidateSheetCache_(SHEET_NAMES.SUBJECT_DATA);
    invalidateSheetCache_(SHEET_NAMES.MATERIALS);

    return {
      success: true,
      status: 'success',
      id: id,
      message: 'Material saved.'
    };
  }

  if (action === 'getMentors') {
    const data = getMentorData_(p);
    return {
      success: true,
      status: 'success',
      mentor: data.mentor,
      mentors: data.mentors,
      hod: data.hod,
      items: data.mentors,
      data: data
    };
  }

  if (action === 'getAnnouncements') {
    const requestedSem = val_(p, ['sem', 'semester']);
    const sem = normSemester_(requestedSem || (session && session.role === 'STUDENT' ? session.semester : ''));
    const rows = readRows_(SHEET_NAMES.ANNOUNCEMENTS, ['id', 'date', 'sem', 'title', 'message', 'link', 'postedBy'])
      .map(formatAnnouncement_);
    const list = rows.filter(a => {
      const rSem = normSemester_(a.sem);
      return sem === 'all' || !rSem || rSem === 'all' || rSem === sem;
    });
    const role = sessionRole_(session);
    const canPost = {
      all: isHodAdminSession_(session),
      sems: isHodAdminSession_(session)
        ? ['1', '2', '3', '4', '5', '6', '7', '8']
        : role === 'FACULTY' ? mentorSemestersForSession_(session) : []
    };
    return {
      success: true,
      status: 'success',
      announcements: list,
      items: list,
      canPost: canPost,
      data: { announcements: list, canPost: canPost }
    };
  }

  if (action === 'postAnnouncement') {
    const sem = String(val_(p, ['sem', 'semester']) || '').trim().toUpperCase();
    const title = String(val_(p, ['title', 'subject']) || '').trim();
    const message = String(val_(p, ['message', 'content', 'body']) || '').trim();
    const link = extractUrl_(val_(p, ['link', 'url']) || '');
    if (!session || !sessionRole_(session)) throw new Error('Please log in before posting an announcement.');
    const allowed = isHodAdminSession_(session)
      ? sem === 'ALL' || /^[1-8]$/.test(sem)
      : sessionRole_(session) === 'FACULTY' &&
        mentorSemestersForSession_(session).indexOf(normSemester_(sem)) >= 0;
    if (!allowed) throw new Error('You are not allowed to post announcements for that semester.');
    if (!title || !message) throw new Error('Enter an announcement title and message.');
    if (link && !/^https?:\/\//i.test(link)) throw new Error('The announcement link must be a valid URL.');
    const id = 'ANN-' + Utilities.getUuid();
    const date = new Date().toISOString();
    const row = {
      id: id,
      Date: date,
      Sem: sem,
      Title: title,
      Message: message,
      Link: link,
      PostedBy: session.name || session.loginId || '',
      FacultyEmail: session.email || ''
    };
    upsertRow_(SHEET_NAMES.ANNOUNCEMENTS,
      ['id', 'Date', 'Sem', 'Title', 'Message', 'Link', 'PostedBy', 'FacultyEmail'],
      row, existing => norm_(val_(existing, ['id'])) === norm_(id));
    invalidateSheetCache_(SHEET_NAMES.ANNOUNCEMENTS);
    return { success: true, status: 'success', id: id, message: 'Announcement posted.' };
  }

  if (action === 'getTasks') {
    const requestedSem = val_(p, ['sem', 'semester']);
    const sem = normSemester_(requestedSem || (session && session.role === 'STUDENT' ? session.semester : ''));
    const rows = readRows_(SHEET_NAMES.TASKS, [
      'TaskID', 'Date', 'AssignedBy', 'FacultyEmail', 'Title', 'Description', 'DueDate', 'Status'
    ])
      .map(formatTask_);
    let list = rows.filter(t => {
      const rSem = normSemester_(t.sem);
      return sem === 'all' || !rSem || rSem === 'all' || rSem === sem;
    });
    const role = String(val_(p, ['role']) || (session && session.role) || '').toUpperCase();
    const facultyEmail = normIdentity_(val_(p, ['facultyEmail', 'email']) || (session && session.email));
    if (role === 'FACULTY' && facultyEmail && list.some(task => task.email)) {
      list = list.filter(task => normIdentity_(task.email) === facultyEmail);
    }
    return {
      success: true,
      status: 'success',
      tasks: list,
      items: list,
      data: list
    };
  }

  if (action === 'getAssignedSubjects' && session && String(session.role || '').toUpperCase() === 'STUDENT') {
    const subjects = courseRowsForStudentWithExamSubjects_(session);
    return {
      success: true,
      status: 'success',
      subjects: subjects,
      courses: subjects,
      items: subjects,
      data: subjects
    };
  }

  if (action === 'getSubjectMaterials' || action === 'getAssignedSubjects' || action === 'getFacultySubjects') {
    const semFilter = normSemester_(val_(p, ['sem', 'semester']));
    const fid = val_(p, ['facultyId', 'loginId', 'id']) || (session ? (session.loginId || session.id) : '');
    const fname = val_(p, ['facultyName', 'faculty']) || (session ? session.name : '');
    const femail = val_(p, ['facultyEmail', 'email']) || (session && session.email) ||
      getFacultyEmailForUser_({ loginId: fid, name: fname });
    const facultyKeys = [fid, fname, femail].map(normIdentity_).filter(Boolean);

    const combinedAssigned = readRows_(SHEET_NAMES.ASSIGN_SUBJECTS)
      .concat(readRows_(SHEET_NAMES.ASSIGN_SUB), readRows_(SHEET_NAMES.COURSES_ASSIGNED));

    const subjectRows = readRows_(SHEET_NAMES.SUBJECTS).map(formatSubject_);
    const materialRows = getPublicMaterialsItems_(p);

    const matchedAssigned = combinedAssigned.filter(r => {
      const rFid = normIdentity_(val_(r, ['facultyid', 'loginid', 'teacherid', 'employeeid', 'userid', 'assignedto', 'id', 'user']));
      const rFname = normIdentity_(val_(r, ['facultyname', 'faculty', 'instructor', 'teacher', 'teachername', 'instructorname', 'assignedfaculty']));
      const rFemail = normIdentity_(val_(r, ['facultyemail', 'email', 'teacheremail', 'instructoremail']));
      const rSem = normSemester_(val_(r, ['sem', 'semester']));
      const facOk = !facultyKeys.length || facultyKeys.some(key =>
        key === rFid || key === rFemail || (rFname && (rFname.indexOf(key) !== -1 || key.indexOf(rFname) !== -1))
      );
      const semOk = semFilter === 'all' || !rSem || rSem === 'all' || rSem === semFilter;
      return facOk && semOk;
    });

    const sourceList = matchedAssigned.length
      ? matchedAssigned.map(r => {
          const code = val_(r, ['subjectcode', 'code', 'subcode', 'subject', 'coursecode']);
          const subMatch = subjectRows.find(s => norm_(s.code) === norm_(code)) || {};
          const name = val_(r, ['subjectname', 'name', 'title', 'subjecttitle', 'course']) || subMatch.name || code;
          const sem = val_(r, ['sem', 'semester']) || subMatch.sem || '';
          const rowEmail = val_(r, ['facultyemail', 'email', 'teacheremail', 'instructoremail']);
          const facultyName = val_(r, ['facultyname', 'faculty', 'teachername', 'instructorname']) ||
            subMatch.facultyName || (rowEmail && normIdentity_(rowEmail) === normIdentity_(femail) ? fname : '') ||
            (session ? session.name : '');
          const subMats = materialRows.filter(m => materialMatchesSubject_(m, code, name) &&
            (!sem || !m.sem || normSemester_(m.sem) === normSemester_(sem)));
          return {
            id: code || name,
            code: code,
            subjectCode: code,
            name: name,
            subjectName: name,
            title: name,
            sem: sem,
            semester: sem,
            facultyId: val_(r, ['facultyid', 'loginid', 'teacherid', 'employeeid']) || fid,
            facultyName: facultyName,
            facultyEmail: rowEmail || subMatch.facultyEmail || femail,
            materials: subMats
          };
        })
      : subjectRows.filter(s => {
          const subjectFacultyKeys = [s.facultyId, s.facultyName, s.facultyEmail].map(normIdentity_).filter(Boolean);
          const semOk = semFilter === 'all' || !s.sem || normSemester_(s.sem) === semFilter;
          const facOk = !facultyKeys.length || facultyKeys.some(key =>
            subjectFacultyKeys.some(subjectKey =>
              subjectKey === key || (subjectKey && subjectKey.indexOf(key) !== -1) || (key && key.indexOf(subjectKey) !== -1)
            )
          );
          return semOk && facOk;
        }).map(s => {
          const subMats = materialRows.filter(m => materialMatchesSubject_(m, s.code, s.name) &&
            (!s.sem || !m.sem || normSemester_(m.sem) === normSemester_(s.sem)));
          return Object.assign({}, s, { materials: subMats });
        });
    const uniqueSubjects = sourceList.filter((subject, index) =>
      sourceList.findIndex(candidate =>
        normIdentity_(candidate.code) === normIdentity_(subject.code) &&
        normSemester_(candidate.sem) === normSemester_(subject.sem)
      ) === index
    );

    return {
      success: true,
      status: 'success',
      subjects: uniqueSubjects,
      courses: uniqueSubjects,
      materials: materialRows,
      items: uniqueSubjects,
      data: uniqueSubjects
    };
  }

  if (action === 'getFacultyData') {
    requireHodAdmin_(session);
    const email = normIdentity_(val_(p, ['email', 'facultyEmail']));
    if (!email) throw new Error('Select a faculty email address.');
    const materials = getMaterialRows_({}).filter(row =>
      normIdentity_(row.facultyEmail) === email
    ).slice(-1000);
    const progress = readRows_(SHEET_NAMES.DAILY_PROGRESS).concat(readRows_(SHEET_NAMES.DPR))
      .map(formatDpr_).filter(row => normIdentity_(row.facultyEmail || row.email) === email)
      .slice(-1000);
    return {
      success: true,
      status: 'success',
      materials: materials,
      progress: progress,
      data: { materials: materials, progress: progress }
    };
  }

  if (action === 'getFDPR' || action === 'getDPR') {
    const semFilter = normSemester_(val_(p, ['sem', 'semester']));
    const subFilter = normIdentity_(val_(p, ['subjectCode', 'subject', 'code', 'sub']));
    const role = String(val_(p, ['role']) || (session && session.role) || '').trim().toUpperCase();
    const facultyFilters = /^(HOD|ADMIN)$/.test(role) ? [] : [
      val_(p, ['facultyId', 'loginId', 'id']),
      val_(p, ['facultyName', 'faculty']),
      val_(p, ['facultyEmail', 'email']),
      session && (session.loginId || session.id),
      session && session.name,
      session && session.email
    ].map(normIdentity_).filter(Boolean);

    const formattedRows = readRows_(SHEET_NAMES.DAILY_PROGRESS)
      .concat(readRows_(SHEET_NAMES.DPR))
      .map(formatDpr_);
    const seenReports = {};
    const allFormatted = formattedRows.filter(row => {
      const key = [
        norm_(row.date),
        normIdentity_(row.facultyEmail || row.facultyName),
        normIdentity_(row.subjectCode),
        norm_(row.lecture),
        norm_(row.topics),
        norm_(row.remark)
      ].join('|');
      if (seenReports[key]) return false;
      seenReports[key] = true;
      return true;
    });

    const baseFiltered = allFormatted.filter(r => {
      if (semFilter !== 'all' && r.sem && normSemester_(r.sem) !== semFilter) return false;
      const rowSubject = normIdentity_(r.subjectCode || r.subject);
      if (subFilter && subFilter !== 'all' && rowSubject.indexOf(subFilter) === -1) return false;
      return true;
    });

    let rows = baseFiltered;
    if (facultyFilters.length) {
      const facMatched = baseFiltered.filter(r => {
        const rowValues = [
          normIdentity_(r.facultyName),
          normIdentity_(r.facultyEmail),
          normIdentity_(val_(r, ['facultyid', 'loginid', 'teacherid', 'employeeid', 'userid']))
        ].filter(Boolean);
        return facultyFilters.some(key => rowValues.some(value =>
          value === key || value.indexOf(key) !== -1 || key.indexOf(value) !== -1
        ));
      });
      if (facMatched.length > 0) {
        rows = facMatched;
      }
    }

    return {
      success: true,
      status: 'success',
      dpr: rows,
      fdpr: rows,
      items: rows,
      data: rows
    };
  }

  if (action === 'addTask' || action === 'assignTask') {
    requireHodAdmin_(session);
    const headers = ['TaskID', 'Date', 'AssignedBy', 'FacultyEmail', 'Title', 'Description', 'DueDate', 'Status'];
    const id = val_(p, ['taskId', 'id']) || ('TSK-' + Date.now());
    const date = val_(p, ['date']) || new Date().toISOString().slice(0, 10);
    const sem = val_(p, ['sem', 'semester']) || 'ALL';
    const title = val_(p, ['title', 'task', 'name']) || 'Task';
    const description = val_(p, ['description', 'desc', 'details']) || '';
    const dueDate = val_(p, ['dueDate', 'due_date', 'due']) || '';
    const status = val_(p, ['status']) || 'Pending';
    const assignedBy = val_(p, ['assignedBy', 'assigned_by']) || (session ? session.name : 'Department');
    const facultyEmail = val_(p, ['facultyEmail', 'email', 'assignee', 'assignedTo']) || '';

    const rowObj = {
      TaskID: id,
      id: id,
      Date: date,
      date: date,
      sem: sem,
      AssignedBy: assignedBy,
      FacultyEmail: facultyEmail,
      assignee: facultyEmail,
      Title: title,
      title: title,
      Description: description,
      description: description,
      DueDate: dueDate,
      dueDate: dueDate,
      Status: status,
      status: status,
      assignedBy: assignedBy
    };

    const taskSheet = chooseWriteSheet_(SHEET_NAMES.TASKS);
    upsertRow_(taskSheet, headers, rowObj, existing => {
      const exId = norm_(val_(existing, ['taskId', 'id']));
      if (exId && exId === norm_(id)) return true;
      return norm_(val_(existing, ['title'])) === norm_(title) &&
        norm_(val_(existing, ['duedate', 'due'])) === norm_(dueDate);
    });
    invalidateSheetCache_(SHEET_NAMES.TASKS);

    return {
      success: true,
      status: 'success',
      id: id,
      message: 'Task saved.'
    };
  }

  if (action === 'submitTask') {
    if (!session || sessionRole_(session) !== 'FACULTY') {
      throw new Error('Only the assigned faculty member can submit a task.');
    }
    const id = String(val_(p, ['id', 'taskId', 'taskID']) || '').trim();
    const text = String(val_(p, ['text', 'submission', 'response']) || '').trim();
    const link = extractUrl_(val_(p, ['link', 'url']) || '');
    if (!id || !text) throw new Error('A task and submission description are required.');
    if (link && !/^https?:\/\//i.test(link)) throw new Error('The submission link must be a valid URL.');
    const headers = ['TaskID', 'Date', 'AssignedBy', 'FacultyEmail', 'Title', 'Description', 'DueDate', 'Status',
      'SubmissionText', 'SubmissionLink', 'SubmittedAt'];
    const task = readRows_(SHEET_NAMES.TASKS, headers).find(row =>
      normIdentity_(val_(row, ['taskId', 'id'])) === normIdentity_(id)
    );
    if (!task) throw new Error('The assigned task was not found.');
    if (normIdentity_(val_(task, ['facultyEmail', 'email'])) !== normIdentity_(session.email)) {
      throw new Error('This task is not assigned to your account.');
    }
    if (/^submitted$/i.test(val_(task, ['status']))) {
      throw new Error('This task has already been submitted.');
    }
    getSheetSafe_(SHEET_NAMES.TASKS, headers);
    updateRowFields_(SHEET_NAMES.TASKS, task._rowIndex, {
      Status: 'Submitted',
      SubmissionText: text,
      SubmissionLink: link,
      SubmittedAt: new Date().toISOString()
    });
    return { success: true, status: 'success', message: 'Task submitted.' };
  }

  if (action === 'submitDPR' || action === 'addDPR') {
    if (!session || !/^(FACULTY|HOD|ADMIN)$/.test(sessionRole_(session))) {
      throw new Error('Please log in with a faculty account before submitting DPR.');
    }
    const targetSheet = chooseWriteSheet_(SHEET_NAMES.DAILY_PROGRESS, SHEET_NAMES.DPR);
    const isDailyProgress = sheetNameKey_(targetSheet) === sheetNameKey_(SHEET_NAMES.DAILY_PROGRESS);
    const headers = isDailyProgress
      ? ['Timestamp', 'Date', 'FacultyEmail', 'FacultyName', 'SubjectCode', 'SubjectName', 'Semester', 'Lecture', 'Topics', 'Remark']
      : ['id', 'date', 'sem', 'subjectCode', 'lecture', 'topics', 'facultyEmail', 'facultyName'];
    const timestampVal = val_(p, ['timestamp']) || new Date().toISOString();
    const dateVal = val_(p, ['date']) || new Date().toISOString().slice(0, 10);
    const semVal = val_(p, ['sem', 'semester']) || session.semester || '5';
    const subVal = val_(p, ['subjectCode', 'subject', 'code', 'sub']);
    const subjectName = val_(p, ['subjectName', 'subName']) ||
      val_(readRows_(SHEET_NAMES.SUBJECTS).find(row =>
        normIdentity_(val_(row, ['subjectCode', 'code', 'subCode'])) === normIdentity_(subVal)
      ) || {}, ['subjectName', 'name', 'title']);
    const lecVal = val_(p, ['lecture', 'time', 'room']) || '';
    const topVal = val_(p, ['topics', 'topic', 'top']) || '';
    const remarkVal = val_(p, ['remark', 'remarks']) || '';
    const idVal = val_(p, ['id']) || ('DPR-' + dateVal + '-' + semVal + '-' + subVal + '-' + lecVal);
    const facultyEmail = val_(p, ['facultyEmail', 'faculty_email']) || (session ? session.email : '');
    const facultyName = val_(p, ['facultyName', 'faculty_name']) || (session ? session.name : '');

    const rowObj = {
      id: idVal,
      timestamp: timestampVal,
      Timestamp: timestampVal,
      date: dateVal,
      Date: dateVal,
      sem: semVal,
      Semester: semVal,
      subjectCode: subVal,
      SubjectCode: subVal,
      SubjectName: subjectName,
      lecture: lecVal,
      Lecture: lecVal,
      topics: topVal,
      Topics: topVal,
      Remark: remarkVal,
      facultyEmail: facultyEmail,
      FacultyEmail: facultyEmail,
      facultyName: facultyName,
      FacultyName: facultyName
    };

    upsertRow_(targetSheet, headers, rowObj, existing => {
      const exId = norm_(val_(existing, ['id']));
      if (exId && exId === norm_(idVal)) return true;
      return norm_(val_(existing, ['date'])) === norm_(dateVal) &&
        norm_(val_(existing, ['sem'])) === norm_(semVal) &&
        norm_(val_(existing, ['subjectcode', 'subject'])) === norm_(subVal) &&
        norm_(val_(existing, ['lecture'])) === norm_(lecVal);
    });
    invalidateSheetCache_(SHEET_NAMES.DAILY_PROGRESS);
    invalidateSheetCache_(SHEET_NAMES.DPR);

    return {
      success: true,
      status: 'success',
      id: idVal,
      message: 'DPR saved.'
    };
  }

  if (action === 'debugSheetData') {
    const role = String(session && session.role || '').toUpperCase();
    if (role !== 'HOD' && role !== 'ADMIN') {
      return {
        success: false,
        status: 'error',
        message: 'Only HOD or Admin can inspect sheet diagnostics.'
      };
    }
    const ss = openDb_();
    const sheetNames = ss.getSheets().map(sh => sh.getName());
    const summary = {};

    sheetNames.forEach(name => {
      const sh = ss.getSheetByName(name);
      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      const headers = (lastRow >= 1 && lastCol >= 1)
        ? sh.getRange(1, 1, 1, lastCol).getValues()[0]
        : [];
      const sampleRow = (lastRow >= 2 && lastCol >= 1)
        ? sh.getRange(2, 1, 1, lastCol).getValues()[0]
        : [];
      const safeSample = sampleRow.map((value, index) =>
        /password|token|secret/i.test(String(headers[index] || '')) ? '[redacted]' : value
      );
      summary[name] = {
        rows: Math.max(0, lastRow - 1),
        headers: headers,
        sampleRow1: safeSample
      };
    });

    return {
      success: true,
      status: 'success',
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName(),
      scriptUrlUsed: ScriptApp.getService().getUrl(),
      sessionRole: role,
      sheets: summary
    };
  }

  return {
    success: false,
    status: 'error',
    message: 'Unknown action: ' + action
  };
}

// ---------- COURSE ACTIONS ----------
function parseCourseValue_(value, fallback) {
  if (value && typeof value === 'object') return value;
  const text = String(value || '').trim();
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch (err) {
    return fallback;
  }
}

function courseRawValue_(row, names) {
  if (!row || typeof row !== 'object') return undefined;
  const wanted = names.map(headerKey_);
  const key = Object.keys(row).find(name => wanted.indexOf(headerKey_(name)) >= 0);
  return key === undefined ? undefined : row[key];
}

const COURSE_CONTENT_VERSION_ = 7;
const DBMS_WEEK_PLANS_ = [
  {
    lessons: [
      ['Relational database model', 'A relation schema names attributes and their domains; a relation instance is a set of tuples over those domains. Relational schemas describe structure independently of stored rows.', 'Represent a student relation as STUDENT(SID, Name, Dept); each tuple assigns one value to each attribute.', 'STUDENT(SID, Name, Dept)\nTuple: (101, "Asha", "CSE")'],
      ['Domains, tuples, and atomic values', 'A tuple is an ordered set of attribute values. Under the classical relational model, duplicate tuples are not allowed and each attribute value is atomic with respect to its declared domain.', 'For ENROLLMENT(SID, CID, Grade), (101, "CS301", "A") is one tuple with values from the corresponding domains.', 'Relation → heading (attributes/domains) + body (tuples)'],
      ['Superkeys and candidate keys', 'A superkey functionally determines every attribute. A candidate key is a minimal superkey: removing any attribute makes it cease to identify tuples uniquely.', 'For R(A,B,C) with A→B and B→C, A is a candidate key; {A,C} is a superkey but not minimal.', 'A → B → C\nA⁺ = {A,B,C}'],
      ['Primary keys and integrity constraints', 'A primary key is the selected candidate key and must be unique and NOT NULL. Entity integrity enforces this rule; a foreign key must reference a candidate/primary key value or be NULL when permitted.', 'In ENROLLMENT(SID,CID), use (SID,CID) as a composite primary key and SID as a foreign key to STUDENT.', 'STUDENT.SID (PK) ← ENROLLMENT.SID (FK)'],
      ['Relational algebra: selection and projection', 'Selection σ filters tuples by a predicate; projection π chooses attributes and removes duplicate tuples in classical relational algebra. These operators can be composed.', 'σDept="CSE"(STUDENT) returns CSE rows; πName(σDept="CSE"(STUDENT)) returns their names.', 'STUDENT → σDept="CSE" → πName → result'],
      ['Set operations and compatibility', 'Union, intersection, and difference require union-compatible relations: corresponding attributes must have compatible domains. Cartesian product pairs every tuple from both operands.', 'CS_STUDENTS ∪ IT_STUDENTS is valid when both relations have compatible schemas; otherwise rename/reorder or cast attributes first.', 'R(A,B) ∪ S(A,B)\nrequires compatible A and B domains'],
      ['Keys and relational design problem', 'Given functional dependencies, compute attribute closures to test superkeys, then test minimality to find candidate keys. State assumptions about the schema before selecting a primary key.', 'For R(A,B,C,D), F={A→B, B→C, C→D}, A⁺={A,B,C,D}; A is the sole candidate key.', 'A⁺ = {A,B,C,D}\nA is minimal → candidate key']
    ],
    quiz: [
      ['For relation R(A,B,C) with FDs A→B and B→C, which is a candidate key?', ['A', 'B', 'C', 'BC'], 0, 'A⁺ contains A, B, and C, and A is minimal.'],
      ['A superkey is a candidate key when it is:', ['Minimal with respect to attribute removal', 'A foreign key in another relation', 'Always a single attribute', 'Allowed to contain NULL'], 0, 'Candidate keys are minimal superkeys.'],
      ['Which constraint requires every primary-key attribute to be non-NULL?', ['Entity integrity', 'Referential integrity', 'Domain independence', 'Tuple closure'], 0, 'Entity integrity prohibits NULL values in a primary key.'],
      ['A foreign key value in a child table must normally:', ['Match a referenced key value or be NULL if allowed', 'Be unique in the child table', 'Be larger than every primary key', 'Contain all columns of the parent table'], 0, 'Referential integrity requires a matching referenced key or an allowed NULL.'],
      ['Which relational algebra operator filters tuples using a predicate?', ['Selection (σ)', 'Projection (π)', 'Rename (ρ)', 'Cartesian product (×)'], 0, 'Selection retains tuples satisfying its predicate.']
    ]
  },
  {
    lessons: [
      ['SQL schema definition', 'CREATE TABLE defines columns, data types, and constraints. PRIMARY KEY and FOREIGN KEY constraints declare entity and referential integrity in the schema.', 'CREATE TABLE Student(SID INT PRIMARY KEY, Name VARCHAR(40), Dept VARCHAR(12));', 'CREATE TABLE → columns + domains + constraints'],
      ['SQL selection and projection', 'SELECT projects expressions/columns and WHERE filters rows. SQL uses bag semantics by default; DISTINCT requests duplicate elimination.', 'SELECT DISTINCT Dept FROM Student WHERE SID >= 100;', 'Student → WHERE predicate → SELECT columns'],
      ['Inner joins and join predicates', 'An inner join returns row pairs satisfying its ON predicate. An equijoin compares key attributes; explicit JOIN syntax makes the relationship clear.', 'SELECT s.Name,e.Grade FROM Student s JOIN Enroll e ON s.SID=e.SID;', 'Student.SID = Enroll.SID\n→ matched row pairs'],
      ['Outer joins and NULL extension', 'A LEFT OUTER JOIN preserves every left-row; unmatched right-side attributes are filled with NULL. A WHERE predicate on those NULL-extended values can accidentally remove rows.', 'Student LEFT JOIN Enroll ON Student.SID=Enroll.SID keeps students with no enrollment.', 'Left rows → match? → unmatched right columns = NULL'],
      ['Grouping and aggregate queries', 'GROUP BY forms groups before aggregate evaluation. WHERE filters input rows; HAVING filters groups after aggregation.', 'SELECT Dept,COUNT(*) FROM Student GROUP BY Dept HAVING COUNT(*) > 5;', 'rows → WHERE → GROUP BY → HAVING → SELECT'],
      ['Nested queries and EXISTS', 'A correlated subquery references an outer-query attribute. EXISTS tests whether at least one matching row exists and avoids multiplying outer rows.', 'SELECT s.SID FROM Student s WHERE EXISTS (SELECT 1 FROM Enroll e WHERE e.SID=s.SID);', 'Student row → correlated EXISTS(Enroll match)'],
      ['SQL query formulation', 'Translate a requirement by identifying output attributes, source relations, join keys, row predicates, grouping, and ordering. Qualify ambiguous column names with table aliases.', 'To list each CSE student and enrolled course, join Student to Enroll on SID, filter Dept, then project Name and CID.', 'Student ⋈SID Enroll → filter Dept="CSE" → Name,CID']
    ],
    quiz: [
      ['Which clause filters groups after GROUP BY has formed them?', ['HAVING', 'WHERE', 'FROM', 'ON'], 0, 'HAVING applies conditions to groups and aggregate results.'],
      ['What does a LEFT OUTER JOIN preserve?', ['Every row from the left input, including unmatched rows', 'Only rows with matches on both sides', 'Every row from the right input only', 'Only rows with NULL join keys'], 0, 'Unmatched left rows remain, with NULLs for right-side attributes.'],
      ['Which SQL operation explicitly removes duplicate result rows?', ['DISTINCT', 'ORDER BY', 'GROUP BY without aggregates', 'AS'], 0, 'DISTINCT requests duplicate elimination in SQL query results.'],
      ['When should a correlated EXISTS subquery be true?', ['When at least one row satisfies its correlated predicate', 'Only when the subquery returns exactly two rows', 'When no matching row exists', 'Whenever the outer relation is empty'], 0, 'EXISTS tests whether the subquery returns at least one row.'],
      ['In an inner equijoin of Student and Enroll, which condition matches a student to their enrollments?', ['Student.SID = Enroll.SID', 'Student.Name = Enroll.Grade', 'Student.Dept > Enroll.CID', 'Student.SID IS NULL'], 0, 'The join compares the shared student identifier in both relations.']
    ]
  },
  {
    lessons: [
      ['Functional dependencies', 'An FD X→Y holds when any two tuples agreeing on X also agree on Y. FDs are semantic constraints of the schema, not merely patterns observed in a small sample.', 'In STUDENT(SID,Name,Dept), SID→Name,Dept if SID uniquely identifies a student.', 'X values equal → Y values equal\nX → Y'],
      ['Attribute closure and candidate keys', 'Compute X⁺ by repeatedly adding attributes Y whenever an FD determinant X is already contained in the closure. X is a superkey iff X⁺ contains every relation attribute.', 'For R(A,B,C,D), F={A→B,B→C,C→D}, A⁺={A,B,C,D}; A is a candidate key.', 'A → B → C → D\nA⁺ = ABCD'],
      ['First normal form', '1NF requires each attribute value to be atomic in the chosen relational model and disallows repeating groups. A multivalued attribute is represented using separate related rows.', 'Replace Student(SID,Phone1,Phone2) with Student(SID,Name) and StudentPhone(SID,Phone).', 'Student(SID,Name)\nStudentPhone(SID,Phone)'],
      ['Second normal form', 'A relation is in 2NF when it is in 1NF and every non-prime attribute is fully functionally dependent on every candidate key; partial dependency on part of a composite key is removed.', 'In Enroll(SID,CID,SName,Grade), (SID,CID)→Grade but SID→SName; move SName to Student(SID,SName).', '(SID,CID) → Grade\nSID → SName (partial)'],
      ['Third normal form', '3NF holds for every nontrivial FD X→A when X is a superkey or A is prime. Decomposition removes transitive dependencies while seeking losslessness and dependency preservation.', 'If SID→DeptID and DeptID→DeptName, split Student(SID,DeptID) and Department(DeptID,DeptName).', 'SID → DeptID → DeptName\nremove transitive dependency'],
      ['Boyce-Codd normal form', 'BCNF requires every nontrivial FD determinant to be a superkey. BCNF is stricter than 3NF; a lossless BCNF decomposition may fail to preserve all dependencies.', 'For R(Student,Course,Instructor) with (Student,Course)→Instructor and Instructor→Course, Instructor is not a superkey, violating BCNF.', 'Instructor → Course\nInstructor is not a superkey'],
      ['Normalization decomposition analysis', 'For each decomposition, test lossless join and dependency preservation separately. A natural join should reconstruct exactly the original valid relation without spurious tuples.', 'Decompose R(A,B,C) into R1(A,B) and R2(B,C); a common attribute B that determines R1 or R2 supports a lossless binary decomposition.', 'R(A,B,C) → R1(A,B) ⋈ R2(B,C)\ncheck lossless + dependencies']
    ],
    quiz: [
      ['For R(A,B,C,D) and F={A→B, B→C, C→D}, which is a candidate key?', ['A', 'B', 'C', 'D'], 0, 'A⁺ contains all attributes, and A has no proper nonempty subset.'],
      ['A relation is in 2NF when it is in 1NF and has no:', ['Partial dependency of a non-prime attribute on a candidate key', 'Foreign keys', 'More than one candidate key', 'Functional dependencies'], 0, '2NF eliminates partial dependencies on a proper subset of a composite candidate key.'],
      ['Which condition characterizes BCNF?', ['Every nontrivial FD determinant is a superkey', 'Every attribute is a foreign key', 'Every relation has exactly one candidate key', 'No relation has a composite key'], 0, 'BCNF requires each determinant in every nontrivial FD to be a superkey.'],
      ['For a nontrivial FD X→A, which condition is sufficient for 3NF?', ['X is a superkey or A is prime', 'A is always a foreign key', 'X contains exactly one attribute', 'The relation has no candidate key'], 0, '3NF permits a non-superkey determinant when the dependent attribute is prime.'],
      ['Why is a decomposition checked for losslessness?', ['To ensure joining the decomposed relations reconstructs the original relation without spurious tuples', 'To remove all candidate keys', 'To guarantee every query uses an index', 'To avoid defining functional dependencies'], 0, 'A lossless decomposition preserves exactly the original information under join.']
    ]
  },
  {
    lessons: [
      ['Relational algebra expression trees', 'Relational algebra expressions compose operators over relations. A query tree exposes operator inputs and outputs and supports algebraic rewrite.', 'Build πName(σDept="CSE"(Student)) by applying selection before projecting Name.', 'Student → σDept=CSE → πName'],
      ['Join and Cartesian product', 'R ⋈condition S is equivalent to σcondition(R×S) when the join predicate is applied to the Cartesian product. A join predicate prevents the unconstrained product explosion.', 'Student ⋈Student.SID=Enroll.SID Enroll pairs only matching identifiers.', 'R × S → σjoin condition → R ⋈ S'],
      ['Union compatibility and set difference', 'Union and difference require compatible arity and corresponding domains. Difference R−S returns tuples present in R and absent from S.', 'StudentsWithEnrollments − GraduatingStudents returns enrolled students not in the graduating relation, given compatible schemas.', 'R − S = tuples in R not in S'],
      ['Relational algebra and SQL translation', 'Translate σ to WHERE and π to SELECT; translate joins to JOIN ... ON. Classical algebra has set semantics, whereas SQL normally preserves duplicates unless DISTINCT is used.', 'πName(σDept=CSE(Student)) maps to SELECT Name FROM Student WHERE Dept="CSE".', 'πName(σDept=CSE(Student))\n↔ SELECT Name ... WHERE ...'],
      ['Query equivalence rules', 'Selection pushdown uses σp(R⋈S)=σp(R)⋈S when p references only R. This reduces intermediate cardinality without changing the result.', 'Apply σDept="CSE" to Student before joining Enroll when the predicate uses only Student attributes.', 'σp(R ⋈ S) → σp(R) ⋈ S'],
      ['Projection pushdown', 'Projection can be pushed below joins if join attributes and required output attributes are retained. Removing a needed join key changes the result and is invalid.', 'Before joining Student and Enroll, retain Student.SID and Name plus Enroll.SID and CID.', 'πName,CID(Student ⋈ Enroll)\n→ πSID,Name(Student) ⋈ πSID,CID(Enroll)'],
      ['Algebraic query derivation', 'Show the source relations, join predicates, selections, and final projection explicitly. Verify each rewrite preserves required attributes and predicates.', 'For CSE student course IDs, derive πCID(σDept=CSE(Student ⋈SID Enroll)).', 'Student ⋈SID Enroll → σDept=CSE → πCID']
    ],
    quiz: [
      ['Under what condition can σp be pushed below a join onto relation R?', ['Predicate p refers only to attributes of R', 'Predicate p refers only to output aliases', 'R has no primary key', 'The join is a Cartesian product without a condition'], 0, 'Selection can be applied to R first when its predicate uses only R attributes.'],
      ['Which SQL construct corresponds most directly to relational selection σp(R)?', ['WHERE p', 'SELECT DISTINCT', 'ORDER BY', 'CREATE TABLE'], 0, 'Selection filters tuples, corresponding to a WHERE predicate.'],
      ['What must be retained when pushing projections below a join?', ['Join attributes and all attributes required by the output', 'Only the primary key of the left relation', 'No attributes from the right relation', 'Only aggregate values'], 0, 'Dropping join keys or requested output attributes would change or prevent the join result.'],
      ['In classical relational algebra, R−S requires R and S to be:', ['Union-compatible', 'The same physical table', 'Both candidate keys', 'Ordered by primary key'], 0, 'Set difference is defined for relations with compatible schemas/domains.'],
      ['What does R ⋈condition S equal in terms of primitive relational algebra operators?', ['σcondition(R × S)', 'πcondition(R ∪ S)', 'R − S', 'ρcondition(R)'], 0, 'A theta join selects matching tuples from the Cartesian product.']
    ]
  },
  {
    lessons: [
      ['Transaction states and operations', 'A transaction moves through active, partially committed, committed, failed, and aborted states. Commit makes effects durable; abort rolls back its effects.', 'Transfer 100 units: read(A), A:=A−100, write(A), read(B), B:=B+100, write(B), commit.', 'Active → Partially committed → Committed\n       ↘ Failed → Aborted'],
      ['Atomicity and consistency', 'Atomicity makes a transaction all-or-nothing. Consistency requires each committed transaction to preserve declared integrity constraints and application invariants.', 'A transfer must debit A and credit B together; a crash between writes must not leave only one update committed.', 'BEGIN → debit A → credit B → COMMIT\nfailure → ROLLBACK'],
      ['Isolation and schedules', 'A schedule interleaves operations of concurrent transactions while preserving each transaction’s program order. Isolation defines which interleavings are equivalent to serial execution.', 'r1(A), w1(A), r2(A), w2(A) is a schedule; determine whether its conflicts permit a serial order.', 'T1 operations ↘\n                 schedule\nT2 operations ↗'],
      ['Durability and commit records', 'Durability ensures committed updates survive failures. Recovery systems use stable log records and checkpoints to restore committed state after restart.', 'After a durable COMMIT record is flushed, recovery must preserve that transaction’s effects.', 'COMMIT record → stable log → durable update'],
      ['Lost update and dirty read', 'A lost update occurs when a later write overwrites an earlier concurrent update. A dirty read observes a value written by a transaction that has not committed.', 'T1 writes A=90; T2 reads 90; T1 aborts. T2 has read an uncommitted value.', 'w1(A) → r2(A) → abort1\n        dirty read'],
      ['Isolation anomalies and schedules', 'Non-repeatable read observes different values on repeated reads; phantom rows appear when a repeated predicate query returns a changed row set. Isolation levels trade concurrency against anomalies.', 'T1 reads rows with Dept="CSE"; T2 inserts a matching row and commits; T1 repeats the query and sees a phantom.', 'T1: SELECT ... WHERE P\nT2: INSERT matching row\nT1: SELECT ... WHERE P → phantom'],
      ['ACID analysis of a transaction', 'For an exam schedule, identify read/write operations, commit/abort points, anomalies, and the ACID property at risk. Distinguish logical consistency from durability mechanisms.', 'For the transfer schedule, state which recovery action handles a crash before commit and which guarantee applies after commit.', 'Atomicity + Consistency + Isolation + Durability']
    ],
    quiz: [
      ['Which ACID property requires a committed transaction’s effects to survive a crash?', ['Durability', 'Isolation', 'Atomicity', 'Consistency'], 0, 'Durability is the persistence guarantee for committed results.'],
      ['T2 reads a value written by T1 before T1 commits. This is a:', ['Dirty read', 'Phantom read', 'Lost commit', 'Non-repeatable write'], 0, 'A dirty read observes data from an uncommitted transaction.'],
      ['Which property makes a multi-step transaction all-or-nothing?', ['Atomicity', 'Durability', 'Isolation', 'Availability'], 0, 'Atomicity prevents partial transaction effects from becoming visible as committed state.'],
      ['A repeated predicate query returns an additional matching row after another transaction inserts it. This is a:', ['Phantom read', 'Dirty write', 'Lost update', 'Write skew only'], 0, 'A phantom is a changed set of rows matching a repeated search predicate.'],
      ['A schedule is serial if:', ['All operations of one transaction execute before the next transaction begins', 'Every transaction uses a different database', 'All reads occur before all writes', 'No transaction commits'], 0, 'Serial schedules do not interleave operations of different transactions.']
    ]
  },
  {
    lessons: [
      ['Conflicting operations and precedence graphs', 'Two operations conflict when they belong to different transactions, access the same item, and at least one is a write. Add Ti→Tj when Ti’s conflicting operation occurs first.', 'For w1(A) before r2(A), add edge T1→T2; inspect every conflicting pair in the schedule.', 'conflict Ti before Tj → Ti → Tj'],
      ['Conflict serializability test', 'A schedule is conflict-serializable iff its precedence graph is acyclic. A topological ordering gives an equivalent serial schedule.', 'Edges T1→T2 and T2→T3 admit serial order T1,T2,T3; adding T3→T1 creates a cycle.', 'T1 → T2 → T3\n^         |\n|_________| = cycle'],
      ['Two-phase locking protocol', 'Under 2PL, a transaction has a growing phase that acquires locks and a shrinking phase that releases locks; it cannot acquire new locks after releasing one. Strict 2PL holds exclusive locks until commit/abort.', 'T1 obtains S(A), upgrades as permitted, obtains X(B), then releases locks only in its shrinking phase.', 'Growing: acquire locks → lock point → Shrinking: release'],
      ['Lock compatibility and conversion', 'Shared locks permit concurrent readers; an exclusive lock conflicts with all other locks on the item. Lock upgrades can cause conversion deadlocks.', 'T1 holds S(A) and requests X(A) while T2 also holds S(A); both upgrades may wait for the other reader.', 'S with S: compatible\nX with S/X: conflict'],
      ['Deadlock detection', 'A wait-for graph has one node per transaction and edge Ti→Tj when Ti waits for a lock held by Tj. A cycle indicates deadlock.', 'T1 waits for B held by T2 and T2 waits for A held by T1, producing T1→T2→T1.', 'T1 → T2\n↑     ↓\n└─────┘'],
      ['Deadlock prevention and recovery', 'Prevention schemes such as wait-die or wound-wait use transaction timestamps to avoid cycles. Detection-based systems choose a victim, roll it back, and release its locks.', 'Under wait-die, an older requester may wait for a younger holder; a younger requester aborts rather than wait for an older holder.', 'detect cycle → choose victim → rollback → release locks'],
      ['Schedule analysis problem', 'For each schedule, list conflicting pairs, construct the precedence graph, test acyclicity, and separately verify locking-protocol compliance. Serializability and recoverability are distinct properties.', 'Analyze r1(A), w1(A), r2(A), w2(A), r2(B), w1(B): derive edges and check whether the graph is cyclic.', 'schedule → conflicts → graph → cycle? → serial order']
    ],
    quiz: [
      ['A precedence graph for a schedule contains a directed cycle. The schedule is:', ['Not conflict-serializable', 'Conflict-serializable in every order', 'A serial schedule', 'Recoverable by definition'], 0, 'A cycle is necessary and sufficient evidence that the schedule is not conflict-serializable.'],
      ['Under 2PL, after a transaction releases its first lock, it:', ['Cannot acquire any new lock', 'Must acquire an exclusive lock', 'Must commit immediately', 'May restart its growing phase'], 0, 'The shrinking phase begins at first unlock; no new locks may then be acquired.'],
      ['In a wait-for graph, edge Ti→Tj means:', ['Ti is waiting for a lock currently held by Tj', 'Tj has committed before Ti', 'Ti and Tj access different databases', 'Tj is waiting for a value from Ti only'], 0, 'The edge records a lock wait dependency from requester to holder.'],
      ['Which lock mode is compatible with another shared lock on the same item?', ['Shared (S)', 'Exclusive (X)', 'Update-only (U) in every system', 'No lock mode'], 0, 'Shared locks can coexist because both transactions only read the item.'],
      ['Strict 2PL keeps exclusive locks until:', ['Commit or abort', 'The first read', 'The first lock request', 'The transaction enters its growing phase'], 0, 'Holding X locks through transaction completion prevents cascading aborts.']
    ]
  },
  {
    lessons: [
      ['Index purpose and search cost', 'An index maps search-key values to records or pages, reducing disk I/O for selective predicates at the cost of storage and update work.', 'An index on Student(SID) supports locating SID=101 without scanning every student row.', 'search key → index entries → data page'],
      ['B-tree and B+ tree structure', 'B+ tree internal nodes guide search; all data entries appear at linked leaves. Balanced height gives logarithmic point lookup and leaf links support ordered range scans.', 'Search key 42 by choosing child ranges at each internal node, then find 42 in a leaf.', '[internal separators]\n        ↓\n[leaf entries] ↔ [leaf entries]'],
      ['B+ tree fanout and height', 'A page holds multiple keys and child pointers; high fanout keeps tree height small. Insertions split overflowing nodes and may propagate a separator to the parent.', 'When a leaf overflows, split its entries and insert a separator into the parent; a root split increases height.', 'overflow leaf → split → promote separator'],
      ['B+ tree deletion and underflow', 'Deletion may leave a node below minimum occupancy. Redistribution borrows a key from a sibling; coalescing merges nodes and can propagate underflow upward.', 'If a leaf falls below its minimum and siblings cannot lend, merge leaves and update the parent separator.', 'underflow → borrow? → redistribute : merge'],
      ['Clustered and secondary indexes', 'A clustered index determines the physical order of data records and generally only one ordering is possible. A secondary index stores a separate access path and may require record lookups.', 'A clustered B+ tree on timestamp supports range scans; a secondary index on Dept points to qualifying records.', 'clustered: leaf → data rows\nsecondary: leaf → row pointers'],
      ['Hash indexes and access patterns', 'Hash indexes map equality keys to buckets and handle collisions through overflow chains or other resolution. They are generally unsuitable for ordered range predicates.', 'An equality query Dept="CSE" can use hashing; Dept BETWEEN "C" AND "M" typically needs an ordered index or scan.', 'h(key) → bucket → records\nrange query: no key order'],
      ['Index selection and trade-offs', 'Choose indexes from workload predicates, join keys, ordering, and selectivity. Every additional index consumes space and adds insert/update/delete maintenance.', 'An index on Enroll(SID,CID) can support SID lookups and a composite-key search, but ordering affects which prefix is usable.', 'workload → candidate index → read benefit vs write/storage cost']
    ],
    quiz: [
      ['Which structure is generally suitable for both equality lookups and ordered range scans?', ['B+ tree', 'Unordered hash index', 'Stack', 'Bloom filter alone'], 0, 'B+ tree keys are ordered and linked leaves support range traversal.'],
      ['A hash index is most appropriate for which predicate?', ['Exact equality on the hash key', 'An arbitrary key range', 'ORDER BY on the key', 'Finding the predecessor key'], 0, 'Hashing maps equality keys to buckets but does not preserve key order.'],
      ['What commonly happens when a B+ tree leaf overflows on insertion?', ['The leaf splits and a separator may be propagated upward', 'The whole table is sorted again', 'The root is deleted', 'The index becomes a hash table'], 0, 'Node splitting preserves capacity constraints and may propagate to ancestors.'],
      ['What is the primary purpose of linked B+ tree leaves?', ['Efficient sequential and range traversal', 'Enforcing foreign keys', 'Eliminating all internal nodes', 'Preventing duplicate values'], 0, 'Leaf links allow ordered scans without repeatedly traversing from the root.'],
      ['A major cost of maintaining additional indexes is:', ['Extra storage and write/update maintenance', 'Loss of all candidate keys', 'Inability to execute equality queries', 'Automatic violation of ACID'], 0, 'Indexes consume space and must be updated as base-table rows change.']
    ]
  },
  {
    lessons: [
      ['Logical and physical query processing', 'A DBMS parses and validates SQL, rewrites it into relational operators, chooses a physical plan, and executes that plan using scans, joins, and indexes.', 'A SELECT with a join becomes a logical join tree, then a physical hash-join or index-nested-loop plan.', 'SQL → parse/rewrite → logical plan → physical plan → rows'],
      ['Cardinality and selectivity estimates', 'Selectivity estimates the fraction of rows satisfying a predicate; cardinality estimates result sizes. Statistics guide the optimizer’s join order and access-path choices.', 'If Dept="CSE" is estimated to retain 10% of rows, push the filter before a large join when semantics permit.', 'table statistics + predicate → selectivity → cardinality'],
      ['Join algorithms', 'Nested-loop join compares rows from two inputs; block nested-loop reduces I/O using buffers. Hash join partitions equality keys; sort-merge join sorts inputs and merges matching runs.', 'For large unsorted relations with an equality predicate, a hash join can avoid sorting both inputs.', 'R,S → hash partitions → match equal keys'],
      ['Write-ahead logging', 'WAL requires the log record describing a page update to reach stable storage before the modified data page is written. A commit record must be durable before success is reported.', 'Log <T1,A,old,new> before flushing page A; on recovery, redo or undo according to transaction status.', 'log record durable → data page write'],
      ['Undo/redo recovery', 'Recovery redoes committed updates that may not have reached data pages and undoes incomplete transactions. Checkpoints bound the work needed after a crash.', 'After restart, redo a committed T1 update missing from disk and undo an uncommitted T2 update.', 'analysis → redo committed → undo incomplete'],
      ['Authorization and views', 'GRANT and REVOKE control privileges. Views can expose selected rows/columns while restricting direct access to underlying tables; least privilege limits damage.', 'Grant SELECT on a restricted view to an analyst instead of granting unrestricted access to the base Student table.', 'base table → restricted view → granted role'],
      ['Execution-plan comparison', 'Compare plans using estimated page I/O, CPU, memory, and intermediate cardinalities. A lower estimated cost is a prediction, so inspect actual plans and statistics when performance differs.', 'Compare a full table scan plus hash join with an index lookup plus nested-loop join for the given selectivity.', 'candidate plans → cost estimates → chosen plan']
    ],
    quiz: [
      ['Under write-ahead logging, what must happen before a modified data page is flushed?', ['The corresponding log record must be made durable', 'The table must be re-created', 'All indexes must be dropped', 'Every active transaction must commit'], 0, 'WAL ensures recovery information reaches stable storage before the data page.'],
      ['Which join algorithm is commonly well suited to a large equijoin when inputs are not already sorted?', ['Hash join', 'Cartesian product only', 'Unary projection', 'B+ tree deletion'], 0, 'A hash join partitions matching equality keys into buckets.'],
      ['What does predicate selectivity estimate?', ['The fraction of rows satisfying a predicate', 'The number of database users', 'The B+ tree root height only', 'The number of columns in a table'], 0, 'Selectivity estimates the proportion of input rows retained by a predicate.'],
      ['Which recovery action is generally required for an incomplete transaction after a crash?', ['Undo its uncommitted updates', 'Redo every update as committed', 'Ignore the log', 'Drop all foreign keys'], 0, 'Undo removes effects of transactions that had not committed at failure.'],
      ['What is the principle of least privilege in database authorization?', ['Grant only the permissions needed for a role or task', 'Give every user DBA privileges', 'Disable all integrity constraints', 'Allow access only through indexes'], 0, 'Least privilege reduces unnecessary access to data and operations.']
    ]
  }
];

const COURSE_SYLLABI_ = [
  {
    match: /\b(data structures?|ds)\b/i,
    topics: ['Arrays and asymptotic analysis', 'Linked lists and pointer operations', 'Stacks, queues, and applications', 'Trees, traversals, and binary search trees', 'Balanced trees, heaps, and priority queues', 'Hashing and collision resolution', 'Graph representations, BFS, and DFS', 'Sorting, searching, and complexity analysis'],
    lessons: ['Array indexing is constant time, while inserting in the middle requires shifting elements. Use asymptotic analysis to compare these costs as input size n grows.', 'A linked list stores nodes connected by references; insertion after a known node is O(1), but finding a position requires traversal and is O(n).', 'A stack follows LIFO and supports push/pop; a queue follows FIFO and supports enqueue/dequeue. Both can be implemented with arrays or linked lists.', 'A binary search tree maintains left-key < node-key < right-key. Inorder traversal yields sorted keys; an unbalanced tree can have O(n) height.', 'AVL trees maintain a balance factor in {-1,0,1} using rotations. A binary heap is a complete tree with a heap-order property and supports O(log n) insert/delete.', 'A hash table maps keys to buckets. Separate chaining and open addressing resolve collisions; expected search is O(1) with a suitable hash function and load factor.', 'Adjacency lists use O(V+E) space; adjacency matrices use O(V^2). BFS finds shortest paths in unweighted graphs, while DFS supports reachability and cycle analysis.', 'Merge sort is stable with O(n log n) time and O(n) auxiliary space. Quicksort is typically O(n log n), with O(n^2) worst-case time.'],
    questions: [
      { question: 'For an array of n elements, what is the worst-case time complexity of inserting a value at index 0?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], correctAnswer: 2, explanation: 'Existing elements must be shifted to make room, requiring linear work.' },
      { question: 'Which traversal of a binary search tree visits keys in nondecreasing order?', options: ['Preorder', 'Inorder', 'Postorder', 'Level order'], correctAnswer: 1, explanation: 'Inorder visits left subtree, node, then right subtree, which respects the BST ordering.' },
      { question: 'Which data structure is the standard choice for breadth-first search?', options: ['Stack', 'Min-heap', 'Queue', 'Hash set'], correctAnswer: 2, explanation: 'A FIFO queue processes vertices in nondecreasing distance from the BFS source.' },
      { question: 'What is the worst-case search time in an unbalanced binary search tree containing n keys?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], correctAnswer: 2, explanation: 'A degenerate BST can have height n-1, making search linear.' },
      { question: 'Which property is required of a min-heap?', options: ['Every node has exactly two children', 'Each parent key is no greater than its children', 'An inorder traversal is sorted', 'All leaves have equal depth'], correctAnswer: 1, explanation: 'The heap-order property places the minimum key at the root; the tree is also complete.' }
    ]
  },
  {
    match: /\b(internet and web technology|internet web technology|web technology|web technologies|web development|iwt)\b/i,
    codeMatch: /\bad\s*503\b/i,
    topics: [
      'Web architecture, URLs, and HTTP',
      'HTML document structure, semantics, and forms',
      'CSS cascade, box model, and layout',
      'JavaScript language, DOM, and events',
      'Client-server requests, APIs, and JSON',
      'Responsive design and accessibility',
      'Web security, validation, and privacy',
      'Deployment, performance, and web standards'
    ],
    lessons: [
      'A URL identifies a resource through a scheme, authority, path, and optional query or fragment. HTTP exchanges requests and responses between clients and servers; status codes describe the result.',
      'HTML elements give document content structure and meaning. Semantic elements and associated labels improve navigation and make form controls understandable to assistive technology.',
      'The CSS cascade resolves competing declarations using origin, importance, specificity, and source order. The box model combines content, padding, border, and margin to determine layout size.',
      'JavaScript event handlers respond to user or browser events. DOM methods select and update document nodes, while event delegation can handle interactions on dynamically added descendants.',
      'An HTTP request carries a method, target, headers, and sometimes a body. JSON is a text format for exchanging structured data; clients should handle response status and parse the body deliberately.',
      'Responsive layouts adapt to viewport and content constraints using flexible sizing, media queries, and layout systems such as Grid or Flexbox. Accessible controls need labels, keyboard operation, and meaningful semantics.',
      'Output inserted into HTML must be contextually encoded to prevent script injection. Server-side validation remains necessary because client-side checks can be bypassed.',
      'HTTPS protects data in transit using TLS but does not by itself guarantee an application is secure. Efficient asset delivery, caching, semantic markup, and standards compliance support reliable deployment.'
    ]
  },
  {
    match: /\b(theory of computation|automata|formal languages?)\b/i,
    codeMatch: /\bad\s*502\b/i,
    formalLanguageCourse: true,
    topics: ['Alphabets, strings, and formal languages', 'DFA, NFA, and automata equivalence', 'Regular expressions and the pumping lemma', 'Context-free grammars and parse trees', 'Pushdown automata and context-free languages', 'Turing machines and computability', 'Decidability, reductions, and the halting problem', 'Complexity classes P, NP, and NP-completeness'],
    lessons: ['A DFA is a 5-tuple (Q, Sigma, delta, q0, F); it accepts a string exactly when the unique transition path ends in a state in F.', 'An NFA may have several next states or epsilon transitions. The subset construction makes each DFA state a set of NFA states.', 'Regular expressions denote regular languages; union, concatenation, and Kleene star preserve regularity.', 'The pumping lemma gives a necessary property of every regular language. To prove non-regularity, choose a string and show every valid split fails.', 'A CFG uses productions A -> alpha to generate strings. Leftmost derivations and parse trees represent the same grammar-based generation.', 'A PDA augments finite control with a stack, allowing it to recognize languages such as balanced parentheses that are not regular.', 'A Turing machine has an unbounded tape and a read/write head. Decidability asks whether a machine halts with a yes/no answer on every input.', 'A mapping reduction transfers a known undecidable problem to a new problem; a correct reduction must preserve yes/no instances.'],
    questionsByWeek: [
      [
        { question: 'For alphabet Sigma={0,1}, which statement about Sigma* is correct?', options: ['It contains every finite string over 0 and 1, including epsilon', 'It contains only strings of length one', 'It excludes epsilon by definition', 'It contains only strings with equal 0s and 1s'], correctAnswer: 0, explanation: 'Sigma* is the set of all finite strings over Sigma and includes the empty string epsilon.' },
        { question: 'Which notation denotes the empty string?', options: ['epsilon', 'empty set', 'Sigma', 'Sigma*'], correctAnswer: 0, explanation: 'Epsilon is a string of length zero; the empty language contains no strings.' },
        { question: 'If L1 and L2 are languages, their concatenation L1L2 contains:', options: ['Every string xy with x in L1 and y in L2', 'Only strings in both L1 and L2', 'Only the empty string', 'All strings over every alphabet'], correctAnswer: 0, explanation: 'Language concatenation forms strings by appending a word from L2 to a word from L1.' },
        { question: 'What does the Kleene closure L* contain?', options: ['All finite concatenations of zero or more strings from L', 'Only strings of exactly two symbols', 'The complement of L', 'Only the longest string in L'], correctAnswer: 0, explanation: 'Zero concatenations contribute epsilon, so epsilon is always in L*.' },
        { question: 'A language over Sigma is formally:', options: ['A subset of Sigma*', 'A single state', 'A transition function', 'A grammar production only'], correctAnswer: 0, explanation: 'A formal language is any set of finite strings over its alphabet.' }
      ],
      [
        { question: 'A DFA accepts input w when:', options: ['The unique state reached after all symbols is accepting', 'At least one transition is undefined', 'The path visits every state', 'The input contains epsilon'], correctAnswer: 0, explanation: 'The extended transition function must take the start state to a member of F.' },
        { question: 'In NFA-to-DFA subset construction, each DFA state represents:', options: ['A set of NFA states', 'One input symbol', 'A grammar parse tree', 'A Turing-machine tape'], correctAnswer: 0, explanation: 'The DFA tracks all NFA states reachable after the current input prefix.' },
        { question: 'An NFA accepts a string if:', options: ['At least one complete path ends in an accepting state', 'Every path ends in a rejecting state', 'It has no epsilon transitions', 'Its transition graph is a tree'], correctAnswer: 0, explanation: 'Nondeterministic acceptance is existential over computation paths.' },
        { question: 'Which tuple component of a DFA specifies its accepting states?', options: ['F', 'Sigma', 'delta', 'q0'], correctAnswer: 0, explanation: 'In (Q, Sigma, delta, q0, F), F is the set of final/accepting states.' },
        { question: 'Two DFA states are equivalent when no suffix distinguishes their acceptance behavior; equivalent states can be:', options: ['Merged during minimization', 'Replaced by grammar terminals', 'Moved to an unbounded stack', 'Removed regardless of behavior'], correctAnswer: 0, explanation: 'State minimization merges states that accept exactly the same right-language.' }
      ],
      [
        { question: 'Which language is not regular?', options: ['{a^n b^n | n >= 0}', '{a,b}*', '{a^n | n >= 0}', '{epsilon,a,b}'], correctAnswer: 0, explanation: 'A finite automaton cannot count an unbounded number of a symbols and match them with b symbols.' },
        { question: 'The pumping lemma for regular languages requires a sufficiently long string s to split as xyz with:', options: ['|xy| <= p, |y| > 0, and xy^i z in L for all i >= 0', '|x|=|y|=|z| for every string', 'y equal to epsilon', 'xy^i z outside L for every i'], correctAnswer: 0, explanation: 'These conditions describe the repeatable loop in a finite automaton accepting a long string.' },
        { question: 'Which operation preserves regular languages?', options: ['Kleene star', 'Unbounded equal-count matching', 'Context-free substitution in every case', 'None of union or concatenation'], correctAnswer: 0, explanation: 'Regular languages are closed under Kleene star, union, and concatenation.' },
        { question: 'The regular expression (0|1)* denotes:', options: ['All binary strings, including epsilon', 'Only strings beginning with 0', 'Strings with equal numbers of 0 and 1', 'Only the empty language'], correctAnswer: 0, explanation: 'The star over the union permits any finite sequence of 0s and 1s.' },
        { question: 'To prove a language is nonregular using the pumping lemma, one should:', options: ['Choose a string in the language and show every permitted split fails for some pump value', 'Show one short string is accepted by a DFA', 'Construct a regular expression for it', 'Assume the pumping length is zero'], correctAnswer: 0, explanation: 'The proof must rule out every split satisfying the lemma conditions.' }
      ],
      [
        { question: 'A context-free grammar production has the general form:', options: ['A -> alpha, with one nonterminal on the left', 'AB -> terminal only', 'state -> input state', 'tape -> head move only'], correctAnswer: 0, explanation: 'A CFG production replaces a single nonterminal by a string of terminals and/or nonterminals.' },
        { question: 'The leaves of a parse tree, read left to right, yield:', options: ['The derived terminal string', 'The grammar’s entire state set', 'A transition table', 'Only nonterminal symbols'], correctAnswer: 0, explanation: 'The terminal leaves of a parse tree form the sentence derived by the grammar.' },
        { question: 'A CFG is ambiguous if some string in its language has:', options: ['More than one distinct parse tree (or leftmost derivation)', 'No terminal symbols', 'Exactly one production', 'A DFA with one state'], correctAnswer: 0, explanation: 'Multiple parse trees for a string give multiple structural interpretations.' },
        { question: 'Which grammar generates balanced parentheses?', options: ['S -> SS | (S) | epsilon', 'S -> aS only', 'S -> 0 | 1', 'S -> epsilon only'], correctAnswer: 0, explanation: 'The recursive production encloses balanced strings and concatenates them, with epsilon as the base case.' },
        { question: 'In Chomsky normal form, productions are typically restricted to:', options: ['A -> BC or A -> a, with a special epsilon exception', 'Any number of terminals on the left', 'Only right-linear productions', 'Transitions that push two stack symbols'], correctAnswer: 0, explanation: 'CNF restricts productions to two nonterminals or one terminal on the right, with a possible start-symbol epsilon rule.' }
      ],
      [
        { question: 'What extra memory does a pushdown automaton have beyond finite control?', options: ['A stack', 'An unbounded read/write tape', 'A relational database', 'A second input alphabet'], correctAnswer: 0, explanation: 'A PDA uses a stack to recognize nested context-free structure.' },
        { question: 'Which language is a standard example accepted by a PDA but not a finite automaton?', options: ['{a^n b^n | n >= 0}', '{a,b}*', '{a^n | n >= 0}', 'The empty language'], correctAnswer: 0, explanation: 'The stack stores the count of a symbols until matching b symbols are read.' },
        { question: 'A PDA transition may depend on the current state, input symbol (or epsilon), and:', options: ['Top stack symbol', 'Entire unbounded input history', 'Final SQL query', 'B+ tree root only'], correctAnswer: 0, explanation: 'The transition can inspect and replace the top stack symbol.' },
        { question: 'The standard equivalence between CFGs and PDAs states that they characterize:', options: ['The context-free languages', 'Exactly the regular languages only', 'All decidable languages', 'Only finite languages'], correctAnswer: 0, explanation: 'CFGs and nondeterministic PDAs have the same language-recognition power.' },
        { question: 'A stack is appropriate for matching nested delimiters because it provides:', options: ['Last-in, first-out access to unmatched opening symbols', 'Random access to every past input symbol', 'A sorted order of all symbols', 'Constant memory independent of nesting depth'], correctAnswer: 0, explanation: 'The most recently opened delimiter must be matched first, which is LIFO behavior.' }
      ],
      [
        { question: 'A Turing-machine transition commonly specifies the next state, written symbol, and:', options: ['Head movement direction', 'SQL join condition', 'Stack frame size only', 'Grammar parse tree'], correctAnswer: 0, explanation: 'The transition changes state, writes on the tape, and moves the head left or right (or stays, by convention).' },
        { question: 'The standard Turing-machine model has:', options: ['Finite control and an unbounded read/write tape', 'Only a fixed number of input symbols in memory', 'A stack but no tape', 'A DFA transition function only'], correctAnswer: 0, explanation: 'Its unbounded tape provides the computational workspace used in the model.' },
        { question: 'A recognizer for language L may:', options: ['Loop forever on inputs not in L', 'Always halt on every input', 'Accept every nonmember', 'Use no transition function'], correctAnswer: 0, explanation: 'A recognizer must accept members but is not required to halt on nonmembers.' },
        { question: 'A decider for a language must:', options: ['Halt on every input and accept exactly the members', 'Accept members but loop on all nonmembers', 'Use only one tape cell', 'Be nondeterministic'], correctAnswer: 0, explanation: 'Decidability requires a total halting procedure with correct yes/no answers.' },
        { question: 'A configuration of a Turing machine records its state, tape contents, and:', options: ['Head position', 'All possible future inputs', 'Grammar ambiguity count', 'Database transaction log'], correctAnswer: 0, explanation: 'A configuration captures the complete instantaneous machine situation, including tape-head location.' }
      ],
      [
        { question: 'A language is decidable if some Turing machine:', options: ['Halts on every input and decides membership correctly', 'Accepts members but may loop on every nonmember', 'Has no accepting states', 'Uses only finite automata'], correctAnswer: 0, explanation: 'A decider must halt on all inputs with the correct membership answer.' },
        { question: 'The halting problem asks whether:', options: ['An encoded machine eventually halts on a given input', 'A DFA has an accepting state', 'A grammar has a parse tree', 'A database transaction is serializable'], correctAnswer: 0, explanation: 'The input is a machine description and an input string; the question is whether execution halts.' },
        { question: 'The halting problem is:', options: ['Undecidable', 'Regular', 'In constant time for all machines', 'Decidable by a DFA'], correctAnswer: 0, explanation: 'Diagonalization proves that no algorithm decides halting for all machine/input pairs.' },
        { question: 'For a mapping reduction A <=m B, a computable function f must satisfy:', options: ['x in A iff f(x) in B', 'x in A iff f(x) is shorter', 'A and B have identical alphabets', 'f must solve B directly'], correctAnswer: 0, explanation: 'A many-one reduction preserves yes/no membership through the mapping.' },
        { question: 'To prove B undecidable using a known undecidable A, the useful reduction direction is:', options: ['A <=m B', 'B <=m A only', 'A = complement(B) without a mapping', 'B is a subset of A'], correctAnswer: 0, explanation: 'If A reduces to B and B were decidable, A would also be decidable, a contradiction.' }
      ],
      [
        { question: 'P is the class of decision problems solvable by a deterministic algorithm in:', options: ['Polynomial time', 'Constant space only', 'Exponential time only', 'Undecidable time'], correctAnswer: 0, explanation: 'P contains languages decidable in polynomial time on a deterministic Turing machine.' },
        { question: 'A problem is in NP when a proposed yes-certificate can be:', options: ['Verified in polynomial time', 'Solved only by enumeration in exponential time', 'Accepted by a DFA with one state', 'Stored in a B+ tree'], correctAnswer: 0, explanation: 'NP admits polynomial-time verification of certificates for yes-instances.' },
        { question: 'A problem is NP-complete when it is in NP and:', options: ['Every problem in NP reduces to it in polynomial time', 'It is known to be outside NP', 'It has a deterministic constant-time algorithm', 'It is undecidable'], correctAnswer: 0, explanation: 'NP-hardness plus membership in NP defines NP-completeness.' },
        { question: 'Which relationship is known to hold?', options: ['P is a subset of NP', 'NP is a subset of P by proof', 'P equals undecidable languages', 'P and NP are disjoint'], correctAnswer: 0, explanation: 'A deterministic polynomial-time solution is also a polynomial-time verifiable certificate procedure.' },
        { question: 'If an NP-complete problem has a polynomial-time algorithm, then:', options: ['P = NP', 'P is empty', 'The halting problem becomes decidable', 'Every language is regular'], correctAnswer: 0, explanation: 'All NP problems reduce to an NP-complete problem, so its polynomial solution would place all of NP in P.' }
      ]
    ],
    questions: [
      { question: 'A DFA accepts a string when its transition function, starting at q0, ends in:', options: ['Any reachable state', 'A state in the accepting set F', 'A state with no outgoing transition', 'The initial state only'], correctAnswer: 1, explanation: 'Acceptance is defined by the final state belonging to F after consuming the entire input.' },
      { question: 'In the subset construction, a state of the resulting DFA represents:', options: ['A single input symbol', 'A set of states of the original NFA', 'A production of a grammar', 'A stack configuration'], correctAnswer: 1, explanation: 'The DFA tracks the set of all NFA states reachable after the input prefix.' },
      { question: 'Which language is not regular?', options: ['{0,1}*', '{0^n1^m | n,m >= 0}', '{0^n1^n | n >= 0}', 'All strings over {a}'], correctAnswer: 2, explanation: 'Matching an unbounded number of 0s and 1s requires memory beyond a finite-state machine.' },
      { question: 'Which computational model recognizes context-free languages?', options: ['DFA', 'Pushdown automaton', 'Finite transducer only', 'Boolean circuit of fixed size'], correctAnswer: 1, explanation: 'A PDA uses a stack, giving it the memory required for nested structures.' },
      { question: 'The halting problem is undecidable because:', options: ['No Turing machine can simulate another', 'There is no algorithm that correctly decides halting for every encoded machine and input', 'It requires a regular expression', 'Every machine runs forever'], correctAnswer: 1, explanation: 'Diagonalization shows that a universal total halting decider leads to a contradiction.' }
    ]
  },
  {
    match: /\b(operating systems?|os)\b/i,
    topics: ['Processes, threads, and CPU scheduling', 'Process synchronization and classical problems', 'Deadlocks and resource allocation', 'Main memory and paging', 'Virtual memory and page replacement', 'File systems and disk scheduling', 'I/O systems and device management', 'Protection, security, and OS case studies'],
    lessons: ['A process owns an address space and resources; threads share process resources but have separate stacks and execution contexts.', 'A critical section must satisfy mutual exclusion, progress, and bounded waiting. Semaphores and mutexes coordinate concurrent processes.', 'Deadlock requires mutual exclusion, hold-and-wait, no preemption, and circular wait. A system can prevent, avoid, detect, or recover from it.', 'Paging maps virtual pages to physical frames through page tables; a TLB caches recent translations to reduce address-translation cost.', 'Virtual memory loads pages on demand. FIFO can exhibit Belady’s anomaly; LRU replaces the page whose last use is oldest.', 'A file system maps names and directories to disk blocks and metadata. Allocation methods trade off sequential access, fragmentation, and growth.', 'Interrupts let devices signal the CPU asynchronously; DMA transfers blocks with less CPU involvement than programmed I/O.', 'Protection controls access to resources, while security includes defending against unauthorized access and preserving system integrity.'],
    questions: [
      { question: 'Which scheduling algorithm can cause the convoy effect when a long CPU-bound process runs first?', options: ['Round robin', 'First-come, first-served', 'Shortest remaining time', 'Multilevel feedback queue'], correctAnswer: 1, explanation: 'In FCFS, short processes may wait behind a long process at the head of the queue.' },
      { question: 'Which is one of the necessary Coffman conditions for deadlock?', options: ['Preemptive allocation', 'Circular wait', 'Infinite memory', 'Strict FIFO scheduling'], correctAnswer: 1, explanation: 'Circular wait, along with the other three Coffman conditions, is necessary for deadlock.' },
      { question: 'A page fault occurs when:', options: ['A TLB hit occurs', 'A referenced virtual page is not currently in main memory', 'The CPU executes a privileged instruction', 'A process enters the ready queue'], correctAnswer: 1, explanation: 'The OS must fetch the absent page from secondary storage and update the page table.' },
      { question: 'Which page-replacement algorithm may exhibit Belady’s anomaly?', options: ['LRU', 'Optimal', 'FIFO', 'Clock with stack property'], correctAnswer: 2, explanation: 'FIFO can incur more page faults when the number of frames increases.' },
      { question: 'Threads in the same process typically share:', options: ['Their program counters', 'Their stacks', 'The process address space and open files', 'Their CPU register contents'], correctAnswer: 2, explanation: 'Threads share process resources, but each thread has its own registers, program counter, and stack.' }
    ]
  },
  {
    match: /\b(database|dbms|sql)\b/i,
    codeMatch: /\bad\s*506\b/i,
    databaseCourse: true,
    topics: ['Relational model, schemas, keys, and constraints', 'SQL queries, joins, grouping, and subqueries', 'Functional dependencies and 1NF/2NF/3NF/BCNF', 'Relational algebra and query equivalence', 'Transactions, schedules, and ACID properties', 'Conflict serializability, 2PL, and deadlocks', 'B/B+ tree indexing and hashing', 'Query optimization, recovery, and authorization'],
    lessons: ['The relational model represents data as relations with tuples and attributes. Relational algebra operations include selection, projection, union, and join.', 'SQL combines rows using joins and filters them with predicates. Primary keys identify tuples; foreign keys enforce referential integrity.', 'A functional dependency X -> Y means X uniquely determines Y. 3NF and BCNF decompose relations to reduce update anomalies.', 'A transaction is a logical unit of work. ACID means atomicity, consistency, isolation, and durability.', 'Conflict serializability can be tested using a precedence graph; a cycle means the schedule is not conflict-serializable.', 'B+ trees support ordered range queries with logarithmic-height search. Hash indexes are effective for equality lookup but not range scans.', 'A query optimizer compares equivalent plans using estimated cardinalities and I/O costs, then chooses a low-cost execution plan.', 'Write-ahead logging records changes before data pages are written, enabling undo/redo recovery after a failure.'],
    questions: [
      { question: 'Which relational algebra operation selects rows satisfying a predicate?', options: ['Projection', 'Selection', 'Cartesian product', 'Rename'], correctAnswer: 1, explanation: 'Selection (sigma) filters tuples; projection selects attributes/columns.' },
      { question: 'A relation is in 3NF if for every nontrivial FD X -> A, either X is a superkey or:', options: ['A is a prime attribute', 'A is a foreign key', 'X contains one attribute', 'A is unique in the database'], correctAnswer: 0, explanation: '3NF permits a non-superkey determinant when the dependent attribute is prime.' },
      { question: 'Which ACID property ensures a committed transaction survives a system crash?', options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'], correctAnswer: 3, explanation: 'Durability preserves the effects of committed transactions.' },
      { question: 'For a precedence graph of a schedule, conflict serializability holds exactly when the graph is:', options: ['Connected', 'Acyclic', 'Complete', 'Bipartite'], correctAnswer: 1, explanation: 'A cycle in the precedence graph proves that no equivalent serial order exists.' },
      { question: 'Which index structure is generally best suited to range queries?', options: ['B+ tree', 'Static hash table', 'Bloom filter', 'Direct-address table only'], correctAnswer: 0, explanation: 'B+ tree keys are ordered and leaf pages are linked, making range scans efficient.' }
    ]
  },
  {
    match: /\b(computer networks?|networking|data communication)\b/i,
    topics: ['Layered models and physical transmission', 'Data link control and error detection', 'Ethernet, switching, and VLANs', 'IPv4 addressing, subnetting, and routing', 'IPv6, NAT, and network-layer services', 'Transport protocols: TCP and UDP', 'Application protocols: DNS, HTTP, and email', 'Congestion control, security, and network design'],
    lessons: ['Layering separates communication responsibilities. The OSI model has seven layers; TCP/IP groups functions into a smaller protocol stack.', 'Framing delimits link-layer packets. CRC detects burst errors by polynomial division; ARQ protocols retransmit lost or damaged frames.', 'Ethernet switches learn source MAC addresses and forward frames by destination. VLANs create separate logical broadcast domains.', 'IPv4 uses a 32-bit address and prefix length. Longest-prefix match selects the most specific routing-table entry.', 'IPv6 uses 128-bit addresses and a simplified fixed header; NAT commonly translates private IPv4 addresses to public addresses.', 'TCP provides a reliable byte stream using sequence numbers, acknowledgments, retransmission, and flow control; UDP is connectionless.', 'DNS resolves names through a hierarchy of cached records. HTTP uses request/response semantics, commonly over TCP or QUIC.', 'Congestion control adapts sending rate to network capacity; TLS provides confidentiality, integrity, and endpoint authentication.'],
    questions: [
      { question: 'Which layer is responsible for routing packets between IP networks?', options: ['Physical', 'Data link', 'Network', 'Presentation'], correctAnswer: 2, explanation: 'The network layer provides logical addressing and routing across interconnected networks.' },
      { question: 'What does a learning Ethernet switch use to build its forwarding table?', options: ['Destination IP address', 'Source MAC address of arriving frames', 'TCP port number', 'DNS query name'], correctAnswer: 1, explanation: 'The switch associates the source MAC address with the incoming port.' },
      { question: 'Which statement about UDP is correct?', options: ['It guarantees in-order delivery', 'It provides a connectionless datagram service', 'It performs retransmission-based reliability', 'It establishes a three-way handshake'], correctAnswer: 1, explanation: 'UDP has no connection setup and does not guarantee delivery or ordering.' },
      { question: 'In IPv4 forwarding, routers generally choose the route with:', options: ['The shortest textual prefix', 'The longest matching network prefix', 'The largest MAC address', 'The smallest TTL'], correctAnswer: 1, explanation: 'Longest-prefix match selects the most specific matching route.' },
      { question: 'What is the primary purpose of DNS?', options: ['Reliable byte-stream delivery', 'Mapping domain names to resource records such as IP addresses', 'Encrypting Ethernet frames', 'Assigning TCP sequence numbers'], correctAnswer: 1, explanation: 'DNS is a distributed naming system that resolves names to typed resource records.' }
    ]
  },
  {
    match: /\b(programming in python|python programming|python)\b/i,
    topics: ['Python data model and control flow', 'Functions, scope, and recursion', 'Sequences, mappings, and comprehensions', 'Classes, inheritance, and special methods', 'Exceptions, modules, and packages', 'Iterators, generators, and decorators', 'File processing, testing, and debugging', 'Algorithmic complexity and Python applications'],
    lessons: ['Python names refer to objects; assignment binds names rather than copying objects. Mutable and immutable types behave differently under aliasing.', 'Functions are first-class objects. LEGB scope resolution determines name lookup; recursion requires a terminating base case.', 'Lists and tuples are ordered sequences; dictionaries map hashable keys to values. Comprehensions construct collections from iterables.', 'Classes define object behavior and state. Inheritance reuses behavior, while method overriding enables polymorphism.', 'Exceptions communicate runtime failures; modules and packages organize reusable code and control import namespaces.', 'Iterators implement __iter__ and __next__; generators yield values lazily and preserve execution state between yields.', 'Context managers manage setup and cleanup with with. Tests should cover expected results, exceptions, and boundary cases.', 'Python abstractions do not remove algorithmic costs: list membership is O(n), average dictionary lookup is O(1), and sorting is O(n log n).'],
    questions: [
      { question: 'What does Python assignment such as b = a do when a refers to a list?', options: ['Creates a deep copy automatically', 'Binds b to the same list object', 'Converts the list to a tuple', 'Copies only the first element'], correctAnswer: 1, explanation: 'Assignment binds another name to the same object; mutating through either name is visible through both.' },
      { question: 'Which statement about a Python generator is correct?', options: ['It eagerly stores every result in a list', 'It yields values lazily while retaining its suspended execution state', 'It cannot be iterated', 'It always runs in a separate process'], correctAnswer: 1, explanation: 'A generator produces values on demand and resumes after each yield.' },
      { question: 'Which Python collection is best suited to average-case key lookup by hashable key?', options: ['list', 'dict', 'tuple', 'range'], correctAnswer: 1, explanation: 'Python dictionaries use hashing and provide average-case constant-time key lookup.' },
      { question: 'What does the with statement commonly ensure when used with a file object?', options: ['The file is closed when the managed block exits', 'The file is always opened in binary mode', 'All exceptions are ignored', 'The file contents are sorted'], correctAnswer: 0, explanation: 'The file object’s context-manager exit method closes it even when the block raises an exception.' },
      { question: 'What is the average-case time complexity of membership testing in a Python list of n elements?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], correctAnswer: 2, explanation: 'A list search may compare each element until a match is found or the list is exhausted.' }
    ]
  },
  {
    match: /\b(data science|data analytics|data mining|big data)\b/i,
    topics: ['Data lifecycle, types, and data quality', 'Descriptive statistics and probability distributions', 'Data preprocessing and feature engineering', 'Exploratory analysis and visualization', 'Regression, classification, and evaluation', 'Clustering and dimensionality reduction', 'Big-data processing and distributed systems', 'Data governance, privacy, and project synthesis'],
    lessons: ['A data-science workflow frames a measurable question, identifies data sources, checks provenance and quality, and separates analysis from deployment.', 'Mean and variance summarize numeric data; skew and outliers affect interpretation. Probability distributions model uncertainty and sampling behavior.', 'Missingness, duplicates, inconsistent units, and leakage must be handled before modeling. Fit transformations on training data only.', 'Exploratory data analysis uses summaries and visualizations to reveal distributions, relationships, and anomalies without treating correlation as causation.', 'Regression predicts continuous outcomes; classification predicts categories. Select metrics based on target type, class balance, and error costs.', 'Clustering groups observations without labels; PCA projects correlated features into orthogonal components ordered by explained variance.', 'Distributed data processing partitions work across nodes. MapReduce and Spark reduce data movement by operating near partitioned data.', 'Data governance covers lineage, access, retention, privacy, and reproducibility; evaluate model drift and document limitations after deployment.'],
    questions: [
      { question: 'Why must a scaler be fitted on the training partition rather than the full dataset before evaluation?', options: ['To prevent test-set information from leaking into preprocessing', 'To increase the number of labels', 'To make every feature categorical', 'To guarantee a higher test score'], correctAnswer: 0, explanation: 'Fitting on all rows exposes test-set statistics to the training pipeline and biases evaluation.' },
      { question: 'Which statistic is generally more robust to extreme outliers?', options: ['Arithmetic mean', 'Median', 'Variance', 'Range'], correctAnswer: 1, explanation: 'The median depends on rank and is less affected by extreme magnitudes than the mean.' },
      { question: 'A correlation between two variables establishes that:', options: ['One variable causes the other', 'The variables have an observed statistical association, not necessarily causation', 'They have identical distributions', 'There are no confounding variables'], correctAnswer: 1, explanation: 'Association alone cannot establish causality; confounding and study design must be considered.' },
      { question: 'For a highly imbalanced binary classification task, which metric is often more informative than accuracy?', options: ['Precision and recall', 'Mean squared feature value', 'Number of columns', 'Training-set row order'], correctAnswer: 0, explanation: 'Precision and recall expose false-positive and false-negative behavior that accuracy can hide.' },
      { question: 'In PCA, the first principal component is the direction that:', options: ['Minimizes all feature means', 'Maximizes projected variance among unit directions', 'Separates every class perfectly', 'Has zero covariance with every feature'], correctAnswer: 1, explanation: 'PCA orders orthogonal directions by the variance captured after projection.' }
    ]
  },
  {
    match: /\b(machine learning|ml|deep learning)\b/i,
    topics: ['Learning paradigms and data preparation', 'Linear and logistic regression', 'Loss functions, optimization, and regularization', 'Classification and model evaluation', 'Decision trees and ensemble methods', 'Clustering and dimensionality reduction', 'Neural networks and backpropagation', 'Generalization, validation, and responsible ML'],
    lessons: ['Supervised learning estimates a mapping from labeled examples; unsupervised learning finds structure without target labels. Split data before fitting preprocessing steps.', 'Linear regression minimizes a regression loss such as mean squared error. Logistic regression models class probability with the sigmoid function.', 'Gradient descent updates parameters opposite the loss gradient. L1 and L2 regularization penalize model complexity and help reduce overfitting.', 'A confusion matrix yields precision, recall, and F1. Accuracy can be misleading on class-imbalanced datasets.', 'Decision trees split features to reduce impurity. Bagging reduces variance; boosting sequentially focuses on residual errors.', 'K-means minimizes within-cluster squared distance and is sensitive to initialization and feature scale. PCA projects data onto high-variance orthogonal directions.', 'Backpropagation applies the chain rule to compute gradients through layers; gradient-based optimization updates weights to reduce loss.', 'A validation set supports model selection; a separate test set estimates final generalization. Check for leakage, bias, privacy risk, and drift.'],
    questions: [
      { question: 'For binary logistic regression, the sigmoid function maps a real-valued score to:', options: ['A probability in [0,1]', 'A class label in every case', 'An unbounded count', 'A covariance matrix'], correctAnswer: 0, explanation: 'The sigmoid maps any real input to the interval (0,1), interpreted as a positive-class probability.' },
      { question: 'Which metric is TP / (TP + FP)?', options: ['Recall', 'Precision', 'Specificity', 'Accuracy'], correctAnswer: 1, explanation: 'Precision measures the fraction of predicted positives that are truly positive.' },
      { question: 'What is a common effect of increasing the L2 regularization strength?', options: ['Larger coefficient magnitudes', 'A penalty on large coefficients that can reduce overfitting', 'Removal of the loss function', 'Guaranteed zero training error'], correctAnswer: 1, explanation: 'L2 adds a squared-weight penalty, shrinking coefficients and controlling model complexity.' },
      { question: 'In k-means, each iteration alternates between:', options: ['Computing gradients and pruning features', 'Assigning points to nearest centroids and recomputing centroids', 'Sorting labels and fitting a decision tree', 'Sampling classes and calculating entropy'], correctAnswer: 1, explanation: 'The assignment and centroid-update steps iteratively reduce within-cluster squared error.' },
      { question: 'Why should the test set not be repeatedly used to tune hyperparameters?', options: ['It increases feature dimensionality', 'It leaks test information into model selection and biases the final estimate', 'It makes labels categorical', 'It prevents gradient descent'], correctAnswer: 1, explanation: 'Repeated tuning to test results overfits the test set, invalidating it as an unbiased final evaluation.' }
    ]
  },
  {
    match: /\b(artificial intelligence|intelligent systems|ai)\b/i,
    topics: ['Problem formulation and state-space search', 'Uninformed search and complexity', 'Heuristic search and A*', 'Adversarial search and game trees', 'Knowledge representation and propositional logic', 'First-order logic and inference', 'Planning, uncertainty, and Bayesian reasoning', 'Machine learning foundations and AI ethics'],
    lessons: ['An AI search problem specifies states, actions, transition model, initial state, goal test, and path cost. State-space size drives computational cost.', 'BFS is complete for finite branching and finds shallowest solutions; DFS uses less memory but may not terminate in infinite spaces.', 'A* evaluates f(n)=g(n)+h(n). An admissible heuristic never overestimates remaining cost, supporting optimality under standard conditions.', 'Minimax chooses a move assuming an optimal opponent; alpha-beta pruning eliminates branches that cannot affect the final decision.', 'Propositional logic represents facts with Boolean connectives. Resolution derives consequences by refutation after conversion to clause form.', 'First-order logic adds variables and quantifiers. Unification finds substitutions that make two predicate expressions identical.', 'Bayes’ rule updates beliefs: P(H|E)=P(E|H)P(H)/P(E). Planning searches for an action sequence achieving a goal.', 'AI systems should be evaluated for data bias, explainability, privacy, safety, and the impact of errors on affected people.'],
    questions: [
      { question: 'A* search ranks a node n using which evaluation function?', options: ['f(n)=h(n)-g(n)', 'f(n)=g(n)+h(n)', 'f(n)=g(n)h(n)', 'f(n)=h(n)/g(n)'], correctAnswer: 1, explanation: 'A* adds the cost so far g(n) to the heuristic estimate h(n) of remaining cost.' },
      { question: 'Which condition makes a heuristic admissible for a minimization problem?', options: ['It always overestimates the true remaining cost', 'It never overestimates the true remaining cost', 'It is constant for all states', 'It equals the path cost so far'], correctAnswer: 1, explanation: 'An admissible heuristic is an optimistic lower bound on the remaining cost.' },
      { question: 'Alpha-beta pruning in minimax:', options: ['Changes the optimal move', 'Avoids evaluating branches that cannot affect the backed-up value', 'Requires a learned neural network', 'Makes every game tree finite'], correctAnswer: 1, explanation: 'Pruning preserves the minimax result while reducing the number of evaluated nodes.' },
      { question: 'Bayes’ theorem computes P(H|E) as:', options: ['P(H)P(E)', 'P(E|H)P(H)/P(E)', 'P(E)/P(H)', 'P(H|E)P(E|H)'], correctAnswer: 1, explanation: 'Posterior probability equals likelihood times prior divided by evidence probability.' },
      { question: 'In first-order logic, unification is used to:', options: ['Find substitutions that make expressions identical', 'Convert a graph into a tree', 'Estimate a heuristic cost', 'Minimize a finite automaton'], correctAnswer: 0, explanation: 'Unification computes a substitution, when one exists, that makes predicate terms match.' }
    ]
  },
  {
    match: /\b(compiler design|compiler construction|compilers?)\b/i,
    topics: ['Compiler phases and lexical analysis', 'Regular expressions and finite automata for lexing', 'Context-free grammars and parsing', 'LL and LR parsing techniques', 'Syntax-directed translation and semantic analysis', 'Intermediate representations and code generation', 'Runtime environments and storage allocation', 'Code optimization and data-flow analysis'],
    lessons: ['A compiler typically performs lexical analysis, parsing, semantic analysis, intermediate-code generation, optimization, and target-code generation.', 'Lexers recognize tokens using regular languages. Maximal munch selects the longest valid token; symbol tables record identifiers and attributes.', 'A parser checks whether a token sequence derives from a context-free grammar and builds a parse tree or abstract syntax tree.', 'LL parsers scan left to right and construct a leftmost derivation; LR parsers construct a rightmost derivation in reverse using shift/reduce actions.', 'Semantic analysis checks types, scope, and declarations. Syntax-directed definitions attach attributes and actions to grammar productions.', 'Three-address code uses simple statements such as t1 = a * b. Control-flow graphs expose basic blocks and branching structure.', 'Activation records hold call-specific data such as parameters, return address, locals, and saved registers; stack allocation supports nested calls.', 'Common-subexpression elimination reuses computations; liveness analysis identifies values that may be used in the future.'],
    questions: [
      { question: 'Which phase groups characters into tokens such as identifiers and keywords?', options: ['Lexical analysis', 'Semantic analysis', 'Code optimization', 'Register allocation'], correctAnswer: 0, explanation: 'The lexical analyzer recognizes token patterns and supplies tokens to the parser.' },
      { question: 'A predictive LL(1) parser generally requires the grammar to be:', options: ['Ambiguous', 'Left-recursion-free and suitably left-factored', 'Regular only', 'In Chomsky normal form'], correctAnswer: 1, explanation: 'Removing left recursion and factoring common prefixes helps make one-token predictive parsing possible.' },
      { question: 'In an LR parser, a reduce action:', options: ['Consumes an input character without changing state', 'Replaces a recognized handle by its production’s left-hand side', 'Adds a token to the symbol table', 'Emits machine code directly'], correctAnswer: 1, explanation: 'Reduction performs the reverse of a grammar production on the recognized handle.' },
      { question: 'Which representation commonly models basic blocks and control transfers?', options: ['Control-flow graph', 'Regular expression', 'Page table', 'B-tree'], correctAnswer: 0, explanation: 'A control-flow graph has basic blocks as nodes and possible transfers as edges.' },
      { question: 'Liveness analysis determines whether a variable:', options: ['Has a valid lexical token', 'May be used later before being redefined', 'Is stored in a B-tree', 'Belongs to a regular language'], correctAnswer: 1, explanation: 'A variable is live at a point if its current value may be read along a future path before redefinition.' }
    ]
  },
  {
    match: /\b(computer organization|computer architecture|coa|digital logic)\b/i,
    topics: ['Number systems, Boolean algebra, and logic circuits', 'Combinational and sequential circuit design', 'Instruction formats and addressing modes', 'Processor datapath and control unit', 'Pipelining and structural/data/control hazards', 'Memory hierarchy, cache mapping, and locality', 'I/O organization, interrupts, and DMA', 'Performance metrics and parallel architectures'],
    lessons: ['Boolean algebra simplifies logic functions; two’s-complement represents signed integers and supports addition/subtraction with fixed-width arithmetic.', 'Combinational outputs depend on current inputs; sequential circuits add state through latches or flip-flops and are governed by a clock.', 'An instruction set defines operations, encodings, registers, and addressing modes. Effective address calculation depends on the selected mode.', 'A datapath contains registers, an ALU, buses, and multiplexers; the control unit selects micro-operations for each instruction cycle.', 'Pipelining overlaps instruction stages. Data, control, and structural hazards require forwarding, stalls, or branch prediction.', 'Caches exploit temporal and spatial locality. Direct, associative, and set-associative mappings differ in placement and lookup flexibility.', 'Interrupts provide event-driven control transfer; DMA moves data between an I/O device and memory with reduced CPU intervention.', 'CPU time depends on instruction count, CPI, and clock cycle time. Amdahl’s law limits speedup when only part of a workload is parallelized.'],
    questions: [
      { question: 'In two’s-complement arithmetic, negation of a bit vector is performed by:', options: ['Shifting left once', 'Inverting all bits and adding 1', 'Appending a zero', 'Swapping the most and least significant bits'], correctAnswer: 1, explanation: 'Two’s-complement negation is bitwise complement plus one, within the fixed word width.' },
      { question: 'A data hazard in a pipeline occurs when:', options: ['Two instructions need the same hardware resource', 'An instruction depends on a result not yet produced by an earlier instruction', 'A branch changes the next instruction address', 'A cache line is replaced'], correctAnswer: 1, explanation: 'A read-after-write dependency can require forwarding or a stall until the value is available.' },
      { question: 'Which cache mapping permits any memory block to be placed in any cache line?', options: ['Direct mapped', 'Fully associative', 'One-way set associative', 'Fixed-offset mapped'], correctAnswer: 1, explanation: 'A fully associative cache has no fixed line or set restriction for a memory block.' },
      { question: 'CPU execution time is commonly expressed as:', options: ['Instruction count x CPI x clock cycle time', 'Cache size / clock rate', 'CPI + instruction count', 'Clock rate x memory capacity'], correctAnswer: 0, explanation: 'Execution time is the product of instruction count, cycles per instruction, and cycle duration.' },
      { question: 'DMA is primarily used to:', options: ['Decode opcodes', 'Transfer blocks between an I/O device and memory with less CPU involvement', 'Eliminate all interrupts', 'Increase the instruction word size'], correctAnswer: 1, explanation: 'A DMA controller performs bulk data movement while freeing the CPU for other work.' }
    ]
  },
  {
    match: /\b(discrete mathematics|discrete structures|graph theory)\b/i,
    topics: ['Propositional logic and proof techniques', 'Predicate logic, sets, and relations', 'Functions, equivalence relations, and partial orders', 'Counting principles and the pigeonhole principle', 'Recurrences and mathematical induction', 'Graphs, connectivity, and trees', 'Boolean algebra and combinatorics', 'Probability, generating functions, and applications'],
    lessons: ['Propositions have truth values; equivalences such as De Morgan’s laws support simplification. Direct, contrapositive, and contradiction proofs are standard methods.', 'A relation on a set is a subset of its Cartesian product. Reflexivity, symmetry, antisymmetry, and transitivity characterize common relation types.', 'An equivalence relation partitions a set into disjoint equivalence classes. A partial order is reflexive, antisymmetric, and transitive.', 'The product rule counts sequential choices; permutations count ordered selections and combinations count unordered selections.', 'A recurrence defines terms from earlier terms. Induction proves a base case and an inductive step; substitution or characteristic roots can solve recurrences.', 'A tree is a connected acyclic graph. A connected graph with n vertices has at least n-1 edges; a tree has exactly n-1.', 'Boolean algebra identities simplify switching functions. Inclusion-exclusion corrects overcounting among intersecting sets.', 'Discrete probability assigns mass to outcomes; conditional probability and Bayes’ rule update event probabilities given evidence.'],
    questions: [
      { question: 'A relation that is reflexive, antisymmetric, and transitive is a:', options: ['Equivalence relation', 'Partial order', 'Function', 'Partition'], correctAnswer: 1, explanation: 'These three properties define a partial order; an equivalence relation uses symmetry instead of antisymmetry.' },
      { question: 'How many edges does a tree with n vertices have?', options: ['n', 'n - 1', 'n + 1', '2n'], correctAnswer: 1, explanation: 'Every finite tree with n vertices has exactly n-1 edges.' },
      { question: 'The pigeonhole principle guarantees that placing n+1 objects into n boxes results in:', options: ['Every box containing two objects', 'At least one box containing at least two objects', 'Exactly one empty box', 'At most one object per box'], correctAnswer: 1, explanation: 'With more objects than boxes, at least one box must contain multiple objects.' },
      { question: 'The number of ways to choose r objects from n distinct objects when order does not matter is:', options: ['n^r', 'n!/(n-r)!', 'n!/(r!(n-r)!)', 'r!'], correctAnswer: 2, explanation: 'The binomial coefficient counts unordered r-element subsets.' },
      { question: 'A standard proof by mathematical induction requires:', options: ['Only a numerical example', 'A base case and an implication from k to k+1', 'A counterexample', 'A truth table for every integer'], correctAnswer: 1, explanation: 'The base case starts the chain, and the inductive step propagates truth to subsequent integers.' }
    ]
  },
  {
    match: /\b(programming in c|c programming|c language|programming fundamentals|programming for problem solving|problem solving and programming)\b/i,
    topics: ['Types, expressions, and control flow', 'Functions, recursion, and parameter passing', 'Arrays, strings, and memory representation', 'Pointers, structures, and dynamic allocation', 'Object-oriented programming and abstraction', 'Exceptions, modules, and standard libraries', 'File handling, testing, and debugging', 'Algorithmic problem solving and complexity'],
    lessons: ['A type constrains representable values and operations. Operator precedence, integer conversion, and short-circuit evaluation affect expression results.', 'A function call creates an activation record. Recursion requires a base case and a progress step; parameter passing semantics determine whether values can be modified by a callee.', 'Arrays store same-type elements contiguously; indexing computes an address from a base and offset. Strings require careful bounds and termination handling.', 'Pointers store addresses; dynamic allocation requires matching lifetime management. Structures group fields, while invalid or dangling pointers cause undefined behavior in C.', 'Encapsulation hides representation behind an interface; inheritance and polymorphism support extensible object-oriented designs.', 'Modules organize reusable declarations and implementations. Exceptions separate error handling from normal control flow.', 'File APIs report failures that should be checked. Unit tests cover expected behavior, boundary cases, and regressions.', 'Choose data structures and algorithms based on input constraints; analyze time and auxiliary space as input size grows.'],
    questions: [
      { question: 'In C, what does the expression sizeof(array) / sizeof(array[0]) compute when array is an actual array in the same scope?', options: ['The array capacity in elements', 'The number of bytes in one element', 'The address of the last element', 'The array’s maximum index'], correctAnswer: 0, explanation: 'Dividing total array bytes by one element’s byte size gives the element count.' },
      { question: 'What is the essential purpose of a recursion base case?', options: ['To allocate a global variable', 'To terminate recursive calls for a smallest subproblem', 'To guarantee constant space', 'To convert recursion into iteration automatically'], correctAnswer: 1, explanation: 'Without a reachable base case, recursive calls may continue until resource exhaustion.' },
      { question: 'In C, what does the expression *(p + i) access when p points to the first element of an array?', options: ['The element at index i', 'The address of p', 'The element at index p + i bytes', 'The array length'], correctAnswer: 0, explanation: 'Pointer arithmetic scales i by the pointed-to type size, so *(p+i) is equivalent to p[i].' },
      { question: 'Which complexity class describes binary search on a sorted array?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'], correctAnswer: 1, explanation: 'Each comparison halves the remaining search interval.' },
      { question: 'Why should a dynamically allocated resource be released when it is no longer needed in C?', options: ['To change its declared type', 'To avoid resource leaks and preserve memory availability', 'To make pointers immutable', 'To guarantee the compiler inlines a function'], correctAnswer: 1, explanation: 'Calling the appropriate deallocation routine returns the allocated storage to the allocator.' }
    ]
  },
  {
    match: /\b(algorithms?|daa|design and analysis)\b/i,
    topics: ['Asymptotic analysis and recurrences', 'Divide-and-conquer algorithms', 'Greedy algorithms and correctness proofs', 'Dynamic programming and optimal substructure', 'Graph algorithms: shortest paths and MST', 'Network flow and matching', 'NP-completeness and reductions', 'Approximation, randomized algorithms, and review'],
    lessons: ['Big-O is an asymptotic upper bound; Theta is a tight bound. Recurrence trees and the Master theorem analyze divide-and-conquer running time.', 'Merge sort divides, recursively sorts, and merges in O(n log n). Binary search reduces a sorted search interval by half each iteration.', 'A greedy algorithm makes a locally optimal choice. Correctness typically follows from an exchange argument or a cut property.', 'Dynamic programming stores solutions to overlapping subproblems and uses optimal substructure; memoization is top-down and tabulation is bottom-up.', 'Dijkstra’s algorithm requires nonnegative edge weights. Kruskal’s and Prim’s algorithms construct a minimum spanning tree using cut properties.', 'Maximum flow is bounded by the capacity of every source-sink cut; augmenting paths increase flow until no residual path remains.', 'A problem is NP-complete if it is in NP and every problem in NP reduces to it in polynomial time.', 'Randomized algorithms use random choices; approximation algorithms give a bounded-quality solution when exact optimization is intractable.'],
    questions: [
      { question: 'What is the asymptotic running time of merge sort in the worst case?', options: ['O(log n)', 'O(n)', 'O(n log n)', 'O(n^2)'], correctAnswer: 2, explanation: 'Its recurrence is T(n)=2T(n/2)+Theta(n), yielding Theta(n log n).' },
      { question: 'Dijkstra’s single-source shortest-path algorithm assumes:', options: ['All edge weights are nonnegative', 'The graph is a tree', 'All edge weights are equal', 'The graph is acyclic'], correctAnswer: 0, explanation: 'Negative edges can invalidate Dijkstra’s greedy finalization of distances.' },
      { question: 'Dynamic programming is especially applicable when a problem has:', options: ['Only one feasible solution', 'Overlapping subproblems and optimal substructure', 'No repeated states', 'A necessarily greedy optimum'], correctAnswer: 1, explanation: 'These properties allow subproblem results to be reused in constructing an optimum.' },
      { question: 'For a minimization problem, an approximation ratio of 2 generally means the algorithm returns a solution of cost at most:', options: ['OPT/2', '2 x OPT', 'OPT + 2', 'n x OPT for every n'], correctAnswer: 1, explanation: 'A factor-2 guarantee bounds the returned cost by twice the optimal cost.' },
      { question: 'To prove a decision problem is NP-complete, one must show it is in NP and:', options: ['It has a greedy algorithm', 'A known NP-complete problem reduces to it in polynomial time', 'It is undecidable', 'Its instances have constant size'], correctAnswer: 1, explanation: 'A polynomial-time reduction from a known NP-complete problem establishes NP-hardness.' }
    ]
  }
];

const COURSE_DYNAMIC_WEEK_FOCUSES_ = [
  'core concepts and terminology', 'formal models and representations',
  'structures, relationships, and constraints', 'operations and analytical methods',
  'algorithms, correctness, and complexity', 'system design and implementation',
  'performance, limitations, and trade-offs', 'integrated technical applications'
];

function normalizeCourseSubjectText_(value) {
  return String(value === undefined || value === null ? '' : value).toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dynamicCourseWeekTopics_(courseTitle) {
  const title = String(courseTitle || '').trim() || 'CSE course';
  const terms = normalizeCourseSubjectText_(title).split(' ').filter(term =>
    term.length > 1 && !/^(a|an|and|for|in|of|the|to|with|course|subject|cse|cs|ad|\d+)$/.test(term));
  const subjectWords = terms.join(' ') || title;
  return COURSE_DYNAMIC_WEEK_FOCUSES_.map(focus =>
    title + ': ' + subjectWords + ' ' + focus);
}

function courseQuizOptionValue_(option, index) {
  if (option && typeof option === 'object') {
    const value = val_(option, ['value', 'id', 'text', 'label', 'name']);
    return value !== '' ? value : String(index);
  }
  return String(option === undefined || option === null ? '' : option);
}

function courseQuizOptions_(question) {
  const options = parseCourseValue_(courseRawValue_(question, ['options', 'choices']), []);
  return Array.isArray(options) ? options : [];
}

function courseQuizOptionMatches_(option, value, index) {
  const expected = String(value === undefined || value === null ? '' : value);
  if (courseQuizOptionValue_(option, index) === expected) return true;
  if (!option || typeof option !== 'object') return false;
  return ['value', 'id', 'text', 'label', 'name'].some(key => {
    const optionValue = val_(option, [key]);
    return optionValue !== '' && optionValue === expected;
  });
}

function courseQuizCorrectAnswerValue_(question, options) {
  const explicitValue = courseRawValue_(question, ['correctanswervalue']);
  const explicitText = courseRawValue_(question, ['correctanswertext', 'correctoptiontext']);
  const answerIndex = courseRawValue_(question, ['correctanswerindex', 'answerindex']);
  const rawAnswer = courseRawValue_(question, ['correctanswer', 'correctoption', 'answer']);
  const explicit = explicitValue !== undefined && explicitValue !== null && explicitValue !== ''
    ? explicitValue
    : explicitText;

  if (explicit !== undefined && explicit !== null && explicit !== '') {
    const matchingIndex = options.findIndex((option, index) =>
      courseQuizOptionMatches_(option, explicit, index)
    );
    return matchingIndex >= 0 ? courseQuizOptionValue_(options[matchingIndex], matchingIndex) : String(explicit);
  }

  const indexValue = answerIndex !== undefined && answerIndex !== null && answerIndex !== ''
    ? Number(answerIndex)
    : typeof rawAnswer === 'number' ? rawAnswer : NaN;
  if (Number.isInteger(indexValue) && indexValue >= 0 && indexValue < options.length) {
    return courseQuizOptionValue_(options[indexValue], indexValue);
  }

  if (rawAnswer !== undefined && rawAnswer !== null && rawAnswer !== '') {
    const matchingIndex = options.findIndex((option, index) =>
      courseQuizOptionMatches_(option, rawAnswer, index)
    );
    if (matchingIndex >= 0) return courseQuizOptionValue_(options[matchingIndex], matchingIndex);
    const numericIndex = Number(rawAnswer);
    if (Number.isInteger(numericIndex) && numericIndex >= 0 && numericIndex < options.length) {
      return courseQuizOptionValue_(options[numericIndex], numericIndex);
    }
    return String(rawAnswer);
  }
  return '';
}

function courseQuizNormalizeOptions_(options) {
  return (Array.isArray(options) ? options : []).map((option, index) => {
    if (!option || typeof option !== 'object') return option;
    const value = courseQuizOptionValue_(option, index);
    return val_(option, ['value', 'id', 'text', 'label', 'name']) !== ''
      ? option
      : Object.assign({}, option, { value: value });
  });
}

function courseQuizWithAnswerValues_(questions) {
  return (Array.isArray(questions) ? questions : []).map(question => {
    const options = courseQuizNormalizeOptions_(courseQuizOptions_(question));
    return Object.assign({}, question, {
      options: options,
      correctAnswerValue: courseQuizCorrectAnswerValue_(question, options)
    });
  });
}

function courseModuleWithAnswerValues_(module) {
  if (!module || !Array.isArray(module.quiz)) return module;
  return Object.assign({}, module, {
    quiz: courseQuizWithAnswerValues_(module.quiz)
  });
}

function courseQuizRotateOptions_(questions, weekNumber) {
  return courseQuizWithAnswerValues_(questions).map((question, index) => {
    const options = question.options;
    const answerValue = question.correctAnswerValue;
    const offset = options.length ? (weekNumber + index) % options.length : 0;
    const shuffledOptions = options.slice(offset).concat(options.slice(0, offset));
    const correctAnswer = shuffledOptions.findIndex((option, optionIndex) =>
      courseQuizOptionValue_(option, optionIndex) === String(answerValue)
    );
    return Object.assign({}, question, {
      options: shuffledOptions,
      correctAnswer: correctAnswer,
      correctAnswerValue: answerValue
    });
  });
}

function courseLessonFacts_(lesson) {
  return String(lesson || '').split(/(?:[.!?]\s+|;\s+)/)
    .map(fact => fact.trim())
    .filter(fact => fact.length > 12);
}

function courseSyllabusWeekQuestions_(courseTitle, weekNumber, syllabus) {
  const weekIndex = weekNumber - 1;
  const topic = syllabus.topics[weekIndex] || 'Week ' + weekNumber;
  const lessons = Array.isArray(syllabus.lessons) ? syllabus.lessons : [];
  const facts = courseLessonFacts_(lessons[weekIndex]);
  const correctFacts = facts.length
    ? facts
    : ['Week ' + weekNumber + ' focuses on ' + topic + ' in ' + courseTitle + '.'];
  const distractors = [];
  lessons.forEach((lesson, index) => {
    if (index === weekIndex) return;
    courseLessonFacts_(lesson).forEach(fact => {
      if (distractors.indexOf(fact) < 0) distractors.push(fact);
    });
  });
  const framesByWeek = [
    ['Which foundational idea is introduced by', 'What initial model represents', 'Which basic property belongs to', 'What rule guides a first analysis of', 'Which statement establishes the meaning of'],
    ['Which representation is used for', 'How are the elements organized in', 'Which relationship is central to', 'What structure supports reasoning about', 'Which statement explains a model for'],
    ['Which operation transforms', 'What sequence of steps applies to', 'How does the lesson characterize', 'Which condition controls', 'What result follows from'],
    ['Which procedure is used to analyze', 'What trace demonstrates', 'Which behavior should be observed when applying', 'How is correctness checked for', 'Which outcome follows from'],
    ['Which complexity or correctness claim applies to', 'What evidence supports an analysis of', 'Which bound or invariant is relevant to', 'How should a solution evaluate', 'Which technical conclusion is justified for'],
    ['Which design choice is appropriate for', 'What constraint influences an implementation of', 'Which trade-off matters when using', 'How should a system incorporate', 'Which failure mode should be considered for'],
    ['Which real application uses', 'What limitation affects', 'Which operational consequence follows from', 'How does an applied problem use', 'Which performance consideration is relevant to'],
    ['Which integrated method combines', 'What conclusion follows when applying', 'How should a complete solution handle', 'Which end-to-end result is supported for', 'What review statement best summarizes']
  ];
  const stems = (framesByWeek[weekIndex] || framesByWeek[7]).map(frame =>
    frame + ' ' + topic + ' in ' + courseTitle + '?'
  );

  return stems.map((stem, index) => {
    const correctFact = correctFacts[index % correctFacts.length];
    const options = [];
    for (let offset = 0; offset < distractors.length && options.length < 3; offset++) {
      const distractor = distractors[(weekIndex + index + offset) % distractors.length];
      if (distractor !== correctFact && options.indexOf(distractor) < 0) options.push(distractor);
    }
    while (options.length < 3) {
      options.push('This topic has no technical rules or applications in ' + courseTitle + '.');
    }
    const correctAnswer = 0;
    options.splice(correctAnswer, 0, correctFact);
    return {
      question: stem,
      options: options,
      correctAnswer: correctAnswer,
      correctAnswerValue: correctFact,
      explanation: 'This statement is drawn from the Week ' + weekNumber + ' lesson on ' + topic + ': ' + correctFact
    };
  });
}

function dynamicCourseQuestions_(courseTitle, topic) {
  const subject = String(courseTitle || 'CSE course');
  return [
    {
      question: 'For ' + topic + ' in ' + subject + ', which representation best supports precise technical reasoning?',
      options: ['A formal model of the subject entities, states, and constraints', 'An implementation sketch without a defined domain', 'A measured result without a system representation', 'A data representation that omits its constraints'],
      correctAnswer: 0,
      explanation: 'A domain-specific model makes the subject entities, states, and constraints explicit so a solution can be analyzed.'
    },
    {
      question: 'When analyzing ' + topic + ', what should a valid technical specification identify?',
      options: ['Inputs, outputs, assumptions, and governing constraints', 'Only implementation variable names', 'An output without a defined input domain', 'Architecture choices without behavioral requirements'],
      correctAnswer: 0,
      explanation: 'A precise specification defines the problem domain and the required behavior.'
    },
    {
      question: 'Which evidence most directly supports correctness of a method for ' + topic + '?',
      options: ['A reasoned argument that the method satisfies its specification and invariants', 'One successful run on a single input', 'Successful compilation without behavioral checks', 'A typical-case test with no correctness argument'],
      correctAnswer: 0,
      explanation: 'Correctness is established by showing that the method satisfies its specification, not by one observed run.'
    },
    {
      question: 'To compare two designs for ' + topic + ', which engineering measures are most relevant?',
      options: ['Correctness, resource cost, and the subject’s constraints', 'Only the number of implementation components', 'Only the average-case resource cost', 'The implementation language without its behavior'],
      correctAnswer: 0,
      explanation: 'A design comparison should include whether each alternative meets the requirements and its relevant resource costs.'
    },
    {
      question: 'A useful boundary analysis for ' + topic + ' examines:',
      options: ['Limit cases in the defined domain and their effect on system behavior', 'Repeated nominal inputs only', 'Values outside the specified input domain only', 'A typical input without observing system behavior'],
      correctAnswer: 0,
      explanation: 'Boundary cases test assumptions and behavior at the limits of the subject’s stated domain.'
    }
  ];
}

function courseSyllabus_(courseTitle, courseId) {
  const title = normalizeCourseSubjectText_(courseTitle);
  const code = normalizeCourseSubjectText_(courseId);
  return COURSE_SYLLABI_.find(item => item.match.test(title)) ||
    COURSE_SYLLABI_.find(item =>
      (item.codeMatch && item.codeMatch.test(code)) || item.match.test(code)) ||
    null;
}

function courseWeekTitle_(courseTitle, weekNumber, courseId) {
  const syllabus = courseSyllabus_(courseTitle, courseId);
  return syllabus && syllabus.topics[weekNumber - 1] ||
    dynamicCourseWeekTopics_(courseTitle)[weekNumber - 1];
}

function courseWeekDiagram_(syllabus, weekNumber, courseTitle, topic) {
  if (syllabus && syllabus.formalLanguageCourse) {
    return [
      'Sigma={0,1}; Sigma* -> L subset Sigma*',
      'NFA states --subset construction--> DFA states',
      'regular expression <-> finite automaton -> pumping argument',
      'S -> aSb | epsilon\nparse tree leaves: a a b b',
      'input -> finite control <-> stack',
      'tape cells <-> head -> finite control',
      'known undecidable problem -> mapping reduction -> target',
      'P subseteq NP\nNP-complete = NP-hard and in NP'
    ][weekNumber - 1];
  }
  return courseTitle + ' -> ' + topic;
}
const COURSE_PROGRESS_HEADERS_ = [
  'Enrollment', 'StudentName', 'CourseId', 'CourseTitle',
  'CompletedModules', 'StartedAt', 'UpdatedAt'
];
const COURSE_COMPLETION_HEADERS_ = [
  'LoginID', 'Enrollment', 'StudentName', 'CourseId', 'CourseTitle',
  'Status', 'CertificateLink', 'CompletedAt'
];
const COURSE_CONTENT_HEADERS_ = [
  'CourseId', 'CourseTitle', 'Week', 'ModuleJson', 'ContentSource', 'UpdatedAt'
];

function courseWeeks_(course) {
  const raw = parseCourseValue_(courseRawValue_(course, ['modulesjson', 'modules', 'weeks']), []);
  let source = Array.isArray(raw) ? raw : raw && Array.isArray(raw.weeks) ? raw.weeks : [];
  if (!source.length && raw && typeof raw === 'object') {
    for (let week = 1; week <= 8; week++) {
      const value = raw['week' + week] || raw['Week ' + week] || raw[String(week)];
      if (value) {
        source.push(value && typeof value === 'object'
          ? Object.assign({ week: week }, value)
          : { week: week, title: String(value) });
      }
    }
  }

  const indexed = {};
  source.forEach((item, index) => {
    const module = item && typeof item === 'object' ? item : { title: String(item || '') };
    const explicitWeek = val_(module, ['week', 'weeknumber', 'weekno', 'number']);
    const moduleIndex = val_(module, ['moduleindex']);
    const week = Number(explicitWeek || (moduleIndex !== '' ? Number(moduleIndex) + 1 : index + 1));
    if (Number.isInteger(week) && week >= 1 && week <= 8) indexed[week] = module;
  });

  const courseId = val_(course, ['courseid', 'course_id', 'coursecode']);
  const courseTitle = val_(course, ['coursetitle', 'title', 'name']) || courseId || 'CSE course';
  return COURSE_DYNAMIC_WEEK_FOCUSES_.map((focus, index) => {
    const week = index + 1;
    const module = Object.assign({
      week: week,
      moduleIndex: index,
      title: courseWeekTitle_(courseTitle, week, courseId),
      readingMaterial: 'Week ' + week + ' covers ' + courseWeekTitle_(courseTitle, week, courseId) + ' in ' + courseTitle + '.'
    }, indexed[week] || {});
    module.curriculumVersion = courseModuleHasContent_(module)
      ? Number(module.curriculumVersion) || 0
      : COURSE_CONTENT_VERSION_;
    return module;
  });
}

function courseModuleCacheKey_(courseId, courseTitle, weekNumber) {
  const value = Utilities.base64EncodeWebSafe(String(courseId) + ':' + String(courseTitle) + ':' + weekNumber + ':v' + COURSE_CONTENT_VERSION_).replace(/=+$/g, '');
  return 'JNCT_COURSE_MODULE_' + value.slice(0, 180);
}

function courseModuleHasContent_(module) {
  return Boolean(module && Array.isArray(module.lessons) && module.lessons.length &&
    Array.isArray(module.quiz) && module.quiz.length);
}

function courseModuleHasStudyTemplate_(module) {
  return /foundations.{0,25}learning goals|core syntax.{0,30}essential concepts|learning a new topic|worked example|useful way to practice|finding a mistake|understand a course task|avoid describing your decisions/i
    .test(JSON.stringify(module || {}));
}

function courseStarterModule_(courseTitle, weekNumber, moduleTitle, task, courseId) {
  const syllabus = courseSyllabus_(courseTitle, courseId);
  if (syllabus && syllabus.databaseCourse) {
    const plan = DBMS_WEEK_PLANS_[weekNumber - 1];
    return {
      title: moduleTitle,
      moduleIndex: weekNumber - 1,
      week: weekNumber,
      curriculumVersion: COURSE_CONTENT_VERSION_,
      readingMaterial: courseTitle + ' - Week ' + weekNumber + ': ' + syllabus.topics[weekNumber - 1],
      defaultTask: task,
      contentSource: 'starter',
      lessons: plan.lessons.map((lesson, index) => ({
        day: index + 1,
        title: lesson[0],
        content: lesson[1],
        example: lesson[2],
        diagram: lesson[3]
      })),
      quiz: courseQuizRotateOptions_(plan.quiz.map(question => ({
        question: question[0],
        options: question[1],
        correctAnswer: question[2],
        explanation: question[3]
      })), weekNumber)
    };
  }
  const topic = syllabus ? syllabus.topics[weekNumber - 1] : moduleTitle;
  const lessonFocuses = [
    'definition, terminology, and formal model',
    'representation, components, and invariants',
    'core operations, rules, or algorithms',
    'a worked technical trace with intermediate states',
    'correctness arguments and time/space analysis',
    'edge cases, failure modes, and design trade-offs',
    'university-exam applications and integrated problems'
  ];
  const lessonDetails = syllabus && syllabus.lessons[weekNumber - 1]
    ? syllabus.lessons[weekNumber - 1]
    : 'In ' + courseTitle + ', analyze ' + topic + ' by identifying its domain entities, formal representations, operating constraints, technical methods, and measurable correctness or performance criteria.';
  const lessonPrompts = [
    'Define the principal terms and state the formal model or assumptions.',
    'Explain the representation and identify its components or invariants.',
    'Derive the core operation, rule, or algorithm for this topic.',
    'Trace a concrete input or derivation and show the intermediate states.',
    'Establish correctness conditions and analyze time, space, or resource cost.',
    'Work through boundary cases and explain the consequences of design choices.',
    'Solve an exam-style application using the appropriate technical method.'
  ];
  const questions = syllabus && syllabus.questionsByWeek
    ? syllabus.questionsByWeek[weekNumber - 1]
    : syllabus
      ? courseSyllabusWeekQuestions_(courseTitle, weekNumber, syllabus)
      : dynamicCourseQuestions_(courseTitle, topic);
  return {
    title: moduleTitle,
    moduleIndex: weekNumber - 1,
    week: weekNumber,
    curriculumVersion: COURSE_CONTENT_VERSION_,
    readingMaterial: courseTitle + ' - Week ' + weekNumber + ': ' + topic + '. ' + lessonDetails,
    defaultTask: task,
    contentSource: 'starter',
    lessons: lessonFocuses.map((focus, index) => ({
      day: index + 1,
      title: topic + ': ' + focus,
      content: lessonDetails + ' Day focus: ' + lessonPrompts[index],
      example: syllabus
        ? 'Apply ' + topic + ' to a representative ' + courseTitle + ' problem; show the relevant states or derivation and verify the result against the stated property.'
        : 'For ' + topic + ', state the input and assumptions, apply the relevant course method, and verify correctness and complexity.',
      diagram: courseWeekDiagram_(syllabus, weekNumber, courseTitle, topic) + '\n' + focus
    })),
    quiz: courseQuizRotateOptions_(questions, weekNumber)
  };
}

function validCourseAiModule_(module) {
  return Boolean(module && typeof module.readingMaterial === 'string' && module.readingMaterial.trim() &&
    Array.isArray(module.lessons) && module.lessons.length === 7 &&
    module.lessons.every((lesson, index) => lesson && Number(lesson.day) === index + 1 &&
      typeof lesson.title === 'string' && lesson.title.trim() &&
      typeof lesson.content === 'string' && lesson.content.trim() &&
      typeof lesson.example === 'string' && lesson.example.trim() &&
      typeof lesson.diagram === 'string' && lesson.diagram.trim()) &&
    Array.isArray(module.quiz) && module.quiz.length === 5 &&
    module.quiz.every(question => question && typeof question.question === 'string' &&
      question.question.trim() && Array.isArray(question.options) && question.options.length === 4 &&
      question.options.every(option => typeof option === 'string' && option.trim()) &&
      Number.isInteger(Number(question.correctAnswer)) && Number(question.correctAnswer) >= 0 &&
      Number(question.correctAnswer) < 4 && typeof question.explanation === 'string' &&
      question.explanation.trim()) &&
    !/learning goals|what you already know|study skills|worked example/i.test(
      JSON.stringify([module.readingMaterial, module.lessons, module.quiz])
    ) && !courseModuleHasStudyTemplate_(module));
}

function generateCourseWeekModule_(courseTitle, weekNumber, moduleTitle, task, courseId) {
  const syllabus = courseSyllabus_(courseTitle, courseId);
  const fallback = courseStarterModule_(courseTitle, weekNumber, moduleTitle, task, courseId);
  if (syllabus && syllabus.databaseCourse) return fallback;
  const properties = PropertiesService.getScriptProperties();
  const apiKey = properties.getProperty('GEMINI_API_KEY');
  if (!apiKey) return fallback;

  try {
    const syllabusTopics = syllabus ? syllabus.topics.join('; ') : 'Use the actual established undergraduate CSE/AI&DS syllabus for this subject; do not invent a generic study-skills course.';
    const prompt = 'Create authentic university-level B.Tech Computer Science & Engineering / AI & Data Science course material. ' +
      'CourseTitle is "' + courseTitle + '". Week ' + weekNumber + ' syllabus topic is "' + moduleTitle + '". ' +
      'The assigned task is "' + task + '". The eight-course-topic sequence is: ' + syllabusTopics + '.\n' +
      'Return only JSON with exactly these fields:\n' +
      '{"readingMaterial":"a structured introduction with headings or clear paragraphs",' +
      '"lessons":[{"day":1,"title":"short title","content":"accurate explanation","example":"a concrete example with a brief explanation","diagram":"a concise subject-specific ASCII diagram"}],' +
      '"quiz":[{"question":"question based on this week’s teaching","options":["four choices"],"correctAnswer":0,"explanation":"why the answer is correct"}]}\n' +
      'Include exactly 7 lessons numbered day 1 through day 7 and exactly 5 multiple-choice quiz questions, each with four options. ' +
      'Teach real syllabus concepts, definitions, algorithms, derivations, data structures, complexity, and engineering applications at B.Tech examination level. ' +
      'Make each day cover a distinct technical subtopic of the listed week, include a real subject-specific diagram (data flow, schema, state transition, algorithm trace, or architecture as appropriate), and ensure every quiz question tests those taught concepts. ' +
      'Use precise technical terminology, plausible distractors, one unambiguously correct answer, and brief technically correct explanations. ' +
      'Do not include study advice, goal setting, generic practice instructions, project-planning filler, or prompts to describe decisions. ' +
      'Avoid generic example-following lesson titles; examples must demonstrate a concrete course concept with actual values, steps, or a formal result. ' +
      'Assume standard undergraduate prerequisites; do not make unsupported claims about a specific university scheme.';
    const model = properties.getProperty('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      }),
      muteHttpExceptions: true
    });
    const responseBody = JSON.parse(response.getContentText() || '{}');
    if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
      throw new Error(responseBody.error && responseBody.error.message || 'Gemini request failed.');
    }
    const text = responseBody.candidates && responseBody.candidates[0] &&
      responseBody.candidates[0].content && responseBody.candidates[0].content.parts &&
      responseBody.candidates[0].content.parts[0] && responseBody.candidates[0].content.parts[0].text;
    if (!text) throw new Error('Gemini returned no lesson content.');
    const generated = JSON.parse(String(text).replace(/^```(?:json)?\s*|\s*```$/g, '').trim());
    if (!validCourseAiModule_(generated)) throw new Error('Gemini returned an invalid weekly module.');
    return Object.assign({}, generated, {
      title: moduleTitle,
      moduleIndex: weekNumber - 1,
      week: weekNumber,
      curriculumVersion: COURSE_CONTENT_VERSION_,
      defaultTask: task,
      contentSource: 'ai'
    });
  } catch (error) {
    console.error('Course week generation failed: ' + (error && error.message ? error.message : error));
    return fallback;
  }
}

function courseModuleForStudent_(course, weekNumber, generateIfMissing) {
  const courseId = val_(course, ['courseid', 'course_id', 'coursecode']);
  const courseTitle = val_(course, ['coursetitle', 'title', 'name']) || String(courseId);
  const cache = CacheService.getScriptCache();
  const cacheKey = courseModuleCacheKey_(courseId, courseTitle, weekNumber);
  try {
    const cached = cache.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (courseModuleHasContent_(parsed) && Number(parsed.curriculumVersion) === COURSE_CONTENT_VERSION_ &&
          !courseModuleHasStudyTemplate_(parsed)) return courseModuleWithAnswerValues_(parsed);
    }
  } catch (error) {}

  const contentRows = readRows_(SHEET_NAMES.COURSE_CONTENT, COURSE_CONTENT_HEADERS_);
  const saved = contentRows.find(row =>
    normIdentity_(val_(row, ['courseid'])) === normIdentity_(courseId) &&
    Number(val_(row, ['week'])) === Number(weekNumber) &&
    normIdentity_(val_(row, ['coursetitle'])) === normIdentity_(courseTitle)
  );
  if (saved) {
    const parsed = parseCourseValue_(val_(saved, ['modulejson']), null);
    if (courseModuleHasContent_(parsed) && Number(parsed.curriculumVersion) === COURSE_CONTENT_VERSION_ &&
        !courseModuleHasStudyTemplate_(parsed)) {
      const normalized = courseModuleWithAnswerValues_(parsed);
      try { cache.put(cacheKey, JSON.stringify(normalized), 1800); } catch (error) {}
      return normalized;
    }
  }

  const inlineModule = courseWeeks_(course)[Number(weekNumber) - 1];
  if (courseModuleHasContent_(inlineModule) &&
      (Number(inlineModule.curriculumVersion) === COURSE_CONTENT_VERSION_ ||
        !/^(ai|starter)$/i.test(String(inlineModule.contentSource || ''))) &&
      !courseModuleHasStudyTemplate_(inlineModule)) {
    return courseModuleWithAnswerValues_(Object.assign({}, inlineModule, {
      curriculumVersion: COURSE_CONTENT_VERSION_
    }));
  }
  if (!generateIfMissing) return inlineModule || null;

  const syllabus = courseSyllabus_(courseTitle, courseId);
  const moduleTitle = syllabus
    ? courseWeekTitle_(courseTitle, Number(weekNumber), courseId)
    : inlineModule && val_(inlineModule, ['title', 'name']) ||
      courseWeekTitle_(courseTitle, Number(weekNumber), courseId);
  const task = inlineModule && val_(inlineModule, ['defaulttask', 'task']) ||
    (Number(weekNumber) === 1
      ? 'Build a small practical project applying ' + courseTitle + '.'
      : 'Apply week ' + weekNumber + ' concepts to a small ' + courseTitle + ' exercise.');
  const generated = generateCourseWeekModule_(courseTitle, Number(weekNumber), moduleTitle, task, courseId);
  generated.quiz = courseQuizWithAnswerValues_(generated.quiz || []);
  upsertRow_(
    SHEET_NAMES.COURSE_CONTENT,
    COURSE_CONTENT_HEADERS_,
    {
      CourseId: courseId,
      CourseTitle: courseTitle,
      Week: Number(weekNumber),
      ModuleJson: JSON.stringify(generated),
      ContentSource: generated.contentSource,
      UpdatedAt: new Date().toISOString()
    },
    row => normIdentity_(val_(row, ['courseid'])) === normIdentity_(courseId) &&
      Number(val_(row, ['week'])) === Number(weekNumber)
  );
  try { cache.put(cacheKey, JSON.stringify(generated), 1800); } catch (error) {}
  return generated;
}

function courseWeeksCompletion_(completedWeeks) {
  return [1, 2, 3, 4, 5, 6, 7, 8].every(week => completedWeeks.indexOf(week) !== -1);
}

function courseCompletionMatches_(row, userId, courseId, courseTitle) {
  if (normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid', 'loginid'])) !== userId) return false;
  const savedCourseId = val_(row, ['courseid', 'course_id']);
  return savedCourseId
    ? normIdentity_(savedCourseId) === normIdentity_(courseId)
    : normIdentity_(val_(row, ['coursetitle'])) === normIdentity_(courseTitle);
}

function saveCourseCompletion_(session, course, userId, completedWeeks) {
  if (!courseWeeksCompletion_(completedWeeks)) return null;
  const courseId = val_(course, ['courseid', 'course_id', 'coursecode']);
  const courseTitle = val_(course, ['coursetitle', 'title', 'name']) || courseId;
  const existing = readRows_(SHEET_NAMES.COURSE_COMPLETIONS, COURSE_COMPLETION_HEADERS_).find(row =>
    courseCompletionMatches_(row, userId, courseId, courseTitle)
  );
  const completedAt = existing && val_(existing, ['completedat']) || new Date().toISOString();
  const studentName = val_(course, ['studentname']) ||
    (session && (session.name || session.fullName)) || '';
  const completion = {
    LoginID: session && (session.loginId || session.id) || userId,
    Enrollment: session && (session.enrollment || session.loginId || session.id) || userId,
    StudentName: studentName,
    CourseId: courseId,
    CourseTitle: courseTitle,
    Status: 'Completed',
    CertificateLink: existing && val_(existing, ['certificatelink']) || '',
    CompletedAt: completedAt
  };
  upsertRow_(
    SHEET_NAMES.COURSE_COMPLETIONS,
    COURSE_COMPLETION_HEADERS_,
    completion,
    row => courseCompletionMatches_(row, userId, courseId, courseTitle)
  );
  return completion;
}

function courseRowsForStudent_(enrollment) {
  const studentKey = normIdentity_(enrollment);
  const enrollmentAssignments = readRows_(SHEET_NAMES.COURSES_ASSIGNED).filter(row =>
    normIdentity_(val_(row, [
      'enrollment', 'enrollmentno', 'enrollmentnumber', 'studentid', 'studentenrollment', 'loginid', 'id'
    ])) === studentKey
  );
  let assignedRows = enrollmentAssignments.filter(courseAssignmentIsActive_);
  if (!enrollmentAssignments.length) {
    assignedRows = [];
    [SHEET_NAMES.USERS, SHEET_NAMES.STUDENTS_DB, SHEET_NAMES.STUDENT_PROFILE].forEach(sheetName => {
      const student = readRows_(sheetName).find(row =>
        normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'enrollmentnumber', 'studentid', 'loginid', 'id'])) ===
        studentKey
      );
      if (student && val_(student, ['courseid', 'course_id', 'coursecode', 'subjectcode', 'code']) &&
          courseAssignmentIsActive_(student)) {
        assignedRows.push(student);
      }
    });
  }
  const catalogRows = readRows_(SHEET_NAMES.COURSES);
  const result = [];
  const seen = {};

  assignedRows.forEach(assignment => {
    const assignedTo = normIdentity_(val_(assignment, [
      'enrollment', 'enrollmentno', 'enrollmentnumber', 'studentid', 'studentenrollment', 'loginid', 'id'
    ]));
    if (!assignedTo || assignedTo !== studentKey) return;

    const ids = String(val_(assignment, ['courseid', 'course_id', 'coursecode', 'subjectcode', 'subject_code', 'code', 'course']))
      .split(/[,;|]/).map(value => value.trim()).filter(Boolean);
    if (!ids.length) return;

    ids.forEach(courseId => {
      if (!courseId) return;
      const catalog = catalogRows.find(row =>
        normIdentity_(val_(row, ['courseid', 'course_id', 'coursecode', 'subjectcode', 'code', 'id'])) === normIdentity_(courseId)
      ) || {};
      const course = Object.assign({}, catalog, assignment, {
        courseId: courseId,
        courseTitle: val_(assignment, ['coursetitle', 'subjectname', 'subject_name', 'title', 'name']) ||
          val_(catalog, ['coursetitle', 'title', 'name']) || courseId,
        isExplicitlyAssigned: true
      });
      const key = normIdentity_(courseId);
      if (!seen[key]) {
        seen[key] = true;
        result.push(course);
      }
    });
  });
  return result;
}

function courseAssignmentIsActive_(row) {
  const status = norm_(val_(row, ['assignmentstatus', 'status', 'state']));
  if (/^(inactive|revoked)\b/.test(status) ||
      /^(disabled|deactivated|deleted|removed|cancelled|canceled)$/.test(status)) return false;

  const active = val_(row, ['isactive', 'active', 'enabled']);
  if (active !== '' && /^(false|0|no|inactive|revoked)\b/.test(norm_(active))) return false;
  const revoked = val_(row, ['revoked', 'isrevoked']);
  return !/^(true|1|yes|y)$/.test(norm_(revoked));
}

function studentSubjectSelection_(details) {
  const keys = Object.keys(details || {});
  const key = keys.find(candidate => headerKey_(candidate) === 'mysubjects');
  if (key === undefined || details[key] === '' || details[key] === null || details[key] === undefined) return null;
  const value = details[key];
  if (Array.isArray(value)) return value;
  if (typeof value === 'object') return [value];
  const text = String(value).trim();
  if (!text) return null;
  if (/^[\[{]/.test(text)) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') return [parsed];
    } catch (error) {}
  }
  return text.split(/[,;|\r\n]+/).map(item => item.trim()).filter(Boolean);
}

function examSubjectIncluded_(subject) {
  const examFlagNames = ['exam', 'hasexam', 'isexam', 'examtype'];
  const examFlags = Object.keys(subject || {}).filter(key => examFlagNames.indexOf(headerKey_(key)) >= 0)
    .map(key => String(subject[key] == null ? '' : subject[key]).trim().toLowerCase());
  const excludedExamFlags = ['no', 'false', '0', 'none', 'extra', 'non-exam', 'lab', 'practical'];
  if (examFlags.some(flag => excludedExamFlags.indexOf(flag) >= 0)) return false;
  const text = [
    val_(subject, ['id', 'courseId']),
    val_(subject, ['code', 'courseCode']),
    val_(subject, ['subjectCode', 'subCode']),
    val_(subject, ['title', 'courseTitle']),
    val_(subject, ['name']),
    val_(subject, ['subjectName']),
    val_(subject, ['type', 'subjectType']),
    val_(subject, ['category', 'subjectCategory'])
  ].concat(examFlags).join(' ');
  return !/\b(lab|labs|laboratory|practical|practicals|pratical|viva|workshop|seminar|internship|project|extra|non-exam|no\s*exam)\b/i.test(text);
}

function subjectMatchesStudentSelection_(subject, selection) {
  if (selection === null) return true;
  const code = normIdentity_(val_(subject, ['subjectCode', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject']));
  const name = normIdentity_(val_(subject, ['subjectName', 'name', 'title', 'courseTitle']));
  return selection.some(item => {
    if (item && typeof item === 'object') {
      const selectedCode = normIdentity_(val_(item, ['subjectCode', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject']));
      const selectedName = normIdentity_(val_(item, ['subjectName', 'name', 'title', 'courseTitle']));
      return (selectedCode && selectedCode === code) || (selectedName && selectedName === name);
    }
    const selected = normIdentity_(item);
    return selected && (selected === code || selected === name);
  });
}

function courseRowsForStudentWithExamSubjects_(session) {
  const enrollment = session && (session.enrollment || session.loginId || session.id);
  const assigned = courseRowsForStudent_(enrollment);
  const details = findStudentDetails_(enrollment, session && session.name) || {};
  const semester = normSemester_(val_(details, ['semester', 'sem']) || session && session.semester);
  const selection = studentSubjectSelection_(details);
  const mySubjectRows = readRows_('MY SUBJECTS');
  const hasStudentSubjectRows = mySubjectRows.some(subject =>
    Boolean(val_(subject, [
      'enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment', 'loginId'
    ]))
  );
  const mySubjects = mySubjectRows.filter(subject => {
    const subjectEnrollment = val_(subject, [
      'enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment', 'loginId'
    ]);
    return subjectEnrollment
      ? normIdentity_(subjectEnrollment) === normIdentity_(enrollment)
      : !hasStudentSubjectRows;
  }).map(formatSubject_);
  const subjectCatalog = readRows_(SHEET_NAMES.SUBJECTS).map(formatSubject_);
  const semesterCourseCatalog = readRows_(SHEET_NAMES.COURSES)
    .concat(readRows_(SHEET_NAMES.SCHEME_SYLLABUS))
    .map(formatSubject_)
    .filter(subject => semester && subject.sem && normSemester_(subject.sem) === semester)
    .map(subject => Object.assign({}, subject, { isSemesterCourse: true }));
  const referenceCatalog = subjectCatalog.concat(semesterCourseCatalog);
  const catalog = (mySubjects.length ? mySubjects.map(subject => {
    const code = val_(subject, ['code', 'subjectCode', 'subject_code', 'subCode']);
    const name = val_(subject, ['name', 'subjectName', 'title']);
    const matchingSubject = referenceCatalog.find(item =>
      normIdentity_(val_(item, ['code', 'subjectCode', 'subject_code', 'subCode'])) === normIdentity_(code) ||
      (name && normIdentity_(val_(item, ['name', 'subjectName', 'title'])) === normIdentity_(name))
    );
    return Object.assign({}, matchingSubject || {}, subject);
  }) : subjectCatalog).concat(semesterCourseCatalog).filter(subject =>
    (!semester || semester === 'all' || !subject.sem || normSemester_(subject.sem) === semester)
  );
  if (!catalog.length) return assigned;

  const examSubjects = catalog.filter(subject =>
    examSubjectIncluded_(subject) &&
      (subject.isSemesterCourse || subjectMatchesStudentSelection_(subject, selection))
  );
  const result = [];
  const seen = Object.create(null);
  examSubjects.forEach(subject => {
    const code = val_(subject, ['code', 'subjectCode', 'subject_code', 'subCode']);
    if (!code) return;
    const name = val_(subject, ['name', 'subjectName', 'title']) || code;
    const assignedCourse = assigned.find(course => {
      const courseCode = val_(course, ['courseId', 'course_id', 'courseCode', 'code', 'subjectCode']);
      const courseName = val_(course, ['courseTitle', 'title', 'name']);
      return normIdentity_(courseCode) === normIdentity_(code) ||
        (courseName && normIdentity_(courseName) === normIdentity_(name));
    });
    const course = Object.assign({}, subject, assignedCourse || {}, {
      courseId: val_(assignedCourse, ['courseId', 'course_id', 'courseCode', 'id']) || code,
      courseTitle: val_(assignedCourse, ['courseTitle', 'title', 'name']) || name,
      examSubjectCode: code,
      sem: subject.sem || semester,
      isSemesterCourse: true,
      isExplicitlyAssigned: Boolean(assignedCourse)
    });
    if (!assignedCourse && !examSubjectIncluded_(course)) return;
    const id = normIdentity_(course.courseId);
    if (!id || seen[id]) return;
    seen[id] = true;
    result.push(course);
  });

  assigned.forEach(course => {
    const courseId = val_(course, ['courseId', 'course_id', 'courseCode', 'code', 'subjectCode', 'id']);
    const courseName = val_(course, ['courseTitle', 'title', 'name', 'subjectName']);
    const id = normIdentity_(courseId);
    if (!id) return;
    const existing = result.find(item =>
      normIdentity_(val_(item, ['courseId', 'course_id', 'courseCode', 'code', 'subjectCode', 'id'])) === id ||
      (courseName && normIdentity_(val_(item, ['courseTitle', 'title', 'name', 'subjectName'])) === normIdentity_(courseName))
    );
    if (existing) {
      existing.isExplicitlyAssigned = true;
      return;
    }
    if (seen[id]) return;
    seen[id] = true;
    result.push(Object.assign({}, course, {
      courseId: courseId,
      courseTitle: courseName || courseId,
      isExplicitlyAssigned: true
    }));
  });
  return result;
}

function courseQuizQuestions_(course, weekNumber) {
  const module = courseModuleForStudent_(course, Number(weekNumber), false);
  if (module && Array.isArray(module.quiz) && module.quiz.length) return module.quiz;
  const allQuizzes = parseCourseValue_(courseRawValue_(course, ['quizjson', 'quiz', 'quizzes']), []);
  let quiz = [];
  if (Array.isArray(allQuizzes)) {
    quiz = allQuizzes.filter((item, index) => {
      const itemWeek = val_(item, ['week', 'weeknumber', 'weekno']);
      return itemWeek ? Number(itemWeek) === Number(weekNumber) : allQuizzes.length === 8 && index === Number(weekNumber) - 1;
    });
  } else if (allQuizzes && typeof allQuizzes === 'object') {
    quiz = allQuizzes['week' + weekNumber] || allQuizzes['Week ' + weekNumber] ||
      allQuizzes[weekNumber] || allQuizzes.weeks && allQuizzes.weeks[weekNumber - 1] || [];
  }
  quiz = parseCourseValue_(quiz, []);
  if (quiz && !Array.isArray(quiz) && Array.isArray(quiz.questions)) quiz = quiz.questions;
  return Array.isArray(quiz) ? quiz : [];
}

function courseCompletedWeeks_(value) {
  const parsed = parseCourseValue_(value, value);
  const values = Array.isArray(parsed) ? parsed : String(parsed || '').split(/[,;|]/);
  return values.map(item => Number(typeof item === 'object'
    ? val_(item, ['week', 'weeknumber', 'weekno', 'number'])
    : item)).filter((week, index, list) =>
    Number.isInteger(week) && week >= 1 && week <= 8 && list.indexOf(week) === index
  ).sort((a, b) => a - b);
}

function publicCourseValue_(value) {
  if (Array.isArray(value)) return value.map(publicCourseValue_);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  Object.keys(value).forEach(key => {
    if (/^(correctanswer|correctanswerindex|correctanswervalue|correctanswertext|correctoption|correctoptiontext|answerindex|answer|isanswer|iscorrect|explanation|rationale)$/i.test(
      key.replace(/[^a-z0-9]/gi, '')
    )) return;
    out[key] = publicCourseValue_(value[key]);
  });
  return out;
}

function handleCourseAction_(action, e, session) {
  const params = (e && e.parameter) || {};
  let body = {};
  if (e && e.postData && e.postData.contents) {
    try {
      body = JSON.parse(e.postData.contents);
    } catch (err) {
      body = {};
    }
  }
  const req = Object.assign({}, params, body);
  if (!session || String(session.role || '').toUpperCase() !== 'STUDENT') {
    return { success: false, status: 'error', message: 'A student login is required for course access.' };
  }
  const userId = normIdentity_(session.enrollment || session.loginId || session.id);

  if (action === 'getCourses') {
    const assigned = courseRowsForStudentWithExamSubjects_(session);
    const progress = readRows_(SHEET_NAMES.COURSE_PROGRESS, COURSE_PROGRESS_HEADERS_);
    const completions = readRows_(SHEET_NAMES.COURSE_COMPLETIONS, COURSE_COMPLETION_HEADERS_);

    const myProgress = progress.filter(row =>
      normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid', 'loginid'])) === userId
    );
    const myCompletions = completions.filter(row =>
      normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid', 'loginid'])) === userId
    );
    const courses = publicCourseModules_(assigned).map(course => {
      const courseId = normIdentity_(val_(course, ['courseid', 'course_id', 'coursecode']));
      const progressRow = myProgress.find(row => normIdentity_(val_(row, ['courseid', 'course_id'])) === courseId);
      const completedWeeks = courseCompletedWeeks_(progressRow && val_(progressRow, ['completedmodules', 'completedweeks']));
      let completion = myCompletions.find(row =>
        courseCompletionMatches_(row, userId, courseId, val_(course, ['coursetitle', 'title', 'name']))
      );
      if (!completion && courseWeeksCompletion_(completedWeeks)) {
        completion = saveCourseCompletion_(session, course, userId, completedWeeks);
        if (completion) myCompletions.push(completion);
      }
      return Object.assign({}, course, {
        completedWeeks: completedWeeks,
        completed: Boolean(completion && /^(completed|complete)$/i.test(val_(completion, ['status']))),
        completion: completion || null,
        startedAt: progressRow && val_(progressRow, ['startedat']) || ''
      });
    });

    return {
      success: true,
      status: 'success',
      courses: courses,
      progress: myProgress,
      completions: myCompletions
    };
  }

  const courseId = val_(req, ['courseId', 'course_id', 'courseCode']);
  const course = courseRowsForStudentWithExamSubjects_(session).find(row =>
    normIdentity_(val_(row, ['courseid', 'course_id', 'coursecode'])) === normIdentity_(courseId)
  );
  if (!course) {
    return { success: false, status: 'error', message: 'This course is not assigned to your enrollment.' };
  }
  const courseTitle = val_(course, ['coursetitle', 'title', 'name']) || courseId;
  const progressRows = readRows_(SHEET_NAMES.COURSE_PROGRESS, COURSE_PROGRESS_HEADERS_);
  const progress = progressRows.find(row =>
    normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid', 'loginid'])) === userId &&
    normIdentity_(val_(row, ['courseid', 'course_id'])) === normIdentity_(courseId)
  );
  const completedWeeks = courseCompletedWeeks_(progress && val_(progress, ['completedmodules', 'completedweeks']));

  if (action === 'getCourseWeek') {
    const weekNumber = Number(val_(req, ['week', 'weekNumber', 'weekNo']));
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 8) {
      return { success: false, status: 'error', message: 'Select a valid course week.' };
    }
    if (weekNumber > 1 && completedWeeks.indexOf(weekNumber - 1) < 0) {
      return { success: false, status: 'error', message: 'Complete the previous week before opening this week.' };
    }
    const module = courseModuleForStudent_(course, weekNumber, true);
    if (!courseModuleHasContent_(module)) {
      return { success: false, status: 'error', message: 'Weekly teaching content is unavailable.' };
    }
    const startedAt = progress && val_(progress, ['startedat']) || new Date().toISOString();
    if (!progress || !val_(progress, ['startedat'])) {
      upsertRow_(
        SHEET_NAMES.COURSE_PROGRESS,
        COURSE_PROGRESS_HEADERS_,
        {
          Enrollment: session.enrollment || session.loginId || session.id,
          StudentName: val_(course, ['studentname']) || session.name || session.fullName || '',
          CourseId: courseId,
          CourseTitle: courseTitle,
          CompletedModules: JSON.stringify(completedWeeks),
          StartedAt: startedAt,
          UpdatedAt: startedAt
        },
        row => normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid', 'loginid'])) === userId &&
          normIdentity_(val_(row, ['courseid', 'course_id'])) === normIdentity_(courseId)
      );
    }
    return {
      success: true,
      status: 'success',
      courseId: courseId,
      week: weekNumber,
      module: publicCourseValue_(module),
      completedWeeks: completedWeeks,
      startedAt: startedAt,
      contentSource: module.contentSource || 'starter'
    };
  }

  if (action === 'submitQuiz') {
    const weekNumber = Number(val_(req, ['week', 'weekNumber', 'weekNo']));
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 8) {
      return { success: false, status: 'error', message: 'Select a valid course week.' };
    }
    if (weekNumber > 1 && completedWeeks.indexOf(weekNumber - 1) < 0) {
      return { success: false, status: 'error', message: 'Complete the previous week before taking this quiz.' };
    }
    courseModuleForStudent_(course, weekNumber, true);
    const questions = courseQuizQuestions_(course, weekNumber);
    const answers = req.answers && typeof req.answers === 'object' ? req.answers : {};
    if (!questions.length) {
      return { success: false, status: 'error', message: 'No quiz questions are configured for this week.' };
    }
    const unanswered = questions.some((question, index) => {
      const questionId = val_(question, ['id', 'questionid', 'key']) || String(index);
      return Array.isArray(answers)
        ? answers[index] === undefined || answers[index] === null || answers[index] === ''
        : !Object.prototype.hasOwnProperty.call(answers, questionId);
    });
    if (unanswered) {
      return { success: false, status: 'error', message: 'Answer every quiz question before submitting.' };
    }
    let correct = 0;
    questions.forEach((question, index) => {
      const questionId = val_(question, ['id', 'questionid', 'key']) || String(index);
      const submitted = Array.isArray(answers) ? answers[index] : answers[questionId];
      const options = courseQuizOptions_(question);
      const expected = courseQuizCorrectAnswerValue_(question, options);
      const submittedIndex = Array.isArray(answers) ? Number(submitted) : -1;
      const submittedValue = Array.isArray(answers) &&
          Number.isInteger(submittedIndex) && submittedIndex >= 0 && submittedIndex < options.length
        ? courseQuizOptionValue_(options[submittedIndex], submittedIndex)
        : String(submitted === undefined || submitted === null ? '' : submitted);
      if (expected !== '' && String(expected) === submittedValue) correct++;
    });
    const score = Math.round(correct * 100 / questions.length);
    const passScore = Math.max(0, Math.min(100, Number(val_(course, ['passingscore', 'passpercentage', 'minimumscore'])) || 70));
    const passed = score >= passScore;
    if (passed && completedWeeks.indexOf(weekNumber) < 0) completedWeeks.push(weekNumber);
    completedWeeks.sort((a, b) => a - b);
    const updatedAt = new Date().toISOString();
    const startedAt = progress && val_(progress, ['startedat']) || updatedAt;
    upsertRow_(
      SHEET_NAMES.COURSE_PROGRESS,
      COURSE_PROGRESS_HEADERS_,
      {
        Enrollment: session.enrollment || session.loginId || session.id,
        StudentName: val_(course, ['studentname']) || session.name || session.fullName || '',
        CourseId: courseId,
        CourseTitle: courseTitle,
        CompletedModules: JSON.stringify(completedWeeks),
        StartedAt: startedAt,
        UpdatedAt: updatedAt
      },
      row => normIdentity_(val_(row, ['enrollment', 'enrollmentno', 'studentid', 'loginid'])) === userId &&
        normIdentity_(val_(row, ['courseid', 'course_id'])) === normIdentity_(courseId)
    );
    const completion = passed && courseWeeksCompletion_(completedWeeks)
      ? saveCourseCompletion_(session, course, userId, completedWeeks)
      : null;
    return {
      success: true,
      status: 'success',
      passed: passed,
      score: score,
      passingScore: passScore,
      completedWeeks: completedWeeks,
      completed: Boolean(completion),
      completedAt: completion && completion.CompletedAt || '',
      message: passed ? 'Quiz passed.' : 'Quiz not passed. Review this week and try again.'
    };
  }

  if (action === 'saveCourseCompletion') {
    if (!courseWeeksCompletion_(completedWeeks)) {
      return { success: false, status: 'error', message: 'Complete all 8 weekly quizzes before generating the certificate.' };
    }
    const completion = saveCourseCompletion_(session, course, userId, completedWeeks);
    return {
      success: true,
      status: 'success',
      certificateLink: completion && completion.CertificateLink || '',
      completedAt: completion && completion.CompletedAt || '',
      message: 'Course completion saved.'
    };
  }

  return {
    success: false,
    status: 'error',
    message: 'Unknown course action: ' + action
  };
}

function publicCourseModules_(rows) {
  return (rows || []).map(row => {
    const copy = Object.assign({}, row);
    Object.keys(copy).forEach(key => {
      const normalized = headerKey_(key);
      if (['_rowindex', 'password', 'pass', 'pwd', 'quiz', 'quizjson', 'modules', 'modulesjson', 'completedmodules'].indexOf(normalized) >= 0 ||
          /^(correctanswer|correctanswerindex|answerindex|answer|isanswer|iscorrect)$/.test(normalized) ||
          /^(enrollment|enrollmentno|enrollmentnumber|studentid|loginid)$/.test(normalized)) {
        delete copy[key];
      }
    });
    delete copy._rowIndex;
    copy.modules = courseWeeks_(row);
    const rawQuiz = courseRawValue_(row, ['quizjson', 'quiz']);
    if (rawQuiz) {
      try {
        const parsedQuiz = typeof rawQuiz === 'string' ? JSON.parse(rawQuiz) : rawQuiz;
        copy.quiz = publicCourseValue_(parsedQuiz);
      } catch (err) {}
    }
    copy.modules = publicCourseValue_(copy.modules);
    return copy;
  });
}