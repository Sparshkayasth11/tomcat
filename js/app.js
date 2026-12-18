/* ============================== VIEW SWITCH ========================= */
let portalResourceRequestId = 0;
let activePortalResource = '';
let portalStudyMaterialsCache = null;
const APP_TAB_CACHE_PREFIX = 'jnct_tab_cache_v2_';
const APP_TAB_CACHE_TTL_MS = 3 * 60 * 1000;
let activeGeneralTab = '';
let academicCalendarViewDate = new Date();
academicCalendarViewDate.setDate(1);
academicCalendarViewDate.setHours(0, 0, 0, 0);

function normalizeTabParams(payload) {
    const source = payload && typeof payload === 'object' ? payload : {};
    const read = names => {
        for (let i = 0; i < names.length; i++) {
            if (source[names[i]] !== undefined && source[names[i]] !== null) {
                return String(source[names[i]]).trim();
            }
        }
        return '';
    };
    const loginId = read(['loginId', 'enrollmentNo']) ||
        String(currentUser.loginId || currentUser.enrollment || currentUser.id || '').trim();
    const facultyId = source.facultyId !== undefined && source.facultyId !== null
        ? String(source.facultyId).trim()
        : String(currentUser.loginId || currentUser.id || '').trim();
    const studentSem = studentData.details &&
        (studentData.details.Sem || studentData.details.semester || studentData.details.sem);
    const staffSem = $('staffSemFilter') && $('staffSemFilter').value;
    return {
        loginId: loginId.toUpperCase(),
        facultyId: facultyId.toUpperCase(),
        role: String(source.role || currentUser.role || '').trim().toUpperCase(),
        sem: (read(['sem']) || String(studentSem || staffSem || 'all').trim()).toLowerCase(),
        subjectCode: read(['subjectCode']).toUpperCase()
    };
}

function appTabCacheKey(action, payload) {
    return APP_TAB_CACHE_PREFIX + action + '_' + JSON.stringify(normalizeTabParams(payload));
}

function readAppTabCache(action, payload) {
    try {
        const entry = JSON.parse(sessionStorage.getItem(appTabCacheKey(action, payload)) || 'null');
        if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt > Date.now()) return entry.value;
        sessionStorage.removeItem(appTabCacheKey(action, payload));
    } catch (_) {}
    return undefined;
}

function writeAppTabCache(action, payload, value) {
    try {
        sessionStorage.setItem(appTabCacheKey(action, payload), JSON.stringify({
            expiresAt: Date.now() + APP_TAB_CACHE_TTL_MS,
            value: value
        }));
    } catch (_) {}
}

function clearAppTabCache(action) {
    try {
        Object.keys(sessionStorage).forEach(key => {
            if (key.indexOf(APP_TAB_CACHE_PREFIX + action) === 0) sessionStorage.removeItem(key);
        });
    } catch (_) {}
}

async function fetchTabResponse(action, payload, forceRefresh) {
    payload = payload || {};
    if (forceRefresh !== true) {
        const cached = readAppTabCache(action, payload);
        if (cached !== undefined) return cached;
    }
    const response = await load(action, forceRefresh === true, payload);
    writeAppTabCache(action, payload, response);
    return response;
}

const appOriginalStale = stale;
stale = function () {
    Array.prototype.slice.call(arguments).forEach(action => {
        if (['getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR'].indexOf(action) >= 0) {
            clearAppTabCache(action);
        }
    });
    return appOriginalStale.apply(this, arguments);
};

function hideAllViews() {
    ['welcomePanel', 'pwdPanel', 'adminPanel', 'facultyPanel', 'staffSubjectPanel', 'fdprPanel', 'staffAnnPanel', 'tasksPanel',
     'studentPerformancePanel', 'myCoursesPanel', 'studentAnnPanel', 'mentorPanel', 'studentSubjectPanel', 'studentListPanel', 'loading']
        .forEach(id => $(id).classList.add('hidden'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    clearError();
    const refresh = $('viewRefresh');
    if (refresh) refresh.classList.toggle('hidden', $('dashboardScreen').classList.contains('hidden'));
    if (window.innerWidth < 768) $('navLinksWrapper').classList.add('nav-collapsed');
}

/* ============================== LOGIN =============================== */
['loginId', 'loginPwd'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') attemptLogin(); }));

async function attemptLogin() {
    const id = $('loginId').value.trim(), pwd = $('loginPwd').value;
    if (!id || !pwd) return;
    $('loginText').classList.add('hidden');
    $('loginSpin').classList.remove('hidden'); $('loginBtn').disabled = true;
    $('loginMsg').classList.add('hidden');
    try {
        const response = await apiCall('verifyLogin', { id: id, pwd: pwd });
        const res = response || { success: false, message: 'Unable to sign in. Please try again.' };
        if (!res.success) { $('loginMsg').innerText = res.message; $('loginMsg').classList.remove('hidden'); return; }
        if (typeof window.stopToastRotation === 'function') window.stopToastRotation(true);
        token = res.token;
        stale('getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR');
        currentUser = normalizeUser(res, res.boot);
        if (typeof window.resetToastHistory === 'function') window.resetToastHistory();
        sessionStorage.setItem(SESS_KEY, JSON.stringify({ token: token, user: currentUser }));
        $('loginPwd').value = '';
        const loginBoot = res.boot || (currentUser.role === 'STUDENT' ? res : undefined);
        await enterDashboard(loginBoot, true);
    } catch (error) {
        token = null; sessionStorage.removeItem(SESS_KEY);
        $('loginScreen').classList.remove('hidden'); $('dashboardScreen').classList.add('hidden');
        $('loginMsg').innerText = 'System Error: ' + error.message; $('loginMsg').classList.remove('hidden');
    } finally {
        $('loginText').classList.remove('hidden');
        $('loginSpin').classList.add('hidden'); $('loginBtn').disabled = false;
    }
}

async function enterDashboard(boot, fresh) {
    $('homeScreen').classList.add('hidden');
    $('loginScreen').classList.add('hidden');
    $('dashboardScreen').classList.remove('hidden');
    if (!boot) {
        $('welcomePanel').classList.add('hidden');
        $('loading').classList.remove('hidden');
        try { boot = await load('bootstrap'); }
        finally { $('loading').classList.add('hidden'); }
    }
    currentUser = normalizeUser(currentUser, boot);
    if (getUserRole(currentUser) === 'STUDENT' &&
        !normalizeListResponse(boot && (boot.subjects || boot.courses)).length &&
        !getStudentExamSubjects(boot).length) {
        const details = boot && boot.student && boot.student.details || {};
        const semester = details.Sem || details.semester || details.sem || currentUser.semester || 'all';
        $('loading').classList.remove('hidden');
        try {
            const subjectBootstrap = await load('bootstrap', true, {
                loginId: currentUser.loginId || currentUser.enrollment || currentUser.id,
                sem: semester,
                semester: semester,
                role: 'STUDENT'
            });
            const subjectList = subjectBootstrap && (
                subjectBootstrap.subjects || subjectBootstrap.courses ||
                subjectBootstrap.data && (subjectBootstrap.data.subjects || subjectBootstrap.data.courses)
            );
            boot = Object.assign({}, boot, {
                subjects: mergeCourseSubjectLists(
                    normalizeListResponse(subjectList),
                    getStudentExamSubjects(subjectBootstrap)
                )
            });
        } catch (error) {
            showError('Could not load semester subjects for My Courses: ' + error.message);
        } finally {
            $('loading').classList.add('hidden');
        }
    }
    $('profileName').innerText = currentUser.name;
    $('profileRole').innerText = currentUser.role;
    $('profileId').innerText = currentUser.id;
    if (token) sessionStorage.setItem(SESS_KEY, JSON.stringify({ token: token, user: currentUser }));
    applyBoot(boot, currentUser.role);
    const isStudentDashboard = String(currentUser.role || '').toUpperCase() === 'STUDENT';
    if (isStudentDashboard) {
        if (typeof window.setToastRotationNotices === 'function') {
            window.setToastRotationNotices('quizzes', [{
                key: 'teacher-quiz-general',
                message: 'Quiz Assigned by Teacher: Check My Courses for assigned weekly quizzes.',
                variant: 'info'
            }]);
        }
    } else if (typeof window.stopToastRotation === 'function') window.stopToastRotation(true);
    const announcementsRequest = prefetchDashboardCache();
    if (isStudentDashboard) {
        announcementsRequest.then(() => {
            startStudentDashboardToastSequence(false);
        }).catch(error => {
            const hasBootAnnouncements = normalizeListResponse(studentData.announcements)
                .some(item => item && typeof item === 'object');
            if (!hasBootAnnouncements) showError('Could not load announcements: ' + error.message);
            startStudentDashboardToastSequence(!hasBootAnnouncements);
        });
    } else if (fresh) {
        showLoginPopup();
    }
}

function getFacultyRequestContext() {
    const loginId = String(currentUser.loginId || currentUser.id || '').trim();
    const facultyName = String(currentUser.name || currentUser.fullName || '').trim();
    const role = String(currentUser.role || getUserRole(currentUser)).trim();
    const selectedSem = $('staffSemFilter') && String($('staffSemFilter').value || '').trim();
    const sem = selectedSem || 'all';
    return {
        loginId: loginId,
        facultyId: loginId,
        facultyName: facultyName,
        facultyEmail: String(currentUser.email || '').trim(),
        role: role,
        sem: sem
    };
}

function getFdprRequestContext() {
    const context = getFacultyRequestContext();
    if (isHodAdmin()) context.facultyId = '';
    return context;
}

function getStudentRequestContext(subjectCode) {
    const loginId = String(currentUser.loginId || currentUser.enrollmentNo || currentUser.enrollment || currentUser.id || '').trim();
    const semValue = studentData.details
        ? (studentData.details.Sem || studentData.details.semester || studentData.details.sem)
        : '';
    const sem = String(semValue || '').replace(/\D/g, '').trim() || 'all';
    const payload = {
        loginId: loginId,
        enrollmentNo: loginId,
        role: String(currentUser.role || getUserRole(currentUser)).trim(),
        sem: sem
    };
    if (subjectCode) payload.subjectCode = String(subjectCode).trim().toUpperCase();
    return payload;
}

function prefetchDashboardCache() {
    const role = String(currentUser.role || getUserRole(currentUser)).trim().toUpperCase();
    const requests = [];
    const profilePayload = getStudentRequestContext();
    requests.push(fetchTabResponse('getMyProfile', profilePayload, false));
    requests.push(fetchTabResponse('getTasks', {}, false));
    const announcementsPayload = role === 'STUDENT' ? profilePayload : {};
    const announcementsRequest = fetchTabResponse('getAnnouncements', announcementsPayload, false).then(response => {
        if (role === 'STUDENT') {
            const fetchedAnnouncements = normalizeListResponse(response)
                .filter(item => item && typeof item === 'object');
            const bootAnnouncements = normalizeListResponse(studentData.announcements)
                .filter(item => item && typeof item === 'object');
            studentData.announcements = fetchedAnnouncements.length || !bootAnnouncements.length
                ? fetchedAnnouncements
                : bootAnnouncements;
            const count = studentData.announcements.length;
            if (count) {
                $('annCount').innerText = count;
                $('annCount').classList.remove('hidden');
            } else {
                $('annCount').classList.add('hidden');
            }
            notifyStudentAnnouncements(studentData.announcements);
        }
        return response;
    });
    requests.push(announcementsRequest);

    if (['FACULTY', 'HOD', 'ADMIN'].indexOf(role) >= 0) {
        const facultyPayload = getFacultyRequestContext();
        requests.push(fetchTabResponse('getSubjectMaterials', facultyPayload, false));
        const fdprPayload = getFdprRequestContext();
        requests.push(fetchTabResponse('getFDPR', fdprPayload, false));
    } else {
        requests.push(fetchTabResponse('getSubjectMaterials', getStudentRequestContext(), false));
    }

    Promise.allSettled(requests);
    return announcementsRequest;
}

function applyBoot(b, role) {
    role = getUserRole({ role: role }, b) || getUserRole(currentUser, b);
    store.bootstrap = b;
    currentUser = normalizeUser(currentUser, b);
    mentorSems = normalizeMentorSemesters(b, currentUser);
    currentUser.mentorSems = mentorSems;
    $('profileSem').innerText = '';
    $('profileSem').classList.add('hidden');
    if (role === 'STUDENT') {
        $('studentNav').classList.remove('hidden');
        if (!b.student) throw new Error('Student data missing in server reply.');
        renderStudentInit(b.student, b);
        bootSubjects = mergeCourseSubjectLists(
            normalizeListResponse(b.subjects || b.courses),
            getStudentExamSubjects(b)
        );
        studentData.subjects = bootSubjects;
        studentData.mySubjects = bootSubjects;
        refreshStudentPerformance().catch(error => {
            showError('Could not refresh student performance: ' + error.message);
        });
        if (mentorSems.length) {
            $('profileSem').innerText = 'Mentor of ' + mentorSems.map(s => 'Sem ' + s).join(', ');
            $('profileSem').classList.remove('hidden');
        }
        return;
    }
    if (['ADMIN', 'HOD', 'FACULTY'].indexOf(role) < 0) throw new Error("Assigned role '" + role + "' is not recognized.");
    if (mentorSems.length) {
        $('profileSem').innerText = 'Mentor of ' + mentorSems.map(s => 'Sem ' + s).join(', ');
        $('profileSem').classList.remove('hidden');
    }
    fillSemSelect('assign-sem', 'Select Semester...');
    fillSemSelect('mentor-sem', 'Select Semester...');
    setupStaffNav();
    fillSubjectDropdowns(normalizeListResponse(b.subjects || b.courses));
    bootSubjects = normalizeListResponse(b.subjects || b.courses).filter(s => s && typeof s === 'object');
    if (role === 'ADMIN' || role === 'HOD') {
        $('adminPanelBtn').classList.remove('hidden');
        popDropdowns(normalizeFacultyListResponse({
            users: responseSection(b, ['users', 'user'])
        }));
        store.getMentors = normalizeMentorAssignmentsResponse(b);
        renderMentorTable(store.getMentors);
        if (role === 'HOD') $('facultyPanelBtn').classList.remove('hidden');
        showAdminPanel(false, b);
    } else {
        $('facultyPanelBtn').classList.remove('hidden');
        showFacultyPanel();
    }
    setTimeout(() => {
        fetchTabResponse('getTasks', {}, false).then(updateTaskBadge).catch(() => {});
        fetchTabResponse('getFDPR', getFdprRequestContext(), false).catch(() => {});
    }, 400);
}

async function resetPwd() {
    alert('For account safety, password resets must be handled by the HOD/Admin. If you know your current password, use the Password tab after signing in.');
}

async function logout() {
    if (typeof window.stopToastRotation === 'function') {
        try { window.stopToastRotation(true); }
        catch (error) { console.error('Could not stop portal notifications during logout.', error); }
    }
    const oldToken = token;
    token = null; currentUser = {};
    try { sessionStorage.removeItem(SESS_KEY); }
    catch (error) { console.error('Could not clear the saved portal session.', error); }
    ['getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR'].forEach(clearAppTabCache);
    if (typeof window.showHomeLanding === 'function') window.showHomeLanding();
    else showHomeLanding();
    if (oldToken) {
        notifyLogout(oldToken).catch(error => {
            console.error('The portal could not notify the server about logout.', error);
        });
    }
}

window.addEventListener('pageshow', event => {
    if (event.persisted && !token) renderPortalHomeFallback();
});

(async function restoreSession() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SESS_KEY) || 'null'); } catch (e) { /* ignore */ }
    const savedSession = saved && saved.session && typeof saved.session === 'object' ? saved.session : {};
    const savedToken = saved && (saved.token || savedSession.token);
    if (!savedToken) { showHomeLanding(); return; }
    token = savedToken;
    currentUser = normalizeUser(saved && (saved.user || savedSession.user || saved.student), saved);
    restoring = true;
    try { await enterDashboard(null); }
    catch (e) {
        token = null; currentUser = {};
        try { sessionStorage.removeItem(SESS_KEY); }
        catch (error) { console.error('Could not clear an invalid saved portal session.', error); }
        setPortalElementHidden('dashboardScreen', true);
        setPortalElementHidden('loading', true);
        showHomeLanding();
    } finally { restoring = false; }
})();

/* ============================== PASSWORD ============================ */
function showPwdPanel() {
    hideAllViews();
    $('viewTitle').innerText = 'Change Password';
    ['pwd-old', 'pwd-new', 'pwd-new2'].forEach(i => $(i).value = '');
    $('pwd-msg').innerText = ''; $('pwdPanel').classList.remove('hidden');
}

async function submitPwdChange() {
    const currentPassword = String($('pwd-old').value || '').trim();
    const newPassword = String($('pwd-new').value || '').trim();
    const repeatPassword = String($('pwd-new2').value || '').trim();
    if (!currentPassword || !newPassword || !repeatPassword) return setMsg('pwd-msg', 'Fill all fields.', 'err');
    if (newPassword.length < 8) return setMsg('pwd-msg', 'New password must be at least 8 characters.', 'err');
    if (newPassword !== repeatPassword) return setMsg('pwd-msg', 'New passwords do not match.', 'err');
    const user = normalizeUser(currentUser);
    const enrollment = user.role === 'STUDENT' || user.enrollment !== user.id
        ? String(user.enrollment || '').trim() : '';
    setMsg('pwd-msg', 'Updating...', '');
    await busy('pwd-btn', async () => {
        try {
            const result = await apiCall('changePassword', {
                currentPassword: currentPassword,
                newPassword: newPassword,
                repeatPassword: repeatPassword,
                enrollment: enrollment,
                email: String(user.email || '').trim(),
                role: String(user.role || '').trim()
            });
            setMsg('pwd-msg', result && typeof result.message === 'string'
                ? result.message : 'Password updated successfully.', 'ok');
            ['pwd-old', 'pwd-new', 'pwd-new2'].forEach(i => $(i).value = '');
        } catch (e) { setMsg('pwd-msg', e.message, 'err'); }
    });
}

/* ============================== ADMIN / HOD ========================= */
function facultySelectValue(faculty) {
    return String(faculty && (faculty.email || faculty.loginId || faculty.userId || faculty.id || faculty.name) || '').trim();
}

function sameFacultyRecord(left, right) {
    if (!left || !right) return false;
    const identityFields = ['email', 'loginId', 'userId', 'id'];
    for (let i = 0; i < identityFields.length; i++) {
        const field = identityFields[i];
        const leftValue = String(left[field] || '').trim().toLowerCase();
        const rightValue = String(right[field] || '').trim().toLowerCase();
        if (leftValue && rightValue && leftValue === rightValue) return true;
    }
    return String(left.name || '').trim().toLowerCase() === String(right.name || '').trim().toLowerCase();
}

function popDropdowns(facList) {
    const previousValues = {};
    const previousFaculty = {};
    ['assign-email', 'track-email', 'mentor-email', 'task-email'].forEach(id => {
        previousValues[id] = $(id).value;
        previousFaculty[id] = findFacultyRecord(previousValues[id]);
    });
    facList = normalizeFacultyListResponse(facList, true).filter(f => f && typeof f === 'object');
    store.getFacultyList = facList;
    const previousMentorFaculty = previousFaculty['mentor-email'];
    const previousMentorPhone = $('mentor-phone').value;
    ['assign-email', 'track-email', 'mentor-email', 'task-email'].forEach(id => {
        const sel = $(id);
        const previousValue = previousValues[id];
        sel.innerHTML = '';
        sel.appendChild(new Option('Select Faculty...', ''));
        facList.forEach(f => {
            const email = String(f.email || '').trim();
            const name = String(f.name || '').trim();
            const value = facultySelectValue(f);
            const label = name && email ? name + ' (' + email + ')' : name || email;
            if (value) sel.appendChild(new Option(label, value));
        });
        if (previousValue && Array.prototype.some.call(sel.options, option => option.value === previousValue)) {
            sel.value = previousValue;
        } else if (previousFaculty[id]) {
            const match = facList.find(faculty => sameFacultyRecord(previousFaculty[id], faculty));
            if (match) sel.value = facultySelectValue(match);
        }
    });
    fillMentorPhone();
    const selectedMentor = findFacultyRecord($('mentor-email').value);
    if (previousMentorFaculty && selectedMentor && sameFacultyRecord(previousMentorFaculty, selectedMentor)
        && !selectedMentor.phone) $('mentor-phone').value = previousMentorPhone;
}

function showFacultyListWarning(message) {
    let banner = $('facultyListWarning');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'facultyListWarning';
        banner.className = 'hidden mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        $('adminPanel').prepend(banner);
    }
    banner.textContent = message;
    banner.classList.remove('hidden');
}

function clearFacultyListWarning() {
    const banner = $('facultyListWarning');
    if (!banner) return;
    banner.textContent = '';
    banner.classList.add('hidden');
}

function mergeFacultyLists(lists) {
    return mergeFacultyRecords([].concat.apply([], lists));
}

