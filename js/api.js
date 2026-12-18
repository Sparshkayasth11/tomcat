/* ============================== CONFIG ============================== */
const APP_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx2dOqFTgILT-MYrylxFQQG4zSMXT9qnMlNVfVcNP0tRWQAg29ChNlFNWX_MP6-Mi8B/exec';
const SESS_KEY = 'jnct_sess_v1';
const PORTAL_READ_ACTIONS = ['getTimetable', 'getEvents', 'getProjects', 'getSchemeSyllabus', 'getAcademicCalendar', 'getStudyMaterials', 'getStudyMaterialsData', 'getMentorsAndHod', 'getPublicStudyResources', 'getPortalResources'];
const READ_ACTIONS = ['bootstrap', 'getCourses', 'getCourseWeek', 'getFacultyList', 'getAssignedSubjects', 'getAllSubjects', 'getFacultySubjects', 'getFacultyData', 'getSubjectMaterials', 'getPublicMaterials', 'getMaterials', 'getFDPR', 'getDPR', 'getStudentData', 'getStudentPerformance', 'getAnnouncements', 'getTasks', 'getMentors', 'getExamFormStatus', 'getExamFormData'].concat(PORTAL_READ_ACTIONS);
const SEMS = ['1', '2', '3', '4', '5', '6', '7', '8'];

/* ============================== STATE =============================== */
let token = null, currentUser = {}, restoring = false;
let lastMaterialsApiResponse = null;
let studentData = { details: null, performance: [], materials: {}, general: [], announcements: [], mentor: null, hod: [] };
let staffData = { subjects: [], materials: {} };
let fdprData = [], taskData = [], mentorSems = [], bootSubjects = [], subjectsLoadedAt = 0;
const store = {}, pending = {};
const SESSION_CACHE_PREFIX = 'jnct_api_cache_v2_';
const SESSION_CACHE_TTL_MS = 3 * 60 * 1000;

function sessionCacheKey(action, payload) {
    const identity = payload && typeof payload === 'object'
        ? JSON.stringify(Object.keys(payload).sort().reduce((out, key) => { out[key] = payload[key]; return out; }, {}))
        : '';
    return SESSION_CACHE_PREFIX + action + '_' + identity;
}

function readSessionCache(action, payload) {
    try {
        const entry = JSON.parse(sessionStorage.getItem(sessionCacheKey(action, payload)) || 'null');
        if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt > Date.now()) return entry.value;
        sessionStorage.removeItem(sessionCacheKey(action, payload));
    } catch (_) {}
    return undefined;
}

function writeSessionCache(action, payload, value) {
    try {
        sessionStorage.setItem(sessionCacheKey(action, payload), JSON.stringify({
            expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
            value: value
        }));
    } catch (_) {}
}

/* ============================== HELPERS ============================= */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => { const t = String(u == null ? '' : u).trim(); return /^https:\/\//i.test(t) ? t : '#'; };
const normCode = c => String(c == null ? '' : c).toUpperCase().replace(/[^A-Z0-9]+/g, '');
const USER_ROLES = ['STUDENT', 'FACULTY', 'HOD', 'ADMIN'];
function cleanUserValue(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    const text = String(value).trim();
    return /^(undefined|null|\[object object\])$/i.test(text) ? '' : text;
}
function userSources(value) {
    const root = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const session = root.session && typeof root.session === 'object' ? root.session : {};
    const student = root.student && typeof root.student === 'object' ? root.student : {};
    const user = root.user && typeof root.user === 'object' ? root.user : {};
    const sessionStudent = session.student && typeof session.student === 'object' ? session.student : {};
    const sources = [user, user.details, user.student, session.user, sessionStudent, sessionStudent.details,
        root, session, student, student.details, root.details, root.data];
    return sources.filter(source => source && typeof source === 'object' && !Array.isArray(source));
}
function normalizeMentorSemesters() {
    const values = [], found = {};
    const containers = ['user', 'student', 'session', 'details', 'data', 'profile'];
    const mentorFields = ['mentorsems', 'mentorsem', 'mentorsemesters', 'mentorsemester', 'mentorof', 'mentor', 'mentorship'];
    function add(value, field, depth) {
        if (value == null || depth > 4) return;
        if (Array.isArray(value)) {
            value.forEach(item => add(item, field, depth + 1));
            return;
        }
        if (typeof value === 'object') {
            Object.keys(value).forEach(key => {
                const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (mentorFields.indexOf(normalizedKey) >= 0) add(value[key], normalizedKey, depth + 1);
                else if (normalizedKey === 'role') add(value[key], 'role', depth + 1);
                else if (containers.indexOf(normalizedKey) >= 0) add(value[key], field, depth + 1);
                else if (mentorFields.indexOf(field) >= 0 && ['sem', 'semester', 'semesterno', 'semno'].indexOf(normalizedKey) >= 0) {
                    add(value[key], 'mentorsem', depth + 1);
                }
            });
            return;
        }
        if (typeof value !== 'string' && typeof value !== 'number') return;
        const text = String(value).trim();
        if (!text || /^(undefined|null|\[object object\])$/i.test(text)) return;
        if (field === 'role' && !/mentor/i.test(text)) return;
        const matches = text.match(/\d+/g) || [];
        matches.forEach(match => {
            const semester = String(Number(match));
            if (Number(semester) >= 1 && Number(semester) <= 8 && !found[semester]) {
                found[semester] = true;
                values.push(semester);
            }
        });
    }
    Array.prototype.slice.call(arguments).forEach(value => add(value, '', 0));
    return values;
}
function normalizeRoleValue(value) {
    const role = String(value || '').trim().toUpperCase();
    if (USER_ROLES.indexOf(role) >= 0) return role;
    const match = role.match(/\b(STUDENT|FACULTY|HOD|ADMIN)\b/);
    return match ? match[1] : role;
}
function normalizeUser(user, fallback) {
    const sources = userSources(user).concat(userSources(fallback));
    const read = names => {
        for (let i = 0; i < sources.length; i++) {
            const source = sources[i], keys = Object.keys(source);
            for (let j = 0; j < names.length; j++) {
                const key = keys.find(k => k.toLowerCase() === names[j].toLowerCase());
                const value = cleanUserValue(key === undefined ? undefined : source[key]);
                if (value) return value;
            }
        }
        return '';
    };
    const roleValues = [];
    for (let i = 0; i < sources.length; i++) {
        const role = normalizeRoleValue(readFromSource(sources[i], ['role']));
        if (role && roleValues.indexOf(role) < 0) roleValues.push(role);
    }
    const role = roleValues.find(value => USER_ROLES.indexOf(value) >= 0) || '';
    const name = read(['name', 'fullName', 'studentName']);
    const id = read(['id', 'loginId', 'enrollment']);
    const enrollment = read(['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']) || id;
    const branch = read(['branch', 'department']);
    const semester = read(['semester', 'sem']);
    return {
        name: name,
        fullName: read(['fullName', 'name']) || name,
        role: role,
        id: id,
        loginId: id,
        enrollment: enrollment,
        branch: branch,
        department: branch,
        semester: semester,
        email: read(['email']),
        mentorSems: normalizeMentorSemesters(user, fallback)
    };
}
function readFromSource(source, names) {
    const keys = Object.keys(source);
    for (let i = 0; i < names.length; i++) {
        const key = keys.find(k => k.toLowerCase() === names[i].toLowerCase());
        const value = cleanUserValue(key === undefined ? undefined : source[key]);
        if (value) return value;
    }
    return '';
}
function getUserRole(user, fallback) {
    const role = normalizeUser(user, fallback).role;
    if (role) return role;
    const sources = userSources(user).concat(userSources(fallback));
    for (let i = 0; i < sources.length; i++) {
        const value = normalizeRoleValue(readFromSource(sources[i], ['role']));
        if (value) return value;
    }
    return '';
}
const isHodAdmin = () => ['ADMIN', 'HOD'].indexOf(getUserRole(currentUser, studentData.details)) >= 0;
const cell = (text, cls) => '<td class="p-2 border-b ' + (cls || '') + '">' + esc(text) + '</td>';
const semLabel = s => s === 'ALL' ? 'All Semesters' : s ? 'Sem ' + s : '';

function fillSemSelect(id, first) {
    const sel = $(id);
    sel.innerHTML = '';
    sel.appendChild(new Option(first, ''));
    SEMS.forEach(s => sel.appendChild(new Option('Semester ' + s, s)));
}

function setMsg(id, text, kind) {
    const el = $(id);
    el.innerText = text;
    const color = kind === 'ok' ? 'text-green-600' : kind === 'err' ? 'text-red-600' : 'text-gray-500';
    el.className = el.className.replace(/\btext-(green|red|gray)-\d+\b/g, '').trim() + ' ' + color;
    if (kind === 'ok') setTimeout(() => { if (el.innerText === text) el.innerText = ''; }, 4000);
}

async function busy(btnId, fn) {
    const b = $(btnId);
    b.disabled = true;
    try { return await fn(); } finally { b.disabled = false; }
}

function showError(msg) { const b = $('errorBox'); b.innerText = msg; b.classList.remove('hidden'); }
function clearError() { $('errorBox').classList.add('hidden'); }

/* ============================== API LAYER =========================== */
function cleanSaveMentorPayload(payload) {
    const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    const sem = String(source.sem || '').replace(/\D/g, '');
    if (!/^[1-8]$/.test(sem)) throw new Error('Select a semester from 1 to 8.');
    return {
        sem: sem,
        mentorName: String(source.mentorName || '').trim(),
        email: String(source.email || '').trim(),
        phone: String(source.phone || '').trim(),
        role: String(source.role || '').trim()
    };
}

function cleanChangePasswordPayload(payload) {
    const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    const currentPassword = String(source.currentPassword == null ? '' : source.currentPassword).trim();
    const newPassword = String(source.newPassword == null ? '' : source.newPassword).trim();
    const repeatPassword = String(source.repeatPassword == null ? '' : source.repeatPassword).trim();
    if (!currentPassword) throw new Error('Enter your current password.');
    if (newPassword.length < 8) throw new Error('New password must be at least 8 characters.');
    if (newPassword !== repeatPassword) throw new Error('New passwords do not match.');
    return {
        currentPassword: currentPassword,
        newPassword: newPassword,
        repeatPassword: repeatPassword,
        enrollment: String(source.enrollment == null ? '' : source.enrollment).trim(),
        email: String(source.email == null ? '' : source.email).trim(),
        role: String(source.role == null ? '' : source.role).trim()
    };
}

async function rawCall(action, payload, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 60000);
    try {
        const requestPayload = action === 'saveMentor' ? cleanSaveMentorPayload(payload)
            : action === 'changePassword' ? cleanChangePasswordPayload(payload)
            : payload || {};
        const response = await fetch(APP_SCRIPT_URL, {
            method: 'POST', redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(Object.assign({}, requestPayload, {
                action: action,
                token: ['getPublicStudyResources', 'getStudyMaterials', 'getStudyMaterialsData',
                    'getPortalResources', 'registerStudyVisitor', 'saveRegistration'].indexOf(action) >= 0 ? null : token
            })),
            signal: ctrl.signal
        });
        const body = await response.text();
        if (!body.trim()) {
            const error = new Error('The endpoint returned an empty response.');
            error.action = action;
            error.httpStatus = response.status;
            error.serverContentType = response.headers.get('content-type') || '';
            error.transient = response.status >= 500;
            throw error;
        }
        let json;
        try { json = JSON.parse(body.replace(/^\uFEFF/, '').trim()); }
        catch (_) {
            const excerpt = body.replace(/\s+/g, ' ').trim().slice(0, 240);
            const error = new Error(excerpt
                ? 'The endpoint returned non-JSON content: ' + excerpt
                : 'The endpoint returned an empty response.');
            error.action = action;
            error.httpStatus = response.status;
            error.serverContentType = response.headers.get('content-type') || '';
            error.transient = response.status >= 500;
            throw error;
        }
        if (!json || typeof json !== 'object') {
            const error = new Error('The endpoint returned JSON with an unexpected shape.');
            error.action = action;
            error.httpStatus = response.status;
            throw error;
        }
        if (['getSubjectMaterials', 'getMaterials', 'getPublicMaterials'].indexOf(action) >= 0) lastMaterialsApiResponse = json;
        const errorData = json.data && typeof json.data === 'object' && !Array.isArray(json.data)
            ? json.data : {};
        const backendMessages = [json.error, errorData.message, errorData.error, json.message]
            .filter(value => typeof value === 'string' && value.trim());
        const backendMessage = backendMessages.find(value =>
            !/^the request failed\.?$/i.test(value.trim())
        ) || backendMessages[0] || '';
        const unknownAction = /unknown action|unsupported action|action not found/i.test(backendMessage)
            || /UNKNOWN_ACTION|UNSUPPORTED_ACTION/i.test(String(json.code || errorData.code || ''));
        const requestFailed = json.success === false || json.ok === false ||
            errorData.success === false || errorData.ok === false;
        if (json.status === 'error' || errorData.status === 'error' || unknownAction || requestFailed) {
            const rawDetails = json.details || errorData.details || '';
            const detailsMessage = typeof rawDetails === 'string'
                ? rawDetails : JSON.stringify(rawDetails);
            const msg = backendMessage.trim()
                || detailsMessage || json.stack || errorData.stack
                || 'The endpoint reported a failure without a message.';
            const statusText = json.status || errorData.status || (requestFailed ? 'error' : 'unknown');
            const error = new Error(action + ' failed (HTTP ' + response.status +
                '; backend ' + statusText + '): ' + msg);
            error.code = json.code || errorData.code;
            error.action = json.action || errorData.action || action;
            error.httpStatus = response.status;
            error.backendStatus = statusText;
            error.details = json.details || errorData.details || '';
            error.backendStack = json.stack || errorData.stack || '';
            error.actionUnsupported = unknownAction;
            console.error('Apps Script request failed.', {
                action: error.action,
                httpStatus: response.status,
                backendStatus: statusText,
                code: error.code,
                message: msg,
                details: error.details,
                stack: error.backendStack
            });
            throw error;
        }
        if (!response.ok) {
            const message = (typeof json.message === 'string' && json.message)
                || (typeof json.error === 'string' && json.error)
                || 'The endpoint returned HTTP ' + response.status + ' without an error message.';
            const error = new Error(action + ' failed (HTTP ' + response.status + '): ' + message);
            error.code = json.code;
            error.action = json.action || action;
            error.httpStatus = response.status;
            error.details = json.details || '';
            error.backendStack = json.stack || '';
            error.actionUnsupported = /unknown action|unsupported action|action not found/i.test(message)
                || /UNKNOWN_ACTION|UNSUPPORTED_ACTION/i.test(String(json.code || ''));
            console.error('Apps Script HTTP request failed.', {
                action: action,
                httpStatus: response.status,
                message: message,
                details: error.details,
                stack: error.backendStack
            });
            throw error;
        }
        const keepEnvelope = ['bootstrap', 'getSubjectMaterials', 'getMaterials', 'getPublicMaterials'].indexOf(action) >= 0;
        return json.data !== undefined && !keepEnvelope ? json.data : json;
    } catch (e) {
        e.action = action;
        if (String(e.message || '').indexOf(action + ' failed') !== 0) {
            e.message = action + ' failed' +
                (e.httpStatus === undefined ? '' : ' (HTTP ' + e.httpStatus +
                    (e.serverContentType ? ', ' + e.serverContentType : '') + ')') +
                ': ' + (e.message || 'Unknown request error.');
        }
        console.error('Apps Script request error.', {
            action: action,
            httpStatus: e.httpStatus,
            backendStatus: e.backendStatus,
            contentType: e.serverContentType,
            code: e.code,
            message: e.message,
            action: e.action,
            details: e.details,
            stack: e.backendStack || e.stack
        });
        if (e.code === 'SESSION_EXPIRED' && token && !restoring) {
            token = null; sessionStorage.removeItem(SESS_KEY);
            alert('Your session expired. Please log in again.'); location.reload();
        }
        if (e.name === 'AbortError') { const t = new Error('Request timed out. Please try again.'); t.transient = true; throw t; }
        if (e instanceof TypeError) { const t = new Error('Cannot reach the server. Check your internet and the Web App URL.'); t.transient = true; throw t; }
        throw e;
    } finally { clearTimeout(timer); }
}