function responseSection(response, names) {
    const wanted = names.map(name => name.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const queue = [response], visited = [];
    while (queue.length) {
        const value = queue.shift();
        if (!value || typeof value !== 'object' || Array.isArray(value) || visited.indexOf(value) >= 0) continue;
        visited.push(value);
        const keys = Object.keys(value);
        const key = keys.find(candidate => wanted.indexOf(candidate.toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0);
        if (key !== undefined) return value[key];
        ['data', 'result'].forEach(name => {
            const nestedKey = keys.find(candidate => candidate.toLowerCase() === name);
            if (nestedKey !== undefined && value[nestedKey] && typeof value[nestedKey] === 'object') {
                queue.push(value[nestedKey]);
            }
        });
    }
    return undefined;
}

function getAdminFacultyFallback(bootstrapResponse) {
    const bootstrap = bootstrapResponse || store.bootstrap;
    return mergeFacultyLists([
        normalizeFacultyListResponse({ users: store.users || [] }),
        normalizeFacultyListResponse({ users: store.getUsers || [] }),
        normalizeFacultyListResponse({ users: responseSection(bootstrap, ['users', 'user']) }),
        normalizeFacultyListResponse(store.getFacultyList, true)
    ]);
}

function findFacultyRecord(value) {
    const key = String(value || '').trim().toLowerCase();
    return (store.getFacultyList || []).find(faculty =>
        [faculty.email, faculty.loginId, faculty.userId, faculty.id, faculty.name]
            .some(identity => String(identity || '').trim().toLowerCase() === key)) || null;
}

function fillMentorPhone() {
    const faculty = findFacultyRecord($('mentor-email').value);
    $('mentor-phone').value = faculty ? String(faculty.phone || '') : '';
}

$('mentor-email').addEventListener('change', fillMentorPhone);

function showAdminToast(title, message, variant) {
    if (typeof window.showToast !== 'function') return;
    window.showToast({
        title: title,
        badge: variant === 'success' ? 'SUCCESS' : 'ERROR',
        message: message,
        variant: variant
    }, undefined, variant);
}

function assertMutationSucceeded(response) {
    if (!response || typeof response !== 'object'
        || (response.success !== false && response.ok !== false && response.status !== 'error')) return response;
    const error = new Error(response.message || 'The server could not complete the request.');
    error.code = response.code;
    error.actionUnsupported = /UNKNOWN_ACTION|UNSUPPORTED_ACTION/i.test(String(response.code || ''))
        || /unknown action|unsupported action|action not found/i.test(error.message);
    throw error;
}

async function loadAdminToolsData(force, bootstrapResponse) {
    const errors = [];
    let mentorHod = {};
    try {
        mentorHod = await load('getMentorsAndHod', force, {});
    } catch (error) {
        if (!error.actionUnsupported) errors.push('Could not load mentor and HOD records: ' + error.message);
    }
    let faculty = getAdminFacultyFallback(bootstrapResponse);
    try {
        const fetchedFaculty = normalizeFacultyListResponse(await load('getFacultyList', force, {}), true);
        faculty = mergeFacultyLists([fetchedFaculty, faculty]);
        if (fetchedFaculty.length) clearFacultyListWarning();
    } catch (error) {
        if (error.actionUnsupported && error.action === 'getFacultyList') {
            showFacultyListWarning('The Apps Script backend returned "' + error.message
                + '". Deploy a new Web App version that includes getFacultyList. Any available fallback faculty entries are being used.');
        } else {
            errors.push('Could not load faculty list: ' + error.message);
        }
    }
    let mentors = normalizeMentorAssignmentsResponse(mentorHod);
    if (!mentors.length) {
        mentors = normalizeMentorAssignmentsResponse(bootstrapResponse);
    }
    if (!mentors.length) {
        try {
            mentors = normalizeMentorAssignmentsResponse(await load('getMentors', force, {}));
        } catch (error) {
            errors.push('mentor assignments: ' + error.message);
        }
    }
    store.getMentors = mentors;
    store.getMentorsAndHod = mentorHod;
    popDropdowns(faculty);
    renderMentorTable(mentors);
    if (errors.length) showError(errors.join(' '));
}

async function showAdminPanel(force, bootstrapResponse) {
    hideAllViews();
    $('viewTitle').innerText = 'HOD & Admin Tools';
    $('adminPanel').classList.remove('hidden');
    $('loading').classList.remove('hidden');
    try {
        await loadAdminToolsData(force === true, bootstrapResponse);
    } finally {
        $('loading').classList.add('hidden');
    }
}

async function submitAssignment() {
    const selectedFaculty = $('assign-email').value;
    const faculty = findFacultyRecord(selectedFaculty);
    const sem = $('assign-sem').value;
    const code = $('assign-code').value.trim().toUpperCase();
    const name = $('assign-name').value.trim();
    if (!faculty || !sem || !code || !name) {
        const message = 'Fill all fields (faculty, semester, code, name).';
        setMsg('assign-msg', message, 'err');
        showAdminToast('Subject assignment failed', message, 'error');
        return;
    }
    setMsg('assign-msg', 'Assigning...', '');
    await busy('assign-btn', async () => {
        try {
            const facultyEmail = String(faculty.email || '');
            const facultyName = String(faculty.name || selectedFaculty);
            const payload = {
                facultyEmail: facultyEmail,
                facultyName: facultyName,
                sem: sem,
                code: code,
                name: name
            };
            const result = assertMutationSucceeded(await apiCall('assignSubject', payload));

            $('assign-code').value = '';
            $('assign-name').value = '';
            stale('getSubjectMaterials', 'getAssignedSubjects', 'getAllSubjects',
                'getFacultySubjects', 'getFDPR', 'getFacultyList');
            const refreshResults = await Promise.allSettled([
                refreshSubjects(),
                loadAdminToolsData(true)
            ]);
            const refreshError = refreshResults.find(item => item.status === 'rejected');
            if (refreshError) {
                const reason = refreshError.reason;
                showError('Subject was assigned, but lists could not be fully refreshed: '
                    + String(reason && reason.message || reason));
            }

            const successMessage = 'Subject assigned to Semester ' + sem + '.';
            setMsg('assign-msg', successMessage, 'ok');
            showAdminToast('Subject assigned', successMessage, 'success');
            return result;
        } catch (e) {
            setMsg('assign-msg', 'Error: ' + e.message, 'err');
            showAdminToast('Subject assignment failed', e.message, 'error');
        }
    });
}

function renderMentorTable(list) {
    const body = $('mentorBody'), bySem = {};
    normalizeMentorAssignmentsResponse(list).filter(m => m && typeof m === 'object').forEach(m => {
        const sem = String(m.sem || m.semester || m.Sem || m.Semester || '').replace(/\D/g, '');
        if (/^[1-8]$/.test(sem)) bySem[sem] = m;
    });
    body.innerHTML = SEMS.map(s => {
        const m = bySem[s];
        return m ? '<tr>' + cell('Semester ' + s, 'font-bold text-amber-700') + cell(m.name || m.mentorName || m.Name || m.MentorName || '-', 'font-semibold') + cell(m.email || m.facultyEmail || '-') + cell(m.phone || '-') + '</tr>'
                 : '<tr>' + cell('Semester ' + s, 'font-bold text-gray-400') + '<td class="p-2 border-b text-gray-400 italic text-xs" colspan="3">No mentor assigned</td></tr>';
    }).join('');
}

async function submitMentor() {
    const sem = String($('mentor-sem').value || '').replace(/\D/g, '');
    const selectedFaculty = $('mentor-email').value;
    const faculty = findFacultyRecord(selectedFaculty);
    const email = faculty ? String(faculty.email || '').trim() : '';
    const phone = $('mentor-phone').value.trim();
    if (!sem || !faculty) return alert('Select a semester and a faculty member.');
    setMsg('mentor-msg', 'Saving...', '');
    await busy('mentor-btn', async () => {
        try {
            const mentorName = String(faculty.name || selectedFaculty).trim();
            const savedMentor = {
                sem: sem,
                mentorName: mentorName,
                email: email,
                phone: phone,
                role: 'Class Mentor'
            };
            const includeSavedMentor = rows => normalizeMentorAssignmentsResponse(rows)
                .filter(row => row.sem !== sem)
                .concat([savedMentor]);
            assertMutationSucceeded(await apiCall('saveMentor', {
                sem: sem,
                mentorName: mentorName,
                email: email,
                phone: phone,
                role: 'Class Mentor'
            }));
            setMsg('mentor-msg', 'Mentor saved for Semester ' + sem + '.', 'ok');
            $('mentor-phone').value = '';
            stale('getAnnouncements', 'getMentors', 'getMentorsAndHod');
            store.getMentors = includeSavedMentor(store.getMentors || []);
            renderMentorTable(store.getMentors);
            try {
                let refreshedMentors;
                try {
                    refreshedMentors = await load('getMentorsAndHod', true, {});
                } catch (refreshError) {
                    if (!refreshError.actionUnsupported) throw refreshError;
                }
                let mentorRows = normalizeMentorAssignmentsResponse(refreshedMentors);
                if (!mentorRows.length) {
                    mentorRows = normalizeMentorAssignmentsResponse(await load('getMentors', true, {}));
                }
                store.getMentors = includeSavedMentor(mentorRows);
                renderMentorTable(store.getMentors);
            } catch (refreshError) {
                setMsg('mentor-msg', 'Mentor saved, but assignments could not be refreshed: ' + refreshError.message, 'err');
            }
            if (email.toLowerCase() === String(currentUser.email).toLowerCase() && mentorSems.indexOf(sem) < 0) mentorSems.push(sem);
        } catch (e) { setMsg('mentor-msg', 'Error: ' + e.message, 'err'); }
    });
}

async function trackFacultyData() {
    const email = $('track-email').value;
    if (!email) return alert('Select a faculty member.');
    $('track-results').classList.add('hidden');
    await busy('track-btn', async () => {
        try {
            const data = await apiCall('getFacultyData', { email: email });
            const mBody = $('track-materials'), pBody = $('track-dpr');
            const materials = normalizeListResponse(data && data.materials).map(row => Array.isArray(row) ? row : [
                portalValue(row, ['date', 'timestamp']), '',
                portalValue(row, ['subjectCode', 'subject', 'code']),
                portalValue(row, ['category', 'type']),
                portalValue(row, ['title', 'topic', 'name']),
                portalValue(row, ['link', 'url'])
            ]).filter(row => row && row.length);
            const progress = normalizeListResponse(data && data.progress).map(row => Array.isArray(row) ? row : [
                portalValue(row, ['date', 'timestamp']), '',
                portalValue(row, ['subjectCode', 'subject', 'code']),
                portalValue(row, ['lecture', 'time', 'room']),
                portalValue(row, ['topics', 'topic', 'description'])
            ]).filter(row => row && row.length);
            mBody.innerHTML = ''; pBody.innerHTML = '';
            materials.forEach(r => {
                mBody.insertAdjacentHTML('beforeend', '<tr>' + cell(r[0]) + cell(r[2], 'font-bold text-blue-600') + cell(r[3], 'text-xs') +
                    '<td class="p-2 border-b"><a href="' + esc(safeUrl(r[5])) + '" target="_blank" rel="noopener noreferrer" class="text-blue-500 underline">' + esc(r[4]) + '</a></td></tr>');
            });
            progress.forEach(r => { pBody.insertAdjacentHTML('beforeend', '<tr>' + cell(r[0]) + cell(r[2], 'font-bold text-green-600') + cell(r[3], 'text-xs') + cell(r[4]) + '</tr>'); });
            if (!materials.length) mBody.innerHTML = '<tr><td class="p-3 text-gray-400 italic" colspan="4">No uploads yet.</td></tr>';
            if (!progress.length) pBody.innerHTML = '<tr><td class="p-3 text-gray-400 italic" colspan="4">No progress reports yet.</td></tr>';
            $('track-results').classList.remove('hidden');
        } catch (e) { alert('Error pulling tracking data: ' + e.message); }
    });
}

/* ============================== FACULTY ============================= */
function showFacultyPanel() {
    hideAllViews();
    $('viewTitle').innerText = 'Faculty Uploads';
    $('facultyPanel').classList.remove('hidden');
    if (Date.now() - subjectsLoadedAt > 60000) refreshSubjects().catch(() => {});
}

async function submitMaterial() {
    const sub = $('fac-subject').value, cat = $('fac-category').value, top = $('fac-topic').value.trim(), lnk = $('fac-url').value.trim();
    if (!sub) return alert('Select a subject.');
    if (!top || !lnk) return alert('Fill topic and link.');
    if (!/^https:\/\//i.test(lnk)) return alert('Link must start with https://');
    setMsg('mat-msg', 'Uploading...', '');
    await busy('mat-btn', async () => {
        try {
            await apiCall('submitMaterial', { sub: sub, cat: cat, topic: top, link: lnk });
            setMsg('mat-msg', 'Uploaded!', 'ok');
            $('fac-topic').value = ''; $('fac-url').value = '';
            stale('getSubjectMaterials');
        } catch (e) { setMsg('mat-msg', 'Error: ' + e.message, 'err'); }
    });
}

async function submitDPR() {
    const sub = $('dpr-subject').value, tim = $('dpr-time').value.trim(), top = $('dpr-topics').value.trim();
    if (!sub) return alert('Select a subject.');
    if (!tim || !top) return alert('Fill all details.');
    setMsg('dpr-msg', 'Submitting...', '');
    await busy('dpr-btn', async () => {
        try {
            await apiCall('submitDPR', { sub: sub, time: tim, topics: top });
            setMsg('dpr-msg', 'Progress saved!', 'ok');
            $('dpr-time').value = ''; $('dpr-topics').value = '';
            stale('getFDPR');
        } catch (e) { setMsg('dpr-msg', 'Error: ' + e.message, 'err'); }
    });
}

function renderAnnouncements(container, items, emptyText) {
    items = normalizeListResponse(items).filter(a => a && typeof a === 'object');
    if (!items.length) { container.innerHTML = '<p class="text-gray-500">' + esc(emptyText) + '</p>'; return; }
    container.innerHTML = items.map(a => {
        const isAll = a.sem === 'ALL';
        const badge = '<span class="student-announcement-badge text-[10px] font-bold px-2 py-0.5 rounded-full ' + (isAll ? 'student-announcement-badge--all bg-red-100 text-red-700' : 'student-announcement-badge--semester bg-blue-100 text-blue-700') + '">' + esc(semLabel(a.sem) || '—') + '</span>';
        const link = a.link ? '<a href="' + esc(safeUrl(a.link)) + '" target="_blank" rel="noopener noreferrer" class="student-announcement-link inline-block mt-2 text-xs text-blue-600 underline"><i class="fas fa-external-link-alt mr-1"></i>Open link</a>' : '';
        return '<article class="student-announcement-card bg-white border rounded-lg p-4 shadow-sm border-l-4 ' + (isAll ? 'border-red-400' : 'border-blue-400') + '">' +
            '<div class="flex flex-wrap items-center gap-2 mb-1">' + badge + '<h3 class="student-announcement-title font-bold text-gray-800">' + esc(a.title) + '</h3></div>' +
            '<p class="student-announcement-message text-sm text-gray-700 whitespace-pre-line">' + esc(a.message) + '</p>' + link +
            '<p class="student-announcement-meta text-[11px] text-gray-400 mt-2"><i class="fas fa-user mr-1"></i>' + esc(a.by) + ' &middot; ' + esc(a.date) + '</p></article>';
    }).join('');
}

function notifyStudentAnnouncements(items) {
    const announcements = normalizeListResponse(items).filter(item => item && typeof item === 'object');
    const identityFor = announcement => [
        announcement.id || announcement.announcementId || announcement.announcementID || '',
        announcement.sem || '',
        announcement.title || '',
        announcement.date || '',
        announcement.message || '',
        announcement.by || ''
    ].map(value => String(value).trim()).join('|');
    if (typeof window.setToastRotationNotices === 'function') {
        window.setToastRotationNotices('announcements', announcements.slice(0, 3).map(announcement => {
            const rawSemester = String(announcement.sem || '').trim();
            const semester = rawSemester.toUpperCase() === 'ALL'
                ? 'ALL SEMESTERS'
                : rawSemester
                    ? 'SEM ' + rawSemester.replace(/^SEM(?:ESTER)?\s*/i, '')
                    : 'ANNOUNCEMENT';
            return {
                key: identityFor(announcement),
                message: 'Announcements: [' + semester + '] ' + String(announcement.title || 'New announcement').trim(),
                variant: 'info'
            };
        }));
    }
}

function startStudentDashboardToastSequence(announcementsUnavailable) {
    const announcements = normalizeListResponse(studentData.announcements)
        .filter(item => item && typeof item === 'object');
    const announcementCards = announcements.map(announcement => {
        const rawSemester = String(announcement.sem || '').trim();
        const semester = rawSemester.toUpperCase() === 'ALL'
            ? 'ALL SEMESTERS'
            : rawSemester
                ? 'SEM ' + rawSemester.replace(/^SEM(?:ESTER)?\s*/i, '')
                : 'ANNOUNCEMENT';
        const title = String(announcement.title || 'Announcement').trim();
        const summary = String(announcement.summary || announcement.message || announcement.description || '').trim();
        const metadata = [
            announcement.by ? 'Posted by ' + String(announcement.by).trim() : '',
            announcement.date ? String(announcement.date).trim() : ''
        ].filter(Boolean).join(' · ');
        return {
            badge: semester,
            title: title,
            message: summary,
            metadata: metadata
        };
    });

    if (typeof window.showToastSequence === 'function') {
        window.showToastSequence([
            {
                key: 'student-announcements',
                title: announcements.length ? 'Announcements (' + announcements.length + ')' : 'Announcements',
                badge: 'ANNOUNCEMENTS',
                message: announcements.length
                    ? ''
                    : announcementsUnavailable
                        ? 'The announcement feed could not be loaded. Use View Announcements to try again.'
                        : 'There are no active announcements right now.',
                announcements: announcementCards,
                variant: 'info',
                action: 'announcement',
                iconEmoji: '📢'
            },
            {
                key: 'teacher-quiz-course',
                title: 'Teacher Quiz / Course',
                badge: 'COURSE',
                message: 'Quiz Assigned by Teacher: Check My Courses for assigned weekly course quizzes.',
                variant: 'info',
                action: 'quiz',
                iconEmoji: '🎓'
            }
        ]);
    }
}

async function showStaffAnnouncements(force) {
    hideAllViews();
    $('btnStaffAnn').classList.add('active');
    $('viewTitle').innerText = 'Announcements';
    $('staffAnnPanel').classList.remove('hidden');
    const cached = !force && readAppTabCache('getAnnouncements', {});
    if (force === true || cached === undefined) $('loading').classList.remove('hidden');
    try {
        const response = await fetchTabResponse('getAnnouncements', {}, force === true);
        const d = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
        const announcements = normalizeListResponse(response).filter(a => a && typeof a === 'object');
        const postRules = d.canPost && typeof d.canPost === 'object' ? d.canPost : {};
        const canPost = {
            all: isHodAdmin() && postRules.all === true,
            sems: isHodAdmin() || mentorSems.length
                ? normalizeListResponse(postRules.sems).filter(s => s !== null && s !== undefined && String(s).trim())
                : []
        };
        const sel = $('ann-sem'), prev = sel.value;
        sel.innerHTML = '';
        if (canPost.all || canPost.sems.length) {
            if (canPost.all) sel.appendChild(new Option('All Students (All Semesters)', 'ALL'));
            canPost.sems.forEach(s => sel.appendChild(new Option('Semester ' + s + ' students', s)));
            if (prev && Array.prototype.some.call(sel.options, o => o.value === prev)) sel.value = prev;
            $('annPostHint').innerText = canPost.all ? 'As HOD you can post to all semesters or to one semester.'
                : 'You are the mentor of ' + canPost.sems.map(s => 'Semester ' + s).join(', ') + '. Students of that semester will see your post.';
            $('annPostBox').classList.remove('hidden');
        } else $('annPostBox').classList.add('hidden');
        $('annStaffInfo').innerText = announcements.length + ' announcement(s)' + (canPost.all || canPost.sems.length ? '' : ' · only the HOD and semester mentors can post');
        renderAnnouncements($('annListStaff'), announcements, 'No announcements yet.');
    } catch (e) { showError('Could not load announcements: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

async function submitAnnouncement() {
    const sem = $('ann-sem').value, title = $('ann-title').value.trim(), msg = $('ann-msg').value.trim(), link = $('ann-link').value.trim();
    if (!sem) return alert('Select who the announcement is for.');
    if (!title || !msg) return alert('Enter a title and a message.');
    if (link && !/^https:\/\//i.test(link)) return alert('Link must start with https://');
    setMsg('ann-msg-out', 'Posting...', '');
    await busy('ann-btn', async () => {
        try {
            await apiCall('postAnnouncement', { sem: sem, title: title, message: msg, link: link });
            setMsg('ann-msg-out', 'Announcement posted!', 'ok');
            $('ann-title').value = ''; $('ann-msg').value = ''; $('ann-link').value = '';
            stale('getAnnouncements');
            showStaffAnnouncements(true);
        } catch (e) { setMsg('ann-msg-out', 'Error: ' + e.message, 'err'); }
    });
}

/* ------------------------ Tasks ------------------------ */
async function submitTaskAssign() {
    const email = $('task-email').value, title = $('task-title').value.trim(), due = $('task-due').value, desc = $('task-desc').value.trim();
    if (!email || !title) return alert('Select a faculty member and enter a task title.');
    setMsg('task-msg', 'Assigning...', '');
    await busy('task-btn', async () => {
        try {
            await apiCall('assignTask', { email: email, title: title, desc: desc, due: due });
            setMsg('task-msg', 'Task assigned!', 'ok');
            $('task-title').value = ''; $('task-desc').value = ''; $('task-due').value = '';
            stale('getTasks');
            showTasks(true);
        } catch (e) { setMsg('task-msg', 'Error: ' + e.message, 'err'); }
    });
}

/* ------------------------ Staff: subjects + FDPR ------------------------ */
function setupStaffNav() {
    $('staffNav').classList.remove('hidden');
    fillSemSelect('staffSemFilter', 'All Semesters');
    if (isHodAdmin()) {
        $('staffSubLabel').innerText = 'All Subjects'; $('fdprLabel').innerText = 'All Faculty FDPR'; $('tasksLabel').innerText = 'Faculty Tasks';
    } else {
        $('staffSubLabel').innerText = 'My Subjects'; $('fdprLabel').innerText = 'My FDPR'; $('tasksLabel').innerText = 'My Tasks';
        $('fdpr-fac').classList.add('hidden'); $('fdpr-search').classList.add('md:col-span-2');
    }
}

$('fdpr-fac').addEventListener('change', renderFdpr);
$('fdpr-sub').addEventListener('change', renderFdpr);
$('fdpr-search').addEventListener('input', renderFdpr);

async function showFdpr(force) {
    hideAllViews();
    $('btnFdpr').classList.add('active');
    $('viewTitle').innerText = isHodAdmin() ? 'All Faculty Daily Progress (FDPR)' : 'My Daily Progress (FDPR)';
    $('fdprPanel').classList.remove('hidden');
    const fdprPayload = getFdprRequestContext();
    const cached = !force && readAppTabCache('getFDPR', fdprPayload);
    if (force === true || cached === undefined) $('loading').classList.remove('hidden');
    try {
        const response = await fetchTabResponse('getFDPR', fdprPayload, force === true);
        const rows = response && typeof response === 'object' && !Array.isArray(response)
            ? (response.dpr || response.fdpr || response.data || [])
            : response;
        fdprData = normalizeListResponse(rows).filter(r => r && typeof r === 'object').map(r => {
            const keys = Object.keys(r);
            const read = names => {
                for (let i = 0; i < names.length; i++) {
                    const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
                    const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
                    const value = key === undefined ? '' : r[key];
                    if (value !== '' && value !== null && value !== undefined) return String(value).trim();
                }
                return '';
            };
            const facultyName = read(['faculty', 'facultyName', 'teacherName', 'instructor', 'name']);
            const facultyEmail = read(['email', 'facultyEmail', 'teacherEmail']);
            const facultyId = read(['facultyId', 'loginId', 'teacherId', 'employeeId']);
            return Object.assign({}, r, {
                date: read(['date', 'createdAt', 'timestamp', 'reportDate']),
                faculty: facultyName || facultyEmail || facultyId,
                email: facultyEmail || facultyId || facultyName,
                sub: read(['sub', 'subjectCode', 'subject', 'code', 'courseCode']),
                subName: read(['subName', 'subjectName', 'courseName']),
                time: read(['time', 'lecture', 'period', 'room', 'lectureTime']),
                topics: read(['topics', 'topic', 'description', 'topicsCovered', 'content'])
            });
        });
        const facSel = $('fdpr-fac'), subSel = $('fdpr-sub'), prevFac = facSel.value, prevSub = subSel.value;
        facSel.innerHTML = ''; subSel.innerHTML = '';
        facSel.appendChild(new Option('All Faculty', '')); subSel.appendChild(new Option('All Subjects', ''));
        const facSeen = {}, subSeen = {};
        fdprData.forEach(r => {
            const email = String(r.email || '').trim(), subject = String(r.sub || '').trim();
            if (email && !facSeen[email]) { facSeen[email] = 1; facSel.appendChild(new Option(r.faculty || email, email)); }
            if (subject && !subSeen[subject]) { subSeen[subject] = 1; subSel.appendChild(new Option(subject + (r.subName ? ' - ' + r.subName : ''), subject)); }
        });
        if (facSeen[prevFac]) facSel.value = prevFac;
        if (subSeen[prevSub]) subSel.value = prevSub;
        renderFdpr();
    } catch (e) { showError('Could not load FDPR: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

function renderFdpr() {
    fdprData = normalizeListResponse(fdprData).filter(r => r && typeof r === 'object');
    const fac = $('fdpr-fac').value, sub = $('fdpr-sub').value, q = $('fdpr-search').value.trim().toLowerCase();
    const rows = fdprData.filter(r => (!fac || r.email === fac) && (!sub || r.sub === sub) &&
        (!q || [r.topics, r.time, r.faculty].map(value => String(value || '')).join(' ').toLowerCase().indexOf(q) >= 0));
    const body = $('fdprBody');
    body.innerHTML = rows.map(r => '<tr>' + cell(r.date || '', 'whitespace-nowrap') + cell(r.faculty || r.email || '', 'font-semibold text-gray-700') +
        cell((r.sub || '') + (r.subName ? ' - ' + r.subName : ''), 'font-bold text-green-600') + cell(r.time || '', 'text-xs') + cell(r.topics || '') + '</tr>').join('');
    if (!rows.length) body.innerHTML = '<tr><td class="p-3 text-gray-400 italic" colspan="5">No progress reports found.</td></tr>';
    $('fdprCount').innerText = rows.length + ' report(s) shown' + (fdprData.length >= 1000 ? ' (latest 1000)' : '');
}

/* ============================== STUDENT ============================= */
function studentMetricValue(sources, names) {
    for (let s = 0; s < sources.length; s++) {
        const source = sources[s];
        if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
        const keys = Object.keys(source);
        for (let i = 0; i < names.length; i++) {
            const normalizedName = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
            const matches = keys.filter(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName);
            for (let j = 0; j < matches.length; j++) {
                const value = source[matches[j]];
                if (value !== null && value !== undefined && typeof value !== 'object') {
                    const text = String(value).trim();
                    if (text && !/^(undefined|null)$/i.test(text)) return value;
                }
            }
        }
    }
    return '';
}

function renderStudentSummary(d, response, attendanceRows) {
    attendanceRows = Array.isArray(attendanceRows) ? attendanceRows : [];
    const responseStudent = response && response.student && typeof response.student === 'object'
        ? response.student
        : response && response.data && response.data.student && typeof response.data.student === 'object'
            ? response.data.student
            : {};
    const summaryAttendance = attendanceRows.find(row =>
        !subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']));
    const performanceSources = [
        d.performance,
        responseStudent.performance,
        responseStudent.marks,
        response && response.performance,
        response && response.marks,
        response && response.data && response.data.performance,
        response && response.data && response.data.marks
    ].reduce((rows, value) => rows.concat(Array.isArray(value) ? value : []), []);
    const recordSources = [
        d.details,
        responseStudent.details,
        response && response.details,
        response && response.data && response.data.details,
        d,
        responseStudent,
        response && response.data && response.data.student,
        response && response.data,
        response
    ];
    const overallAttendance = studentMetricValue(
        recordSources.concat(summaryAttendance ? [summaryAttendance] : []),
        ['attendance', 'attendancePercent', 'attendancePercentage', 'Att']
    );
    const sources = [
        d.details,
        responseStudent.details,
        response && response.details,
        response && response.data && response.data.details,
        d,
        responseStudent,
        response && response.data && response.data.attendance,
        response && response.attendance,
        response
    ].concat(summaryAttendance ? [summaryAttendance] : [], attendanceRows, performanceSources);
    const semester = studentMetricValue(sources, ['Semester', 'sem', 'Sem']);
    const daysPresent = studentMetricValue(sources, ['daysPresent', 'presentDays', 'days']);
    const sgpa = studentMetricValue(sources, ['currentSGPA', 'currentSemesterSGPA', 'SGPA']);
    const cgpa = studentMetricValue(sources, ['CGPA']);
    $('sSem').innerText = semester === '' ? '-' : semester;
    $('sAtt').innerText = overallAttendance === '' ? '-' : String(overallAttendance) + (/^\s*\d+(?:\.\d+)?\s*$/.test(String(overallAttendance)) ? '%' : '');
    $('sDays').innerText = daysPresent === '' ? '-' : daysPresent;
    $('sSgpa').innerText = sgpa === '' ? '-' : sgpa;
    $('sCgpa').innerText = cgpa === '' ? '-' : cgpa;
    if (semester !== '') {
        $('profileSem').innerText = 'Semester ' + semester;
        $('profileSem').classList.remove('hidden');
    }
}

let activePerformanceSubject = 'all';
let renderActivePerformancePanel = function () {};

function showStudentPerformance() {
    hideAllViews();
    $('btnPerf').classList.add('active');
    $('viewTitle').innerText = 'My Academic Performance';
    $('studentPerformancePanel').classList.remove('hidden');

    const normalizeCode = value => String(value == null ? '' : value).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const codeOf = row => subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']);
    const field = (row, names) => subjectField(row, names);
    const formatCode = value => {
        const code = String(value || '');
        const match = code.match(/^([A-Z]+)[-_ ]?(\d+)$/i);
        return match ? match[1].toUpperCase() + '-' + match[2] : code;
    };
    const studentEnrollment = normalizeCode(currentUser.enrollment || currentUser.id ||
        studentData.details && (studentData.details.enrollment || studentData.details.Enrollment) || '');
    const rowsBySubject = Object.create(null);
    normalizeListResponse(studentData.performance).filter(row => row && typeof row === 'object').forEach(row => {
        const rowEnrollment = normalizeCode(field(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']));
        if (studentEnrollment && rowEnrollment && rowEnrollment !== studentEnrollment) return;
        const code = normalizeCode(codeOf(row));
        if (!code) return;
        rowsBySubject[code] = Object.assign({}, rowsBySubject[code] || {}, row);
    });

    const subjects = Object.keys(rowsBySubject).map(key => {
        const row = rowsBySubject[key];
        const rawCode = codeOf(row) || key;
        return {
            key: key,
            row: row,
            code: formatCode(rawCode),
            name: field(row, ['subjectName', 'subName', 'name']) || formatCode(rawCode)
        };
    });
    const numericMark = value => {
        if (value === '' || value === null || value === undefined) return null;
        const number = Number(String(value).replace(/,/g, '').trim().replace(/%$/, ''));
        return Number.isFinite(number) ? number : null;
    };
    const indexedValue = (row, type, index) => {
        const collectionName = type === 'quiz' ? 'quizzes' : type + 's';
        const collectionKey = Object.keys(row).find(key => key.toLowerCase().replace(/[^a-z0-9]/g, '') === collectionName);
        const collection = collectionKey === undefined ? null : row[collectionKey];
        if (Array.isArray(collection) && collection[index - 1] !== '' && collection[index - 1] !== null && collection[index - 1] !== undefined) {
            return collection[index - 1];
        }
        const aliases = type === 'assignment'
            ? ['A' + index, 'assignment' + index, 'assign' + index, 'assignmentMarks' + index, 'assignmentScore' + index]
            : type === 'quiz'
                ? ['Q' + index, 'quiz' + index, 'quizMarks' + index, 'quizScore' + index]
                : ['L' + index, 'lab' + index, 'labExp' + index, 'labExperiment' + index, 'experiment' + index, 'labMarks' + index];
        return field(row, aliases);
    };
    const markSummary = row => {
        let earned = 0, possible = 0;
        const add = (value, max) => {
            const mark = numericMark(value);
            if (mark === null) return;
            earned += mark;
            possible += max;
        };
        add(field(row, ['mst1', 'mst_1', 'mst 1']), 20);
        add(field(row, ['mst2', 'mst_2', 'mst 2']), 30);
        for (let i = 1; i <= 5; i++) {
            add(indexedValue(row, 'assignment', i), 5);
            add(indexedValue(row, 'quiz', i), 20);
        }
        for (let i = 1; i <= 10; i++) add(indexedValue(row, 'lab', i), 10);
        return possible ? { earned: earned, possible: possible, percent: earned / possible * 100 } : null;
    };
    const attendanceValue = row => {
        const value = field(row, ['att', 'attendance', 'attendancePercent', 'attendancePercentage']);
        return value === '' ? '-' : value + (/^\s*\d+(?:\.\d+)?\s*$/.test(String(value)) ? '%' : '');
    };
    const displayMark = value => value === '' || value === null || value === undefined ? '-' : value;
    const markupBoxes = (row, type, count) => {
        const labels = type === 'lab'
            ? Array.from({ length: count }, (_, index) => 'Lab ' + (index + 1))
            : Array.from({ length: count }, (_, index) => (type === 'assignment' ? 'A' : 'Q') + (index + 1));
        return '<div class="performance-mark-list performance-mark-list-' + type + ' min-w-0 max-w-full">' + labels.map((label, index) =>
            '<div class="performance-mark"><span>' + label + '</span><b>' + esc(displayMark(indexedValue(row, type, index + 1))) + '</b></div>'
        ).join('') + '</div>';
    };
    const attendanceNumbers = subjects.map(subject => {
        const value = field(subject.row, ['att', 'attendance', 'attendancePercent', 'attendancePercentage']);
        const match = String(value == null ? '' : value).trim().match(/^(\d+(?:\.\d+)?)\s*%?$/);
        if (!match) return null;
        const percentage = Number(match[1]);
        return percentage >= 0 && percentage <= 100 ? percentage : null;
    }).filter(value => value !== null);
    if (attendanceNumbers.length) {
        const averageAttendance = attendanceNumbers.reduce((sum, value) => sum + value, 0) / attendanceNumbers.length;
        $('sAtt').innerText = Number(averageAttendance.toFixed(1)).toString() + '%';
    } else {
        $('sAtt').innerText = '-';
    }

    const tabs = $('studentPerformanceTabs');
    const tabRows = [{ key: 'all', code: 'All Subjects', name: 'Semester overview' }].concat(subjects.map(subject => ({
        key: subject.key,
        code: subject.code,
        name: subject.name
    })));
    if (!tabRows.some(tab => tab.key === activePerformanceSubject)) activePerformanceSubject = 'all';
    tabs.innerHTML = tabRows.map((tab, index) =>
        '<button type="button" class="performance-tab" role="tab" id="performance-tab-' + index +
        '" aria-controls="studentMarksGrid" aria-selected="' + String(tab.key === activePerformanceSubject) +
        '" data-performance-subject="' + esc(tab.key) + '">' +
        '<span class="performance-tab-code">' + esc(tab.code) + '</span>' +
        '<span class="performance-tab-name">' + esc(tab.name) + '</span></button>'
    ).join('');
    tabs.scrollLeft = 0;

    const renderOverview = () => {
        if (!subjects.length) {
            $('studentMarksGrid').innerHTML = '<div class="performance-empty">No subject records found yet.</div>';
            return;
        }
        const tableRows = subjects.map(subject => {
            const row = subject.row;
            const summary = markSummary(row);
            const internal = field(row, ['internal', 'internalMarks', 'internalAssessment', 'internalAssessmentMarks', 'internalScore', 'internalTotal', 'internalObtained', 'internalEvaluation', 'sessional', 'sessionalMarks', 'IA', 'IA marks']);
            return '<tr><th scope="row"><b>' + esc(subject.code) + '</b><span>' + esc(subject.name) + '</span></th>' +
                '<td>' + esc(attendanceValue(row)) + '</td>' +
                '<td>' + esc(displayMark(field(row, ['mst1', 'mst_1', 'mst 1']))) + '</td>' +
                '<td>' + esc(displayMark(field(row, ['mst2', 'mst_2', 'mst 2']))) + '</td>' +
                '<td>' + esc(summary ? summary.earned.toFixed(1) + ' / ' + summary.possible.toFixed(1) : '-') + '</td>' +
                '<td>' + esc(displayMark(internal)) + '</td></tr>';
        }).join('');
        $('studentMarksGrid').innerHTML = '<div class="performance-table-wrap" role="region" aria-label="Subject marks table; scroll horizontally to view all columns" tabindex="0"><table class="performance-table">' +
            '<thead><tr><th scope="col">Subject</th><th scope="col">Attendance</th><th scope="col">MST-1</th><th scope="col">MST-2</th><th scope="col">Known marks</th><th scope="col">Internal</th></tr></thead>' +
            '<tbody>' + tableRows + '</tbody></table></div>';
    };
    const renderDetail = subject => {
        const row = subject.row;
        const attendance = attendanceValue(row);
        const internal = field(row, ['internal', 'internalMarks', 'internalAssessment', 'internalAssessmentMarks', 'internalScore', 'internalTotal', 'internalObtained', 'internalEvaluation', 'sessional', 'sessionalMarks', 'IA', 'IA marks']);
        const semester = field(row, ['semester', 'sem']);
        const mst1 = field(row, ['mst1', 'mst_1', 'mst 1']);
        const mst2 = field(row, ['mst2', 'mst_2', 'mst 2']);
        $('studentMarksGrid').innerHTML =
            '<article class="performance-subject-card">' +
                '<header class="performance-subject-heading"><div><p class="performance-eyebrow">Subject breakdown</p>' +
                    '<h2>' + esc(subject.name) + ' <span>' + esc(subject.code) + '</span></h2>' +
                    (semester ? '<p class="performance-subject-semester">Semester ' + esc(semester) + '</p>' : '') +
                '</div><div class="performance-subject-badges"><span class="performance-attendance">Attendance ' + esc(attendance) + '</span></div></header>' +
                '<div class="performance-breakdown-grid">' +
                    '<section class="performance-breakdown"><h3>Mid-semester tests</h3><div class="performance-mark-list">' +
                        '<div class="performance-mark"><span>MST-1 <small>/ 20</small></span><b>' + esc(displayMark(mst1)) + '</b></div>' +
                        '<div class="performance-mark"><span>MST-2 <small>/ 30</small></span><b>' + esc(displayMark(mst2)) + '</b></div></div></section>' +
                    '<section class="performance-breakdown"><h3>Assignments <small>5 marks each</small></h3>' + markupBoxes(row, 'assignment', 5) + '</section>' +
                    '<section class="performance-breakdown"><h3>Quizzes <small>20 marks each</small></h3>' + markupBoxes(row, 'quiz', 5) + '</section>' +
                    '<section class="performance-breakdown"><h3>Lab marks <small>10 experiments</small></h3>' + markupBoxes(row, 'lab', 10) + '</section>' +
                    '<section class="performance-breakdown performance-internal"><h3>Internal assessment</h3>' +
                        '<div class="performance-mark"><span>Internal marks</span><b>' + esc(displayMark(internal)) + '</b></div></section>' +
                '</div></article>';
    };
    const renderActivePanel = () => {
        const selected = tabs.querySelector('[data-performance-subject="' + activePerformanceSubject + '"]');
        if (selected) $('studentMarksGrid').setAttribute('aria-labelledby', selected.id);
        if (activePerformanceSubject === 'all') renderOverview();
        else {
            const subject = subjects.find(item => item.key === activePerformanceSubject);
            if (subject) renderDetail(subject);
            else renderOverview();
        }
    };
    renderActivePerformancePanel = renderActivePanel;
    if (!tabs.dataset.performanceBound) {
        tabs.addEventListener('click', event => {
            const button = event.target.closest('button[data-performance-subject]');
            if (!button) return;
            activePerformanceSubject = button.dataset.performanceSubject;
            tabs.querySelectorAll('.performance-tab').forEach(tab =>
                tab.setAttribute('aria-selected', String(tab === button))
            );
            renderActivePerformancePanel();
        });
        tabs.dataset.performanceBound = 'true';
    }
    renderActivePanel();
}

function renderStudentSubjectNav(performance) {
    const subNav = $('studentSubjectNavs');
    subNav.innerHTML = '';
    performance.forEach(p => {
        const button = document.createElement('button');
        button.className = 'nav-btn';
        const code = subjectField(p, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']);
        if (!code) return;
        button.dataset.sub = code;
        button.innerHTML = '<i class="fas fa-book w-6"></i> ';
        button.appendChild(document.createTextNode(code));
        const semester = subjectField(p, ['semester', 'sem']);
        if (semester) {
            const label = document.createElement('span');
            label.className = 'ml-2 text-[10px] bg-gray-100 text-gray-500 rounded px-1.5 py-0.5';
            label.textContent = 'Sem ' + semester;
            button.appendChild(label);
        }
        subNav.appendChild(button);
    });
}

function normalizeHodProfiles(rows) {
    const records = Array.isArray(rows) ? rows : rows && typeof rows === 'object' ? [rows] : [];
    return records.filter(item => item && typeof item === 'object' && !Array.isArray(item))
        .map(item => {
            const name = subjectField(item, ['name', 'fullName', 'facultyName', 'hodName', 'displayName']);
            return name ? Object.assign({}, item, { name: name }) : null;
        })
        .filter(Boolean);
}

function renderStudentInit(d, response) {
    d = d && typeof d === 'object' ? d : {};
    d.details = d.details && typeof d.details === 'object' ? d.details : {};
    const performanceSource = response || d;
    const existingPerformance = normalizeStudentPerformanceRows(d);
    d.performance = normalizeStudentPerformanceRows(performanceSource);
    if (!d.performance.length) d.performance = existingPerformance;
    const enrollment = String(currentUser.enrollment || currentUser.id || d.details.enrollment || d.details.Enrollment || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const attendanceRows = normalizeStudentAttendanceRows(performanceSource).filter(row => {
        const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment'])).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        return !enrollment || !rowEnrollment || rowEnrollment === enrollment;
    });
    if (enrollment) {
        d.performance = d.performance.filter(row => {
            const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment'])).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            return !rowEnrollment || rowEnrollment === enrollment;
        });
    }
    attendanceRows.forEach(row => {
        const code = String(subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) return;
        const match = d.performance.findIndex(performanceRow =>
            String(subjectField(performanceRow, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '') === code);
        if (match >= 0) {
            const merged = Object.assign({}, row);
            Object.keys(d.performance[match]).forEach(field => {
                const value = d.performance[match][field];
                if (value !== '' && value !== null && value !== undefined) merged[field] = value;
            });
            d.performance[match] = merged;
        }
        else d.performance.push(row);
    });
    d.announcements = normalizeListResponse(d.announcements).filter(a => a && typeof a === 'object');
    const bootMentors = responseSection(response, ['mentors', 'mentor']);
    const mentorRows = bootMentors !== undefined ? bootMentors : d.mentors || d.mentor;
    d.mentors = normalizeMentorAssignmentsResponse({
        mentors: Array.isArray(mentorRows) ? mentorRows : mentorRows ? [mentorRows] : []
    });
    d.mentor = d.mentors[0] || null;
    const bootHod = responseSection(response, ['hod', 'hods']);
    const hodRows = bootHod !== undefined ? bootHod : d.hod;
    d.hod = normalizeHodProfiles(hodRows);
    d.general = normalizeListResponse(d.general).filter(g => g && typeof g === 'object');
    d.materials = d.materials && typeof d.materials === 'object' && !Array.isArray(d.materials) ? d.materials : {};
    studentData = d;
    notifyStudentAnnouncements(d.announcements);
    renderStudentSummary(d, response, attendanceRows);
    if (d.details.Photo_URL) {
        const img = document.createElement('img');
        img.src = d.details.Photo_URL; img.className = 'w-full h-full object-cover'; img.referrerPolicy = 'no-referrer';
        $('profileIcon').innerHTML = ''; $('profileIcon').appendChild(img);
    }
    const n = (d.announcements || []).length;
    if (n) { $('annCount').innerText = n; $('annCount').classList.remove('hidden'); }
    renderStudentSubjectNav(d.performance);
    showStudentPerformance();
}

async function refreshStudentPerformance() {
    const enrollmentNo = String(currentUser.enrollment || currentUser.loginId || currentUser.id || '').trim();
    const response = await load('getStudentPerformance', false, {
        loginId: enrollmentNo,
        enrollmentNo: enrollmentNo,
        role: String(currentUser.role || '').trim()
    });
    const rows = normalizeStudentPerformanceRows(response);
    const details = response && response.student && response.student.details
        || response && response.details
        || response && response.data && response.data.student && response.data.student.details
        || response && response.data && response.data.details;
    if (details && typeof details === 'object' && !Array.isArray(details)) {
        studentData.details = Object.assign({}, studentData.details, details);
    }
    if (rows.length) {
        const enrollment = String(currentUser.enrollment || currentUser.id || studentData.details.enrollment || studentData.details.Enrollment || '')
            .trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        studentData.performance = rows.filter(row => {
            const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']))
                .trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            return !enrollment || !rowEnrollment || rowEnrollment === enrollment;
        });
        const attendanceRows = normalizeStudentAttendanceRows(response).filter(row => {
            const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']))
                .trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            return !enrollment || !rowEnrollment || rowEnrollment === enrollment;
        });
        attendanceRows.forEach(row => {
            const code = String(subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '');
            if (!code) return;
            const index = studentData.performance.findIndex(item =>
                String(subjectField(item, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '') === code);
            if (index >= 0) {
                const merged = Object.assign({}, row);
                Object.keys(studentData.performance[index]).forEach(key => {
                    const value = studentData.performance[index][key];
                    if (value !== '' && value !== null && value !== undefined) merged[key] = value;
                });
                studentData.performance[index] = merged;
            } else studentData.performance.push(row);
        });
        renderStudentSubjectNav(studentData.performance);
    }
    renderStudentSummary(studentData, response, normalizeStudentAttendanceRows(response));
    if (!$('studentPerformancePanel').classList.contains('hidden')) showStudentPerformance();
}

async function showStudentAnnouncements(btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    $('viewTitle').innerText = 'Announcements';
    $('studentAnnPanel').classList.remove('hidden');
    $('loading').classList.remove('hidden');
    try {
        const response = await fetchTabResponse('getAnnouncements', getStudentRequestContext(), force === true);
        studentData.announcements = normalizeListResponse(response).filter(item => item && typeof item === 'object');
        notifyStudentAnnouncements(studentData.announcements);
        const count = studentData.announcements.length;
        if (count) {
            $('annCount').innerText = count;
            $('annCount').classList.remove('hidden');
        } else {
            $('annCount').classList.add('hidden');
        }
        renderAnnouncements($('annListStudent'), studentData.announcements, 'No announcements right now.');
    } catch (error) {
        showError('Could not load announcements: ' + error.message);
        renderAnnouncements($('annListStudent'), [], 'Announcements could not be loaded.');
    } finally {
        $('loading').classList.add('hidden');
    }
}

async function showMentorInfo(btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    $('viewTitle').innerText = 'Mentor & HOD';
    const sem = String(studentData.details && (studentData.details.Sem || studentData.details.semester || studentData.details.sem) || '').replace(/\D/g, '').trim();
    const loginId = String(currentUser.loginId || currentUser.enrollment || currentUser.id || '').trim();
    const role = String(currentUser.role || getUserRole(currentUser)).trim();
    $('loading').classList.remove('hidden');
    try {
        const request = {
            sem: sem,
            loginId: loginId,
            enrollmentNo: loginId,
            role: role
        };
        let response = {};
        try {
            response = await load('getMentorsAndHod', force === true, request);
        } catch (error) {
            if (!error.actionUnsupported) throw error;
            try {
                response = await load('getMentors', force === true, request);
            } catch (mentorError) {
                if (!mentorError.actionUnsupported) throw mentorError;
            }
        }
        let mentorRows = responseSection(response, ['mentors', 'mentor']);
        let hodRows = responseSection(response, ['hod', 'hods']);
        const hasRecords = value => Array.isArray(value) ? value.length > 0 : Boolean(value);
        if (!hasRecords(mentorRows) || !hasRecords(hodRows)) {
            try {
                const studyData = await load('getStudyMaterialsData', force === true, request);
                const studyMentors = responseSection(studyData, ['mentors', 'mentor']);
                const studyHod = responseSection(studyData, ['hod', 'hods']);
                if (!hasRecords(mentorRows)) mentorRows = studyMentors;
                if (!hasRecords(hodRows)) hodRows = studyHod;
            } catch (error) {
                if (!error.actionUnsupported) throw error;
            }
        }
        const mentorList = normalizeMentorAssignmentsResponse({
            mentors: mentorRows === undefined ? response
                : Array.isArray(mentorRows) ? mentorRows : [mentorRows]
        });
        const matchingMentors = mentorList.filter(item =>
            !sem || String(item.sem || item.semester || '').replace(/\D/g, '') === sem
        );
        if (matchingMentors.length) {
            studentData.mentors = matchingMentors;
            studentData.mentor = matchingMentors[0];
        } else if (mentorRows !== undefined) {
            studentData.mentors = [];
            studentData.mentor = null;
        }
        if (hodRows !== undefined) {
            studentData.hod = normalizeHodProfiles(hodRows);
        }
    } catch (e) {
        showError('Could not refresh Mentor & HOD: ' + e.message);
    } finally {
        $('loading').classList.add('hidden');
    }
    const contactRow = (label, value, icon, href) => {
        const content = href
            ? '<a class="mentor-contact-value" href="' + href + '">' + esc(value) + '</a>'
            : '<span class="mentor-contact-value">' + esc(value) + '</span>';
        return '<div class="mentor-contact-row"><span class="mentor-contact-icon"><i class="fas ' + icon + '" aria-hidden="true"></i></span>' +
            '<div class="mentor-contact-copy"><span class="mentor-contact-label">' + label + '</span>' + content + '</div></div>';
    };
    const person = (p, type, roleLabel, icon) => {
        const rows = [];
        const email = portalValue(p, ['email', 'facultyEmail']);
        const phone = portalValue(p, ['phone', 'mobile', 'contactNumber']);
        const cabin = portalValue(p, ['cabin', 'room', 'office']);
        const qualification = portalValue(p, ['qualification', 'qualifications']);
        const message = portalValue(p, ['message', 'note', 'about']);
        const name = portalValue(p, ['name', 'fullName', 'mentorName', 'facultyName']) || 'Information not available';
        const designation = portalValue(p, ['role', 'designation', 'desig']);
        if (email) rows.push(contactRow('Email', email, 'fa-envelope', 'mailto:' + esc(email)));
        if (phone) {
            const tel = phone.replace(/[^\d+]/g, '');
            rows.push(contactRow('Phone', phone, 'fa-phone', tel ? 'tel:' + esc(tel) : ''));
        }
        if (cabin) rows.push(contactRow('Cabin', cabin, 'fa-door-open', ''));
        const designationMarkup = designation && designation.toLowerCase() !== roleLabel.toLowerCase()
            ? '<p class="mentor-card-designation">' + esc(designation) + '</p>'
            : '';
        const qualificationMarkup = qualification
            ? '<div class="mentor-qualification"><span class="mentor-qualification-icon"><i class="fas fa-graduation-cap" aria-hidden="true"></i></span>' +
                '<div class="mentor-qualification-copy"><span class="mentor-qualification-label">Qualification</span>' +
                '<span class="mentor-qualification-value">' + esc(qualification) + '</span></div></div>'
            : '';
        const messageMarkup = message
            ? '<blockquote class="mentor-message"><div class="mentor-message-heading"><i class="fas fa-quote-left" aria-hidden="true"></i><span>Message</span></div>' +
                '<p>' + esc(message) + '</p></blockquote>'
            : '';
        return '<article class="mentor-card mentor-card--' + type + '"><header class="mentor-card-header">' +
            '<div class="mentor-card-avatar"><i class="fas ' + icon + '" aria-hidden="true"></i></div>' +
            '<div class="mentor-card-title-block"><span class="mentor-role-tag">' + esc(roleLabel) + '</span>' +
            '<h3 class="mentor-card-name">' + esc(name) + '</h3>' + designationMarkup + '</div></header>' +
            (rows.length ? '<div class="mentor-card-body">' + rows.join('') + '</div>' : '') +
            qualificationMarkup + messageMarkup + '</article>';
    };
    const emptyCard = (type, roleLabel, title, description, icon) =>
        '<article class="mentor-card mentor-card--' + type + ' mentor-card--empty"><header class="mentor-card-header">' +
        '<div class="mentor-card-avatar"><i class="fas ' + icon + '" aria-hidden="true"></i></div>' +
        '<div class="mentor-card-title-block"><span class="mentor-role-tag">' + esc(roleLabel) + '</span>' +
        '<h3 class="mentor-card-name">' + esc(title) + '</h3><p class="mentor-empty-copy">' + esc(description) + '</p>' +
        '</div></header></article>';
    const uniquePeople = people => {
        const seen = new Set();
        return people.filter(person => {
            const email = portalValue(person, ['email', 'facultyEmail']).toLowerCase();
            const name = portalValue(person, ['name', 'fullName', 'mentorName', 'facultyName']).toLowerCase();
            const phone = portalValue(person, ['phone', 'mobile', 'contactNumber']).replace(/\D/g, '');
            const keys = [];
            if (email) keys.push('email:' + email);
            if (name && phone) keys.push('person:' + name + '|' + phone);
            else if (!email && name) keys.push('name:' + name);
            if (!keys.length && phone) keys.push('phone:' + phone);
            if (!keys.length) return true;
            if (keys.some(key => seen.has(key))) return false;
            keys.forEach(key => seen.add(key));
            return true;
        });
    };
    let html = '';
    const mentorSource = studentData.mentors || (studentData.mentor ? [studentData.mentor] : []);
    const mentors = uniquePeople(normalizeListResponse(mentorSource).filter(item => item && typeof item === 'object'));
    const mentorRole = 'CLASS MENTOR' + (sem ? ' (SEMESTER ' + sem + ')' : '');
    if (mentors.length) mentors.forEach(mentor => {
        html += person(mentor, 'mentor', mentorRole, 'fa-user-tie');
    });
    else html += emptyCard(
        'mentor',
        mentorRole,
        'No mentor assigned',
        sem ? 'A class mentor has not been assigned for Semester ' + sem + ' yet.' : 'Your semester is not set yet.',
        'fa-user-tie'
    );
    const hodList = uniquePeople(normalizeListResponse(studentData.hod).filter(h => h && typeof h === 'object'));
    hodList.forEach(h => { html += person(h, 'hod', 'HEAD OF DEPARTMENT', 'fa-user-shield'); });
    if (!hodList.length) {
        html += emptyCard(
            'hod',
            'HEAD OF DEPARTMENT',
            'Details unavailable',
            'Head of Department details are not available yet.',
            'fa-user-shield'
        );
    }
    $('mentorCards').innerHTML = html;
    $('mentorPanel').classList.remove('hidden');
}

async function loadGeneral(tabName, btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    activeGeneralTab = tabName;
    $('viewTitle').innerText = tabName.replace('_', ' ');
    const list = $('simpleList');
    const calendar = $('academicCalendarView');
    const isAcademicCalendar = tabName.toLowerCase().replace(/[\s-]+/g, '_') === 'academic_calendar';
    list.innerHTML = '';
    list.classList.toggle('hidden', isAcademicCalendar);
    calendar.classList.toggle('hidden', !isAcademicCalendar);
    $('studentListPanel').classList.remove('hidden');
    $('loading').classList.remove('hidden');
    try {
        const action = isAcademicCalendar ? 'getAcademicCalendar' : 'getPortalSection';
        const response = await fetchTabResponse(action, action === 'getPortalSection' ? { section: tabName } : {}, force === true);
        const items = normalizeListResponse(response).filter(item => item && typeof item === 'object');
        studentData.general = items.map(item => Object.assign({}, item, { tab: tabName }));
        if (isAcademicCalendar) {
            renderAcademicCalendar(calendar, items);
        } else if (items.length === 0) {
            list.innerHTML = '<p class="text-gray-500">No updates currently available.</p>';
        } else {
            items.forEach(item => {
                const title = item.topic || item.title || item.name || item.event || 'Update';
                const href = item.link || item.url || '';
                const markup = href
                    ? `<li><a href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer" class="student-list-item flex items-center gap-3 p-4 bg-white shadow-sm border rounded hover:border-blue-300 group"><i class="student-list-item-icon fas fa-external-link-alt text-gray-300 group-hover:text-blue-500"></i><span class="student-list-item-title font-semibold text-gray-700">${esc(title)}</span></a></li>`
                    : `<li><div class="student-list-item flex items-center gap-3 p-4 bg-white shadow-sm border rounded"><i class="student-list-item-icon fas fa-calendar-check text-gray-300"></i><span class="student-list-item-title font-semibold text-gray-700">${esc(title)}</span></div></li>`;
                list.insertAdjacentHTML('beforeend', markup);
            });
        }
    } catch (error) {
        showError('Could not load ' + tabName.replace('_', ' ') + ': ' + error.message);
        if (isAcademicCalendar) renderAcademicCalendar(calendar, []);
        else list.innerHTML = '<p class="text-red-600">Data could not be loaded.</p>';
    } finally {
        $('loading').classList.add('hidden');
    }
}

function academicCalendarDate(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const text = String(value || '').trim();
    if (!text) return null;

    if (/^\d{4}-\d{1,2}-\d{1,2}T/i.test(text)) {
        const timestamp = new Date(text);
        return Number.isNaN(timestamp.getTime())
            ? null
            : new Date(timestamp.getFullYear(), timestamp.getMonth(), timestamp.getDate());
    }

    let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (match) {
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return date.getFullYear() === Number(match[1]) &&
            date.getMonth() === Number(match[2]) - 1 &&
            date.getDate() === Number(match[3]) ? date : null;
    }

    match = text.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})(?:[ T].*)?$/);
    if (match) {
        let day = Number(match[1]);
        let month = Number(match[2]);
        if (day <= 12 && month > 12) {
            const swap = day;
            day = month;
            month = swap;
        }
        const year = Number(match[3]);
        const date = new Date(year, month - 1, day);
        return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
            ? date
            : null;
    }

    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime())
        ? null
        : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function academicCalendarDateKey(date) {
    return date.getFullYear() + '-' +
        String(date.getMonth() + 1).padStart(2, '0') + '-' +
        String(date.getDate()).padStart(2, '0');
}

function renderAcademicCalendar(container, items) {
    const viewDate = new Date(academicCalendarViewDate.getFullYear(), academicCalendarViewDate.getMonth(), 1);
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const monthTitle = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(viewDate);
    const today = new Date();
    const todayKey = academicCalendarDateKey(today);
    const firstWeekdayOffset = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const numberOfCells = Math.ceil((firstWeekdayOffset + daysInMonth) / 7) * 7;
    const eventsByDate = Object.create(null);

    normalizeListResponse(items).filter(item => item && typeof item === 'object').forEach(item => {
        const dateValue = portalValue(item, ['date', 'eventDate', 'startDate', 'datetime']);
        const date = academicCalendarDate(dateValue);
        if (!date) return;
        const key = academicCalendarDateKey(date);
        if (!eventsByDate[key]) eventsByDate[key] = [];
        eventsByDate[key].push(item);
    });

    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weekdayMarkup = weekdays.map(day =>
        '<div class="academic-calendar-weekday" role="columnheader">' + day + '</div>'
    ).join('');
    let weeksMarkup = '';
    for (let start = 0; start < numberOfCells; start += 7) {
        let daysMarkup = '';
        for (let offset = 0; offset < 7; offset++) {
            const index = start + offset;
            const date = new Date(year, month, 1 - firstWeekdayOffset + index);
            const dateKey = academicCalendarDateKey(date);
            const isCurrentMonth = date.getMonth() === month;
            const isToday = isCurrentMonth && dateKey === todayKey;
            const label = new Intl.DateTimeFormat(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric'
            }).format(date);
            const dayEvents = eventsByDate[dateKey] || [];
            const eventMarkup = dayEvents.map(item => {
                const title = portalValue(item, ['title', 'name', 'topic', 'event', 'eventName', 'subject']) || 'Calendar event';
                const rawLink = portalResourceLink(item);
                const link = rawLink ? safeUrl(rawLink) : '';
                return link
                    && link !== '#'
                    ? '<a class="academic-calendar-event" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" title="' + esc(title) + '">' + esc(title) + '</a>'
                    : '<span class="academic-calendar-event" title="' + esc(title) + '">' + esc(title) + '</span>';
            }).join('');
            daysMarkup += '<div class="academic-calendar-day' + (isCurrentMonth ? '' : ' is-outside-month') +
                (isToday ? ' is-today' : '') + '" role="gridcell" aria-label="' + esc(label) +
                '"' + (isToday ? ' aria-current="date"' : '') + '><time class="academic-calendar-date" datetime="' +
                dateKey + '">' + date.getDate() + '</time><div class="academic-calendar-events">' + eventMarkup + '</div></div>';
        }
        weeksMarkup += '<div class="academic-calendar-week" role="row">' + daysMarkup + '</div>';
    }

    container.innerHTML =
        '<section class="academic-calendar-card" aria-label="Academic calendar">' +
        '<header class="academic-calendar-header">' +
        '<div><p class="academic-calendar-eyebrow">ACADEMIC CALENDAR</p>' +
        '<h2 class="academic-calendar-month" aria-live="polite">' + esc(monthTitle) + '</h2></div>' +
        '<div class="academic-calendar-controls" role="group" aria-label="Calendar navigation">' +
        '<button type="button" class="academic-calendar-control" data-calendar-action="prev" aria-label="Previous month">&lt; Prev</button>' +
        '<button type="button" class="academic-calendar-control academic-calendar-today" data-calendar-action="today">Today</button>' +
        '<button type="button" class="academic-calendar-control" data-calendar-action="next" aria-label="Next month">Next &gt;</button>' +
        '</div></header>' +
        '<div class="academic-calendar-grid" role="grid" aria-label="' + esc(monthTitle) + '">' +
        '<div class="academic-calendar-weekdays" role="row">' + weekdayMarkup + '</div>' +
        '<div class="academic-calendar-weeks">' + weeksMarkup + '</div></div></section>';

    container.querySelectorAll('[data-calendar-action]').forEach(button => {
        button.addEventListener('click', () => {
            const action = button.dataset.calendarAction;
            if (action === 'today') {
                academicCalendarViewDate = new Date();
            } else {
                const direction = action === 'prev' ? -1 : 1;
                academicCalendarViewDate = new Date(year, month + direction, 1);
            }
            renderAcademicCalendar(container, items);
        });
    });
}

/* ============================ WELCOME POP-UP ============================ */
const isStudent = () => getUserRole(currentUser, studentData.details) === 'STUDENT';
const annKey = a => 'a|' + a.sem + '|' + a.title + '|' + a.date;
const NT = { fresh: {} };
const todayLocal = () => { const d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
function goTo(t) {
    if (t === 'ann') return showStudentAnnouncements(document.getElementById('btnStuAnn'));
    if (t === 'tasks') return showTasks(false);
}

let popReturn = null, popGoFn = null;
function openPopup(o) {
    $('popIcon').textContent = o.icon; $('popTitle').textContent = o.title; $('popSub').textContent = o.sub || '';
    $('popBody').innerHTML = o.html;
    const g = $('popGo');
    if (o.goLabel) { g.textContent = o.goLabel; g.classList.remove('hidden'); popGoFn = o.go; } else { g.classList.add('hidden'); popGoFn = null; }
    popReturn = document.activeElement;
    $('popup').classList.remove('hidden'); document.body.style.overflow = 'hidden';
    $('popClose').focus();
}
function closePopup() {
    $('popup').classList.add('hidden'); document.body.style.overflow = '';
    try { if (popReturn && popReturn.focus) popReturn.focus(); } catch (e) { /* ignore */ }
}
$('popClose').addEventListener('click', closePopup);
$('popGo').addEventListener('click', () => { const f = popGoFn; closePopup(); if (f) f(); });
$('popup').addEventListener('click', e => { if (e.target === $('popup')) closePopup(); });
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('popup').classList.contains('hidden')) closePopup(); }
    if (e.key === 'Tab' && !$('popup').classList.contains('hidden')) {
        const f = Array.prototype.filter.call($('popup').querySelectorAll('button'), b => b.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
});

function showLoginPopup() { if (isStudent()) popupStudent(); else popupStaff(); }

function popupStudent() {
    const items = normalizeListResponse(studentData.announcements).filter(a => a && typeof a === 'object'), sem = studentData.details && studentData.details.Sem;
    if (!items.length) return;
    const shown = items.slice(0, 8);
    const html = shown.map(a => {
        const all = a.sem === 'ALL', isNew = !!NT.fresh[annKey(a)];
        return '<div class="nt-card ' + (all ? 'nt-red' : 'nt-blue') + '"><div class="nt-row"><span class="nt-pill">' + esc(semLabel(a.sem) || 'Notice') + '</span>' + (isNew ? '<span class="nt-pill nt-new">NEW</span>' : '') + '</div>' +
            '<h3>' + esc(a.title) + '</h3><p>' + esc(a.message) + '</p>' +
            (a.link ? '<a href="' + esc(safeUrl(a.link)) + '" target="_blank" rel="noopener noreferrer">Open link</a>' : '') +
            '<small>' + esc(a.by) + ' &middot; ' + esc(a.date) + '</small></div>';
    }).join('') + (items.length > shown.length ? '<p class="nt-hint">+ ' + (items.length - shown.length) + ' more in Announcements</p>' : '');
    openPopup({ icon: '\u{1F4E2}', title: 'Announcements', sub: 'Hello ' + (currentUser.name || '') + (sem ? ', here is the latest for Semester ' + sem : ''), html: html, goLabel: 'Open all announcements', go: () => goTo('ann') });
}

async function popupStaff() {
    const hod = isHodAdmin(), me = String(currentUser.email || '').toLowerCase();
    openPopup({ icon: '\u{1F5C2}️', title: 'Work assigned to you', sub: 'Hello ' + (currentUser.name || ''), html: '<p class="nt-hint">Fetching your work...</p>', goLabel: hod ? 'Open Faculty Tasks' : 'Open My Tasks', go: () => goTo('tasks') });
    let tasks = [];
    try { tasks = normalizeTasksResponse(await fetchTabResponse('getTasks', {}, false)); } catch (e) { /* show what we have */ }
    if ($('popup').classList.contains('hidden')) return;
    const today = todayLocal(), card = (t, who) => {
        const over = t.due && t.due < today, due = t.due === today;
        return '<div class="nt-card ' + (over ? 'nt-red' : 'nt-amber') + '"><div class="nt-row">' + (over ? '<span class="nt-pill nt-new">OVERDUE</span>' : due ? '<span class="nt-pill nt-new">DUE TODAY</span>' : '<span class="nt-pill">PENDING</span>') + '</div>' +
            '<h3>' + esc(t.title) + '</h3>' + (t.desc ? '<p>' + esc(t.desc.length > 160 ? t.desc.slice(0, 160) + '...' : t.desc) + '</p>' : '') +
            '<small>' + esc(who) + (t.due ? ' &middot; Due ' + esc(t.due) : '') + '</small></div>';
    };
    const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
    const mine = tasks.filter(t => t.email === me && t.status !== 'Submitted').sort(byDue);
    let html = '';
    if (mine.length) html += '<h4 class="nt-h">Pending work (' + mine.length + ')</h4>' + mine.slice(0, 6).map(t => card(t, 'Assigned by ' + (t.by || 'HOD'))).join('') + (mine.length > 6 ? '<p class="nt-hint">+ ' + (mine.length - 6) + ' more in My Tasks</p>' : '');
    else if (hod) {
        const pend = tasks.filter(t => t.status !== 'Submitted').sort(byDue);
        html += '<h4 class="nt-h">Tasks waiting on faculty (' + pend.length + ')</h4>' + (pend.length ? pend.slice(0, 5).map(t => card(t, 'Assigned to ' + (t.faculty || t.email))).join('') + (pend.length > 5 ? '<p class="nt-hint">+ ' + (pend.length - 5) + ' more in Faculty Tasks</p>' : '') : '<p class="nt-hint">Every assigned task has been submitted.</p>');
    } else html += '<p class="nt-hint">You have no pending tasks right now.</p>';
    mentorSems = normalizeListResponse(mentorSems);
    bootSubjects = normalizeListResponse(bootSubjects).filter(s => s && typeof s === 'object');
    if (mentorSems.length) html += '<h4 class="nt-h">Mentor duty</h4><div class="nt-card nt-blue"><h3>You are the mentor of ' + mentorSems.map(s => 'Semester ' + s).join(', ') + '</h3><p>You can post announcements and approve profile updates for these students.</p></div>';
    if (bootSubjects.length) html += '<h4 class="nt-h">Subjects assigned (' + bootSubjects.length + ')</h4><div class="nt-chips">' + bootSubjects.slice(0, 12).map(s => '<span>' + esc((s.sem || s.semester ? 'Sem ' + (s.sem || s.semester) + ' · ' : '') + (s.code || s.subjectCode || '') + ' ' + (s.name || s.title || '')) + '</span>').join('') + '</div>';
    $('popBody').innerHTML = html;
    $('popSub').textContent = 'Hello ' + (currentUser.name || '') + (mine.length ? ', you have ' + mine.length + ' pending' : '');
}

/* ============================ PROFILE MODULE ============================ */
READ_ACTIONS.push('getMyProfile', 'getStudentProfile', 'getProfileRequests');

// extend the existing view-switcher and boot code (no other edits needed)
const _hideViews = hideAllViews;
hideAllViews = function () { _hideViews(); ['studentProfilePanel', 'staffProfilePanel'].forEach(id => $(id).classList.add('hidden')); };
const _applyBoot = applyBoot;
applyBoot = function (b, role) {
    _applyBoot(b, role);
    if (role !== 'STUDENT' && (isHodAdmin() || mentorSems.length)) {
$('btnStaffProf').classList.remove('hidden');
apiCall('getProfileRequests').then(l => setPfBadge(l.length)).catch(() => {});
    }
};
function setPfBadge(n) { const b = $('pfBadge'); if (n > 0) { b.innerText = n; b.classList.remove('hidden'); } else b.classList.add('hidden'); }

const PF_TITLES = { Basic: 'Basic Details', Family: 'Family', '10th': '10th Details', '12th': '12th Details', Diploma: 'Diploma (Polytechnic)', PG: 'Graduation (PG students)',
    Entrance: 'Entrance Exam', Academic: 'Semester Results (SGPA / Backlogs)', Skills: 'Skill Certification', Contact: 'Contact & IDs', Address: 'Address', Career: 'Career' };
const statusPill = s => '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full ' +
    ({ Approved: 'bg-green-100 text-green-700', Verified: 'bg-green-100 text-green-700', Rejected: 'bg-red-100 text-red-700' }[s] || 'bg-yellow-100 text-yellow-700') + '">' + esc(s) + '</span>';

function profileFieldGroup(key) {
    const name = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (/father|mother|parent|guardian|family/.test(name)) return 'Family';
    if (/10th|tenth|ssc|highschool|class10/.test(name)) return '10th';
    if (/12th|twelfth|hsc|intermediate|class12/.test(name)) return '12th';
    if (/diploma|polytechnic/.test(name)) return 'Diploma';
    if (/postgraduation|undergraduation|graduation|degree|pgcourse|ugcourse/.test(name)) return 'PG';
    if (/entrance|jee|cet|entranceexam/.test(name)) return 'Entrance';
    if (/sgpa|cgpa|backlog|semesterresult|academic/.test(name)) return 'Academic';
    if (/skill|certificate|achievement|sport/.test(name)) return 'Skills';
    if (/address|city|state|pincode|postalcode/.test(name)) return 'Address';
    if (/career|placement|internship|company|job/.test(name)) return 'Career';
    if (/aadhar|aadhaar|mobile|phone|email|contact|identity/.test(name)) return 'Contact';
    return 'Basic';
}

function profileFieldEditableForStudent(field) {
    const key = String(field && field.k || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const label = String(field && field.l || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const group = field && field.g || profileFieldGroup(field && (field.k || field.l));
    const names = [key, label];
    const has = pattern => names.some(name => pattern.test(name));

    if (names.indexOf('bloodgroup') !== -1) return true;
    if (has(/^(skillcertification(name)?|certificationagency(name)?|durationofthecourse|durationofcourse)$/) ||
        (group === 'Skills' && has(/^(courseduration|certificationduration)$/))) return true;
    if (has(/^(aadhar|aadharnumber|aadhaar|aadhaarnumber|pan|pannumber|email|emailid|studentemail|studentemailid|studentcontactnumber|studentphone(number)?|studentmobile(number)?|studentwhatsapp(number)?|parents?contact(number)?|parents?phone(number)?|parents?mobile(number)?)$/)) return true;
    if (group === 'Address' && has(/^(city|state|pincode|postalcode|zipcode)$/)) return true;
    if (has(/^(permanentaddress|currentaddress)$/) ||
        (group === 'Career' && has(/^(gapinstudies|dreamcompany)$/)) ||
        has(/^(gapinstudies|dreamcompany)$/)) return true;
    return false;
}

function profileFieldLabel(key) {
    return String(key || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeProfileViewData(profile) {
    const data = profile && typeof profile === 'object' && !Array.isArray(profile) ? profile : {};
    const meta = normalizeListResponse(data.meta).filter(field => field && typeof field === 'object');
    const values = data.values && typeof data.values === 'object' && !Array.isArray(data.values)
        ? data.values
        : {};
    if (meta.length) return Object.assign({}, data, { meta: meta, values: values });

    const source = Object.keys(values).length
        ? values
        : data.details && typeof data.details === 'object' && !Array.isArray(data.details)
            ? data.details
            : data;
    const hidden = /^(?:password.*|pwd|token.*|secret.*|credential.*|hash|role|userrole|loginid|username|createdat|updatedat|timestamp)$/i;
    const fields = Object.keys(source).filter(key =>
        !String(key).startsWith('_') &&
        !hidden.test(key.replace(/[^a-z0-9]/gi, '')) &&
        (typeof source[key] === 'string' || typeof source[key] === 'number' || typeof source[key] === 'boolean')
    );
    return Object.assign({}, data, {
        meta: fields.map(key => ({ k: key, l: profileFieldLabel(key), g: profileFieldGroup(key) })),
        values: source
    });
}

function pfSections(meta, vals, editable) {
    meta = normalizeListResponse(meta).filter(f => f && typeof f === 'object');
    vals = vals && typeof vals === 'object' && !Array.isArray(vals) ? vals : {};
    return Object.keys(PF_TITLES).map(g => {
const fs = meta.filter(f => f.g === g);
if (!fs.length) return '';
if (!editable && fs.every(f => !vals[f.k])) return '';
return '<div class="pf-section-card bg-white border rounded-xl shadow-sm p-4 mb-4"><h3 class="pf-section-title font-bold text-gray-800 border-b pb-2 mb-3">' + esc(PF_TITLES[g]) + '</h3><div class="grid grid-cols-1 md:grid-cols-2 gap-3">' +
    fs.map(f => {
        const v = vals[f.k] || '';
    if (editable && profileFieldEditableForStudent(f)) return '<label class="pf-field-label text-xs font-bold text-gray-500">' + esc(f.l) + ' <span class="pf-edit-hint text-green-600">(you can edit)</span><input data-k="' + esc(f.k) + '" data-old="' + esc(v) + '" value="' + esc(v) + '" class="pf-in mt-1 w-full p-2 border rounded text-sm font-normal text-gray-800"></label>';
    if (editable) return '<label class="pf-field-label text-xs font-bold text-gray-500">' + esc(f.l) + ' <i class="fas fa-lock text-gray-400 ml-1" aria-label="Locked"></i><input value="' + esc(v) + '" disabled readonly aria-readonly="true" class="pf-locked mt-1 w-full p-2 border border-gray-200 rounded text-sm font-normal text-gray-500 bg-gray-100 cursor-not-allowed"></label>';
        return '<div class="pf-field"><div class="pf-field-label text-xs font-bold text-gray-500">' + esc(f.l) + (editable ? ' <i class="fas fa-lock text-gray-300"></i>' : '') + '</div><div class="pf-view-value text-sm text-gray-800 p-2 bg-gray-50 border rounded min-h-[36px] break-words">' + esc(v || '-') + '</div></div>';
    }).join('') + '</div></div>';
    }).join('');
}

function pfFileRows(files, canReview) {
    files = normalizeListResponse(files).filter(f => f && typeof f === 'object');
    if (!files.length) return '<p class="text-sm text-gray-400 italic">No files uploaded.</p>';
    return files.map(f => '<div class="pf-file-card bg-white border rounded-lg p-3 flex flex-col md:flex-row md:items-center gap-2" data-fid="' + esc(f.id) + '">' +
'<div class="flex-1 min-w-0"><div class="flex flex-wrap items-center gap-2"><span class="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">' + esc(f.cat) + '</span>' + statusPill(f.status) +
'<b class="text-sm text-gray-800 break-words">' + esc(f.title) + '</b></div>' +
'<p class="pf-file-meta text-[11px] text-gray-400 mt-1">' + esc(f.date) + (f.by ? ' · reviewed by ' + esc(f.by) : '') + (f.remark ? ' · Remark: ' + esc(f.remark) : '') + '</p></div>' +
(f.link ? '<a href="' + esc(safeUrl(f.link)) + '" target="_blank" rel="noopener noreferrer" class="text-xs text-blue-600 underline whitespace-nowrap"><i class="fas fa-external-link-alt mr-1"></i>Open</a>' : '') +
(canReview ? '<input class="pf-rem p-1 border rounded text-xs" placeholder="Remark (needed to reject)"><button class="pf-fv bg-green-600 text-white text-xs px-3 py-1 rounded font-bold" data-d="Verified">Verify</button><button class="pf-fv bg-red-500 text-white text-xs px-3 py-1 rounded font-bold" data-d="Rejected">Reject</button>' : '') +
'</div>').join('');
}

/* ---------------------------- STUDENT: My Profile ---------------------------- */
let myProfileRequestId = 0;
async function showMyProfile(force) {
    const requestId = ++myProfileRequestId;
    hideAllViews();
    $('btnMyProf').classList.add('active'); $('viewTitle').innerText = 'My Profile';
    $('studentProfilePanel').classList.remove('hidden');
    const payload = getStudentRequestContext();
    $('loading').classList.remove('hidden');
    stale('getMyProfile');
    try {
        const response = await fetchTabResponse('getMyProfile', payload, true);
        if (requestId !== myProfileRequestId) return;
        const profile = response && typeof response === 'object' && !Array.isArray(response)
            ? (response.profile || response.data || response.user || response)
            : response;
        renderMyProfile(profile);
    }
    catch (e) {
        if (requestId !== myProfileRequestId) return;
        $('pfMine').innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Could not load your complete profile: ' +
            esc(e.message) + ' <button type="button" class="ml-2 underline font-bold" onclick="showMyProfile(true)">Retry</button></div>';
        showError('Could not load profile: ' + e.message);
    }
    finally { if (requestId === myProfileRequestId) $('loading').classList.add('hidden'); }
}

function renderMyProfile(d) {
    d = normalizeProfileViewData(d);
    d.files = normalizeListResponse(d.files);
    const q = d.request;
    let banner = '<div class="pf-help-banner bg-blue-50 border border-blue-100 rounded p-3 text-sm text-blue-900 mb-4"><i class="fas fa-info-circle mr-1"></i>Grey (locked) details come from the college records. Details marked <b>(you can edit)</b> are sent to your mentor for approval before they are saved.</div>';
    if (q) banner += '<div class="pf-request-card border rounded p-3 text-sm mb-4 bg-white">Last update request: ' + statusPill(q.status) + ' <span class="pf-request-date text-gray-400 text-xs">' + esc(q.date) + '</span>' +
(q.status === 'Pending' ? '<p class="pf-request-hint text-xs text-gray-500 mt-1">Waiting for mentor approval. Submitting again replaces this request.</p>' : '') +
(q.remark ? '<p class="pf-request-remark text-xs text-gray-600 mt-1">Mentor remark: ' + esc(q.remark) + '</p>' : '') + '</div>';
    $('pfMine').innerHTML = banner + pfSections(d.meta, d.values, true) +
'<div class="mb-8"><button id="pf-save" class="bg-green-600 text-white px-6 py-2 rounded font-bold w-full md:w-auto"><i class="fas fa-paper-plane mr-1"></i> Submit changes for approval</button><span id="pf-save-msg" class="text-sm font-bold ml-3"></span></div>' +
'<h3 class="pf-achievement-heading font-bold text-lg text-gray-800 mb-2"><i class="fas fa-award mr-1"></i> Certificates, Sports & Achievements</h3>' +
'<div class="pf-upload-panel bg-blue-50 border border-blue-100 rounded-lg p-4 mb-4"><div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">' +
'<select id="pf-cat" class="p-2 border rounded"><option>Certificate</option><option>Sports</option><option>Achievement</option><option>Other</option></select>' +
'<input id="pf-title" maxlength="150" class="p-2 border rounded md:col-span-2" placeholder="Title (e.g. Python Certificate - NPTEL)"></div>' +
'<div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3"><input type="file" id="pf-file" accept=".pdf,.jpg,.jpeg,.png" class="p-1 border rounded bg-white text-sm"><input type="url" id="pf-link" class="p-2 border rounded" placeholder="...or paste https:// link"></div>' +
'<button id="pf-up" class="bg-blue-600 text-white px-6 py-2 rounded font-bold">Upload</button><span id="pf-up-msg" class="text-sm font-bold ml-3"></span><p class="pf-upload-hint text-[11px] text-gray-500 mt-2">PDF / JPG / PNG, max 4 MB. Your mentor and HOD can open and verify it.</p></div>' +
'<div id="pfMyFiles" class="space-y-2">' + pfFileRows(d.files, false) + '</div>';
    $('pf-save').onclick = savePfChanges; $('pf-up').onclick = uploadPfFile;
}

async function savePfChanges() {
    const changes = {};
    document.querySelectorAll('#pfMine .pf-in').forEach(i => { if (i.value.trim() !== i.dataset.old) changes[i.dataset.k] = i.value.trim(); });
    if (!Object.keys(changes).length) return setMsg('pf-save-msg', 'You have not changed anything.', 'err');
    setMsg('pf-save-msg', 'Submitting...', '');
    await busy('pf-save', async () => {
try { await apiCall('saveProfileChanges', { changes: changes }); stale('getMyProfile'); await showMyProfile(true); setMsg('pf-save-msg', 'Sent to your mentor for approval.', 'ok'); }
catch (e) { setMsg('pf-save-msg', 'Error: ' + e.message, 'err'); }
    });
}

function fileToB64(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(file); });
}

async function uploadPfFile() {
    const cat = $('pf-cat').value, title = $('pf-title').value.trim(), link = $('pf-link').value.trim(), file = $('pf-file').files[0];
    if (!title) return setMsg('pf-up-msg', 'Enter a title.', 'err');
    if (!file && !link) return setMsg('pf-up-msg', 'Choose a file or paste a link.', 'err');
    if (file && file.size > 4 * 1024 * 1024) return setMsg('pf-up-msg', 'File is larger than 4 MB.', 'err');
    if (!file && !/^https:\/\//i.test(link)) return setMsg('pf-up-msg', 'Link must start with https://', 'err');
    setMsg('pf-up-msg', 'Uploading...', '');
    await busy('pf-up', async () => {
try {
    const body = { cat: cat, title: title };
    if (file) { body.data = await fileToB64(file); body.mime = file.type; body.fname = file.name; } else body.link = link;
    await apiCall('uploadStudentFile', body);
    stale('getMyProfile'); await showMyProfile(true); setMsg('pf-up-msg', 'Uploaded!', 'ok');
} catch (e) { setMsg('pf-up-msg', 'Error: ' + e.message, 'err'); }
    });
}

/* ------------------------ MENTOR / HOD: Student Profiles ------------------------ */
async function showStaffProfiles(force) {
    hideAllViews();
    $('btnStaffProf').classList.add('active'); $('viewTitle').innerText = 'Student Profiles';
    $('staffProfilePanel').classList.remove('hidden'); $('loading').classList.remove('hidden');
    try {
const list = normalizeListResponse(await apiCall('getProfileRequests')).filter(r => r && typeof r === 'object');
setPfBadge(list.length); $('pfReqCount').innerText = '(' + list.length + ')';
$('pfReq').innerHTML = list.length ? list.map(r =>
    '<div class="bg-white border border-l-4 border-yellow-400 rounded-lg p-4" data-rid="' + esc(r.id) + '"><div class="flex flex-wrap justify-between gap-2"><div><b class="text-gray-800">' + esc(r.name || r.enr) + '</b> <span class="text-xs font-mono text-gray-500">' + esc(r.enr) + '</span> <span class="text-[10px] bg-gray-100 px-2 py-0.5 rounded">Sem ' + esc(r.sem) + '</span></div><span class="text-xs text-gray-400">' + esc(r.date) + '</span></div>' +
    '<div class="mt-2 text-sm space-y-1">' + normalizeListResponse(r.changes).filter(c => c && typeof c === 'object').map(c => '<div><span class="text-gray-500">' + esc(c.l) + ':</span> <s class="text-red-400">' + esc(c.old || '-') + '</s> &rarr; <b class="text-green-700">' + esc(c.nw || '-') + '</b></div>').join('') + '</div>' +
    '<div class="mt-3 flex flex-col md:flex-row gap-2"><input class="pf-rem flex-1 p-2 border rounded text-sm" placeholder="Remark (required to reject)"><button class="pf-rv bg-green-600 text-white px-4 py-2 rounded font-bold text-sm" data-d="Approved">Approve</button><button class="pf-rv bg-red-500 text-white px-4 py-2 rounded font-bold text-sm" data-d="Rejected">Reject</button><button class="pf-view bg-gray-100 border px-4 py-2 rounded font-bold text-sm text-gray-700" data-e="' + esc(r.enr) + '">View profile</button></div></div>'
).join('') : '<p class="text-gray-500 text-sm">No pending requests.</p>';
    } catch (e) { showError('Could not load requests: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

let pfCurrent = '';
let staffProfileRequestId = 0;
async function openStaffProfile(enr) {
    enr = String(enr || '').trim();
    if (!enr) return alert('Enter an enrollment number.');
    const requestId = ++staffProfileRequestId;
    $('pfView').innerHTML = '<div class="loader"></div>'; clearError();
    try {
const d = await apiCall('getStudentProfile', { enr: enr });
if (requestId !== staffProfileRequestId) return;
const profile = d && typeof d === 'object' ? (d.profile || d.data || d.user || d) : {};
profile.meta = normalizeListResponse(profile.meta);
profile.values = profile.values && typeof profile.values === 'object' && !Array.isArray(profile.values) ? profile.values : {};
profile.files = normalizeListResponse(profile.files);
profile.requests = normalizeListResponse(profile.requests).filter(r => r && typeof r === 'object');
pfCurrent = enr;
$('pfView').innerHTML = '<div class="bg-gradient-to-r from-blue-900 to-blue-700 text-white rounded-xl p-4 mb-4"><div class="text-lg font-extrabold">' + esc(profile.name || profile.enr) + '</div><div class="text-sm opacity-90">' + esc(profile.enr) + ' &middot; Semester ' + esc(profile.sem) + '</div></div>' +
    pfSections(profile.meta, profile.values, false) +
    '<h3 class="font-bold text-lg text-gray-800 mb-2"><i class="fas fa-award mr-1"></i> Certificates, Sports & Achievements</h3><div id="pfStaffFiles" class="space-y-2 mb-6">' + pfFileRows(profile.files, true) + '</div>' +
    '<h3 class="font-bold text-gray-800 mb-2">Update history</h3>' + (profile.requests.length ? profile.requests.map(r => '<p class="text-xs text-gray-600 mb-1">' + statusPill(r.status) + ' ' + esc(r.date) + ' &middot; ' + Object.keys(r.changes && typeof r.changes === 'object' ? r.changes : {}).length + ' field(s)' + (r.remark ? ' &middot; ' + esc(r.remark) : '') + '</p>').join('') : '<p class="text-xs text-gray-400">None.</p>');
$('pfView').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
        if (requestId !== staffProfileRequestId) return;
        $('pfView').innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Could not load the complete student profile: ' +
            esc(e.message) + ' <button type="button" class="pf-retry-profile ml-2 underline font-bold" data-enrollment="' +
            esc(enr) + '">Retry</button></div>';
        showError(e.message);
    }
}

$('staffProfilePanel').addEventListener('click', async e => {
    const retryProfile = e.target.closest('.pf-retry-profile');
    const view = e.target.closest('.pf-view'), rv = e.target.closest('.pf-rv'), fv = e.target.closest('.pf-fv');
    if (retryProfile) return openStaffProfile(retryProfile.dataset.enrollment);
    if (view) { $('pf-enr').value = view.dataset.e; return openStaffProfile(view.dataset.e); }
    const btn = rv || fv;
    if (!btn) return;
    const box = btn.closest(rv ? '[data-rid]' : '[data-fid]');
    const remark = box.querySelector('.pf-rem').value.trim();
    if (btn.dataset.d === 'Rejected' && !remark) return alert('Please write a short reason for rejecting.');
    btn.disabled = true;
    try {
if (rv) { await apiCall('reviewProfileRequest', { id: box.dataset.rid, decision: btn.dataset.d, remark: remark }); await showStaffProfiles(true); }
else { await apiCall('reviewFile', { id: box.dataset.fid, decision: btn.dataset.d, remark: remark }); }
if (pfCurrent) openStaffProfile(pfCurrent);
    } catch (err) { btn.disabled = false; alert('Error: ' + err.message); }
});
$('pf-enr').addEventListener('keydown', e => { if (e.key === 'Enter') openStaffProfile($('pf-enr').value); });

const PORTAL_RESOURCES = {
    'study-materials': { heading: 'Study Materials', back: 'Study Materials', description: 'Browse public curriculum and available course resources.', action: 'getStudyMaterialsData', loading: 'Loading study materials...' },
    timetable: { heading: 'Timetable', back: 'Timetable', description: 'Department timetable and class schedule.', action: 'getTimetable', loading: 'Syncing data...' },
    events: { heading: 'JNCT CSE-AI&DS EVENTS', back: 'Events', description: 'Department events, activities, and announcements.', action: 'getEvents', loading: 'Loading departmental records...' },
    projects: { heading: 'Projects', back: 'Project', description: 'Projects and student work from the department.', action: 'getProjects', loading: 'Syncing data...' },
    'scheme-syllabus': { heading: 'Scheme and Syllabus', back: 'Scheme and Syllabus', description: 'Program scheme and syllabus documents.', action: 'getPublicStudyResources', loading: 'Loading scheme and syllabus...' },
    'academic-calendar': { heading: 'Academic Calendar', back: 'Academic Calendar', description: 'Academic sessions, semester schedules, and calendar links.', action: 'getAcademicCalendar', loading: 'Syncing data...' },
    'training-placement': { heading: 'Training & Placement', back: 'T & P', description: 'Training, placement, and career resources.', action: 'getPortalResources', section: 'training-placement', loading: 'Loading training and placement resources...' },
    'co-po-pso': { heading: 'CO-PO-PSO', back: 'CO-PO-PSO', description: 'Course and program outcome information.', action: 'getPortalResources', section: 'co-po-pso', loading: 'Loading program outcomes...' }
};
const PORTAL_EVENT_CATEGORIES = ['Seminars', 'Workshops & Symposia', 'Academic Defenses', 'Innovation & Hackathons', 'Student Activities'];
let portalEventItems = [];
let portalEventPeriod = 'upcoming';
let portalEventCategory = '';
let portalStudyState = { semester: '1', subjectCode: '', view: 'subjects' };
const STUDY_VISITOR_STORAGE_KEY = 'jnct_study_visitor_v2';
const STUDY_VISITOR_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let studyVisitorProfileMemory = null;
const PORTAL_THEME_STORAGE_KEY = 'jnct_public_portal_theme_v1';

function applyPortalTheme(theme, persist) {
    const selectedTheme = theme === 'dark' ? 'dark' : 'light';
    const dark = selectedTheme === 'dark';
    document.documentElement.dataset.portalTheme = selectedTheme;
    ['portalThemeToggle', 'dashboardThemeToggle'].forEach(id => {
        const button = $(id);
        if (!button) return;
        const label = dark ? 'Light mode' : 'Dark mode';
        button.setAttribute('aria-label', 'Switch to ' + (dark ? 'light' : 'dark') + ' mode');
        button.setAttribute('aria-pressed', String(dark));
        button.title = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode';
        button.innerHTML = '<i class="fas fa-' + (dark ? 'sun' : 'moon') +
            '" aria-hidden="true"></i><span>' + label + '</span>';
    });
    if (!persist) return;
    try {
        localStorage.setItem(PORTAL_THEME_STORAGE_KEY, selectedTheme);
    } catch (error) {
        showError('Theme preference could not be saved: ' + String(error && error.message || error));
    }
}

function initializePortalTheme() {
    let theme = 'light';
    try {
        theme = localStorage.getItem(PORTAL_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch (error) {
        showError('Theme preference could not be loaded: ' + String(error && error.message || error));
    }
    applyPortalTheme(theme, false);
}

function togglePortalTheme() {
    const currentTheme = document.documentElement.dataset.portalTheme === 'dark' ? 'dark' : 'light';
    applyPortalTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
}

function setPortalElementHidden(id, hidden) {
    const element = $(id);
    if (!element) return null;
    element.classList.toggle('hidden', Boolean(hidden));
    return element;
}

function showHomeLanding() {
    portalResourceRequestId++;
    activePortalResource = '';
    setPortalElementHidden('dashboardScreen', true);
    setPortalElementHidden('loginScreen', true);
    setPortalElementHidden('homeScreen', false);
    setPortalElementHidden('homeView', false);
    setPortalElementHidden('portalLauncherView', true);
    setPortalElementHidden('portalResourceView', true);
    setPortalElementHidden('homeCredits', true);
    setPortalElementHidden('popup', true);
    setPortalElementHidden('studyVisitorModal', true);
    [
        'welcomePanel', 'pwdPanel', 'adminPanel', 'facultyPanel', 'staffSubjectPanel',
        'fdprPanel', 'staffAnnPanel', 'tasksPanel', 'studentPerformancePanel',
        'myCoursesPanel', 'studentAnnPanel', 'mentorPanel', 'studentSubjectPanel',
        'studentListPanel', 'studentProfilePanel', 'staffProfilePanel', 'loading'
    ].forEach(id => setPortalElementHidden(id, true));
    if (document.body) document.body.style.overflow = '';
    try { window.scrollTo({ top: 0, behavior: 'auto' }); }
    catch (error) { console.warn('Could not reset portal scroll after returning home.', error); }
}

function showPortalLauncher() {
    portalResourceRequestId++;
    setPortalElementHidden('dashboardScreen', true);
    setPortalElementHidden('loginScreen', true);
    setPortalElementHidden('homeScreen', false);
    setPortalElementHidden('homeView', true);
    setPortalElementHidden('portalLauncherView', false);
    setPortalElementHidden('portalResourceView', true);
    setPortalElementHidden('homeCredits', false);
    setPortalElementHidden('popup', true);
    if (document.body) document.body.style.overflow = '';
    try { window.scrollTo({ top: 0, behavior: 'auto' }); }
    catch (error) { console.warn('Could not reset portal scroll after opening the launcher.', error); }
}

function showLmsLogin() {
    portalResourceRequestId++;
    setPortalElementHidden('homeScreen', true);
    setPortalElementHidden('dashboardScreen', true);
    setPortalElementHidden('loginScreen', false);
    try { window.scrollTo({ top: 0, behavior: 'auto' }); }
    catch (error) { console.warn('Could not reset portal scroll before login.', error); }
    const loginId = $('loginId');
    if (loginId && typeof loginId.focus === 'function') loginId.focus();
}

function portalResponseItems(response) {
    if (Array.isArray(response)) return response;
    if (!response || typeof response !== 'object') return [];
    if (Array.isArray(response.items)) return response.items;
    if (Array.isArray(response.records)) return response.records;
    if (Array.isArray(response.events)) return response.events;
    if (Array.isArray(response.projects)) return response.projects;
    if (Array.isArray(response.timetable)) return response.timetable;
    if (Array.isArray(response.calendar)) return response.calendar;
    if (Array.isArray(response.schemes)) return response.schemes;
    if (Array.isArray(response.schemeSyllabus)) return response.schemeSyllabus;
    if (Array.isArray(response.data)) return response.data;
    return normalizeListResponse(response);
}

function portalResourceHasItems(key, response) {
    if (key === 'study-materials' && typeof normalizePortalStudyMaterials === 'function') {
        return Boolean(response && typeof response === 'object'
            && ['subjects', 'materials', 'general', 'mentors', 'hod', 'items', 'schemeSyllabus']
                .some(name => responseSection(response, [name]) !== undefined));
    }
    if (key === 'scheme-syllabus' && response && Array.isArray(response.schemeSyllabus)) return true;
    return portalResponseItems(response).length > 0;
}

async function requestPortalResource(key) {
    const config = PORTAL_RESOURCES[key];
    const attempts = [];
    if (key === 'study-materials') {
        attempts.push({ action: 'getStudyMaterialsData' });
        attempts.push({ action: 'getPublicStudyResources' });
    } else {
        if (config.action !== 'getPortalResources') attempts.push({ action: config.action });
        attempts.push({ action: 'getPortalResources', payload: { section: config.section || key } });
    }
    let lastError = null, emptyResponse = null, emptyAction = '';
    for (let i = 0; i < attempts.length; i++) {
        const attempt = attempts[i];
        try {
            const response = await apiCall(attempt.action, attempt.payload, { portal: true });
            if (portalResourceHasItems(key, response)) return { response: response, action: attempt.action };
            if (emptyResponse === null) {
                emptyResponse = response;
                emptyAction = attempt.action;
            }
        } catch (error) {
            lastError = error;
            if (error && error.transient) throw error;
        }
    }
    if (emptyResponse !== null) return { response: emptyResponse, action: emptyAction, fallbackError: lastError };
    throw lastError || new Error('The resource endpoint returned no response.');
}

async function showPortalResource(key, focusSearch, skipVisitorTracking) {
    const config = PORTAL_RESOURCES[key];
    if (!config) return showPortalLauncher();
    activePortalResource = key;
    const requestId = ++portalResourceRequestId;
    $('dashboardScreen').classList.add('hidden');
    $('loginScreen').classList.add('hidden');
    $('homeScreen').classList.remove('hidden');
    $('homeView').classList.add('hidden');
    $('portalLauncherView').classList.add('hidden');
    $('portalResourceView').classList.remove('hidden');
    $('homeCredits').classList.add('hidden');
    const isStudyMaterials = key === 'study-materials';
    $('portalResourceBackRow').classList.toggle('hidden', isStudyMaterials);
    $('portalGenericResourceHeading').classList.toggle('hidden', isStudyMaterials);
    $('studyPortalHeader').classList.toggle('hidden', !isStudyMaterials);
    $('studyPortalFooter').classList.toggle('hidden', !isStudyMaterials);
    $('portalResourceHeading').innerText = config.heading;
    $('portalResourceDescription').innerText = config.description;
    $('portalResourceBack').innerText = '< ' + config.back;
    if (isStudyMaterials) updateStudyVisitorGreeting();
    $('portalResourceLoadingText').innerText = config.loading;
    $('portalResourceLoading').classList.remove('hidden');
    $('portalResourceMessage').classList.add('hidden');
    $('portalResourceMessage').innerHTML = '';
    $('portalResourceContent').className = key === 'study-materials' ? 'study-portal-content' : '';
    $('portalResourceContent').innerHTML = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (isStudyMaterials) {
        initializeStudyVisitor(skipVisitorTracking);
        if (!getStudyVisitorProfile()) {
            $('portalResourceLoading').classList.add('hidden');
            return;
        }
        if (portalStudyMaterialsCache) renderPortalStudyMaterials(portalStudyMaterialsCache);
    }
    if (focusSearch) setTimeout(() => {
        const search = $('portalStudySearch');
        if (search) search.focus({ preventScroll: true });
    }, 0);
    try {
        const result = await requestPortalResource(key);
        if (requestId !== portalResourceRequestId || activePortalResource !== key) return;
        $('portalResourceLoading').classList.add('hidden');
        if (key === 'study-materials') {
            portalStudyMaterialsCache = result.response;
            renderPortalStudyMaterials(result.response);
        } else {
            renderPortalResource(key, result.response, result.action);
        }
        if (result.action !== config.action && key !== 'study-materials') {
            showPortalResourceNotice('Showing data returned by the portal-resources fallback.');
        }
    } catch (error) {
        if (requestId !== portalResourceRequestId || activePortalResource !== key) return;
        $('portalResourceLoading').classList.add('hidden');
        if (key === 'study-materials') {
            renderPortalStudyMaterials({ schemeSyllabus: [], materials: [] });
            showPortalResourceNotice('Study material data could not be loaded: ' + portalErrorDetail(error));
            return;
        }
        if (key === 'scheme-syllabus') {
            renderPortalSchemes([]);
            showPortalResourceNotice('Scheme and syllabus data could not be loaded: ' + portalErrorDetail(error));
            return;
        }
        if (key === 'events') {
            portalEventItems = [];
            portalEventPeriod = 'upcoming';
            portalEventCategory = '';
            renderPortalEvents();
            showPortalResourceNotice('Live event records could not be loaded: ' + portalErrorDetail(error));
            return;
        }
        if (key === 'co-po-pso') {
            renderPortalResource(key, { items: [] });
            showPortalResourceNotice('Live outcome mappings could not be loaded; showing the department outcomes configured on the Home view.');
            return;
        }
        $('portalResourceContent').innerHTML = '<div class="bg-white border border-amber-200 rounded-xl p-5"><h3 class="font-bold text-gray-800">Resource data is unavailable</h3><p class="text-sm text-gray-600 mt-2">' +
            esc(error && error.message ? error.message : 'The connected backend did not return this resource.') +
            '</p><div class="flex flex-wrap gap-3 mt-4"><button type="button" class="bg-blue-700 text-white px-4 py-2 rounded-lg font-bold" onclick="showPortalResource(\'' + key + '\')">Retry</button><button type="button" class="bg-gray-100 text-gray-700 px-4 py-2 rounded-lg font-bold" onclick="showLmsLogin()">Open LMS</button></div></div>';
    } finally {
        $('portalResourceLoading').classList.add('hidden');
    }
}

function showPortalResourceNotice(message) {
    $('portalResourceMessage').innerText = message;
    $('portalResourceMessage').classList.remove('hidden');
}

function portalErrorDetail(error) {
    const message = error && error.message ? error.message : 'the backend is unavailable';
    return String(message).replace(/[.!?]+$/, '') + '.';
}

function portalValue(item, names) {
    if (!item || typeof item !== 'object') return '';
    if (typeof subjectField === 'function') return subjectField(item, names);
    const keys = Object.keys(item);
    for (let i = 0; i < names.length; i++) {
        const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
        const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
        const value = key === undefined ? '' : item[key];
        if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
    }
    return '';
}

function portalResourceLink(item) {
    return portalValue(item, ['link', 'url', 'driveUrl', 'driveLink', 'googleDriveLink', 'fileUrl', 'fileLink', 'documentUrl', 'resourceLink', 'hyperlink']);
}

function portalEmptyState(message) {
    return '<div class="bg-white border border-gray-200 rounded-xl p-6 text-center"><i class="fas fa-folder-open text-3xl text-gray-300" aria-hidden="true"></i><p class="text-gray-600 font-semibold mt-3">' +
        esc(message) + '</p></div>';
}

function renderPortalResource(key, response, action) {
    if (key === 'study-materials') return renderPortalStudyMaterials(response);
    const items = portalResponseItems(response).filter(item => item && typeof item === 'object');
    if (key === 'timetable') return renderPortalTimetable(items);
    if (key === 'events') {
        portalEventItems = items;
        portalEventPeriod = 'upcoming';
        portalEventCategory = '';
        return renderPortalEvents();
    }
    if (key === 'projects') return renderPortalCards(items, 'No project records are available yet.');
    if (key === 'scheme-syllabus') {
        const schemes = response && Array.isArray(response.schemeSyllabus) ? response.schemeSyllabus : items;
        return renderPortalSchemes(schemes);
    }
    if (key === 'academic-calendar') return renderPortalCards(items, 'No academic calendar records are available yet.');
    if (key === 'training-placement') return renderPortalCards(items, 'Training and placement information is not available yet.');
    if (key === 'co-po-pso') {
        $('portalResourceContent').innerHTML = items.length
            ? renderPortalCards(items, 'No outcome records are available yet.')
            : $('programOutcomes').innerHTML;
    }
}

function getStudyVisitorProfile() {
    try {
        const stored = localStorage.getItem(STUDY_VISITOR_STORAGE_KEY);
        const profile = JSON.parse(stored || 'null');
        if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return studyVisitorProfileMemory;
        const cleanProfile = {
            name: String(profile.name || '').trim(),
            college: String(profile.college || '').trim(),
            email: String(profile.email || '').trim()
        };
        if (!cleanProfile.name || !cleanProfile.college || !STUDY_VISITOR_EMAIL_PATTERN.test(cleanProfile.email)) {
            return studyVisitorProfileMemory;
        }
        if (stored !== JSON.stringify(cleanProfile)) {
            localStorage.setItem(STUDY_VISITOR_STORAGE_KEY, JSON.stringify(cleanProfile));
        }
        studyVisitorProfileMemory = cleanProfile;
        return cleanProfile;
    } catch (_) {
        return studyVisitorProfileMemory;
    }
}

function updateStudyVisitorGreeting() {
    const profile = getStudyVisitorProfile();
    $('studyVisitorGreeting').innerText = profile
        ? 'Hi, ' + profile.name + ' · ' + profile.email
        : 'Hi, visitor';
    $('studyVisitorChangeDetails').innerText = profile ? 'Edit details' : 'Add details';
}

function openStudyVisitorProfile(profile) {
    const saved = profile || getStudyVisitorProfile();
    $('studyVisitorName').value = saved && saved.name || '';
    $('studyVisitorCollege').value = saved && saved.college || '';
    $('studyVisitorEmail').value = saved && saved.email || '';
    $('studyVisitorMessage').innerText = '';
    $('studyVisitorMessage').classList.add('hidden');
    $('studyVisitorCancel').classList.toggle('hidden', !saved);
    $('studyVisitorTitle').innerText = saved ? 'Update Visitor Registration' : 'Visitor Registration Required';
    $('studyVisitorSubmitText').innerText = saved ? 'Save details' : 'Register & Continue';
    $('studyVisitorModal').classList.remove('hidden');
    if (!saved) $('studyVisitorName').focus();
}

function editStudyVisitorProfile() {
    openStudyVisitorProfile(getStudyVisitorProfile());
}

function closeStudyVisitorProfile() {
    if (getStudyVisitorProfile()) $('studyVisitorModal').classList.add('hidden');
}

async function submitStudyVisitorProfile(event) {
    event.preventDefault();
    $('studyVisitorMessage').classList.add('hidden');
    const profile = {
        name: $('studyVisitorName').value.trim(),
        college: $('studyVisitorCollege').value.trim(),
        email: $('studyVisitorEmail').value.trim()
    };
    const invalidField = !profile.name ? 'studyVisitorName'
        : !profile.college ? 'studyVisitorCollege'
        : !profile.email || !STUDY_VISITOR_EMAIL_PATTERN.test(profile.email) ? 'studyVisitorEmail'
        : '';
    if (invalidField) {
        const message = invalidField === 'studyVisitorName' ? 'Enter your name to continue.'
            : invalidField === 'studyVisitorCollege' ? 'Enter your college name to continue.'
            : 'Enter a valid email address to continue.';
        $('studyVisitorMessage').innerText = message;
        $('studyVisitorMessage').classList.remove('hidden');
        $(invalidField).focus();
        return;
    }
    const button = $('studyVisitorSubmit');
    const previous = getStudyVisitorProfile();
    button.disabled = true;
    $('studyVisitorSubmitText').innerText = 'Saving...';
    try {
        await saveStudyVisitorRegistration(profile);
        studyVisitorProfileMemory = profile;
        try {
            localStorage.setItem(STUDY_VISITOR_STORAGE_KEY, JSON.stringify(profile));
        } catch (_) {
            // The registration is recorded; retain the profile in memory if storage is blocked.
        }
        updateStudyVisitorGreeting();
        $('studyVisitorModal').classList.add('hidden');
        $('portalResourceMessage').classList.add('hidden');
        if (!previous && activePortalResource === 'study-materials') {
            showPortalResource('study-materials', false, true);
        }
    } catch (error) {
        $('studyVisitorMessage').innerText = 'Registration could not be completed: ' +
            portalErrorDetail(error);
        $('studyVisitorMessage').classList.remove('hidden');
    } finally {
        button.disabled = false;
        $('studyVisitorSubmitText').innerText = previous ? 'Save details' : 'Register & Continue';
    }
}

async function saveStudyVisitorRegistration(profile) {
    const timestamp = formatStudyVisitorTimestamp();
    const result = await apiRegisterStudyVisitor({
        name: profile.name,
        college: profile.college,
        email: profile.email,
        lastSeen: timestamp,
        timestamp: timestamp
    });
    if (!result || typeof result !== 'object'
        || !(result.success === true || result.ok === true || result.status === 'success')) {
        throw new Error(result && result.message || 'The server did not confirm your registration.');
    }
}

async function recordStudyVisitorVisit(profile) {
    try {
        await saveStudyVisitorRegistration(profile);
    } catch (error) {
        showPortalResourceNotice('Your registered details could not be synchronized with the portal: ' + portalErrorDetail(error));
    }
}

function initializeStudyVisitor(skipVisitTracking) {
    const profile = getStudyVisitorProfile();
    if (profile && profile.name && profile.college && profile.email) {
        if (!skipVisitTracking) recordStudyVisitorVisit(profile);
    } else {
        openStudyVisitorProfile(null);
    }
}

$('studyVisitorForm').addEventListener('submit', submitStudyVisitorProfile);
$('studyVisitorModal').addEventListener('click', event => {
    if (event.target === $('studyVisitorModal') && !getStudyVisitorProfile()) {
        $('studyVisitorMessage').innerText = 'Registration is required before you can access Study Materials.';
        $('studyVisitorMessage').classList.remove('hidden');
    }
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('studyVisitorModal').classList.contains('hidden')
        && !getStudyVisitorProfile()) {
        event.preventDefault();
    }
});

function getCachedPortalStudyMaterials() {
    return portalStudyMaterialsCache || { subjects: [], materials: [], general: [], mentors: [], hod: [] };
}

function portalStudyRows(value, context, depth) {
    context = context || {};
    depth = depth || 0;
    if (depth > 8 || value == null) return [];
    if (Array.isArray(value)) {
        return value.reduce((rows, item) => rows.concat(portalStudyRows(item, context, depth + 1)), []);
    }
    if (typeof value !== 'object') return [];
    if (portalValue(value, ['code', 'subjectCode', 'subjectName', 'name', 'fullName', 'mentorName', 'facultyName', 'title', 'email'])) {
        return [Object.assign({}, context, value)];
    }
    return Object.keys(value).reduce((rows, key) => {
        const nextContext = Object.assign({}, context);
        const semester = key.match(/^(?:sem(?:ester)?\s*)?([1-8])(?:st|nd|rd|th)?$/i);
        if (semester) nextContext.semester = semester[1];
        else if (!nextContext.subjectCode && /^[A-Z]{1,8}\d{2,5}$/.test(normCode(key))) nextContext.subjectCode = key;
        return rows.concat(portalStudyRows(value[key], nextContext, depth + 1));
    }, []);
}

function portalStoredMentorResponses() {
    const actions = ['getStudyMaterialsData', 'getMentorsAndHod', 'getMentors', 'bootstrap'];
    return Object.keys(store)
        .filter(key => actions.some(action => key === action || key.indexOf(action + '_') === 0))
        .map(key => store[key]);
}

function portalMentorRowsFromResponses(responses) {
    const rows = [];
    const visited = [];
    function collect(value, depth) {
        if (depth > 8 || value == null) return;
        if (Array.isArray(value)) {
            rows.push.apply(rows, portalStudyRows(value));
            return;
        }
        if (typeof value !== 'object' || visited.indexOf(value) >= 0) return;
        visited.push(value);
        Object.keys(value).forEach(key => {
            const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (normalized === 'mentors' || normalized === 'mentor') {
                rows.push.apply(rows, portalStudyRows(value[key]));
            } else if (['data', 'result', 'bootstrap', 'getmentors', 'getmentorsandhod', 'getstudymaterialsdata']
                .indexOf(normalized) >= 0) {
                collect(value[key], depth + 1);
            }
        });
    }
    responses.forEach(response => collect(response, 0));
    const merged = [];
    rows.forEach(row => {
        const semester = portalStudySemesterNorm(portalValue(row, [
            'sem', 'semester', 'semesterNo', 'semNo', 'mentorSemester'
        ]));
        const email = portalValue(row, ['email', 'facultyEmail']).toLowerCase();
        const name = normCode(portalValue(row, ['name', 'mentorName', 'facultyName', 'fullName']));
        const index = merged.findIndex(existing => {
            const existingSemester = portalStudySemesterNorm(portalValue(existing, [
                'sem', 'semester', 'semesterNo', 'semNo', 'mentorSemester'
            ]));
            const existingEmail = portalValue(existing, ['email', 'facultyEmail']).toLowerCase();
            const existingName = normCode(portalValue(existing, ['name', 'mentorName', 'facultyName', 'fullName']));
            return semester === existingSemester && (
                (email && existingEmail && email === existingEmail)
                || ((!email || !existingEmail) && name && existingName && name === existingName)
            );
        });
        if (index < 0) {
            merged.push(Object.assign({}, row));
            return;
        }
        Object.keys(row).forEach(key => {
            const value = row[key];
            if (value !== undefined && value !== null && String(value).trim()
                && (merged[index][key] === undefined || merged[index][key] === null || !String(merged[index][key]).trim())) {
                merged[index][key] = value;
            }
        });
    });
    return merged;
}

async function ensurePortalMentorsForSemester(semester) {
    const matchesSemester = row => portalStudySemesterNorm(portalValue(row, [
        'sem', 'semester', 'semesterNo', 'semNo', 'mentorSemester'
    ])) === semester;
    const availableRows = () => portalMentorRowsFromResponses(
        [portalStudyMaterialsCache].concat(portalStoredMentorResponses())
    );
    if (availableRows().some(matchesSemester)) return;

    const errors = [];
    for (const action of ['getMentorsAndHod', 'getMentors']) {
        try {
            const response = await load(action, false, { sem: semester });
            if (portalMentorRowsFromResponses([response]).some(matchesSemester)) return;
        } catch (error) {
            if (!error.actionUnsupported) errors.push(error.message);
        }
    }
    if (errors.length) {
        showPortalResourceNotice('Mentor information could not be refreshed: ' + errors.join('; '));
    }
}

function portalStudyCategory(value) {
    const key = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const categories = {
        lectureplan: 'Lecture Plan',
        subjectnotes: 'Subject Notes',
        notes: 'Subject Notes',
        assignments: 'Assignments',
        assignment: 'Assignments',
        importantlinks: 'Important Links',
        importantlink: 'Important Links',
        questionbank: 'Important Links',
        links: 'Important Links',
        labrecord: 'Lab Record',
        lab: 'Lab Record',
        quizzes: 'Quizzes',
        quiz: 'Quizzes',
        rgpvpapers: 'RGPV Papers',
        rgpvpaper: 'RGPV Papers',
        rgpvoldpapers: 'RGPV Papers',
        rgpvoldpaper: 'RGPV Papers',
        rgpvquestionpapers: 'RGPV Papers',
        pyq: 'RGPV Papers',
        oldpaper: 'RGPV Papers',
        papers: 'RGPV Papers',
        paper: 'RGPV Papers'
    };
    return categories[key] || '';
}

function normalizePublicStudyData(response) {
    let source = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    if (!['subjects', 'materials', 'general', 'mentors', 'hod', 'items']
        .some(name => responseSection(source, [name]) !== undefined)) {
        const nested = responseSection(source, ['data']);
        if (nested && typeof nested === 'object') source = nested;
    }
    let subjects = portalStudyRows(responseSection(source, ['subjects']));
    let materials = responseSection(source, ['materials']);
    if (materials === undefined) materials = responseSection(source, ['items']);
    if (materials === undefined) {
        const legacy = typeof normalizePortalStudyMaterials === 'function'
            ? normalizePortalStudyMaterials(source)
            : {};
        materials = legacy.items || legacy.materials || [];
        if (!subjects.length) subjects = portalStudyRows(legacy.subjects);
    }
    subjects = subjects.map(subject => Object.assign({}, subject, {
        code: portalValue(subject, ['subjectCode', 'subject_code', 'code', 'courseCode', 'id']),
        name: portalValue(subject, ['subjectName', 'name', 'title', 'courseTitle']) ||
            portalValue(subject, ['subjectCode', 'subject_code', 'code', 'courseCode', 'id']),
        semester: portalValue(subject, ['semester', 'sem', 'semesterNo', 'semNo'])
    })).filter(subject => subject.code || subject.name);
    const records = [];
    const visited = [];
    function collect(value, context, depth) {
        if (depth > 8 || value == null) return;
        if (Array.isArray(value)) {
            value.forEach(item => collect(item, context, depth + 1));
            return;
        }
        if (typeof value !== 'object' || visited.indexOf(value) >= 0) return;
        visited.push(value);
        const category = portalValue(value, ['category', 'type', 'section']) || context.category || '';
        const link = portalResourceLink(value);
        const title = portalValue(value, ['topic', 'title', 'fileName', 'documentName', 'name']);
        if (link || (category && title)) {
            records.push(Object.assign({}, context, value, {
                category: portalStudyCategory(category) || category,
                subjectCode: portalValue(value, ['subjectCode', 'subject_code', 'code', 'courseCode']) || context.subjectCode || '',
                subjectName: portalValue(value, ['subjectName', 'courseTitle']) || context.subjectName || '',
                semester: portalValue(value, ['semester', 'sem', 'semesterNo', 'semNo']) || context.semester || ''
            }));
            return;
        }
        Object.keys(value).forEach(key => {
            const matchingSubject = subjects.find(subject =>
                normCode(subject.code) === normCode(key)
                || String(subject.name || '').toLowerCase() === key.toLowerCase());
            const categoryName = portalStudyCategory(key);
            const semMatch = key.match(/^(?:sem(?:ester)?\s*)?([1-8])(?:st|nd|rd|th)?$/i);
            const nextContext = Object.assign({}, context);
            if (matchingSubject) {
                nextContext.subjectCode = matchingSubject.code;
                nextContext.subjectName = matchingSubject.name;
                nextContext.semester = matchingSubject.semester;
            } else if (categoryName) {
                nextContext.category = categoryName;
            } else if (semMatch) {
                nextContext.semester = semMatch[1];
            } else if (!nextContext.subjectCode && /^[A-Z]{1,8}\d{2,5}$/.test(normCode(key))) {
                nextContext.subjectCode = key;
            }
            collect(value[key], nextContext, depth + 1);
        });
    }
    collect(materials, {}, 0);
    subjects.forEach(subject => {
        const nestedMaterials = responseSection(subject, ['materials', 'files', 'resources']);
        if (nestedMaterials !== undefined) collect(nestedMaterials, {
            subjectCode: subject.code,
            subjectName: subject.name,
            semester: subject.semester
        }, 0);
    });
    subjects.forEach(subject => {
        if (subject.semester) return;
        const code = String(subject.code || '').toUpperCase();
        const matchingMaterial = records.find(item =>
            normCode(portalValue(item, ['subjectCode', 'subject_code', 'code', 'courseCode'])) === normCode(code)
            && String(portalValue(item, ['semester', 'sem']) || '').replace(/[^0-9]/g, ''));
        const materialSemester = matchingMaterial && portalValue(matchingMaterial, ['semester', 'sem']);
        const codeSemester = code.match(/^[A-Z]{1,8}[-_ ]?([1-8])\d{2,}/);
        subject.semester = materialSemester || (codeSemester ? codeSemester[1] : '');
    });
    const generalSource = responseSection(source, ['general']);
    const general = portalStudyRows(generalSource);
    let mentors = portalMentorRowsFromResponses([response].concat(portalStoredMentorResponses()));
    let hod = portalStudyRows(responseSection(source, ['hod', 'hods']));
    if (!mentors.length) {
        mentors = portalStudyRows(responseSection(generalSource, ['mentors', 'mentor', 'mentorinformation']));
        if (!mentors.length) mentors = general.filter(person => /mentor/i.test(portalValue(person, ['role', 'designation', 'type'])));
    }
    if (!hod.length) {
        hod = portalStudyRows(responseSection(generalSource, ['hod', 'hods', 'hodinformation']));
        if (!hod.length) hod = general.filter(person => /\bhod\b|head of department/i.test(portalValue(person, ['role', 'designation', 'type'])));
    }
    return { subjects: subjects, materials: records, general: general, mentors: mentors, hod: hod };
}

function portalStudyInitials(name) {
    const cleanName = String(name || '').replace(/^(professor|prof|dr|mr|mrs|ms)\.?\s+/i, '').trim();
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function renderPortalStudyPerson(person, role) {
    const name = portalValue(person, ['name', 'fullName', 'mentorName', 'facultyName']) || 'Class Mentor';
    const email = portalValue(person, ['email', 'facultyEmail']);
    const phone = portalValue(person, ['phone', 'mobile', 'contactNumber']);
    const cabin = portalValue(person, ['cabin', 'room', 'office']);
    const emailMarkup = email
        ? '<a href="mailto:' + esc(email) + '">' + esc(email) + '</a>'
        : '';
    const phoneMarkup = phone
        ? '<p class="study-profile-detail"><i class="fas fa-phone" aria-hidden="true"></i><span>' + esc(phone) + '</span></p>'
        : '';
    const cabinMarkup = cabin
        ? '<p class="study-profile-detail"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><span>' + esc(cabin) + '</span></p>'
        : '';
    const qualification = portalValue(person, ['qualification', 'qualifications']);
    const message = portalValue(person, ['message', 'note', 'about']);
    const extraDetails = role === 'Head of Department'
        ? [qualification ? '<p class="study-profile-extra"><strong>Qualification</strong> ' + esc(qualification) + '</p>' : '',
            message ? '<p class="study-profile-extra"><strong>Message</strong> ' + esc(message) + '</p>' : ''].join('')
        : '';
    const roleLabel = role === 'Head of Department' ? 'HEAD OF DEPARTMENT' : 'CLASS MENTOR';
    const searchText = [name, roleLabel, email, phone, cabin, qualification, message].join(' ');
    return '<article class="study-profile-card" data-study-item data-search="' + esc(searchText) + '">' +
        '<div class="study-profile-avatar" aria-hidden="true">' + esc(portalStudyInitials(name)) + '</div>' +
        '<div class="study-profile-body"><span class="study-profile-role">' + roleLabel + '</span>' +
        '<h3>' + esc(name) + '</h3>' + (emailMarkup ? '<p class="study-profile-email">' + emailMarkup + '</p>' : '') +
        phoneMarkup + cabinMarkup + extraDetails + '</div></article>';
}

function portalStudySemesterNorm(value) {
    return String(value == null ? '' : value).replace(/[^0-9]/g, '');
}

function portalStudyDisplayName(subject) {
    const name = String(subject && subject.name || '').trim();
    const code = normCode(subject && subject.code);
    if (!code || !name) return name;
    let matched = 0, index = 0;
    while (index < name.length && matched < code.length) {
        const character = name.charAt(index);
        if (/[A-Za-z0-9]/.test(character)) {
            if (character.toUpperCase() !== code.charAt(matched)) return name;
            matched++;
        }
        index++;
    }
    if (matched !== code.length || (index < name.length && /[A-Za-z0-9]/.test(name.charAt(index)))) return name;
    const remainder = name.slice(index).replace(/^[\s.:|/_-]+/, '').trim();
    return remainder || (normCode(name) === code ? '' : name);
}

function renderPortalStudyMaterials(response) {
    const data = normalizePublicStudyData(response || getCachedPortalStudyMaterials());
    portalStudyMaterialsCache = response || portalStudyMaterialsCache;
    const searchValue = $('portalStudySearch') ? $('portalStudySearch').value : '';
    const derivedSubjects = data.subjects.slice();
    data.materials.forEach(item => {
        const code = portalValue(item, ['subjectCode', 'subject_code', 'code']);
        const name = portalValue(item, ['subjectName', 'subject', 'courseTitle']) || code;
        if (!code && !name) return;
        if (!derivedSubjects.some(subject =>
            (normCode(subject.code) && normCode(subject.code) === normCode(code))
            || (name && String(subject.name || '').trim().toLowerCase() === name.trim().toLowerCase()))) {
            derivedSubjects.push({
                code: code || name,
                name: name,
                semester: portalValue(item, ['semester', 'sem'])
            });
        }
    });
    const semester = portalStudySemesterNorm(portalStudyState.semester) || '1';
    const subjects = derivedSubjects.filter(subject => {
        const sem = portalStudySemesterNorm(subject.semester);
        return !sem || sem === semester;
    });
    if (!subjects.some(subject => normCode(subject.code) === normCode(portalStudyState.subjectCode))) {
        portalStudyState.subjectCode = subjects.length ? String(subjects[0].code) : '';
    }
    const selected = subjects.find(subject => normCode(subject.code) === normCode(portalStudyState.subjectCode));
    const names = ['Subject Notes', 'Important Links', 'Lab Record', 'Quizzes', 'RGPV Papers'];
    let mainContent = '';
    if (portalStudyState.view === 'mentor' || portalStudyState.view === 'hod') {
        let people = portalStudyState.view === 'mentor' ? data.mentors : data.hod;
        if (portalStudyState.view === 'mentor') {
            people = people.filter(person => {
                const personSem = portalStudySemesterNorm(portalValue(person, [
                    'semester', 'sem', 'semesterNo', 'semNo', 'mentorSemester'
                ]));
                return personSem === semester;
            });
        } else {
            const primaryHod = people.find(person =>
                /\bhod\b|head of department/i.test(portalValue(person, ['role', 'designation', 'type']))) || people[0];
            people = primaryHod ? [primaryHod] : [];
        }
        const role = portalStudyState.view === 'mentor' ? 'Class Mentor' : 'Head of Department';
        const emptyMessage = portalStudyState.view === 'mentor'
            ? 'Class Mentor Information is not available yet.'
            : 'Head of Department information is not available yet.';
        const heading = portalStudyState.view === 'mentor'
            ? 'Mentor Information - ' + semester + (semester === '1' ? 'st' : semester === '2' ? 'nd' : semester === '3' ? 'rd' : 'th') + ' Semester'
            : 'HOD Information';
        const subtitle = portalStudyState.view === 'mentor'
            ? 'Your class mentor and teacher. Contact them for guidance and leave requests.'
            : 'Head of Department contact and profile information.';
        mainContent = '<div class="study-main-heading"><h2>' + esc(heading) + '</h2><p>' + esc(subtitle) + '</p></div>' +
            (people.length ? '<div class="study-profile-list">' + people.map(person =>
                renderPortalStudyPerson(Object.assign({}, person, {
                    role: portalValue(person, ['role', 'designation', 'desig']) || role
                }), role)).join('') + '</div>'
                : portalEmptyState(emptyMessage));
    } else if (!selected) {
        mainContent = portalEmptyState('No subjects are assigned to this semester yet.');
    } else {
        const code = normCode(selected.code);
        const subjectName = String(selected.name || '').toLowerCase();
        const materialRows = data.materials.filter(item => {
            const itemCode = normCode(portalValue(item, ['subjectCode', 'subject_code', 'code', 'courseCode']));
            const itemName = portalValue(item, ['subjectName', 'subject', 'courseTitle']).toLowerCase();
            const itemSemester = portalStudySemesterNorm(portalValue(item, [
                'semester', 'sem', 'semesterNo', 'semNo'
            ]));
            const semesterMatches = !itemSemester || itemSemester === semester;
            return semesterMatches && (
                (itemCode && itemCode === code)
                || (itemName && itemName === subjectName && (!itemCode || itemCode === code))
                || (!itemCode && !itemName && subjects.length === 1)
            );
        });
        const displayName = portalStudyDisplayName(selected);
        const facultyName = portalValue(selected, ['facultyName', 'faculty', 'teacherName', 'instructorName']);
        const subjectHeading = [selected.code, displayName].filter(Boolean).join(' - ');
        mainContent = '<div class="study-main-heading"><h2>' + esc(subjectHeading || selected.name || selected.code) + '</h2><p>' +
            (facultyName ? 'Faculty: ' + esc(facultyName) + ' | ' : '') + 'Semester ' + esc(semester) + '</p></div>';
        mainContent += '<div class="study-material-grid">' + names.map(name => {
            const items = materialRows.filter(item => portalStudyCategory(portalValue(item, ['category', 'type'])) === name);
            const searchText = [name].concat(items.map(item =>
                [portalValue(item, ['topic', 'title', 'name', 'fileName']), portalResourceLink(item)].join(' ')
            )).join(' ');
            const links = items.length ? '<ul class="study-material-links">' + items.map(item => {
                const title = portalValue(item, ['topic', 'title', 'name', 'fileName', 'documentName']) || 'Untitled resource';
                const url = safeUrl(portalResourceLink(item));
                return '<li data-study-item data-search="' + esc(title + ' ' + name) + '">' +
                    (url !== '#'
                        ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(title) +
                            ' <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>'
                        : '<span>' + esc(title) + ' <small>Link unavailable</small></span>') + '</li>';
            }).join('') + '</ul>'
                : '<p class="study-material-empty">No files available.</p>';
            return '<section class="study-material-card" data-study-item data-search="' + esc(searchText) + '">' +
                '<h3>' + esc(name) + '</h3>' + links + '</section>';
        }).join('') + '</div>';
    }
    const semesterOptions = Array.from({ length: 8 }, (_, index) => {
        const value = String(index + 1);
        const suffix = value === '1' ? 'st' : value === '2' ? 'nd' : value === '3' ? 'rd' : 'th';
        return '<option value="' + value + '"' + (semester === value ? ' selected' : '') + '>' + value + suffix + ' Semester</option>';
    }).join('');
    const subjectButtons = subjects.length ? subjects.map(subject => {
        const value = String(subject.code || subject.name);
        const displayName = portalStudyDisplayName(subject);
        const relatedText = data.materials.filter(item =>
            normCode(portalValue(item, ['subjectCode', 'subject_code', 'code', 'courseCode'])) === normCode(value)
        ).map(item => [portalValue(item, ['topic', 'title', 'name']), portalValue(item, ['category'])].join(' ')).join(' ');
        return '<button type="button" class="study-portal-nav-button study-portal-subject ' +
            (portalStudyState.view === 'subjects' && normCode(value) === normCode(portalStudyState.subjectCode) ? 'active' : '') +
            '" data-study-subject="' + esc(value) + '" data-search="' + esc(subject.name + ' ' + subject.code + ' ' + relatedText) + '">' +
            '<strong>' + esc(subject.code || displayName) + '</strong>' +
            (displayName ? '<small>' + esc(displayName) + '</small>' : '') + '</button>';
    }).join('') : '<p class="px-3 py-2 text-xs text-gray-500">No subjects found for this semester.</p>';
    const mentorActive = portalStudyState.view === 'mentor';
    const hodActive = portalStudyState.view === 'hod';
    $('portalResourceContent').className = 'study-portal-content';
    $('portalResourceContent').innerHTML = '<div class="study-portal-layout">' +
        '<aside class="study-portal-sidebar">' +
        '<label class="study-sidebar-label" for="portalStudySemester">SEMESTER<select id="portalStudySemester">' + semesterOptions + '</select></label>' +
        '<label class="study-sidebar-label" for="portalStudySearch">SEARCH MATERIALS<input id="portalStudySearch" type="search" placeholder="Search topics..." autocomplete="off" aria-label="Search topics"></label>' +
        '<section class="study-sidebar-section"><h2>GENERAL INFO</h2>' +
        '<button type="button" class="study-portal-nav-button ' + (mentorActive ? 'active' : '') + '" data-study-view="mentor">Mentor Information</button>' +
        '<button type="button" class="study-portal-nav-button ' + (hodActive ? 'active' : '') + '" data-study-view="hod">HOD Information</button></section>' +
        '<section class="study-sidebar-section study-sidebar-subjects"><h2>SUBJECTS</h2><nav>' + subjectButtons + '</nav></section></aside>' +
        '<main class="study-portal-main">' + mainContent +
        '<p id="portalStudyEmpty" class="study-search-empty hidden">No materials match this search.</p></main></div>';
    $('portalStudySearch').value = searchValue;
    applyPortalStudySearch();
}

function applyPortalStudySearch() {
    const search = $('portalStudySearch');
    const query = search ? search.value.trim().toLowerCase() : '';
    const items = Array.prototype.slice.call(document.querySelectorAll('#portalResourceContent [data-study-item], #portalResourceContent [data-study-subject]'));
    let visibleResources = 0;
    items.forEach(item => {
        const matches = !query || (item.textContent + ' ' + (item.dataset.search || '')).toLowerCase().indexOf(query) >= 0;
        item.classList.toggle('hidden', !matches);
        if (matches && item.matches('[data-study-item]')) visibleResources++;
    });
    const empty = $('portalStudyEmpty');
    if (empty) empty.classList.toggle('hidden', !query || visibleResources > 0);
}

function renderStudyAccordion(title, subtitle, items, color, isScheme) {
    const records = items.length ? items.map(item => renderStudyMaterial(item, isScheme, false)).join('') : '<p class="text-gray-600 font-semibold">No files uploaded yet.</p>';
    return '<details class="study-accordion" data-study-item><summary><span class="study-summary-icon ' + color + '"><i class="fas fa-book-open" aria-hidden="true"></i></span><span><b>' +
        esc(title) + '</b><small>' + esc(subtitle) + '</small></span><i class="fas fa-chevron-down study-chevron" aria-hidden="true"></i></summary><div class="study-accordion-body">' +
        records + '</div></details>';
}

function renderStudySemesterGroup(title, semesters, semItems) {
    const nested = semesters.map(sem => {
        const label = sem + (sem === 3 ? 'RD' : 'TH') + ' SEMESTER';
        const items = semItems(String(sem));
        const searchText = items.map(item => [item.subjectCode || portalValue(item, ['subject_code', 'code', 'subject']), portalValue(item, ['category']), portalValue(item, ['title'])].join(' ')).join(' ');
        return '<details class="study-semester-item" data-study-item data-search="' + esc(label + ' ' + searchText) + '"><summary>' + label + ' <i class="fas fa-chevron-down study-chevron" aria-hidden="true"></i></summary><div>' +
            (items.length ? items.map(item => renderStudyMaterial(item, false, true)).join('') : '<p class="text-gray-600 font-semibold">No files uploaded yet.</p>') +
            '</div></details>';
    }).join('');
    return '<details class="study-accordion" data-study-item><summary><span class="study-summary-icon ' + (title === 'Odd Sem' ? 'tile-indigo' : 'tile-emerald') +
        '"><i class="fas fa-layer-group" aria-hidden="true"></i></span><span><b>' + title + '</b><small>' +
        semesters.map(sem => sem + (sem === 3 ? 'RD' : 'TH')).join(', ') + ' Semester resources</small></span><i class="fas fa-chevron-down study-chevron" aria-hidden="true"></i></summary>' +
        '<div class="study-accordion-body study-semester-list">' + nested + '</div></details>';
}

function renderStudyMaterial(item, isScheme, showSubject) {
    const title = portalValue(item, ['topic', 'title', 'name', 'fileName', 'documentName', 'subjectCode']) || 'Untitled resource';
    const subject = portalValue(item, ['subjectCode', 'subject_code', 'code', 'subject']);
    const category = portalValue(item, ['category', 'type']);
    const branch = portalValue(item, ['branch']);
    const semester = portalValue(item, ['sem', 'semester']);
    const by = portalValue(item, ['by', 'faculty', 'facultyName', 'author', 'uploadedBy']);
    const date = portalValue(item, ['date', 'timestamp', 'uploadedAt', 'createdAt']);
    const link = safeUrl(portalResourceLink(item));
    const metadata = [by, date].filter(Boolean).map(esc).join(' · ');
    const open = link !== '#'
        ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" class="text-blue-700 font-bold text-xs hover:underline">' + (isScheme ? 'Open document ↗' : 'Open / Download ↗') + '</a>'
        : '<span class="text-xs text-gray-500">Link unavailable</span>';
    const searchText = [title, subject, category, branch, semester].join(' ');
    return '<article class="bg-white border border-gray-200 rounded-lg p-3 mb-2" data-study-item data-search="' + esc(searchText) + '">' +
        '<div class="flex items-start justify-between gap-2">' +
        (showSubject && subject ? '<span class="text-xs font-bold text-gray-500">' + esc(subject) + '</span>' : '') +
        '<h4 class="text-sm font-bold text-gray-800">' + esc(title) + '</h4>' +
        (category ? '<span class="shrink-0 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-1">' + esc(category) + '</span>' : '') +
        (isScheme && /^(true|yes|1)$/i.test(portalValue(item, ['isNew', 'new'])) ? '<span class="nt-pill nt-new">NEW</span>' : '') + '</div>' +
        (metadata ? '<p class="text-[11px] text-gray-500 mt-1">' + metadata + '</p>' : '') + '<div class="mt-2">' + open + '</div></article>';
}

function renderPortalTimetable(items) {
    if (!items.length) {
        $('portalResourceContent').innerHTML = portalEmptyState('No timetable records are available yet.');
        return;
    }
    const columns = [
        ['Day', ['day', 'weekday']],
        ['Time', ['time', 'timeSlot', 'period']],
        ['Semester', ['sem', 'semester', 'class']],
        ['Subject', ['subject', 'subjectName', 'subjectCode', 'course']],
        ['Faculty', ['faculty', 'facultyName', 'teacher']],
        ['Room', ['room', 'venue', 'location']]
    ];
    $('portalResourceContent').innerHTML = '<div class="overflow-x-auto bg-white border border-gray-200 rounded-xl"><table class="min-w-full text-left text-sm"><thead class="bg-gray-50 text-xs uppercase text-gray-500"><tr>' +
        columns.map(column => '<th class="p-3">' + column[0] + '</th>').join('') + '</tr></thead><tbody class="divide-y">' +
        items.map(item => '<tr>' + columns.map(column => '<td class="p-3">' + esc(portalValue(item, column[1]) || '-') + '</td>').join('') + '</tr>').join('') +
        '</tbody></table></div>';
}

function renderPortalEvents() {
    const periodLabel = portalEventPeriod === 'past' ? 'Past Events' : 'Upcoming Events';
    const categoryButtons = PORTAL_EVENT_CATEGORIES.map(category => '<button type="button" data-event-category="' + esc(category) +
        '" class="portal-event-category-button w-full text-left px-3 py-2 rounded-lg text-sm font-semibold ' +
        (portalEventCategory === category ? 'is-active bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-100') +
        '">' + esc(category) + '</button>').join('');
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const filtered = portalEventItems.filter(item => {
        const dateValue = portalValue(item, ['date', 'eventDate', 'startDate', 'datetime']);
        const date = dateValue ? new Date(dateValue) : null;
        const isPast = date && !isNaN(date.getTime()) && date < now;
        const periodMatch = portalEventPeriod === 'past' ? isPast : !isPast;
        const category = portalValue(item, ['category', 'type', 'eventType']).toLowerCase().replace(/[^a-z0-9]/g, '');
        const selectedCategory = portalEventCategory.toLowerCase().replace(/[^a-z0-9]/g, '');
        return periodMatch && (!selectedCategory || category === selectedCategory);
    });
    const cards = filtered.length ? renderPortalCardsMarkup(filtered, 'No events match these filters.')
        : portalEmptyState('No ' + periodLabel.toLowerCase() + (portalEventCategory ? ' in ' + portalEventCategory : '') + ' are available.');
    $('portalResourceContent').innerHTML = '<div class="portal-events-layout grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)] gap-4"><aside class="portal-events-sidebar bg-white border border-gray-200 rounded-xl p-4 h-fit">' +
        '<h2 class="portal-events-sidebar-title text-sm font-extrabold tracking-wide text-gray-800 mb-3">JNCT CSE-AI&amp;DS EVENTS</h2>' +
        '<div class="portal-events-period-list space-y-1"><button type="button" data-event-period="upcoming" class="portal-event-period-button w-full text-left px-3 py-2 rounded-lg text-sm font-bold ' +
        (portalEventPeriod === 'upcoming' ? 'is-active bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-100') + '">Upcoming Events</button>' +
        '<button type="button" data-event-period="past" class="portal-event-period-button w-full text-left px-3 py-2 rounded-lg text-sm font-bold ' +
        (portalEventPeriod === 'past' ? 'is-active bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-100') + '">Past Events</button></div>' +
        '<h3 class="portal-events-sidebar-label text-[11px] font-extrabold tracking-widest text-gray-400 mt-5 mb-2">CATEGORIES</h3><div class="portal-events-category-list space-y-1">' + categoryButtons + '</div></aside>' +
        '<section class="portal-events-main min-w-0"><div class="portal-events-heading flex items-center justify-between mb-3"><h2 class="portal-events-title text-xl font-extrabold text-gray-800">' + periodLabel + '</h2><button type="button" class="portal-events-refresh text-sm text-blue-700 font-bold" onclick="showPortalResource(\'events\')">Refresh</button></div>' +
        '<div class="portal-event-results space-y-3">' + cards + '</div></section></div>';
}

function renderPortalCards(items, emptyMessage) {
    $('portalResourceContent').innerHTML = items.length
        ? '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">' + renderPortalCardsMarkup(items, emptyMessage) + '</div>'
        : portalEmptyState(emptyMessage);
}

function renderPortalCardsMarkup(items, emptyMessage) {
    if (!items.length) return portalEmptyState(emptyMessage);
    return items.map(item => {
        const title = portalValue(item, ['title', 'name', 'topic', 'eventName', 'projectName', 'subject']) || 'Untitled record';
        const date = portalValue(item, ['date', 'eventDate', 'startDate', 'session', 'semester']);
        const category = portalValue(item, ['category', 'type', 'status']);
        const description = portalValue(item, ['description', 'details', 'summary', 'message']);
        const link = safeUrl(portalResourceLink(item));
        const open = link !== '#'
            ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 text-blue-700 font-bold text-sm mt-3">Open <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>'
            : '';
        return '<article class="bg-white border border-gray-200 rounded-xl p-4 shadow-sm"><div class="flex items-start justify-between gap-3"><h3 class="font-bold text-gray-800">' + esc(title) + '</h3>' +
            (category ? '<span class="shrink-0 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-1">' + esc(category) + '</span>' : '') + '</div>' +
            (date ? '<p class="text-xs font-semibold text-gray-500 mt-2">' + esc(date) + '</p>' : '') +
            (description ? '<p class="text-sm text-gray-600 mt-2 whitespace-pre-line">' + esc(description) + '</p>' : '') +
            open + '</article>';
    }).join('');
}

function renderPortalSchemes(items) {
    const records = items.filter(item => item && typeof item === 'object').slice().sort((a, b) => {
        const semA = Number((portalValue(a, ['sem', 'semester']).match(/\d+/) || [0])[0]);
        const semB = Number((portalValue(b, ['sem', 'semester']).match(/\d+/) || [0])[0]);
        return semA - semB || portalValue(a, ['type']).localeCompare(portalValue(b, ['type']));
    });
    if (!records.length) {
        $('portalResourceContent').innerHTML = portalEmptyState('No files uploaded yet.');
        return;
    }
    $('portalResourceContent').innerHTML = '<div class="home-study-list">' + records.map(item => {
        const title = portalValue(item, ['title', 'name', 'fileName', 'documentName', 'topic']) || 'Untitled resource';
        const branch = portalValue(item, ['branch']);
        const sem = portalValue(item, ['sem', 'semester']);
        const type = portalValue(item, ['type']);
        const link = safeUrl(portalResourceLink(item));
        const action = link !== '#'
            ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" class="text-blue-700 font-bold text-xs hover:underline">Open document ↗</a>'
            : '<span class="text-xs text-gray-500">Link unavailable</span>';
        const isNew = /^(true|yes|1)$/i.test(portalValue(item, ['isNew', 'new']));
        return '<article class="bg-white border border-gray-200 rounded-lg p-3 mb-2"><div class="flex items-start justify-between gap-2"><h4 class="text-sm font-bold text-gray-800">' +
            esc(title) + '</h4>' + (type ? '<span class="rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-1">' + esc(type) + '</span>' : '') +
            (isNew ? '<span class="nt-pill nt-new">NEW</span>' : '') + '</div><p class="text-[11px] text-gray-500 mt-1">' +
            esc([branch, sem ? 'Semester ' + sem : ''].filter(Boolean).join(' · ')) + '</p><div class="mt-2">' + action + '</div></article>';
    }).join('') + '</div>';
}

document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !target.closest('#portalResourceContent')) return;
    const period = target.closest('[data-event-period]');
    const category = target.closest('[data-event-category]');
    const studyView = target.closest('[data-study-view]');
    const studySubject = target.closest('[data-study-subject]');
    if (period) {
        portalEventPeriod = period.dataset.eventPeriod;
        renderPortalEvents();
    } else if (category) {
        portalEventCategory = portalEventCategory === category.dataset.eventCategory ? '' : category.dataset.eventCategory;
        renderPortalEvents();
    } else if (studyView) {
        portalStudyState.view = studyView.dataset.studyView;
        if (portalStudyState.view === 'mentor') {
            const requestId = portalResourceRequestId;
            ensurePortalMentorsForSemester(portalStudySemesterNorm(portalStudyState.semester) || '1')
                .catch(error => showPortalResourceNotice('Mentor information could not be loaded: ' + error.message))
                .finally(() => {
                    if (requestId === portalResourceRequestId && activePortalResource === 'study-materials') {
                        renderPortalStudyMaterials(portalStudyMaterialsCache);
                    }
                });
        } else {
            renderPortalStudyMaterials(portalStudyMaterialsCache);
        }
    } else if (studySubject) {
        portalStudyState.view = 'subjects';
        portalStudyState.subjectCode = studySubject.dataset.studySubject;
        renderPortalStudyMaterials(portalStudyMaterialsCache);
    }
});

document.addEventListener('change', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !target.closest('#portalResourceContent') || target.id !== 'portalStudySemester') return;
    portalStudyState.semester = target.value;
    portalStudyState.view = 'subjects';
    portalStudyState.subjectCode = '';
    renderPortalStudyMaterials(portalStudyMaterialsCache);
});

document.addEventListener('input', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('#portalResourceContent') && target.id === 'portalStudySearch') applyPortalStudySearch();
});

function openLandingResource(resource) {
    const destinations = {
        study: 'study-materials',
        schemes: 'scheme-syllabus',
        outcomes: 'co-po-pso'
    };
    if (resource === 'login') return showLmsLogin();
    if (resource === 'about') {
        showHomeLanding();
        $('aboutDepartment').scrollIntoView({ behavior: 'smooth' });
        return;
    }
    if (resource === 'credits') {
        showPortalLauncher();
        $('homeCredits').scrollIntoView({ behavior: 'smooth' });
        return;
    }
    if (destinations[resource]) return showPortalResource(destinations[resource]);
    return showPortalLauncher();
}

async function refreshActiveTab(force) {
    if (force !== true) return;
    if (!$('portalResourceView').classList.contains('hidden')) {
        const key = activePortalResource || 'study-materials';
        if (typeof stale === 'function') stale('getStudyMaterialsData', 'getPublicStudyResources', 'getStudyMaterials', 'getPortalResources');
        return showPortalResource(key, false);
    }
    const refreshingAdmin = !$('adminPanel').classList.contains('hidden');
    if (!refreshingAdmin) stale('bootstrap');
    stale(
        'getStudentPerformance', 'getMyProfile', 'getFacultyList', 'getMentors', 'getMentorsAndHod', 'getCourses',
        'getSubjectMaterials', 'getMaterials', 'getFDPR', 'getDPR', 'getTasks',
        'getAssignedSubjects', 'getAllSubjects', 'getFacultySubjects'
    );
    ['getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR'].forEach(clearAppTabCache);
    if (refreshingAdmin) {
        const refreshResults = await Promise.allSettled([showAdminPanel(true), refreshSubjects()]);
        const failed = refreshResults.find(result => result.status === 'rejected');
        if (failed) {
            const reason = failed.reason;
            showError('Could not fully refresh HOD & Admin Tools: ' + String(reason && reason.message || reason));
        }
        return;
    }
    if (!$('studentProfilePanel').classList.contains('hidden')) return showMyProfile(true);
    if (!$('myCoursesPanel').classList.contains('hidden')) return showMyCourses(true);
    if (!$('mentorPanel').classList.contains('hidden')) return showMentorInfo(null, true);
    if (!$('studentAnnPanel').classList.contains('hidden')) return showStudentAnnouncements(null, true);
    if (!$('studentListPanel').classList.contains('hidden')) return loadGeneral(activeGeneralTab || 'Academic_Calendar', null, true);
    if (!$('studentSubjectPanel').classList.contains('hidden')) {
        const active = document.querySelector('#studentSubjectNavs button.active');
        return loadStudentSubject(active ? active.dataset.sub : '', active, true);
    }
    if (!$('staffSubjectPanel').classList.contains('hidden')) return showStaffSubjects(true);
    if (!$('fdprPanel').classList.contains('hidden')) return showFdpr(true);
    if (!$('studentPerformancePanel').classList.contains('hidden')) return refreshStudentPerformance();
    if (!$('welcomePanel').classList.contains('hidden')) return enterDashboard(null, false);
}

initializePortalTheme();

window.resetPwd = resetPwd;
window.attemptLogin = attemptLogin;
window.showHomeLanding = showHomeLanding;
window.showPortalLauncher = showPortalLauncher;
window.showPortalResource = showPortalResource;
window.showLmsLogin = showLmsLogin;
window.togglePortalTheme = togglePortalTheme;
window.openLandingResource = openLandingResource;
window.showPwdPanel = showPwdPanel;
window.logout = logout;
window.showAdminPanel = showAdminPanel;
window.showFacultyPanel = showFacultyPanel;
window.showTasks = showTasks;
window.showStaffAnnouncements = showStaffAnnouncements;
window.showStaffSubjects = showStaffSubjects;
window.showFdpr = showFdpr;
window.showStaffProfiles = showStaffProfiles;
window.showStudentPerformance = showStudentPerformance;
window.showMyProfile = showMyProfile;
window.showStudentAnnouncements = showStudentAnnouncements;
window.showMentorInfo = showMentorInfo;
window.refreshActiveTab = refreshActiveTab;
window.loadGeneral = loadGeneral;
window.submitPwdChange = submitPwdChange;
window.submitAssignment = submitAssignment;
window.submitMentor = submitMentor;
window.trackFacultyData = trackFacultyData;
window.submitMaterial = submitMaterial;
window.submitDPR = submitDPR;
window.submitAnnouncement = submitAnnouncement;
window.submitTaskAssign = submitTaskAssign;
window.openStaffProfile = openStaffProfile;

const PORTAL_HISTORY_STATE_KEY = '__jnctPortalRoute_v1';
let portalHistoryLastRoute = null;
let portalHistoryRestoreDepth = 0;
let portalHistoryScrollTimer = 0;

function portalScrollTop() {
    return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
}

function portalElementIsVisible(id) {
    const element = $(id);
    return Boolean(element && !element.classList.contains('hidden'));
}

function currentPortalRoute() {
    if (portalElementIsVisible('homeScreen')) {
        if (portalElementIsVisible('portalResourceView')) {
            return { screen: 'resource', key: activePortalResource || 'study-materials' };
        }
        if (portalElementIsVisible('portalLauncherView')) return { screen: 'launcher' };
        return { screen: 'home' };
    }
    if (portalElementIsVisible('loginScreen')) return { screen: 'login' };
    if (portalElementIsVisible('dashboardScreen')) {
        const panels = [
            ['pwdPanel', 'password'],
            ['adminPanel', 'admin'],
            ['facultyPanel', 'faculty'],
            ['staffSubjectPanel', 'staff-subjects'],
            ['fdprPanel', 'fdpr'],
            ['staffAnnPanel', 'staff-announcements'],
            ['tasksPanel', 'tasks'],
            ['studentPerformancePanel', 'performance'],
            ['myCoursesPanel', 'courses'],
            ['studentAnnPanel', 'student-announcements'],
            ['mentorPanel', 'mentor'],
            ['studentSubjectPanel', 'subject'],
            ['studentListPanel', 'general'],
            ['studentProfilePanel', 'student-profile'],
            ['staffProfilePanel', pfCurrent ? 'staff-profile' : 'staff-profiles'],
            ['examWorkflowPanel', 'exam-form']
        ];
        for (let i = 0; i < panels.length; i++) {
            if (!portalElementIsVisible(panels[i][0])) continue;
            const route = { screen: 'dashboard', view: panels[i][1] };
            if (route.view === 'subject') {
                const activeSubject = document.querySelector('#studentSubjectNavs button.active[data-sub]');
                route.subjectCode = activeSubject ? activeSubject.dataset.sub : '';
            }
            if (route.view === 'general') route.tabName = activeGeneralTab || 'Academic_Calendar';
            if (route.view === 'staff-profile') route.enrollment = pfCurrent;
            return route;
        }
        const role = String(currentUser && currentUser.role || '').toUpperCase();
        return {
            screen: 'dashboard',
            view: role === 'STUDENT' ? 'performance' : role === 'FACULTY' ? 'faculty' : 'admin'
        };
    }
    return null;
}

function portalHasVisibleView() {
    if (portalElementIsVisible('homeScreen')) {
        return portalElementIsVisible('homeView') ||
            portalElementIsVisible('portalLauncherView') ||
            portalElementIsVisible('portalResourceView');
    }
    if (portalElementIsVisible('loginScreen')) return true;
    if (portalElementIsVisible('dashboardScreen')) {
        return ['welcomePanel', 'pwdPanel', 'adminPanel', 'facultyPanel', 'staffSubjectPanel',
            'fdprPanel', 'staffAnnPanel', 'tasksPanel', 'studentPerformancePanel', 'myCoursesPanel',
            'studentAnnPanel', 'mentorPanel', 'studentSubjectPanel', 'studentListPanel',
            'studentProfilePanel', 'staffProfilePanel', 'examWorkflowPanel', 'loading']
            .some(portalElementIsVisible);
    }
    return false;
}

function renderPortalHomeFallback() {
    try {
        if (typeof window.showHomeLanding === 'function') {
            invokeWithoutPortalHistory(() => window.showHomeLanding());
        } else {
            activePortalResource = '';
            setPortalElementHidden('dashboardScreen', true);
            setPortalElementHidden('loginScreen', true);
            setPortalElementHidden('homeScreen', false);
            setPortalElementHidden('homeView', false);
            setPortalElementHidden('portalLauncherView', true);
            setPortalElementHidden('portalResourceView', true);
            setPortalElementHidden('homeCredits', true);
            setPortalElementHidden('popup', true);
            if (document.body) document.body.style.overflow = '';
        }
    } catch (error) {
        console.error('Could not render the public portal view after navigation.', error);
        activePortalResource = '';
        setPortalElementHidden('dashboardScreen', true);
        setPortalElementHidden('loginScreen', true);
        setPortalElementHidden('homeScreen', false);
        setPortalElementHidden('homeView', false);
        setPortalElementHidden('portalLauncherView', true);
        setPortalElementHidden('portalResourceView', true);
        setPortalElementHidden('homeCredits', true);
        setPortalElementHidden('popup', true);
        if (document.body) document.body.style.overflow = '';
    }
    portalHistoryLastRoute = { screen: 'home' };
}

function writePortalHistoryState(route, scrollTop, replace) {
    if (!route || !window.history || typeof window.history.pushState !== 'function') return false;
    try {
        const currentState = window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {};
        const state = Object.assign({}, currentState);
        state[PORTAL_HISTORY_STATE_KEY] = { route: route, scrollTop: scrollTop };
        if (replace) window.history.replaceState(state, '');
        else window.history.pushState(state, '');
        return true;
    } catch (error) {
        console.warn('Portal navigation history is unavailable in this embed.', error);
        return false;
    }
}

function recordPortalRoute(route, previousScrollTop) {
    if (!route || portalHistoryRestoreDepth) return;
    const sameRoute = portalHistoryLastRoute &&
        JSON.stringify(portalHistoryLastRoute) === JSON.stringify(route);
    if (sameRoute) return;
    if (portalHistoryLastRoute) {
        writePortalHistoryState(portalHistoryLastRoute, previousScrollTop, true);
        writePortalHistoryState(route, 0, false);
    } else {
        writePortalHistoryState(route, 0, true);
    }
    portalHistoryLastRoute = route;
}

function trackPortalNavigation(name, makeRoute) {
    const original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function () {
        const previousScrollTop = portalScrollTop();
        const result = original.apply(this, arguments);
        recordPortalRoute(makeRoute.apply(null, arguments), previousScrollTop);
        return result;
    };
}

function savePortalHistoryScrollPosition() {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = 0;
    const state = window.history && window.history.state;
    const currentEntry = state && state[PORTAL_HISTORY_STATE_KEY];
    if (currentEntry && currentEntry.route) {
        writePortalHistoryState(currentEntry.route, portalScrollTop(), true);
    }
}

function schedulePortalHistoryScrollSave() {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = window.setTimeout(savePortalHistoryScrollPosition, 160);
}

function invokeWithoutPortalHistory(callback) {
    portalHistoryRestoreDepth++;
    try {
        return callback();
    } finally {
        portalHistoryRestoreDepth--;
    }
}

function renderPortalHistoryRoute(route, scrollTop) {
    if (!route || typeof route !== 'object') route = { screen: 'home' };
    if (route.screen === 'dashboard' && !token) route = { screen: 'home' };
    portalHistoryLastRoute = route;
    let render;
    if (route.screen === 'home') render = () => window.showHomeLanding();
    else if (route.screen === 'launcher') render = () => window.showPortalLauncher();
    else if (route.screen === 'login') render = () => window.showLmsLogin();
    else if (route.screen === 'resource' && PORTAL_RESOURCES[route.key]) {
        render = () => window.showPortalResource(route.key);
    } else if (route.screen === 'dashboard') {
        const views = {
            password: () => window.showPwdPanel(),
            admin: () => window.showAdminPanel(false),
            faculty: () => window.showFacultyPanel(),
            'staff-subjects': () => window.showStaffSubjects(false),
            fdpr: () => window.showFdpr(false),
            'staff-announcements': () => window.showStaffAnnouncements(false),
            tasks: () => window.showTasks(false),
            performance: () => window.showStudentPerformance(),
            'student-profile': () => window.showMyProfile(false),
            courses: () => window.showMyCourses(false),
            'student-announcements': () => window.showStudentAnnouncements(null, false),
            mentor: () => window.showMentorInfo(null, false),
            subject: () => window.loadStudentSubject(route.subjectCode || '', null, false),
            general: () => window.loadGeneral(route.tabName || 'Academic_Calendar', null, false),
            'staff-profiles': () => window.showStaffProfiles(false),
            'staff-profile': () => Promise.resolve(window.showStaffProfiles(false))
                .then(() => invokeWithoutPortalHistory(() => window.openStaffProfile(route.enrollment))),
            'exam-form': () => window.showExamWorkflow(false)
        };
        render = views[route.view];
    }
    if (typeof render !== 'function') render = () => window.showHomeLanding();
    let result;
    try {
        result = invokeWithoutPortalHistory(render);
    } catch (error) {
        console.error('Could not restore the previous portal view.', error);
        renderPortalHomeFallback();
        return;
    }
    const finishRestore = () => {
        try {
            if (!portalHasVisibleView()) renderPortalHomeFallback();
            const targetScrollTop = Number(scrollTop);
            if (Number.isFinite(targetScrollTop) && targetScrollTop >= 0) {
                window.scrollTo({ top: targetScrollTop, behavior: 'auto' });
            }
            if (!token && route.screen === 'home') {
                writePortalHistoryState(route, targetScrollTop || 0, true);
            }
        } catch (error) {
            console.error('Could not finish restoring the previous portal view.', error);
            renderPortalHomeFallback();
        }
    };
    if (result && typeof result.then === 'function') {
        result.then(finishRestore, error => {
            console.error('Could not finish restoring the previous portal view.', error);
            renderPortalHomeFallback();
        });
    } else finishRestore();
}

function restorePortalRouteFromHistory(event) {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = 0;
    try {
        const state = event && event.state && event.state[PORTAL_HISTORY_STATE_KEY];
        const route = state && state.route || portalHistoryLastRoute || currentPortalRoute() || { screen: 'home' };
        if (JSON.stringify(route) === JSON.stringify(portalHistoryLastRoute) && portalHasVisibleView()) return;
        renderPortalHistoryRoute(route, state && state.scrollTop);
    } catch (error) {
        console.error('Could not handle portal back/forward navigation.', error);
        renderPortalHomeFallback();
    }
}

function ensurePortalViewAfterHashChange() {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = 0;
    try {
        if (portalHasVisibleView()) return;
        const state = window.history && window.history.state &&
            window.history.state[PORTAL_HISTORY_STATE_KEY];
        renderPortalHistoryRoute(
            state && state.route || portalHistoryLastRoute || { screen: 'home' },
            state && state.scrollTop
        );
    } catch (error) {
        console.error('Could not recover the portal view after a hash change.', error);
        renderPortalHomeFallback();
    }
}

function initializePortalNavigationHistory() {
    const initialRoute = currentPortalRoute() || { screen: 'home' };
    portalHistoryLastRoute = initialRoute;
    writePortalHistoryState(initialRoute, portalScrollTop(), true);
    [
        ['showHomeLanding', () => ({ screen: 'home' })],
        ['showPortalLauncher', () => ({ screen: 'launcher' })],
        ['showLmsLogin', () => ({ screen: 'login' })],
        ['showPortalResource', key => PORTAL_RESOURCES[key]
            ? { screen: 'resource', key: key }
            : { screen: 'launcher' }],
        ['showPwdPanel', () => ({ screen: 'dashboard', view: 'password' })],
        ['showAdminPanel', () => ({ screen: 'dashboard', view: 'admin' })],
        ['showFacultyPanel', () => ({ screen: 'dashboard', view: 'faculty' })],
        ['showStaffSubjects', () => ({ screen: 'dashboard', view: 'staff-subjects' })],
        ['showFdpr', () => ({ screen: 'dashboard', view: 'fdpr' })],
        ['showStaffAnnouncements', () => ({ screen: 'dashboard', view: 'staff-announcements' })],
        ['showTasks', () => ({ screen: 'dashboard', view: 'tasks' })],
        ['showStudentPerformance', () => ({ screen: 'dashboard', view: 'performance' })],
        ['showMyProfile', () => ({ screen: 'dashboard', view: 'student-profile' })],
        ['showMyCourses', () => ({ screen: 'dashboard', view: 'courses' })],
        ['showStudentAnnouncements', () => ({ screen: 'dashboard', view: 'student-announcements' })],
        ['showMentorInfo', () => ({ screen: 'dashboard', view: 'mentor' })],
        ['loadStudentSubject', subjectCode => ({
            screen: 'dashboard', view: 'subject', subjectCode: String(subjectCode || '')
        })],
        ['loadGeneral', tabName => ({
            screen: 'dashboard', view: 'general', tabName: String(tabName || 'Academic_Calendar')
        })],
        ['showStaffProfiles', () => ({ screen: 'dashboard', view: 'staff-profiles' })],
        ['openStaffProfile', enrollment => enrollment
            ? { screen: 'dashboard', view: 'staff-profile', enrollment: String(enrollment) }
            : null]
    ].forEach(item => trackPortalNavigation(item[0], item[1]));
    window.addEventListener('popstate', restorePortalRouteFromHistory);
    window.addEventListener('hashchange', ensurePortalViewAfterHashChange);
    window.addEventListener('scroll', schedulePortalHistoryScrollSave, { passive: true });
    window.addEventListener('pagehide', savePortalHistoryScrollPosition);
}

initializePortalNavigationHistory();

/* ---------------------- Exam Form Forward workflow ---------------------- */
let examWorkflowRecords = [];
let examWorkflowConfig = {};
let examWorkflowAssignedCodes = [];
let examWorkflowStageFilter = 'All / Overall';
let examWorkflowRequestId = 0;

function examBool(value) {
    return value === true || value === 1 || /^(true|yes|1)$/i.test(String(value || '').trim());
}

function examStage(records) {
    if (records.length && records.every(record => examBool(record.HodForwarded))) return 'Completed';
    if (records.length && records.every(record => examBool(record.MentorLocked))) return 'Ready for HOD';
    if (records.length && records.every(record => examBool(record.FacultyForwarded))) return 'Ready for Mentor';
    return 'Waiting for Faculty';
}

function examGroupByStudent(records) {
    const groups = Object.create(null);
    records.forEach(record => {
        const key = String(record.EnrollmentNo || '').trim();
        if (!key) return;
        if (!groups[key]) groups[key] = { enrollment: key, name: record.StudentName || key, records: [] };
        groups[key].records.push(record);
    });
    return Object.keys(groups).map(key => {
        groups[key].records.sort((a, b) => String(a.SubjectCode).localeCompare(String(b.SubjectCode)));
        groups[key].stage = examStage(groups[key].records);
        return groups[key];
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

function examStatusBadge(done, yes, no) {
    return '<span class="inline-flex rounded-full px-2 py-1 text-[11px] font-bold ' +
        (done ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700') + '">' +
        (done ? yes : no) + '</span>';
}

function examSubjectStatusLine(record) {
    return '<div class="exam-status-subject"><div><b>' + esc(record.SubjectCode) +
        '</b><div class="text-xs text-gray-500">' + esc(record.SubjectName) + '</div></div>' +
        '<div>' + examStatusBadge(examBool(record.FacultyForwarded), 'Forwarded', 'Pending') +
        '<div class="text-[10px] text-gray-400 mt-1">Faculty</div></div>' +
        '<div>' + examStatusBadge(examBool(record.MentorLocked), 'Locked', 'Pending') +
        '<div class="text-[10px] text-gray-400 mt-1">Mentor</div></div>' +
        '<div>' + examStatusBadge(examBool(record.HodForwarded), 'Forwarded', 'Pending') +
        '<div class="text-[10px] text-gray-400 mt-1">HOD</div></div></div>';
}

function examFacultyChecklist(record, locked) {
    const checks = [
        ['assignmentdone', 'Assignment', 'AssignmentDone'],
        ['quizdone', 'Quiz', 'QuizDone'],
        ['practicaldone', 'Practical', 'PracticalDone'],
        ['forward', 'Forward', 'FacultyForwarded']
    ];
    return '<div class="mt-3 flex flex-wrap gap-x-4 gap-y-2">' + checks.map(item =>
        '<label class="inline-flex items-center gap-2 text-xs font-semibold ' +
        (locked ? 'text-gray-400' : 'text-gray-700') + '"><input type="checkbox" data-exam-field="' +
        item[0] + '" data-exam-enrollment="' + esc(record.EnrollmentNo) + '" data-exam-code="' +
        esc(record.SubjectCode) + '" ' + (examBool(record[item[2]]) ? 'checked ' : '') +
        (locked ? 'disabled ' : '') + '> ' + esc(item[1]) + '</label>'
    ).join('') + '</div>';
}

function examRenderFacultyControls(records, enabled) {
    const codes = examWorkflowAssignedCodes.length
        ? examWorkflowAssignedCodes
        : records.map(record => record.SubjectCode).filter((code, index, list) => list.indexOf(code) === index);
    const subjectSelect = $('examSubjectSelect');
    subjectSelect.innerHTML = '';
    codes.forEach(code => {
        const record = records.find(item => String(item.SubjectCode) === String(code));
        subjectSelect.appendChild(new Option(
            String(code) + (record && record.SubjectName ? ' · ' + record.SubjectName : ''), code
        ));
    });
    subjectSelect.classList.toggle('hidden', codes.length < 2);
    if (!codes.length) return '<p class="text-sm text-gray-500">No assigned subjects are available for this semester.</p>';
    if (!codes.some(code => String(code) === subjectSelect.value)) subjectSelect.value = codes[0];
    const selectedCode = subjectSelect.value;
    const selected = records.filter(record => String(record.SubjectCode) === String(selectedCode));
    return examRenderFacultyRecords(selected, enabled);
}

function examRenderFacultyRecords(records, enabled) {
    if (!enabled) return '<p class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">This semester is disabled. The HOD must enable it before faculty can update or forward forms.</p>';
    return records.length ? records.map(record => {
        const locked = examBool(record.MentorLocked) || examBool(record.HodForwarded);
        return '<article class="exam-status-card"><div class="flex flex-wrap items-start justify-between gap-2"><div><b>' +
            esc(record.StudentName) + '</b><div class="text-xs text-gray-500">' + esc(record.EnrollmentNo) +
            ' · ' + esc(record.SubjectCode) + ' — ' + esc(record.SubjectName) + '</div></div>' +
            examStatusBadge(examBool(record.FacultyForwarded), 'Forwarded', 'Pending') + '</div>' +
            examFacultyChecklist(record, locked) +
            (locked ? '<p class="mt-2 text-xs text-gray-500">Mentor/HOD has locked this form; faculty controls are read-only.</p>' : '') +
            '</article>';
    }).join('') : '<p class="text-sm text-gray-500">No students found for this subject and semester.</p>';
}

function examRenderMentorHod(records, role, enabled) {
    const groups = examGroupByStudent(records);
    const filtered = role === 'HOD' || role === 'ADMIN'
        ? groups.filter(group => examWorkflowStageFilter === 'All / Overall' || group.stage === examWorkflowStageFilter)
        : groups;
    if (!filtered.length) return '<p class="exam-status-card text-sm text-gray-500">No student forms match this view.</p>';
    return filtered.map(group => {
        const allFaculty = group.records.length && group.records.every(record => examBool(record.FacultyForwarded));
        const allMentor = group.records.length && group.records.every(record => examBool(record.MentorLocked));
        const completed = group.records.length && group.records.every(record => examBool(record.HodForwarded));
        const action = role === 'HOD' || role === 'ADMIN'
            ? (!completed ? '<button type="button" class="exam-form-action rounded bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" data-action="hod" data-enrollment="' +
                esc(group.enrollment) + '" ' + (!enabled || !allMentor ? 'disabled title="Mentor must lock every subject first"' : '') +
                '>Forward by HOD</button>' : '<span class="text-xs font-bold text-green-700">Forwarded by HOD</span>')
            : (!allMentor ? '<button type="button" class="exam-form-action rounded bg-amber-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" data-action="mentor" data-enrollment="' +
                esc(group.enrollment) + '" ' + (!enabled || !allFaculty ? 'disabled title="All subjects must be forwarded by faculty first"' : '') +
                '>Forward &amp; Lock</button>' : '<span class="text-xs font-bold text-green-700">Locked by mentor</span>');
        return '<details class="exam-status-card" ' + (role === 'STUDENT' ? 'open' : '') + '><summary class="flex cursor-pointer flex-wrap items-center justify-between gap-2">' +
            '<span><b>' + esc(group.name) + '</b> <span class="text-xs text-gray-500">' + esc(group.enrollment) +
            '</span></span><span class="flex flex-wrap items-center gap-2">' +
            examStatusBadge(group.stage === 'Completed', group.stage, group.stage) + action +
            '</span></summary><div class="mt-3"><p class="mb-2 text-xs text-gray-500">Current stage: <b>' +
            esc(group.stage) + '</b> · ' + group.records.filter(record => examBool(record.FacultyForwarded)).length +
            ' of ' + group.records.length + ' subjects forwarded by faculty</p>' +
            group.records.map(examSubjectStatusLine).join('') + '</div></details>';
    }).join('');
}

function examRenderSemesterConfig(config, disabled) {
    $('examSemesterToggles').innerHTML = SEMS.map(sem =>
        '<label class="inline-flex items-center gap-2 rounded border border-purple-200 bg-white px-3 py-2 text-sm font-semibold text-purple-900">' +
        '<input type="checkbox" class="exam-semester-switch" role="switch" aria-label="Enable Semester ' + sem +
        '" aria-checked="' + (config[sem] === true ? 'true' : 'false') + '" data-exam-sem-toggle="' + sem + '" ' +
        (config[sem] === true ? 'checked ' : '') + (disabled ? 'disabled ' : '') +
        '> Semester ' + sem + ' <span class="text-xs text-gray-500">' + (config[sem] === true ? 'Enabled' : 'Disabled') +
        '</span></label>'
    ).join('');
}

function examToast(message, variant) {
    if (typeof window.showToast === 'function') {
        window.showToast({ title: variant === 'error' ? 'Exam form update failed' : 'Exam form status',
            badge: variant === 'error' ? 'ERROR' : variant === 'success' ? 'SAVED' : 'INFO',
            message: message, variant: variant || 'info' }, undefined, variant || 'info');
    }
}

function examErrorDetails(error) {
    const details = error && error.details;
    if (!details) return '';
    return typeof details === 'string' ? details : JSON.stringify(details);
}

async function showExamWorkflow(force) {
    const requestId = ++examWorkflowRequestId;
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    hideAllViews();
    $('examWorkflowPanel').classList.remove('hidden');
    const student = role === 'STUDENT';
    const button = student ? $('btnStudentExam') : $('btnExamWorkflow');
    if (button) button.classList.add('active');
    $('viewTitle').innerText = student ? 'Exam Form Status' : 'Exam Form Forward';
    $('examStudentStatus').classList.toggle('hidden', !student);
    $('examStudentList').classList.toggle('hidden', student);
    $('examSemesterConfig').classList.toggle('hidden', !isHodAdmin());
    $('examStageFilters').classList.toggle('hidden', !isHodAdmin());
    $('examExportButton').classList.toggle('hidden', student);
    $('examSubjectSelect').classList.add('hidden');
    $('examSemSelect').classList.toggle('hidden', student);
    if (isHodAdmin()) {
        examRenderSemesterConfig(examWorkflowConfig, false);
    }
    $('examStatusSummary').textContent = 'Loading semester status…';
    $('examStudentList').innerHTML = '<p class="exam-status-card text-sm text-gray-500">Loading exam form data…</p>';
    $('examStudentStatus').innerHTML = '<p class="exam-status-card text-sm text-gray-500">Loading exam form data…</p>';
    const help = $('examWorkflowHelp');
    help.textContent = student
        ? 'Track each subject and the current approval stage of your exam form.'
        : isHodAdmin()
            ? 'Enable active semesters, review the stage for each student, and forward completed forms.'
            : mentorSems.length
                ? 'Review subject-by-subject faculty forwarding and lock forms for your mentor semesters.'
                : 'Update assignment, quiz, practical, and forwarding status only for your assigned subjects.';

    if (student) {
        const details = studentData.details || {};
        const sem = String(details.Sem || details.semester || details.sem || currentUser.semester || '').replace(/\D/g, '');
        if (sem) $('examSemSelect').value = sem;
    } else {
        const select = $('examSemSelect');
        const previous = select.value;
        select.innerHTML = '';
        SEMS.forEach(sem => select.appendChild(new Option('Semester ' + sem, sem)));
        if (previous && SEMS.indexOf(previous) >= 0) select.value = previous;
        else if (!isHodAdmin() && mentorSems.length && SEMS.indexOf(String(mentorSems[0])) >= 0) {
            select.value = String(mentorSems[0]);
        } else if (currentUser.semester && SEMS.indexOf(String(currentUser.semester)) >= 0) {
            select.value = String(currentUser.semester);
        }
    }
    $('loading').classList.remove('hidden');
    try {
        const studentDetails = studentData.details || {};
        const requestedSem = student
            ? String(studentDetails.Sem || studentDetails.semester || studentDetails.sem || currentUser.semester || '1').replace(/\D/g, '')
            : ($('examSemSelect').value || String(currentUser.semester || '1'));
        const response = await apiCall('getExamFormData', {
            sem: requestedSem || '1'
        });
        if (requestId !== examWorkflowRequestId) return;
        examWorkflowRecords = normalizeListResponse(response && response.records)
            .filter(record => record && typeof record === 'object');
        examWorkflowConfig = response && response.config || {};
        examWorkflowAssignedCodes = normalizeListResponse(response && response.assignedSubjectCodes);
        const sem = String(response && response.semester || $('examSemSelect').value);
        const enabled = response && response.enabled === true;
        $('examStatusSummary').textContent = 'Semester ' + sem + ' · ' +
            (enabled ? 'Enabled' : 'Disabled') + ' · ' + examWorkflowRecords.length + ' subject record(s)';
        if (student) {
            const stage = String(response && response.stage || examStage(examWorkflowRecords));
            $('examStudentStatus').innerHTML = '<div class="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4">' +
                '<div class="text-xs font-bold uppercase tracking-wide text-blue-700">Overall stage</div>' +
                '<div class="mt-1 text-xl font-extrabold text-blue-950">' + esc(stage) + '</div>' +
                '<p class="mt-1 text-sm text-blue-800">' + (stage === 'Waiting for Faculty'
                    ? 'Follow up with faculty for any subject still marked Pending.'
                    : stage === 'Ready for Mentor'
                        ? 'All faculty have forwarded. Your mentor is reviewing your form.'
                        : stage === 'Ready for HOD'
                            ? 'Your mentor has locked the form. It is waiting for HOD forwarding.'
                            : stage === 'Completed' ? 'Your exam form has been forwarded by the HOD.'
                                : 'Your exam form is being processed.') + '</p></div>' +
                (examWorkflowRecords.length ? examWorkflowRecords.map(record =>
                    '<article class="exam-status-card mb-3"><div class="flex flex-wrap items-center justify-between gap-2"><div><b>' +
                    esc(record.SubjectCode) + ' — ' + esc(record.SubjectName) + '</b><div class="text-xs text-gray-500">' +
                    esc(record.FacultyName || record.FacultyEmail || 'Assigned faculty') + '</div></div>' +
                    examStatusBadge(examBool(record.FacultyForwarded), 'Forwarded', 'Pending') + '</div>' +
                    '<p class="mt-2 text-xs text-gray-500">Mentor: ' + esc(examBool(record.MentorLocked) ? 'Locked' : 'Pending') +
                    ' · HOD: ' + esc(examBool(record.HodForwarded) ? 'Forwarded' : 'Pending') + '</p></article>'
                ).join('') : '<p class="text-sm text-gray-500">No exam subjects are currently listed for your semester.</p>');
        } else {
            examRenderSemesterConfig(examWorkflowConfig, false);
            const canMentor = role === 'FACULTY' && mentorSems.map(String).indexOf(sem) >= 0;
            let html = '';
            if (canMentor) html += '<h3 class="mb-3 text-lg font-bold">Mentor review</h3>' +
                examRenderMentorHod(examWorkflowRecords, 'FACULTY', enabled);
            if (role === 'HOD' || role === 'ADMIN') {
                html = examRenderMentorHod(examWorkflowRecords, role, enabled);
            } else {
                const ownSubjectRows = examWorkflowRecords.filter(record =>
                    examWorkflowAssignedCodes.map(String).indexOf(String(record.SubjectCode)) >= 0
                );
                if (ownSubjectRows.length) html += '<h3 class="mb-3 mt-6 text-lg font-bold">Faculty subject status</h3>' +
                    examRenderFacultyControls(ownSubjectRows, enabled);
                else if (!canMentor) html = examRenderFacultyControls(examWorkflowRecords, enabled);
            }
            $('examStudentList').innerHTML = html || '<p class="exam-status-card text-sm text-gray-500">No students or subjects are available for this semester.</p>';
        }
    } catch (error) {
        if (requestId !== examWorkflowRequestId) return;
        const target = student ? $('examStudentStatus') : $('examStudentList');
        const details = examErrorDetails(error);
        const backendStack = String(error.backendStack || '').slice(0, 1800);
        const diagnostic = [
            'Action: ' + String(error.action || 'getExamFormData'),
            error.httpStatus === undefined ? '' : 'HTTP status: ' + error.httpStatus,
            error.backendStatus ? 'Backend status: ' + error.backendStatus : '',
            details ? 'Details: ' + details : '',
            backendStack ? 'Server stack: ' + backendStack : ''
        ].filter(Boolean).join('\n');
        target.innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">' +
            'Could not load exam form data: ' + esc(error.message) +
            (diagnostic ? '<pre class="mt-2 whitespace-pre-wrap break-words text-xs">' + esc(diagnostic) + '</pre>' : '') +
            ' <button type="button" class="ml-2 underline font-bold" onclick="showExamWorkflow(true)">Retry</button></div>';
        console.error('Exam form data load failed.', {
            action: error.action || 'getExamFormData',
            httpStatus: error.httpStatus,
            backendStatus: error.backendStatus,
            message: error.message,
            details: error.details,
            stack: error.backendStack || error.stack
        });
        examToast(error.message + (details ? ' — ' + details : ''), 'error');
    } finally {
        if (requestId === examWorkflowRequestId) $('loading').classList.add('hidden');
    }
}

async function saveExamChange(action, payload, button) {
    const requestId = examWorkflowRequestId;
    const semester = String(payload.sem || payload.semester || '');
    if (button) button.disabled = true;
    examToast('Saving to Google Sheets…', 'info');
    try {
        const response = await apiCall(action, payload);
        assertMutationSucceeded(response);
        if (requestId !== examWorkflowRequestId || semester !== String($('examSemSelect').value)) return;
        examToast('Saved to Google Sheets.', 'success');
        await showExamWorkflow(true);
    } catch (error) {
        if (requestId !== examWorkflowRequestId || semester !== String($('examSemSelect').value)) return;
        examToast(error.message, 'error');
        if (button) button.disabled = false;
        await showExamWorkflow(true);
        showError('Could not save exam form status (' + action + ', semester ' + semester + '): ' + error.message);
    }
}

function downloadExamCsv() {
    const role = String(currentUser.role || '').toUpperCase();
    let rows = examWorkflowRecords.slice();
    if ((role === 'HOD' || role === 'ADMIN') && examWorkflowStageFilter !== 'All / Overall') {
        const allowed = examGroupByStudent(rows).filter(group => group.stage === examWorkflowStageFilter)
            .map(group => group.enrollment);
        rows = rows.filter(row => allowed.indexOf(String(row.EnrollmentNo)) >= 0);
    }
    const fields = ['Semester', 'EnrollmentNo', 'StudentName', 'SubjectCode', 'SubjectName', 'AssignmentDone',
        'QuizDone', 'PracticalDone', 'FacultyForwarded', 'FacultyBy', 'MentorLocked', 'MentorBy',
        'HodForwarded', 'HodBy', 'CurrentStage'];
    const quote = value => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
    const stageByEnrollment = Object.create(null);
    examGroupByStudent(examWorkflowRecords).forEach(group => {
        stageByEnrollment[group.enrollment] = group.stage;
    });
    const csv = [fields.map(quote).join(',')].concat(rows.map(row => {
        const stage = stageByEnrollment[String(row.EnrollmentNo)] || 'Waiting for Faculty';
        const values = Object.assign({}, row, { CurrentStage: stage });
        return fields.map(field => quote(values[field])).join(',');
    })).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'exam-form-forward-semester-' + $('examSemSelect').value + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    examToast('CSV download started.', 'success');
}

$('examSemSelect').addEventListener('change', () => showExamWorkflow(true));
$('examSubjectSelect').addEventListener('change', () => {
    const enabled = examWorkflowConfig[$('examSemSelect').value] === true ||
        $('examStatusSummary').textContent.indexOf('Enabled') >= 0;
    const canMentor = String(currentUser.role || '').toUpperCase() === 'FACULTY' &&
        mentorSems.map(String).indexOf(String($('examSemSelect').value)) >= 0;
    if (!isHodAdmin()) {
        let html = '';
        if (canMentor) html += '<h3 class="mb-3 text-lg font-bold">Mentor review</h3>' +
            examRenderMentorHod(examWorkflowRecords, 'FACULTY', enabled);
        const selected = examWorkflowRecords.filter(record =>
            String(record.SubjectCode) === String($('examSubjectSelect').value)
        );
        if (selected.length) html += '<h3 class="mb-3 mt-6 text-lg font-bold">Faculty subject status</h3>' +
            examRenderFacultyRecords(selected, enabled);
        $('examStudentList').innerHTML = html;
    }
});
$('examStageFilters').addEventListener('click', event => {
    const tab = event.target.closest('[data-stage]');
    if (!tab) return;
    examWorkflowStageFilter = tab.dataset.stage;
    $('examStageFilters').querySelectorAll('[data-stage]').forEach(item =>
        item.classList.toggle('active', item === tab)
    );
    $('examStudentList').innerHTML = examRenderMentorHod(examWorkflowRecords,
        String(currentUser.role || '').toUpperCase(), $('examStatusSummary').textContent.indexOf('Enabled') >= 0);
});
$('examStudentList').addEventListener('change', event => {
    const input = event.target.closest('[data-exam-field]');
    if (input) return saveExamChange('updateExamFormForward', {
        sem: $('examSemSelect').value,
        enrollment: input.dataset.examEnrollment,
        subjectCode: input.dataset.examCode,
        field: input.dataset.examField,
        value: input.checked
    });
});
$('examStudentList').addEventListener('click', event => {
    const button = event.target.closest('.exam-form-action');
    if (!button) return;
    event.preventDefault();
    const action = button.dataset.action === 'hod' ? 'forwardByHod' : 'forwardByMentor';
    saveExamChange(action, {
        sem: $('examSemSelect').value,
        enrollment: button.dataset.enrollment
    }, button);
});
$('examSemesterToggles').addEventListener('change', event => {
    const input = event.target.closest('[data-exam-sem-toggle]');
    if (!input) return;
    input.setAttribute('aria-checked', input.checked ? 'true' : 'false');
    saveExamChange('saveExamFormConfig', { sem: input.dataset.examSemToggle, enabled: input.checked }, input);
});

const examWorkflowHideViews = hideAllViews;
hideAllViews = function () {
    examWorkflowHideViews();
    $('examWorkflowPanel').classList.add('hidden');
};
const examWorkflowApplyBoot = applyBoot;
applyBoot = function (boot, role) {
    examWorkflowApplyBoot(boot, role);
    role = String(role || getUserRole(currentUser)).toUpperCase();
    const student = role === 'STUDENT';
    $('btnStudentExam').classList.toggle('hidden', !student);
    $('btnExamWorkflow').classList.toggle('hidden', student || !['FACULTY', 'HOD', 'ADMIN'].includes(role));
};
window.showExamWorkflow = showExamWorkflow;
window.downloadExamCsv = downloadExamCsv;
trackPortalNavigation('showExamWorkflow', () => ({ screen: 'dashboard', view: 'exam-form' }));