async function apiCall(action, payload, options) {
    const portalRequest = options && options.portal === true;
    const tries = portalRequest ? 1 : READ_ACTIONS.indexOf(action) >= 0 ? 2 : 1;
    const timeoutMs = portalRequest ? 30000 : 60000;
    let last;
    for (let i = 0; i < tries; i++) {
        try {
            const result = await rawCall(action, payload, timeoutMs);
            if (action === 'verifyLogin') return normalizeLoginResult(result);
            if (action === 'getAnnouncements') return normalizeAnnouncementsResponse(result);
            if (action === 'getExamFormData' || action === 'getExamFormStatus') {
                const source = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
                return source.data && typeof source.data === 'object' && !Array.isArray(source.data)
                    ? Object.assign({}, source, source.data)
                    : source;
            }
            if (action === 'getSubjectMaterials' || action === 'getMaterials' || action === 'getPublicMaterials') {
                return normalizeSubjectMaterialsResponse(result);
            }
            if (action === 'getAssignedSubjects' || action === 'getAllSubjects' || action === 'getFacultySubjects') return normalizeAssignedSubjectsResponse(result);
            if (action === 'getMyProfile') {
                const source = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
                return source.profile || source.data || source.user || source;
            }
            if (action === 'getStudentPerformance') {
                const source = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
                return Object.assign({}, source, { performance: normalizeStudentPerformanceRows(result) });
            }
            if (action === 'getCourses') return normalizeCoursesResponse(result);
            if (action === 'getMentors') {
                const source = Array.isArray(result) ? { mentors: result }
                    : result && typeof result === 'object' ? result : {};
                store.getMentors = source;
                return source;
            }
            if (action === 'getMentorsAndHod') {
                const source = Array.isArray(result) ? { mentors: result }
                    : result && typeof result === 'object' ? result : {};
                store.getMentorsAndHod = source;
                return source;
            }
            if (action === 'getFacultyList') return normalizeFacultyListResponse(result, true);
            if (action === 'getStudyMaterialsData') {
                const source = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
                store[action] = source;
                return source;
            }
            if (action === 'getPublicStudyResources') {
                store[action] = result;
                return result;
            }
            if (['getFDPR', 'getDPR', 'getProfileRequests'].indexOf(action) >= 0) {
                return normalizeListResponse(result);
            }
            if (PORTAL_READ_ACTIONS.indexOf(action) >= 0) {
                const normalized = normalizePortalResponse(result);
                if (action === 'getStudyMaterials' || action === 'getSchemeSyllabus') store[action] = normalized;
                return normalized;
            }
            if (action === 'getTasks') return normalizeTasksResponse(result);
            return result;
        } catch (e) {
            last = e;
            if (!e.transient) break;
        }
    }
    if (action === 'verifyLogin') {
        return normalizeLoginResult({ success: false, message: last && last.message });
    }
    throw last;
}

function formatStudyVisitorTimestamp(date) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(date || new Date()).reduce((values, part) => {
        if (part.type !== 'literal') values[part.type] = part.value;
        return values;
    }, {});
    return Number(parts.month) + '/' + Number(parts.day) + '/' + parts.year + ' '
        + parts.hour + ':' + parts.minute + ':' + parts.second;
}

async function apiRegisterStudyVisitor(payload) {
    try {
        return await apiCall('registerStudyVisitor', payload);
    } catch (error) {
        if (!error.actionUnsupported) throw error;
        return apiCall('saveRegistration', payload);
    }
}

function responsePayload(res, fields) {
    let value = res;
    for (let i = 0; i < 3 && value && typeof value === 'object' && !Array.isArray(value); i++) {
        if (fields.some(field => value[field] !== undefined)) break;
        if (!value.data || typeof value.data !== 'object' || Array.isArray(value.data)) break;
        value = value.data;
    }
    return value;
}

function normalizeListResponse(res) {
    if (Array.isArray(res)) return res;
    let value = res;
    for (let i = 0; i < 3 && value && typeof value === 'object' && !Array.isArray(value); i++) {
        const candidates = [value.items, value.announcements, value.performance, value.marks, value.data, value.materials, value.tasks, value.requests, value.progress, value.dpr, value.fdpr, value.subjects, value.courses,
            value.files, value.records, value.events, value.projects, value.timetable, value.calendar, value.schemes, value.resources];
        const list = candidates.find(candidate => Array.isArray(candidate) && candidate.length)
            || candidates.find(Array.isArray);
        if (list) return list;
        const nested = candidates.find(candidate => candidate && typeof candidate === 'object' && !Array.isArray(candidate));
        if (!nested) break;
        value = nested;
    }
    return [];
}

function normalizeNamedListResponse(response, fieldNames) {
    const wanted = fieldNames.map(name => apiNormalizedKey(name));
    const queue = [response];
    const visited = [];
    let emptyArray;
    while (queue.length) {
        const value = queue.shift();
        if (Array.isArray(value)) return value;
        if (!value || typeof value !== 'object' || visited.indexOf(value) >= 0) continue;
        visited.push(value);
        const keys = Object.keys(value);
        const namedValues = keys.filter(key => wanted.indexOf(apiNormalizedKey(key)) >= 0)
            .map(key => value[key]);
        const array = namedValues.find(candidate => Array.isArray(candidate) && candidate.length);
        if (array) return array;
        if (!emptyArray) emptyArray = namedValues.find(Array.isArray);
        namedValues.forEach(candidate => {
            if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) queue.push(candidate);
        });
        ['items', 'data'].forEach(name => {
            const key = keys.find(candidate => apiNormalizedKey(candidate) === name);
            if (key !== undefined && value[key] && typeof value[key] === 'object' && !Array.isArray(value[key])) {
                queue.push(value[key]);
            }
        });
    }
    return emptyArray || normalizeListResponse(response);
}

function facultyRole(item) {
    return apiSubjectField(item, ['role', 'userRole', 'accountRole', 'userType', 'type', 'designation']);
}

function isAllowedFacultyRole(role) {
    const normalizedRole = String(role || '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim();
    return ['FACULTY', 'HOD', 'ADMIN'].indexOf(normalizedRole) >= 0;
}

function isStudyMaterialFacultyRecord(item) {
    const name = apiSubjectField(item, ['name', 'fullName', 'facultyName', 'mentorName', 'mentor', 'displayName']);
    const label = apiSubjectField(item, ['label', 'title', 'subjectName', 'courseName', 'courseTitle',
        'electiveName', 'materialName', 'fileName', 'filename', 'topic']);
    const text = [name, label].join(' ');
    const normalizedText = text.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return /\b[A-Z]{1,8}[_-]\d{2,}(?:[_-]|$)/i.test(text)
        || /\b(BASIC\s+COMPUTER\s+ENGINEERING|ARTIFICIAL\s+INTELLIGENCE|OOPM|OCPM|TOC|ML|DS|OS|COMPUTER\s+WORKSHOP|TECHNICAL\s+COMMUNICATION|MATHEMATICS\s+(?:III|3)|DATABASE\s+MANAGEMENT\s+SYSTEMS|SOFTWARE\s+ENGINEERING\s+WITH\s+AGILE\s+METHODOLOGY|DATA\s+SCIENCE|OPERATING\s+SYSTEMS|DATA\s+ANALYTICS|CYBER\s+SECURITY|INDIAN\s+KNOWLEDGE\s+SYSTEM|MACHINE\s+LEARNING|IWT|MANAGEMENT\s+INFORMATION\s+SYSTEM|DC\s+DEEP\s+LEARNING|COMPUTATIONAL\s+INTELLIGENCE|ELECTIVES?|DEPARTMENTAL|MAJOR\s+PROJECTS?|RGPV|UNIT|LABS?|LABORATORY|NOTES?|PAPERS?|QUIZ(?:ZES)?|SYLLABUS|ASSIGNMENTS?|QUESTION\s*BANK|IOT|PSDS|DBMS|BIG\s+DATA|COMPUTER\s+VISION|CLOUD\s+COMPUTING|BLOCKCHAIN)\b/i.test(normalizedText);
}

function isStaffFacultyRecord(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const role = facultyRole(item);
    if (!isAllowedFacultyRole(role)) return null;

    if (isStudyMaterialFacultyRecord(item)) return null;

    const name = apiSubjectField(item, ['name', 'fullName', 'facultyName', 'mentorName', 'mentor', 'displayName']);
    const email = apiSubjectField(item, ['email', 'facultyEmail']);
    const loginId = apiSubjectField(item, ['loginId', 'userId', 'id']);
    if (!name) return null;
    return Object.assign({}, item, {
        name: name,
        email: email,
        loginId: apiSubjectField(item, ['loginId', 'userId']) || loginId,
        phone: apiSubjectField(item, ['phone', 'mentorPhone', 'phoneNumber', 'mobile', 'contactNumber'])
    });
}

function mergeFacultyRecords(records) {
    const merged = [];
    function textScore(value) {
        const text = String(value || '').trim();
        return text.length + (text.match(/\s+/g) || []).length * 2;
    }
    function phoneScore(value) {
        return String(value || '').replace(/\D/g, '').length;
    }
    records.forEach(candidate => {
        if (!candidate || typeof candidate !== 'object') return;
        const emailKey = String(candidate.email || '').trim().toLowerCase();
        const nameKey = String(candidate.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const index = merged.findIndex(existing => {
            const existingEmail = String(existing.email || '').trim().toLowerCase();
            const existingName = String(existing.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
            return (emailKey && existingEmail && emailKey === existingEmail)
                || (nameKey && existingName && nameKey === existingName);
        });
        if (index < 0) {
            merged.push(candidate);
            return;
        }
        const existing = merged[index];
        merged[index] = Object.assign({}, existing, candidate, {
            name: textScore(candidate.name) > textScore(existing.name) ? candidate.name : existing.name,
            email: String(candidate.email || '').length > String(existing.email || '').length
                ? candidate.email : existing.email,
            loginId: candidate.loginId || existing.loginId,
            id: candidate.id || existing.id,
            phone: phoneScore(candidate.phone) > phoneScore(existing.phone)
                ? candidate.phone : existing.phone
        });
    });
    return merged;
}

function normalizeFacultyListResponse(response, trustedFacultyResponse) {
    const records = [];
    function addRows(rows) {
        if (!Array.isArray(rows)) rows = rows && typeof rows === 'object' ? [rows] : [];
        rows.forEach(item => {
            const record = isStaffFacultyRecord(item);
            if (record) records.push(record);
        });
    }
    function visit(value, depth, isRoot) {
        if (depth > 8 || value == null) return;
        if (Array.isArray(value)) {
            addRows(value);
            return;
        }
        if (typeof value !== 'object') return;
        const keys = Object.keys(value);
        const knownCollections = [];
        keys.forEach(key => {
            const normalized = apiNormalizedKey(key);
            if (['faculty', 'faculties'].indexOf(normalized) >= 0) {
                knownCollections.push(key);
                addRows(value[key]);
            } else if (normalized === 'users' || normalized === 'user') {
                knownCollections.push(key);
                addRows(value[key]);
            } else if (['studentsdb', 'students', 'subject', 'subjects', 'allsubject', 'allsubjects',
                'assignsubject', 'assignsubjects', 'course', 'courses', 'material', 'materials', 'mentor',
                'mentors', 'hod', 'hods', 'dpr', 'fdpr', 'tasks']
                .indexOf(normalized) >= 0) {
                knownCollections.push(key);
            } else if (['items', 'data'].indexOf(normalized) >= 0 && value[key]
                && typeof value[key] === 'object' && !Array.isArray(value[key])) {
                knownCollections.push(key);
                visit(value[key], depth + 1, false);
            } else if (['items', 'data'].indexOf(normalized) >= 0 && Array.isArray(value[key])) {
                knownCollections.push(key);
                addRows(value[key]);
            }
        });
        if (!knownCollections.length && isRoot && trustedFacultyResponse === true) {
            const record = isStaffFacultyRecord(value);
            if (record) addRows([record]);
        }
    }
    visit(response, 0, true);
    return mergeFacultyRecords(records);
}

function normalizeMentorAssignmentsResponse(response) {
    const rows = normalizeNamedListResponse(response, ['mentors', 'items', 'data']);
    if (!rows.length && response && typeof response === 'object' && !Array.isArray(response)) rows.push(response);
    return rows.filter(item => item && typeof item === 'object' && !Array.isArray(item))
        .map(item => {
            const sem = String(apiSubjectField(item, ['sem', 'semester']) || '').replace(/\D/g, '');
            const name = apiSubjectField(item, ['name', 'mentorName', 'fullName', 'facultyName', 'mentor']);
            const mentorName = apiSubjectField(item, ['mentorName', 'name', 'fullName', 'facultyName', 'mentor']);
            const mentor = Object.assign({}, item, { name: name });
            if (!/^[1-8]$/.test(sem) || !name
                || /\bstudent\b/i.test(facultyRole(item)) || isStudyMaterialFacultyRecord(mentor)) return null;
            return Object.assign({}, item, {
                sem: sem,
                name: name,
                mentorName: mentorName || name,
                email: apiSubjectField(item, ['email', 'facultyEmail']),
                phone: apiSubjectField(item, ['phone', 'mentorPhone', 'phoneNumber', 'mobile', 'contactNumber'])
            });
        })
        .filter(Boolean);
}

function studentPerformanceRows(value) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            return studentPerformanceRows(JSON.parse(value));
        } catch (_) {
            return [];
        }
    }
    if (!value || typeof value !== 'object') return [];
    const code = Object.keys(value).find(key =>
        ['subjectcode', 'subcode', 'code', 'subject'].indexOf(key.toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0);
    if (code !== undefined) return [value];
    return Object.keys(value).reduce((rows, key) => {
        const row = value[key];
        if (!row || typeof row !== 'object' || Array.isArray(row)) return rows;
        const normalizedRow = Object.assign({}, row);
        const hasCode = Object.keys(normalizedRow).some(field =>
            ['subjectcode', 'subcode', 'code', 'subject'].indexOf(field.toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0);
        if (!hasCode) normalizedRow.subjectCode = key;
        rows.push(normalizedRow);
        return rows;
    }, []);
}

function normalizeStudentPerformanceRows(response) {
    const root = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    const student = root.student && typeof root.student === 'object' && !Array.isArray(root.student) ? root.student : {};
    const data = root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data : {};
    const nestedStudent = data.student && typeof data.student === 'object' && !Array.isArray(data.student) ? data.student : {};
    const sources = [student, root, nestedStudent, data];
    const rows = Array.isArray(response) ? response.slice() : [];
    sources.forEach(source => {
        ['performance', 'marks'].forEach(field => {
            rows.push.apply(rows, studentPerformanceRows(source[field]));
        });
        if ((source === student || source === nestedStudent) && Array.isArray(source.records)) rows.push.apply(rows, source.records);
    });
    const normalized = [];
    const indexes = Object.create(null);
    rows.filter(row => row && typeof row === 'object' && !Array.isArray(row)).forEach(sourceRow => {
        const row = {};
        Object.keys(sourceRow).forEach(field => {
            const value = sourceRow[field];
            row[field] = typeof value === 'string' && !value.trim()
                ? ''
                : Array.isArray(value)
                    ? value.map(item => typeof item === 'string' && !item.trim() ? '' : item)
                    : value;
        });
        const read = names => {
            const keys = Object.keys(row);
            for (let i = 0; i < names.length; i++) {
                const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
                const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
                const value = key === undefined ? '' : row[key];
                if (value !== '' && value !== null && value !== undefined) return String(value).trim();
            }
            return '';
        };
        const code = read(['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']);
        const enrollment = read(['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']);
        const semester = read(['semester', 'sem']);
        const key = [enrollment.toUpperCase().replace(/[^A-Z0-9]/g, ''), code.toUpperCase().replace(/[^A-Z0-9]/g, ''), semester].join('|');
        if (key !== '||' && indexes[key] !== undefined) {
            const existing = Object.assign({}, normalized[indexes[key]]);
            Object.keys(row).forEach(field => {
                const normalizedField = field.toLowerCase().replace(/[^a-z0-9]/g, '');
                const existingField = Object.keys(existing).find(candidate =>
                    candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedField);
                const value = row[field];
                if (existingField === undefined || existing[existingField] === '' || existing[existingField] === null || existing[existingField] === undefined) {
                    if (value !== '' && value !== null && value !== undefined) existing[existingField === undefined ? field : existingField] = value;
                }
            });
            normalized[indexes[key]] = existing;
        } else {
            if (key !== '||') indexes[key] = normalized.length;
            normalized.push(row);
        }
    });
    return normalized;
}

function normalizeStudentAttendanceRows(response) {
    const root = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    const student = root.student && typeof root.student === 'object' && !Array.isArray(root.student) ? root.student : {};
    const data = root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data : {};
    const nestedStudent = data.student && typeof data.student === 'object' && !Array.isArray(data.student) ? data.student : {};
    return [student, root, nestedStudent, data].reduce((rows, source) =>
        rows.concat(Array.isArray(source.attendance) ? source.attendance : []), [])
        .filter(row => row && typeof row === 'object' && !Array.isArray(row));
}

function apiNormalizedKey(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function apiSubjectField(subject, names) {
    if (!subject || typeof subject !== 'object' || Array.isArray(subject)) return '';
    const keys = Object.keys(subject);
    for (let i = 0; i < names.length; i++) {
        const wanted = apiNormalizedKey(names[i]);
        const key = keys.find(candidate => apiNormalizedKey(candidate) === wanted);
        if (key === undefined) continue;
        const value = subject[key];
        if (value === null || value === undefined || typeof value === 'object') continue;
        const text = String(value).trim();
        if (text && !/^(undefined|null)$/i.test(text)) return text;
    }
    return '';
}

function apiSubjectList(value) {
    if (Array.isArray(value)) {
        return value.reduce((subjects, item) => subjects.concat(apiSubjectList(item)), []);
    }
    if (typeof value === 'string') {
        const text = value.trim();
        if (!text) return [];
        if (/^[\[{]/.test(text)) {
            try {
                const parsed = JSON.parse(text);
                return apiSubjectList(parsed);
            } catch (_) {}
        }
        return text.split(/[,;|\r\n]+/).map(code => code.trim())
            .filter(Boolean).map(code => ({ code: code, name: code }));
    }
    if (!value || typeof value !== 'object') return [];
    const code = apiSubjectField(value, [
        'examSubjectCode', 'subjectCode', 'subject_code', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject'
    ]);
    if (code) return [value];
    return Object.keys(value).filter(key =>
        ['subjects', 'mysubjects', 'items', 'records', 'data'].indexOf(apiNormalizedKey(key)) >= 0
    ).reduce((subjects, key) => subjects.concat(apiSubjectList(value[key])), []);
}

function apiSubjectFlag(value) {
    const text = String(value == null ? '' : value).trim().toLowerCase();
    if (/^(true|1|yes|y|exam|university|eligible)$/.test(text)) return true;
    if (/^(false|0|no|n|non[- ]?exam|not eligible)$/.test(text)) return false;
    return null;
}

function isExplicitlyAssignedCourse(item) {
    return apiSubjectFlag(apiSubjectField(item, [
        'isExplicitlyAssigned', 'explicitlyAssigned', 'manualAssignment'
    ])) === true;
}

function isSemesterCourse(item) {
    return apiSubjectFlag(apiSubjectField(item, [
        'isSemesterCourse', 'semesterCourse', 'semesterEligible'
    ])) === true;
}

function isExamCourseSubject(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    if (isExplicitlyAssignedCourse(item)) return true;
    const excludedExamFlags = ['no', 'false', '0', 'none', 'extra', 'non-exam', 'lab', 'practical'];
    const examFlagNames = ['exam', 'hasexam', 'isexam', 'examtype'];
    const examFlags = Object.keys(item).filter(key =>
        examFlagNames.indexOf(apiNormalizedKey(key)) >= 0
    ).map(key => String(item[key] == null ? '' : item[key]).trim().toLowerCase());
    if (examFlags.some(flag => excludedExamFlags.indexOf(flag) >= 0)) return false;

    const excludedText = /\b(lab|labs|laboratory|practical|practicals|pratical|viva|workshop|seminar|internship|project|extra|non-exam|no\s*exam)\b/i;
    const text = [
        apiSubjectField(item, ['id', 'courseId']),
        apiSubjectField(item, ['code', 'courseCode']),
        apiSubjectField(item, ['subjectCode', 'subCode']),
        apiSubjectField(item, ['title', 'courseTitle']),
        apiSubjectField(item, ['name']),
        apiSubjectField(item, ['subjectName']),
        apiSubjectField(item, ['type', 'subjectType']),
        apiSubjectField(item, ['category', 'subjectCategory'])
    ].concat(examFlags).join(' ');
    return !excludedText.test(text);
}

function apiIsExamSubject(subject) {
    return isExamCourseSubject(subject);
}

function apiExamSubjectPriority(subject) {
    const eligible = isExamCourseSubject(subject);
    const code = apiNormalizedKey(apiSubjectField(subject, ['subjectCode', 'subCode', 'code', 'courseCode', 'courseId', 'id']));
    const name = apiNormalizedKey(apiSubjectField(subject, ['subjectName', 'name', 'title', 'courseTitle']));
    const flags = Object.keys(subject || {}).filter(key =>
        ['exam', 'hasexam', 'isexam', 'examtype'].indexOf(apiNormalizedKey(key)) >= 0
    ).map(key => String(subject[key] == null ? '' : subject[key]).trim().toLowerCase());
    if (eligible && flags.some(flag => /^(true|1|yes|y|exam|university|eligible)$/.test(flag))) return 3;
    if (!eligible || (name && name !== code) ||
        apiSubjectField(subject, ['type', 'subjectType', 'category', 'subjectCategory']) || flags.length) return 2;
    return 1;
}

function getStudentExamSubjects(response) {
    const details = studentData && studentData.details && typeof studentData.details === 'object'
        ? studentData.details
        : {};
    const sources = [
        { subjects: bootSubjects },
        studentData,
        studentData && studentData.student,
        { subjects: normalizeListResponse(studentData && studentData.performance) },
        details,
        { subjects: response && response.examSubjects },
        response,
        response && response.student,
        response && response.data,
        response && response.data && response.data.student
    ];
    const subjectValues = [];
    sources.forEach(source => {
        if (!source || typeof source !== 'object') return;
        Object.keys(source).forEach(key => {
            if (['mysubjects', 'subjects'].indexOf(apiNormalizedKey(key)) >= 0) {
                subjectValues.push.apply(subjectValues, apiSubjectList(source[key]));
            }
        });
    });
    subjectValues.sort((left, right) => apiExamSubjectPriority(right) - apiExamSubjectPriority(left));

    const sem = apiSubjectField(details, ['semester', 'sem', 'semesterNo', 'semNo'])
        || apiSubjectField(currentUser, ['semester', 'sem', 'semesterNo', 'semNo']);
    const semKey = (sem.match(/\d+/) || [''])[0];
    const seen = Object.create(null);
    return subjectValues.filter(subject => {
        if (!subject || typeof subject !== 'object') return false;
        const subjectSem = apiSubjectField(subject, ['semester', 'sem', 'semesterNo', 'semNo']);
        if (semKey && subjectSem && (subjectSem.match(/\d+/) || [''])[0] !== semKey) return false;
        const code = apiSubjectField(subject, [
            'examSubjectCode', 'subjectCode', 'subject_code', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject'
        ]);
        const name = apiSubjectField(subject, ['subjectName', 'name', 'title', 'courseTitle']);
        const key = apiNormalizedKey(code || name);
        if (!key || seen[key] || !apiIsExamSubject(subject)) return false;
        seen[key] = true;
        return true;
    });
}

function normalizeCoursesResponse(response) {
    const root = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    let courses = Array.isArray(response) ? response.slice() : [];
    const sources = [root, root.data, root.result];
    if (!courses.length) {
        for (let i = 0; i < sources.length; i++) {
            const source = sources[i];
            if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
            const key = Object.keys(source).find(candidate =>
                ['courses', 'mycourses'].indexOf(apiNormalizedKey(candidate)) >= 0);
            if (key !== undefined && Array.isArray(source[key])) {
                courses = source[key].slice();
                break;
            }
        }
    }
    courses = courses.filter(course => isExamCourseSubject(course) || isExplicitlyAssignedCourse(course));

    const examSubjects = getStudentExamSubjects(response);
    if (examSubjects.length) {
        const subjectCodes = examSubjects.map(subject =>
            apiNormalizedKey(apiSubjectField(subject, [
                'examSubjectCode', 'subjectCode', 'subject_code', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject'
            ]))
        ).filter(Boolean);
        const subjectNames = examSubjects.map(subject =>
            apiNormalizedKey(apiSubjectField(subject, ['subjectName', 'name', 'title', 'courseTitle']))
        ).filter(Boolean);
        courses = courses.filter(course => {
            if (isExplicitlyAssignedCourse(course) || isSemesterCourse(course)) return true;
            if (!isExamCourseSubject(course)) return false;
            const code = apiNormalizedKey(apiSubjectField(course, [
                'examSubjectCode', 'subjectCode', 'subject_code', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject'
            ]));
            const name = apiNormalizedKey(apiSubjectField(course, ['subjectName', 'courseTitle', 'name', 'title']));
            return subjectCodes.indexOf(code) >= 0 || subjectNames.indexOf(name) >= 0;
        });
    }
    return Object.assign({}, root, { courses: courses, examSubjects: examSubjects });
}

function collectPortalItems(value, depth) {
    if (depth > 8 || value == null) return [];
    if (Array.isArray(value)) return value;
    if (typeof value !== 'object') return [];
    const keys = Object.keys(value);
    const preferred = ['items', 'records', 'events', 'projects', 'timetable', 'calendar', 'schemeSyllabus', 'schemes',
        'materials', 'files', 'resources', 'data'];
    for (let i = 0; i < preferred.length; i++) {
        const wanted = preferred[i].toLowerCase().replace(/[^a-z0-9]/g, '');
        const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
        if (key === undefined) continue;
        const candidate = value[key];
        if (Array.isArray(candidate) && candidate.length) return candidate;
        if (candidate && typeof candidate === 'object') {
            const nested = collectPortalItems(candidate, depth + 1);
            if (nested.length) return nested;
        }
    }
    const ignored = ['subjects', 'courses', 'students', 'faculty', 'mentors'];
    const arrays = keys.filter(key => ignored.indexOf(key.toLowerCase()) < 0 && Array.isArray(value[key]))
        .reduce((all, key) => all.concat(value[key]), []);
    if (arrays.length) return arrays;
    for (let i = 0; i < keys.length; i++) {
        if (ignored.indexOf(keys[i].toLowerCase()) >= 0) continue;
        const child = value[keys[i]];
        if (!child || typeof child !== 'object') continue;
        const nested = collectPortalItems(child, depth + 1);
        if (nested.length) return nested;
    }
    return [];
}

function normalizePortalResponse(res) {
    const source = res && typeof res === 'object' && !Array.isArray(res) ? res : {};
    const items = collectPortalItems(res, 0);
    return Object.assign({}, source, { items: items, data: items });
}

function normalizeAssignedSubjectsResponse(res) {
    const payload = responsePayload(res, ['subjects', 'courses', 'items']);
    if (payload && !Array.isArray(payload) && typeof payload === 'object') {
        const rows = [payload.subjects, payload.courses, payload.items, payload.data];
        const populated = rows.find(value => Array.isArray(value) && value.length);
        if (populated) return populated;
        const empty = rows.find(Array.isArray);
        if (empty) return empty;
    }
    return normalizeListResponse(payload);
}

function normalizeAnnouncementsResponse(res) {
    const source = res && typeof res === 'object' && !Array.isArray(res) ? res : {};
    const payload = responsePayload(res, ['items', 'announcements']);
    const items = normalizeListResponse(payload);
    return Object.assign({}, source, payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}, {
        items: items,
        announcements: items,
        data: items
    });
}

function normalizeSubjectMaterialsResponse(res) {
    const source = res && typeof res === 'object' && !Array.isArray(res) ? res : {};
    const payload = responsePayload(res, ['items', 'materials', 'buckets', 'files', 'subjects', 'courses']);
    if (Array.isArray(payload)) {
        return Object.assign({}, source, {
            items: payload,
            data: payload,
            materials: payload,
            subjects: []
        });
    }
    const response = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    const candidates = [response.materials, response.items, response.data, response.files, response.buckets];
    const hasEntries = value => Array.isArray(value) ? value.length > 0
        : Boolean(value && typeof value === 'object' && Object.keys(value).length);
    let materialSource = candidates.find(hasEntries);
    if (materialSource === undefined) materialSource = candidates.find(value => value !== undefined);
    if (materialSource === undefined) {
        materialSource = response.subjects !== undefined || response.courses !== undefined ? [] : response;
    }
    if (materialSource == null) materialSource = [];
    const items = normalizeListResponse(materialSource);
    const materials = materialSource && typeof materialSource === 'object' ? materialSource : items;
    const subjectRows = [response.subjects, response.courses, response.data];
    const populatedSubjects = subjectRows.find(value => Array.isArray(value) && value.length);
    const anySubjectArray = populatedSubjects || subjectRows.find(Array.isArray) || [];
    return Object.assign({}, source, response, {
        items: items,
        data: items,
        materials: materials,
        subjects: anySubjectArray
    });
}

function normalizeTasksResponse(res) {
    return normalizeListResponse(res).filter(task => task && typeof task === 'object').map(task => {
        const read = names => {
            const keys = Object.keys(task);
            for (let i = 0; i < names.length; i++) {
                const key = keys.find(k => k.toLowerCase() === names[i].toLowerCase());
                const value = cleanUserValue(key === undefined ? undefined : task[key]);
                if (value) return value;
            }
            return '';
        };
        const assignedBy = read(['assignedBy', 'by']);
        const dueDate = read(['dueDate', 'due']);
        return Object.assign({}, task, {
            id: read(['id', 'taskId']),
            title: read(['title', 'name']),
            desc: read(['desc', 'description']),
            email: read(['email', 'facultyEmail']),
            faculty: read(['faculty', 'facultyName']),
            status: read(['status']),
            assignedBy: assignedBy,
            by: assignedBy,
            dueDate: dueDate,
            due: dueDate,
            created: read(['created', 'createdAt']),
            submittedAt: read(['submittedAt', 'submitted']),
            text: read(['text', 'submission']),
            link: read(['link', 'submissionLink'])
        });
    });
}

function normalizeLoginResult(res) {
    const result = res && typeof res === 'object' ? res : {};
    return Object.assign({}, result, {
        success: result.success === true || result.status === 'success',
        message: typeof result.message === 'string' && result.message
            ? result.message
            : 'Unable to sign in. Please try again.'
    });
}

function load(action, force, payload) {
    payload = payload && typeof payload === 'object' ? payload : undefined;
    const key = action + (payload ? '_' + JSON.stringify(payload) : '');
    if (!force && store[key] !== undefined) return Promise.resolve(store[key]);
    if (!force) {
        const sessionValue = readSessionCache(action, payload);
        if (sessionValue !== undefined) {
            store[key] = sessionValue;
            return Promise.resolve(sessionValue);
        }
    }
    if (pending[key]) return pending[key];
    pending[key] = apiCall(action, payload)
        .then(d => { store[key] = d; writeSessionCache(action, payload, d); delete pending[key]; return d; })
        .catch(e => { delete pending[key]; throw e; });
    return pending[key];
}
function stale() {
    Array.prototype.slice.call(arguments).forEach(n => {
        Object.keys(store).filter(k => k === n || k.indexOf(n + '_') === 0).forEach(k => delete store[k]);
        Object.keys(pending).filter(k => k === n || k.indexOf(n + '_') === 0).forEach(k => delete pending[k]);
        try {
            Object.keys(sessionStorage).filter(k => k.indexOf(SESSION_CACHE_PREFIX + n) === 0)
                .forEach(k => sessionStorage.removeItem(k));
        } catch (_) {}
    });
}

async function notifyLogout(oldToken) {
    try {
        const req = fetch(APP_SCRIPT_URL, {
            method: 'POST', redirect: 'follow', keepalive: true,
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'logout', token: oldToken })
        }).catch(() => {});
        await Promise.race([req, new Promise(r => setTimeout(r, 1200))]);
    } catch (e) { /* ignore */ }
}

window.APP_SCRIPT_URL = APP_SCRIPT_URL;
window.SESS_KEY = SESS_KEY;
window.READ_ACTIONS = READ_ACTIONS;
window.PORTAL_READ_ACTIONS = PORTAL_READ_ACTIONS;
window.SEMS = SEMS;
window.store = store;
window.pending = pending;
window.$ = $;
window.esc = esc;
window.safeUrl = safeUrl;
window.normCode = normCode;
window.normalizeUser = normalizeUser;
window.normalizeMentorSemesters = normalizeMentorSemesters;
Object.defineProperty(window, 'lastMaterialsApiResponse', {
    configurable: true,
    get: () => lastMaterialsApiResponse,
    set: value => { lastMaterialsApiResponse = value; }
});
window.getUserRole = getUserRole;
window.normalizeListResponse = normalizeListResponse;
window.normalizeFacultyListResponse = normalizeFacultyListResponse;
window.mergeFacultyRecords = mergeFacultyRecords;
window.normalizeMentorAssignmentsResponse = normalizeMentorAssignmentsResponse;
window.normalizeStudentPerformanceRows = normalizeStudentPerformanceRows;
window.normalizeStudentAttendanceRows = normalizeStudentAttendanceRows;
window.normalizeTasksResponse = normalizeTasksResponse;
window.isHodAdmin = isHodAdmin;
window.cell = cell;
window.semLabel = semLabel;
window.fillSemSelect = fillSemSelect;
window.setMsg = setMsg;
window.busy = busy;
window.showError = showError;
window.clearError = clearError;
window.rawCall = rawCall;
window.apiCall = apiCall;
window.load = load;
window.stale = stale;
window.isAuthenticated = () => Boolean(token);
window.notifyLogout = notifyLogout;

Object.defineProperty(window, 'token', { configurable: true, get: () => token, set: value => { token = value; } });
Object.defineProperty(window, 'currentUser', { configurable: true, get: () => currentUser, set: value => { currentUser = value; } });
Object.defineProperty(window, 'restoring', { configurable: true, get: () => restoring, set: value => { restoring = value; } });
Object.defineProperty(window, 'studentData', { configurable: true, get: () => studentData, set: value => { studentData = value; } });
Object.defineProperty(window, 'staffData', { configurable: true, get: () => staffData, set: value => { staffData = value; } });
Object.defineProperty(window, 'fdprData', { configurable: true, get: () => fdprData, set: value => { fdprData = value; } });
Object.defineProperty(window, 'taskData', { configurable: true, get: () => taskData, set: value => { taskData = value; } });
Object.defineProperty(window, 'mentorSems', { configurable: true, get: () => mentorSems, set: value => { mentorSems = value; } });
Object.defineProperty(window, 'bootSubjects', { configurable: true, get: () => bootSubjects, set: value => { bootSubjects = value; } });
Object.defineProperty(window, 'subjectsLoadedAt', { configurable: true, get: () => subjectsLoadedAt, set: value => { subjectsLoadedAt = value; } });

