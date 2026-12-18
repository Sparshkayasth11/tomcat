const subCats = [
    { key: "Lecture Plan", title: "LECTURE PLAN", icon: "fa-file-alt", color: "text-emerald-600", border: "border-emerald-500" },
    { key: "Notes", title: "SUBJECT NOTES", icon: "fa-book-open", color: "text-blue-600", border: "border-blue-500" },
    { key: "Assignments", title: "ASSIGNMENTS", icon: "fa-tasks", color: "text-purple-600", border: "border-purple-500" },
    { key: "Important links", title: "Important links", icon: "fa-chart-bar", color: "text-indigo-600", border: "border-indigo-500" },
    { key: "Lab Record", title: "LAB RECORD", icon: "fa-flask", color: "text-teal-600", border: "border-teal-500" },
    { key: "Quiz", title: "QUIZZES", icon: "fa-question-circle", color: "text-red-500", border: "border-red-500" },
    { key: "RGPV Old Paper", title: "RGPV PAPERS", icon: "fa-university", color: "text-pink-600", border: "border-pink-500" },
    { key: "Other Materials", title: "OTHER MATERIALS", icon: "fa-folder-open", color: "text-gray-600", border: "border-gray-500" }
];
let subjectRequestId = 0;

function subjectCategories(value) {
    const aliases = {
        lectureplan: 'Lecture Plan',
        moduleplan: 'Lecture Plan',
        note: 'Notes',
        notes: 'Notes',
        subjectnotes: 'Notes',
        assignment: 'Assignments',
        assignments: 'Assignments',
        link: 'Important links',
        links: 'Important links',
        importantlink: 'Important links',
        importantlinks: 'Important links',
        lab: 'Lab Record',
        labplan: 'Lab Record',
        labrecord: 'Lab Record',
        quiz: 'Quiz',
        quizzes: 'Quiz',
        rgpvoldpaper: 'RGPV Old Paper',
        other: 'Other Materials',
        othermaterials: 'Other Materials'
    };
    const categories = [];
    String(value == null ? '' : value).trim().toLowerCase().split(/[\/|,;&]+/).forEach(part => {
        const key = String(part || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const category = aliases[key];
        if (category && categories.indexOf(category) < 0) categories.push(category);
    });
    return categories;
}

function normalizedSubjectCode(value) {
    return String(value == null ? '' : value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function findSubjectByMaterialCode(value, subjects) {
    const raw = String(value == null ? '' : value).trim();
    const normalized = normalizedSubjectCode(raw);
    if (!normalized) return null;
    return subjects.find(subject => {
        const code = normalizedSubjectCode(subject.code);
        const name = normalizedSubjectCode(subject.name);
        if (!code && !name) return false;
        return normalized === code
            || (normalized.indexOf(code) === 0 && !/\d/.test(normalized.charAt(code.length)))
            || normalized === name;
    }) || null;
}

function normalizedSemester(value) {
    const text = String(value == null ? '' : value).trim();
    const match = text.match(/\d+/);
    return match ? String(Number(match[0])) : text.toLowerCase();
}

function isAllSemesters(value) {
    return !String(value == null ? '' : value).trim() || /^all(?:\s+semesters?)?$/i.test(String(value).trim());
}

function fillSubjectDropdowns(subjects) {
    subjects = normalizeListResponse(subjects);
    ['fac-subject', 'dpr-subject'].forEach(id => {
        const sel = $(id), prev = sel.value;
        sel.innerHTML = '';
        sel.appendChild(new Option('Select Assigned Subject...', ''));
        subjects.forEach(s => {
            if (!s || typeof s !== 'object') return;
            const code = subjectField(s, ['code', 'subjectCode', 'subject_code', 'subCode', 'sub', 'sub_code']);
            if (!code) return;
            const name = subjectField(s, ['name', 'subjectName', 'sub_name', 'title']) || code;
            const sem = subjectField(s, ['sem', 'semester']);
            sel.appendChild(new Option((sem ? 'Sem ' + sem + ' | ' : '') + code + ' - ' + name, code));
        });
        if (prev && subjects.some(s => s && subjectField(s, ['code', 'subjectCode', 'subject_code', 'subCode', 'sub', 'sub_code']) === prev)) sel.value = prev;
    });
    subjectsLoadedAt = Date.now();
}

async function refreshSubjects() {
    const action = isHodAdmin() ? 'getAllSubjects' : 'getAssignedSubjects';
    const response = await apiCall(action, action === 'getAllSubjects' ? { sem: 'all' } : {});
    fillSubjectDropdowns(normalizeListResponse(response));
}

function renderMaterialsGrid(grid, subData, showMeta) {
    grid.innerHTML = '';
    subData = subData && typeof subData === 'object' && !Array.isArray(subData) ? subData : {};
    subCats.forEach(conf => {
        const items = Object.keys(subData).reduce((all, key) => {
            if (subjectCategories(key).indexOf(conf.key) < 0) return all;
            return all.concat(normalizeListResponse(subData[key]).filter(i => i && typeof i === 'object'));
        }, []);
        const linksHtml = items.length === 0
            ? '<p class="text-gray-400 text-xs p-3 italic">No files available.</p>'
            : items.map(i => {
                const by = subjectField(i, ['by', 'faculty', 'facultyName']);
                const date = subjectField(i, ['date', 'timestamp']);
                const meta = showMeta && (by || date)
                    ? '<span class="block text-[10px] text-gray-400 font-normal">' + esc(by + (by && date ? ' · ' : '') + date) + '</span>' : '';
                return `<a href="${esc(safeUrl(subjectField(i, ['link', 'url'])))}" target="_blank" rel="noopener noreferrer" class="flex items-start gap-2 py-2 border-b border-gray-100 last:border-0 hover:bg-gray-50 group"><i class="fas fa-caret-right text-gray-300 mt-1 text-xs group-hover:text-blue-500"></i><span class="text-xs font-medium text-gray-700 group-hover:text-blue-700">${esc(subjectField(i, ['topic', 'title']) || i.subjectCode || '')}${meta}</span></a>`;
            }).join('');
        grid.insertAdjacentHTML('beforeend', `<div class="bg-white rounded-xl shadow-sm border-t-4 ${conf.border} border-l border-r border-b border-gray-100"><div class="bg-gray-50 p-3 border-b border-gray-100 flex items-center gap-2"><i class="fas ${conf.icon} ${conf.color} text-sm"></i><h3 class="font-bold text-gray-800 text-xs">${conf.title}</h3></div><div class="p-3 h-[180px] overflow-y-auto">${linksHtml}</div></div>`);
    });
}

function subjectField(subject, names) {
    if (!subject || typeof subject !== 'object') return '';
    const keys = Object.keys(subject);
    for (let i = 0; i < names.length; i++) {
        const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
        const key = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
        const value = key === undefined ? null : subject[key];
        if (value !== null && value !== undefined && typeof value !== 'object') {
            const text = String(value).trim();
            if (text && !/^(undefined|null)$/i.test(text)) return text;
        }
    }
    return '';
}

function containsMaterialEntries(value, depth) {
    if (depth > 8 || value == null) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value !== 'object') return false;
    const materialFields = ['subjectCode', 'subject_code', 'code', 'subject', 'sub', 'category', 'type', 'bucket', 'topic', 'title', 'link', 'url'];
    if (materialFields.some(field => subjectField(value, [field]) !== '')) return true;
    return Object.keys(value).some(key => containsMaterialEntries(value[key], depth + 1));
}

function extractMaterialsSource(response, depth, isCandidate) {
    if (depth > 8 || response == null) return null;
    if (Array.isArray(response)) return response.length || !isCandidate ? response : null;
    if (typeof response !== 'object') return null;
    const keys = Object.keys(response);
    const materialProperties = ['materials', 'items', 'files', 'records', 'subjectMaterials', 'buckets', 'data'];
    for (let i = 0; i < materialProperties.length; i++) {
        const wanted = materialProperties[i].toLowerCase().replace(/[^a-z0-9]/g, '');
        const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
        if (key === undefined) continue;
        const result = extractMaterialsSource(response[key], depth + 1, true);
        if (result) return result;
    }
    if (isCandidate && containsMaterialEntries(response, 0)) return response;
    if (containsMaterialEntries(response, 0)) return response;
    const envelopeFields = ['success', 'status', 'message', 'subjects', 'courses'];
    return envelopeFields.some(field => keys.some(key => key.toLowerCase() === field)) ? null : response;
}

function normalizeStaffSubjectData(response, materialsResponse) {
    const data = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    const subjectCandidates = [data.subjects, data.courses, data.data];
    const subjectRows = subjectCandidates.find(value => normalizeListResponse(value).length)
        || subjectCandidates.find(value => value !== undefined && value !== null)
        || [];
    const subjects = normalizeListResponse(subjectRows).filter(s => s && typeof s === 'object').map(s => {
        const code = subjectField(s, ['code', 'subjectCode', 'subject_code', 'subCode', 'sub', 'sub_code']);
        const facultyName = subjectField(s, ['facultyName', 'faculty_name', 'faculty']);
        return Object.assign({}, s, {
            code: code,
            name: subjectField(s, ['name', 'subjectName', 'sub_name', 'title']) || code,
            sem: subjectField(s, ['sem', 'semester']),
            facultyName: facultyName,
            faculty: facultyName
        });
    }).filter(s => s.code);
    const materials = {};
    const extractedItems = [];
    const apiResponse = arguments.length > 1 ? materialsResponse : window.lastMaterialsApiResponse;
    const sourceMaterials = extractMaterialsSource(apiResponse, 0, false)
        || extractMaterialsSource(response, 0, false);
    function addMaterial(item, codeHint, categoryHint) {
        const rawCode = subjectField(item, ['subjectCode', 'subject', 'code', 'subCode', 'sub']);
        const subject = findSubjectByMaterialCode(rawCode || codeHint, subjects);
        const code = normalizedSubjectCode(subject ? subject.code : rawCode || codeHint);
        const itemCategories = subjectCategories(subjectField(item, ['category', 'cat', 'type', 'bucket', 'section']));
        const hintedCategories = subjectCategories(categoryHint);
        const title = subjectField(item, ['topic', 'title', 'name']);
        const inferredCategories = subjectCategories(title);
        const categories = itemCategories.length ? itemCategories
            : hintedCategories.length ? hintedCategories
            : inferredCategories.length ? inferredCategories : ['Other Materials'];
        const normalizedItem = Object.assign({}, item, {
            topic: title,
            link: subjectField(item, ['link', 'url', 'fileUrl', 'fileLink', 'driveUrl', 'driveLink']),
            by: subjectField(item, ['by', 'author', 'uploadedBy', 'faculty', 'facultyName']),
            date: subjectField(item, ['date', 'timestamp', 'uploadedAt', 'createdAt']),
            sem: subjectField(item, ['sem', 'semester']),
            subjectCode: code,
            category: categories[0]
        });
        extractedItems.push(normalizedItem);
        if (!code) return;
        if (!materials[code]) materials[code] = {};
        categories.forEach(category => {
            if (!materials[code][category]) materials[code][category] = [];
            materials[code][category].push(normalizedItem);
        });
    }
    function isMaterialRecord(value, codeHint) {
        const keys = Object.keys(value).map(key => key.toLowerCase().replace(/[^a-z0-9]/g, ''));
        const hasNestedCollection = keys.some(key => ['items', 'materials', 'files', 'data'].indexOf(key) >= 0);
        if (hasNestedCollection) return false;
        const hasContent = subjectField(value, ['topic', 'title', 'name', 'link', 'url', 'file', 'fileUrl', 'fileLink', 'driveUrl', 'driveLink']) !== '';
        return hasContent || (subjectField(value, ['category', 'cat', 'type', 'bucket', 'section']) !== ''
            && (subjectField(value, ['subjectCode', 'subject', 'code', 'subCode', 'sub']) !== '' || Boolean(codeHint)
                || subjectField(value, ['topic', 'title', 'name']) !== ''));
    }
    function walkMaterials(value, codeHint, categoryHint, depth) {
        if (depth > 8 || value == null) return;
        if (Array.isArray(value)) {
            value.forEach(item => walkMaterials(item, codeHint, categoryHint, depth + 1));
            return;
        }
        if (typeof value !== 'object') return;
        if (isMaterialRecord(value, codeHint)) {
            addMaterial(value, codeHint, categoryHint);
            return;
        }
        const ownCode = subjectField(value, ['subjectCode', 'subject', 'code', 'subCode', 'sub']);
        const ownCategory = subjectField(value, ['category', 'cat', 'type', 'bucket', 'section']);
        Object.keys(value).forEach(key => {
            const category = subjectCategories(key);
            const matchingSubject = findSubjectByMaterialCode(key, subjects);
            const codeLike = /^[A-Z]{1,6}[-_]?\d{2,5}$/i.test(key.trim());
            walkMaterials(value[key], matchingSubject ? matchingSubject.code : codeLike ? key : ownCode || codeHint,
                category.length ? key : ownCategory || categoryHint, depth + 1);
        });
    }
    walkMaterials(sourceMaterials, '', '', 0);
    return { subjects: subjects, materials: materials, items: extractedItems };
}

function normalizePortalStudyMaterials(response) {
    if (response != null) {
        const source = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
        const schemeRows = Array.isArray(source.schemeSyllabus) ? source.schemeSyllabus
            : Array.isArray(source.schemes) ? source.schemes : null;
        const materialRows = Array.isArray(source.materials) ? source.materials
            : Array.isArray(source.items) ? source.items : null;
        if (schemeRows || materialRows) {
            const materials = materialRows || [];
            return {
                subjects: [],
                materials: materials,
                items: materials,
                schemeSyllabus: schemeRows || []
            };
        }
        return normalizeStaffSubjectData(response, response);
    }
    const cachedSources = [
        window.store && window.store.getStudyMaterials,
        window.store && window.store.getSchemeSyllabus,
        window.store && window.store.getSubjectMaterials,
        window.lastMaterialsApiResponse
    ];
    for (let i = 0; i < cachedSources.length; i++) {
        const source = cachedSources[i];
        if (source == null) continue;
        const normalized = normalizeStaffSubjectData(source, source);
        if (normalized.items.length || normalized.subjects.length) return normalized;
    }
    return { subjects: [], materials: {}, items: [] };
}

window.normalizePortalStudyMaterials = normalizePortalStudyMaterials;

function fillStaffSubjectSelect() {
    staffData = normalizeStaffSubjectData(staffData);
    const semF = $('staffSemFilter').value, sel = $('staffSubSelect'), prev = sel.value;
    const subs = staffData.subjects.filter(s => isAllSemesters(semF) || !s.sem || normalizedSemester(s.sem) === normalizedSemester(semF));
    sel.innerHTML = '';
    if (!subs.length) {
        sel.appendChild(new Option(staffData.subjects.length ? 'No subjects in this semester' : 'No subjects available', ''));
        $('staffMaterialsGrid').innerHTML = '';
        $('staffSubInfo').innerText = staffData.subjects.length ? 'No subjects mapped to this semester.' : 'No subjects have been assigned yet.';
        return;
    }
    subs.forEach(s => sel.appendChild(new Option((s.sem ? 'Sem ' + s.sem + ' | ' : '') + s.code + ' - ' + s.name, s.code)));
    const previousSubject = subs.find(s => normalizedSubjectCode(s.code) === normalizedSubjectCode(prev));
    if (previousSubject) sel.value = previousSubject.code;
    renderStaffSubject();
}

function logMySubjectsDebug() {
    const code = $('staffSubSelect').value;
    const sem = $('staffSemFilter').value;
    const subject = staffData.subjects.find(item => normalizedSubjectCode(item.code) === normalizedSubjectCode(code)) || null;
    const extractedMaterials = normalizeListResponse(staffData.items).filter(item => {
        const materialCode = item && item.subjectCode || '';
        const itemSem = subjectField(item, ['sem', 'semester']);
        return code && normalizedSubjectCode(materialCode) === normalizedSubjectCode(code)
            && (isAllSemesters(sem) || !itemSem || isAllSemesters(itemSem)
                || normalizedSemester(itemSem) === normalizedSemester(sem));
    });
    const apiResponse = window.lastMaterialsApiResponse || null;
    const apiData = apiResponse && apiResponse.data;
    console.log('[JNCT_DEBUG] MySubjects:', {
        activeSubject: { subject: subject, code: code, sem: sem || 'All Semesters' },
        apiResponse: apiResponse,
        extractedMaterials: extractedMaterials,
        allMaterials: normalizeListResponse(staffData.items),
        apiResponseKeys: Object.keys(apiResponse || {}),
        apiDataKeys: Object.keys(apiData || {})
    });
}

async function showStaffSubjects(force) {
    hideAllViews();
    $('btnStaffSubs').classList.add('active');
    $('viewTitle').innerText = isHodAdmin() ? 'All Subjects' : 'My Subjects';
    $('staffSubjectPanel').classList.remove('hidden');
    const requestId = ++subjectRequestId;
    const facultyId = String(currentUser.loginId || currentUser.id || '').trim();
    const selectedSem = String($('staffSemFilter').value || '').trim();
    const payload = {
        facultyId: facultyId,
        loginId: facultyId,
        facultyName: String(currentUser.name || currentUser.fullName || '').trim(),
        facultyEmail: String(currentUser.email || '').trim(),
        role: String(currentUser.role || getUserRole(currentUser)).trim(),
        sem: selectedSem || 'all'
    };
    if (force === true || readAppTabCache('getSubjectMaterials', payload) === undefined) {
        $('loading').classList.remove('hidden');
    }
    try {
        let response;
        const loadErrors = [];
        try {
            response = await fetchTabResponse('getSubjectMaterials', payload, force === true);
        } catch (error) {
            loadErrors.push('subject materials: ' + error.message);
        }
        if (requestId !== subjectRequestId || $('staffSubjectPanel').classList.contains('hidden')) return;
        staffData = normalizeStaffSubjectData(response);
        if (!staffData.subjects.length) {
            for (const action of ['getAssignedSubjects', 'getAllSubjects', 'getFacultySubjects', 'bootstrap']) {
                try {
                    const fallback = action === 'bootstrap'
                        ? await load(action, force === true)
                        : await load(action, force === true, payload);
                    const bootstrapData = fallback && typeof fallback === 'object' && !Array.isArray(fallback)
                        ? fallback
                        : {};
                    const nestedBootstrapData = bootstrapData.data && typeof bootstrapData.data === 'object'
                        && !Array.isArray(bootstrapData.data) ? bootstrapData.data : {};
                    const fallbackData = action === 'bootstrap'
                        ? { subjects: bootstrapData.subjects || bootstrapData.courses
                            || nestedBootstrapData.subjects || nestedBootstrapData.courses || [] }
                        : Array.isArray(fallback) ? { subjects: fallback } : fallback;
                    const candidate = normalizeStaffSubjectData(fallbackData, response);
                    if (candidate.subjects.length) {
                        staffData = candidate;
                        break;
                    }
                } catch (fallbackError) {
                    loadErrors.push(action + ': ' + fallbackError.message);
                }
            }
        }
        fillStaffSubjectSelect();
        logMySubjectsDebug();
        if (loadErrors.length) showError('Could not load all subject data: ' + loadErrors.join('; ') + '.');
    } catch (e) {
        if (requestId === subjectRequestId && !$('staffSubjectPanel').classList.contains('hidden')) {
            showError('Could not load subjects: ' + e.message);
        }
    } finally {
        if (requestId === subjectRequestId) $('loading').classList.add('hidden');
    }
}

function renderStaffSubject() {
    const code = $('staffSubSelect').value;
    if (!code) return;
    const sub = normalizeListResponse(staffData.subjects).filter(s => normalizedSubjectCode(s && s.code) === normalizedSubjectCode(code))[0];
    $('viewTitle').innerText = code + ' Materials';
    $('staffSubInfo').innerText = sub
        ? sub.name + (sub.sem ? '  |  Semester ' + sub.sem : '') + '  |  Subject faculty: ' + (sub.facultyName || 'Not assigned')
        : '';
    const materials = staffData.materials && typeof staffData.materials === 'object' ? staffData.materials : {};
    const key = Object.keys(materials).find(subject => normalizedSubjectCode(subject) === normalizedSubjectCode(code));
    let subjectMaterials = key ? materials[key] : {};
    const sem = $('staffSemFilter').value;
    if (!isAllSemesters(sem)) {
        subjectMaterials = Object.keys(subjectMaterials).reduce((filtered, category) => {
            filtered[category] = normalizeListResponse(subjectMaterials[category]).filter(item => {
                const itemSem = subjectField(item, ['sem', 'semester']);
                return !itemSem || isAllSemesters(itemSem) || normalizedSemester(itemSem) === normalizedSemester(sem);
            });
            return filtered;
        }, {});
    }
    renderMaterialsGrid($('staffMaterialsGrid'), subjectMaterials, true);
}

$('staffSubSelect').addEventListener('change', () => showStaffSubjects(false));
$('staffSemFilter').addEventListener('change', () => {
    $('staffSubSelect').value = '';
    showStaffSubjects(false);
});
$('studentSubjectNavs').addEventListener('click', e => {
    const b = e.target.closest('button[data-sub]');
    if (b) loadStudentSubject(b.dataset.sub, b);
});

function showStudentPerformance() {
    hideAllViews();
    $('btnPerf').classList.add('active'); $('viewTitle').innerText = 'My Academic Performance';
    const grid = $('studentMarksGrid');
    grid.innerHTML = '';
    if (!studentData.performance.length) {
        grid.innerHTML = '<p class="text-gray-500">No subject records found yet.</p>';
        $('studentPerformancePanel').classList.remove('hidden');
        return;
    }
    const v = x => esc(x === '' || x == null ? '-' : x);
    const subjectNames = {
        AD501: 'TOC',
        AD502: 'ML',
        AD503: 'IWT',
        AD504: 'Management Information System',
        AD505: 'IWT Lab',
        AD506: 'Linux'
    };
    const codeOf = p => subjectField(p, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']);
    const normalizedCode = value => String(value == null ? '' : value).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const enrollment = String(currentUser.enrollment || currentUser.id || studentData.details && (studentData.details.enrollment || studentData.details.Enrollment) || '')
        .toUpperCase().replace(/[^A-Z0-9]/g, '');
    const belongsToStudent = p => {
        const rowEnrollment = subjectField(p, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']);
        return !enrollment || !rowEnrollment || normalizedCode(rowEnrollment) === enrollment;
    };
    const field = (row, names) => {
        const keys = Object.keys(row);
        for (let i = 0; i < names.length; i++) {
            const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
            const matches = keys.filter(key => key.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
            for (let j = 0; j < matches.length; j++) {
                const value = row[matches[j]];
                if (value !== '' && value !== null && value !== undefined && typeof value !== 'object') {
                    const text = String(value).trim();
                    if (text && !/^(undefined|null)$/i.test(text)) return text;
                }
            }
        }
        return '';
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
    const boxes = (p, type, n, cls, size) => {
        let h = '';
        for (let i = 1; i <= n; i++) h += `<span class="${cls} p-1 rounded text-center">${v(indexedValue(p, type, i))}</span>`;
        return `<div class="grid grid-cols-5 gap-1 ${size} font-bold">${h}</div>`;
    };
    const rowsBySubject = Object.create(null);
    studentData.performance.filter(p => p && typeof p === 'object' && belongsToStudent(p)).forEach(p => {
        const code = normalizedCode(codeOf(p));
        if (!code) return;
        rowsBySubject[code] = Object.assign({}, rowsBySubject[code] || {}, p);
    });
    Object.keys(rowsBySubject).forEach(code => {
        const p = rowsBySubject[code];
        const subjectCode = codeOf(p) || code;
        const shortCode = normalizedCode(subjectCode);
        const displayCode = /^AD50[1-6]$/.test(shortCode) ? shortCode.slice(0, 2) + '-' + shortCode.slice(2) : subjectCode;
        const subjectName = subjectNames[shortCode] || field(p, ['subjectName', 'subName', 'name']) || subjectCode;
        const attendance = field(p, ['att', 'attendance', 'attendancePercent', 'attendancePercentage']);
        const mst1 = field(p, ['mst1', 'mst_1', 'mst 1']);
        const mst2 = field(p, ['mst2', 'mst_2', 'mst 2']);
        const semester = field(p, ['semester', 'sem']);
        grid.insertAdjacentHTML('beforeend', `
            <div class="bg-white border p-4 rounded-xl shadow-sm border-t-4 border-blue-500">
                <h3 class="font-bold text-gray-800 flex justify-between mb-3 border-b pb-2">
                    <span>${esc(subjectName)} (${esc(displayCode)})${semester ? ' <span class="ml-1 text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded">Sem ' + esc(semester) + '</span>' : ''}</span>
                    <span class="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">Att: ${attendance === '' ? '-' : v(attendance) + (/^\s*\d+(?:\.\d+)?\s*$/.test(String(attendance)) ? '%' : '')}</span>
                </h3>
                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                        <div class="text-[10px] uppercase text-red-500 font-bold mb-1">Mid Sems (MST): MST-1 20 Marks, MST-2 30 Marks </div>
                        <div class="flex flex-col gap-1 text-sm">
                            <span class="bg-gray-50 p-1 border rounded w-full flex justify-between"><span>MST-1:</span> <b>${v(mst1)}</b></span>
                            <span class="bg-gray-50 p-1 border rounded w-full flex justify-between"><span>MST-2:</span> <b>${v(mst2)}</b></span>
                        </div>
                    </div>
                    <div><div class="text-[10px] uppercase text-red-500 font-bold mb-1">Assignments: total 05 and 05 Marks each </div>${boxes(p, 'assignment', 5, 'bg-blue-50 text-blue-700', 'text-xs')}</div>
                    <div><div class="text-[10px] uppercase text-red-500 font-bold mb-1">Quizzes Total 05 Quizzes 20 Marks each</div>${boxes(p, 'quiz', 5, 'bg-yellow-50 text-yellow-700', 'text-xs')}</div>
                    <div><div class="text-[10px] uppercase text-red-500 font-bold mb-1">Lab Marks: Total 10 Lab Exp. 10 Marks each </div>${boxes(p, 'lab', 10, 'bg-green-50 text-green-700', 'text-[10px]')}</div>
                </div>
            </div>`);
    });
    $('studentPerformancePanel').classList.remove('hidden');
}

async function loadStudentSubject(subCode, btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    const normalizedCode = normCode(subCode);
    const sem = String(studentData.details && (studentData.details.Sem || studentData.details.semester || studentData.details.sem) || '').replace(/\D/g, '').trim();
    const loginId = String(currentUser.loginId || currentUser.enrollment || currentUser.id || '').trim();
    $('viewTitle').innerText = normalizedCode + ' Materials';
    $('studentSubjectPanel').classList.remove('hidden');
    const payload = {
        sem: sem,
        subjectCode: normalizedCode,
        loginId: loginId,
        enrollmentNo: loginId,
        role: String(currentUser.role || getUserRole(currentUser)).trim()
    };
    if (force === true || readAppTabCache('getSubjectMaterials', payload) === undefined) {
        $('loading').classList.remove('hidden');
    }
    try {
        const response = await fetchTabResponse('getSubjectMaterials', payload, force === true);
        const source = response && typeof response === 'object' ? response : {};
        const materials = source.materials || source.data || source.items || {};
        let cards = Array.isArray(materials)
            ? materials.filter(item => normCode(subjectField(item, ['subjectCode', 'subject_code', 'code', 'subject'])) === normalizedCode)
            : (materials[normalizedCode] || materials[subCode] || {});
        if (Array.isArray(cards)) {
            const grouped = {};
            cards.forEach(item => {
                const categories = subjectCategories(subjectField(item, ['category', 'cat', 'type', 'bucket', 'section']));
                (categories.length ? categories : ['Other Materials']).forEach(category => {
                    if (!grouped[category]) grouped[category] = [];
                    grouped[category].push(item);
                });
            });
            cards = grouped;
        }
        studentData.materials = studentData.materials || {};
        studentData.materials[normalizedCode] = cards;
        renderMaterialsGrid($('materialsGrid'), cards, false);
    } catch (e) {
        showError('Could not load subject materials: ' + e.message);
    } finally {
        $('loading').classList.add('hidden');
    }
}

function updateTaskBadge(list) {
    const me = String(currentUser.email || '').toLowerCase();
    const n = normalizeTasksResponse(list).filter(t => t.email.toLowerCase() === me && t.status !== 'Submitted').length;
    const b = $('taskBadge');
    if (n > 0) { b.innerText = n + ' pending'; b.classList.remove('hidden'); } else b.classList.add('hidden');
}

$('taskFilter').addEventListener('change', renderTasks);

async function showTasks(force) {
    hideAllViews();
    $('btnTasks').classList.add('active');
    $('viewTitle').innerText = isHodAdmin() ? 'Faculty Tasks' : 'My Tasks';
    $('tasksPanel').classList.remove('hidden');
    if (isHodAdmin()) $('taskAssignBox').classList.remove('hidden');
    if (force === true || readAppTabCache('getTasks', {}) === undefined) $('loading').classList.remove('hidden');
    try {
        taskData = normalizeTasksResponse(await fetchTabResponse('getTasks', {}, force === true));
        updateTaskBadge(taskData);
        renderTasks();
    } catch (e) { showError('Could not load tasks: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

function renderTasks() {
    taskData = normalizeTasksResponse(taskData);
    const f = $('taskFilter').value, me = String(currentUser.email || '').toLowerCase();
    const rows = taskData.filter(t => !f || t.status === f);
    const pend = taskData.filter(t => t.status !== 'Submitted').length;
    $('taskInfo').innerText = taskData.length + ' task(s), ' + pend + ' pending';
    const list = $('taskList');
    if (!rows.length) { list.innerHTML = '<p class="text-gray-500">No tasks to show.</p>'; return; }
    const today = new Date().toISOString().slice(0, 10);
    list.innerHTML = rows.map(t => {
        const done = t.status === 'Submitted', overdue = !done && t.due && t.due < today;
        const badge = done ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">Submitted</span>'
            : overdue ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">Overdue</span>'
            : '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">Pending</span>';
        const who = isHodAdmin() ? '<p class="text-xs text-gray-500 mt-1"><i class="fas fa-user mr-1"></i>Assigned to: <b>' + esc(t.faculty) + '</b></p>' : '<p class="text-xs text-gray-500 mt-1"><i class="fas fa-user-shield mr-1"></i>Assigned by: <b>' + esc(t.by) + '</b></p>';
        let body = '';
        if (done) {
            body = '<div class="mt-3 bg-green-50 border border-green-100 rounded p-3 text-sm"><p class="font-bold text-green-800 text-xs mb-1">Submission (' + esc(t.submittedAt) + ')</p><p class="whitespace-pre-line text-gray-700">' + esc(t.text) + '</p>' +
                (t.link ? '<a href="' + esc(safeUrl(t.link)) + '" target="_blank" rel="noopener noreferrer" class="inline-block mt-2 text-xs text-blue-600 underline"><i class="fas fa-external-link-alt mr-1"></i>Open link</a>' : '') + '</div>';
        } else if (t.email === me) {
            body = '<div class="mt-3 border-t pt-3" data-task="' + esc(t.id) + '">' +
                '<textarea class="tk-text w-full p-2 border rounded mb-2 text-sm" rows="2" maxlength="2000" placeholder="Describe what you completed..."></textarea>' +
                '<input type="url" class="tk-link w-full p-2 border rounded mb-2 text-sm" placeholder="Optional proof link (https://...)">' +
                '<button type="button" class="tk-submit bg-green-600 text-white px-4 py-2 rounded font-bold text-sm">Submit Task</button>' +
                '<span class="tk-msg text-sm font-bold ml-3"></span></div>';
        }
        return '<div class="bg-white border rounded-lg p-4 shadow-sm border-l-4 ' + (done ? 'border-green-400' : overdue ? 'border-red-400' : 'border-yellow-400') + '">' +
            '<div class="flex flex-wrap items-center gap-2">' + badge + '<h3 class="font-bold text-gray-800">' + esc(t.title) + '</h3></div>' +
            (t.desc ? '<p class="text-sm text-gray-700 mt-2 whitespace-pre-line">' + esc(t.desc) + '</p>' : '') +
            who + '<p class="text-xs text-gray-500 mt-1"><i class="fas fa-calendar mr-1"></i>Created: ' + esc(t.created) + (t.due ? ' &middot; Due: <b>' + esc(t.due) + '</b>' : '') + '</p>' + body + '</div>';
    }).join('');
}

$('taskList').addEventListener('click', async e => {
    const btn = e.target.closest('.tk-submit');
    if (!btn) return;
    const box = btn.closest('[data-task]');
    const id = box.dataset.task, text = box.querySelector('.tk-text').value.trim(), link = box.querySelector('.tk-link').value.trim();
    const msg = box.querySelector('.tk-msg');
    msg.className = 'tk-msg text-sm font-bold ml-3';
    if (!text) { msg.innerText = 'Describe what you completed.'; msg.classList.add('text-red-600'); return; }
    if (link && !/^https:\/\//i.test(link)) { msg.innerText = 'Link must start with https://'; msg.classList.add('text-red-600'); return; }
    btn.disabled = true; msg.innerText = 'Submitting...'; msg.classList.add('text-gray-500');
    try {
        await apiCall('submitTask', { id: id, text: text, link: link });
        stale('getTasks');
        await showTasks(true);
    } catch (err) {
        btn.disabled = false; msg.innerText = 'Error: ' + err.message; msg.className = 'tk-msg text-sm font-bold ml-3 text-red-600';
    }
});

let myCourses = [];
let activeCourseId = '';
let myCoursesLoaded = false;
let myCoursesLoadedFor = '';
const courseWeekRequests = {};
const COURSE_CONTENT_VERSION = 7;
const COURSE_WEEK_TITLES = [
    {
        match: /theory of computation|automata|formal language/i,
        codeMatch: /\bad\s*502\b/i,
        topics: ['Alphabets, strings, and formal languages', 'DFA, NFA, and automata equivalence', 'Regular expressions and the pumping lemma', 'Context-free grammars and parse trees', 'Pushdown automata and context-free languages', 'Turing machines and computability', 'Decidability, reductions, and the halting problem', 'Complexity classes P, NP, and NP-completeness']
    },
    {
        match: /\b(dbms|database|sql)\b/i,
        codeMatch: /\bad\s*506\b/i,
        topics: ['ER modeling, relational schemas, keys, and integrity', 'Relational algebra, calculus, and SQL queries', 'SQL joins, grouping, and nested queries', 'Functional dependencies and 1NF/2NF/3NF/BCNF', 'Transactions, schedules, and ACID properties', 'Serializability, locking, 2PL, and deadlocks', 'Recovery, file organization, and B/B+ trees', 'Query optimization, distributed databases, and NoSQL']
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
        ]
    },
    { match: /data structures?|\bds\b/i, topics: ['Arrays, linked lists, and complexity', 'Stacks, queues, and applications', 'Trees, traversals, and binary search trees', 'AVL trees, heaps, and priority queues', 'Hashing and collision resolution', 'Graph representations, BFS, and DFS', 'Sorting and searching algorithms', 'Algorithm analysis and data-structure selection'] },
    { match: /operating systems?|\bos\b/i, topics: ['Processes, threads, and CPU scheduling', 'Synchronization, semaphores, and classical problems', 'Deadlocks and resource allocation', 'Memory management and paging', 'Virtual memory and page replacement', 'File systems and disk scheduling', 'I/O systems and device management', 'Protection, security, and OS case studies'] },
    { match: /computer networks?|networking|data communication/i, topics: ['Layered models and physical transmission', 'Data-link protocols and error detection', 'Ethernet, switching, and VLANs', 'IPv4 addressing, subnetting, and routing', 'IPv6 and network-layer services', 'TCP, UDP, and transport control', 'DNS, HTTP, and application protocols', 'Congestion control and network security'] },
    { match: /machine learning|deep learning|\bml\b/i, topics: ['Learning paradigms and data preparation', 'Linear and logistic regression', 'Loss functions, optimization, and regularization', 'Classification and model evaluation', 'Decision trees and ensemble methods', 'Clustering and dimensionality reduction', 'Neural networks and backpropagation', 'Generalization, validation, and responsible ML'] },
    { match: /artificial intelligence|intelligent systems|\bai\b/i, topics: ['Problem formulation and state-space search', 'BFS, DFS, and uninformed search', 'Heuristic search and A*', 'Adversarial search and game trees', 'Knowledge representation and propositional logic', 'First-order logic and inference', 'Planning and Bayesian reasoning', 'Machine learning foundations and AI ethics'] },
    { match: /design and analysis|algorithms?|\bdaa\b/i, topics: ['Asymptotic analysis and recurrences', 'Divide-and-conquer algorithms', 'Greedy algorithms and correctness proofs', 'Dynamic programming', 'Graph algorithms and shortest paths', 'Network flow and matching', 'NP-completeness and reductions', 'Approximation and randomized algorithms'] },
    { match: /compiler design|compiler construction|compilers?/i, topics: ['Compiler phases and lexical analysis', 'Regular expressions and finite automata', 'Context-free grammars and parsing', 'LL and LR parsing', 'Semantic analysis and syntax-directed translation', 'Intermediate representations and code generation', 'Runtime environments and storage allocation', 'Code optimization and data-flow analysis'] },
    { match: /computer organization|computer architecture|\bcoa\b|digital logic/i, topics: ['Number systems, Boolean algebra, and logic circuits', 'Combinational and sequential circuit design', 'Instruction formats and addressing modes', 'Processor datapath and control unit', 'Pipelining and processor hazards', 'Memory hierarchy and cache mapping', 'I/O, interrupts, and DMA', 'Performance metrics and parallel architectures'] },
    { match: /discrete mathematics|discrete structures|graph theory/i, topics: ['Propositional logic and proof techniques', 'Predicate logic, sets, and relations', 'Functions, equivalence relations, and partial orders', 'Counting and the pigeonhole principle', 'Recurrences and induction', 'Graphs, connectivity, and trees', 'Boolean algebra and combinatorics', 'Probability and discrete applications'] },
    { match: /data science|data analytics|data mining|big data/i, topics: ['Data lifecycle, types, and data quality', 'Descriptive statistics and probability distributions', 'Data preprocessing and feature engineering', 'Exploratory analysis and visualization', 'Regression, classification, and evaluation', 'Clustering and dimensionality reduction', 'Big-data processing and distributed systems', 'Data governance, privacy, and project synthesis'] },
    { match: /programming|python|\bc language\b|problem solving/i, topics: ['Types, expressions, and control flow', 'Functions, recursion, and parameter passing', 'Arrays, strings, and memory representation', 'Pointers, structures, and dynamic allocation', 'Object-oriented programming and abstraction', 'Exceptions, modules, and libraries', 'File handling, testing, and debugging', 'Algorithmic problem solving and complexity'] }
];
const COURSE_DYNAMIC_WEEK_FOCUSES = [
    'core concepts and terminology', 'formal models and representations',
    'structures, relationships, and constraints', 'operations and analytical methods',
    'algorithms, correctness, and complexity', 'system design and implementation',
    'performance, limitations, and trade-offs', 'integrated technical applications'
];

function normalizeCourseSubjectText(value) {
    return String(value == null ? '' : value).toLowerCase()
        .replace(/[()]/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function courseSubjectName(course) {
    return subjectField(course, ['courseTitle', 'title', 'name']);
}

function courseSubjectCode(course) {
    return subjectField(course, ['courseId', 'courseCode', 'id']);
}

function courseSubjectProfile(course) {
    const title = normalizeCourseSubjectText(courseSubjectName(course));
    const code = normalizeCourseSubjectText(courseSubjectCode(course));
    return COURSE_WEEK_TITLES.find(item => item.match.test(title)) ||
        COURSE_WEEK_TITLES.find(item =>
            (item.codeMatch && item.codeMatch.test(code)) || item.match.test(code)) ||
        null;
}

function dynamicCourseWeekTopics(courseTitle) {
    const title = String(courseTitle || '').trim() || 'CSE course';
    const normalized = normalizeCourseSubjectText(title);
    const terms = normalized.split(' ').filter(term =>
        term.length > 1 && !/^(a|an|and|for|in|of|the|to|with|course|subject|cse|cs|ad|\d+)$/.test(term));
    const subjectWords = terms.join(' ') || title;
    return COURSE_DYNAMIC_WEEK_FOCUSES.map(focus =>
        title + ': ' + subjectWords + ' ' + focus);
}

function courseTitleText(course) {
    return courseSubjectName(course) || courseSubjectCode(course) || 'CSE course';
}

function courseWeekTitle(course, weekNumber) {
    const title = courseTitleText(course);
    const profile = courseSubjectProfile(course);
    return profile
        ? profile.topics[weekNumber - 1]
        : dynamicCourseWeekTopics(title)[weekNumber - 1];
}

function courseModuleHasGenericContent(module) {
    const content = JSON.stringify(module || {});
    return /foundations.{0,25}learning goals|core syntax.{0,30}essential concepts|first step when learning|worked example|useful way to practice|finding a mistake|understand a course task|follow.{0,20}example/i.test(content);
}

function isCurrentCourseModule(module) {
    return Boolean(module && Number(module.curriculumVersion) === COURSE_CONTENT_VERSION &&
        !courseModuleHasGenericContent(module));
}

function updateCourseCount(count) {
    const badge = $('courseCount');
    if (!badge) return;
    const courseCount = Math.max(0, Number(count) || 0);
    badge.textContent = courseCount ? String(courseCount) : '';
    badge.classList.toggle('hidden', courseCount === 0);
}

function parseCourseJson(value, fallback) {
    if (value && typeof value === 'object') return value;
    if (typeof value !== 'string' || !value.trim()) return fallback;
    try { return JSON.parse(value); } catch (_) { return fallback; }
}

function shuffleCourseQuizOptions(options) {
    const shuffled = options.slice();
    for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        const option = shuffled[index];
        shuffled[index] = shuffled[swapIndex];
        shuffled[swapIndex] = option;
    }
    return shuffled;
}

function courseHasWeekContent(week) {
    return Boolean(isCurrentCourseModule(week) &&
        normalizeListResponse(parseCourseJson(week.lessons, week.lessons)).length === 7 &&
        normalizeListResponse(parseCourseJson(week.quiz, week.quiz)).length === 5);
}

function notifyCourseQuizAvailable(course, weekNumber, module) {
    const quiz = normalizeListResponse(parseCourseJson(module && module.quiz, []));
    if (!quiz.length) return;

    const courseId = subjectField(course, ['courseId', 'courseCode', 'id']);
    const notificationKey = String(courseId) + ':' + Number(weekNumber);
    const courseTitle = subjectField(course, ['courseTitle', 'title', 'name']) || 'this course';
    const message = 'Quiz Assigned by Teacher: Week ' + Number(weekNumber) +
        ' quiz is available for ' + courseTitle + '.';
    if (typeof window.updateToastSequenceItem === 'function') {
        window.updateToastSequenceItem('teacher-quiz-course', message, 'info');
    }
    if (typeof window.removeToastRotationNotice === 'function') {
        window.removeToastRotationNotice('teacher-quiz-general', 'quizzes');
    }
    if (typeof window.addToastRotationNotice === 'function') {
        window.addToastRotationNotice('course-quiz:' + notificationKey, message, 'info', 'quizzes');
    }
}

function renderCourseWeekContent(course, weekNumber, week) {
    const lessons = normalizeListResponse(parseCourseJson(week && week.lessons, []));
    const quiz = normalizeListResponse(parseCourseJson(week && week.quiz, [])).slice(0, 5);
    const reading = subjectField(week, ['readingMaterial', 'introduction', 'content']);
    const source = subjectField(week, ['contentSource']);
    const courseId = subjectField(course, ['courseId', 'courseCode', 'id']);
    const courseTitle = subjectField(course, ['courseTitle', 'title', 'name']) || 'Course';
    const weekTitle = subjectField(week, ['title', 'name', 'weekTitle']) || 'Week ' + weekNumber;
    const hasDayNumbers = lessons.some(lesson => subjectField(lesson, ['day', 'dayNumber']) !== '');
    const lessonByDay = Array.from({ length: 7 }, (_, index) =>
        lessons.find(lesson => Number(subjectField(lesson, ['day', 'dayNumber'])) === index + 1) ||
        (!hasDayNumbers ? lessons[index] : null) || {}
    );
    const readingMarkup = reading
        ? '<p class="text-sm text-gray-700 whitespace-pre-line leading-6 mb-4">' + esc(reading) + '</p>'
        : '';
    const learningPathMarkup = '<section class="course-learning-map my-5 rounded-xl border border-blue-100 bg-blue-50 p-4" aria-label="Weekly learning path">' +
        '<p class="text-xs font-bold uppercase tracking-wide text-blue-800">' + esc(courseTitle) + ' · Week ' + weekNumber + ' learning path</p>' +
        '<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">' +
        lessonByDay.map((lesson, index) =>
            '<div class="rounded-lg border border-blue-100 bg-white p-2 text-center">' +
            '<span class="block text-xs font-bold text-blue-700">Day ' + (index + 1) + '</span>' +
            '<span class="mt-1 block text-xs font-semibold text-gray-700">' +
            esc(subjectField(lesson, ['title']) || 'Study ' + weekTitle) + '</span></div>'
        ).join('') + '</div></section>';
    const lessonsMarkup = '<ol class="course-lesson-list space-y-3">' + lessonByDay.map((lesson, index) => {
        const title = subjectField(lesson, ['title']) || 'Lesson ' + (index + 1);
        const content = subjectField(lesson, ['content', 'explanation', 'description']);
        const example = subjectField(lesson, ['example', 'workedExample']);
        const diagram = subjectField(lesson, ['diagram', 'visualization']);
        const diagramMarkup = '<div class="mt-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3" role="img" aria-label="Day ' +
            (index + 1) + ' concept diagram: ' + esc(courseTitle + ', ' + weekTitle + ', ' + title) + '">' +
            '<p class="text-xs font-bold uppercase tracking-wide text-indigo-800">Concept diagram</p>' +
            '<div class="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-950">' +
            '<span class="rounded-md bg-white px-2 py-1">' + esc(courseTitle) + '</span><span aria-hidden="true">→</span>' +
            '<span class="rounded-md bg-white px-2 py-1">Week ' + weekNumber + ': ' + esc(weekTitle) + '</span>' +
            '<span aria-hidden="true">→</span><span class="rounded-md bg-white px-2 py-1">Day ' + (index + 1) + ': ' +
            esc(title) + '</span></div>' +
            (diagram ? '<p class="mt-2 whitespace-pre-line text-sm text-indigo-950">' + esc(diagram) + '</p>' : '') + '</div>';
        return '<li class="course-lesson rounded-xl border border-gray-200 bg-white p-4 md:p-5">' +
            '<div class="flex items-start gap-3"><span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-extrabold text-blue-800">' +
            (index + 1) + '</span><div class="min-w-0 flex-1"><p class="text-xs font-bold uppercase tracking-wide text-blue-700">Day ' + (index + 1) + '</p>' +
            '<h4 class="mt-1 font-bold text-gray-900">' + esc(title) + '</h4>' +
            (content ? '<p class="mt-2 whitespace-pre-line text-sm leading-6 text-gray-700">' + esc(content) + '</p>' :
                '<p class="mt-2 text-sm text-gray-500">Lesson explanation is not available yet.</p>') +
            (example ? '<div class="mt-3 rounded-lg border-l-4 border-amber-400 bg-amber-50 p-3 text-sm text-gray-700"><p class="font-bold text-amber-900">Worked example</p><p class="mt-1 whitespace-pre-line">' +
                esc(example) + '</p></div>' : '') +
            diagramMarkup + '</div></div></li>';
    }).join('') + '</ol>';
    const sourceMarkup = source
        ? '<p class="text-xs text-gray-500 mb-3">' +
            (source === 'ai' ? 'AI-generated weekly teaching content' : 'Starter teaching content') + '</p>'
        : '';
    const quizMarkup = quiz.length
        ? '<section class="course-quiz-view hidden mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4 md:p-5" data-course-id="' +
            esc(courseId) + '" data-week="' + weekNumber + '" aria-label="Week ' + weekNumber + ' progress quiz">' +
            '<button type="button" class="course-back-to-lessons mb-4 text-sm font-bold text-blue-700 underline" data-course-id="' +
            esc(courseId) + '" data-week="' + weekNumber + '">Back to weekly lessons</button>' +
            '<form class="course-quiz" data-course-id="' + esc(courseId) + '" data-week="' + weekNumber + '">' +
            '<h4 class="font-bold text-gray-900 mb-2">Week ' + weekNumber + ' progress quiz</h4>' +
            '<p class="text-sm text-gray-600 mb-4">Answer each question. A score of 70% passes and completes this week.</p>' +
            quiz.map((question, index) => {
                const questionId = subjectField(question, ['id', 'questionId', 'key']) || String(index);
                const prompt = subjectField(question, ['question', 'text', 'title', 'prompt']) || 'Question ' + (index + 1);
                const questionOptions = question && (question.options || question.choices);
                const options = shuffleCourseQuizOptions(
                    normalizeListResponse(parseCourseJson(questionOptions, []))
                );
                return '<fieldset class="mb-4 rounded-lg border border-indigo-100 bg-white p-3"><legend class="text-sm font-semibold text-gray-800 mb-2">' +
                    (index + 1) + '. ' + esc(prompt) + '</legend>' +
                    (options.length ? options.map((option, optionIndex) => {
                        const label = option && typeof option === 'object'
                            ? subjectField(option, ['text', 'label', 'value', 'name']) || String(optionIndex + 1)
                            : String(option);
                        const optionValue = option && typeof option === 'object'
                            ? subjectField(option, ['value', 'id', 'text', 'label', 'name']) || String(optionIndex)
                            : String(option);
                        return '<label class="flex items-start gap-2 text-sm text-gray-700 mb-1"><input required type="radio" name="q-' +
                            esc(questionId) + '" value="' + esc(optionValue) + '"><span>' + esc(label) + '</span></label>';
                    }).join('') : '<p class="text-xs text-red-600">Quiz choices are not configured.</p>') +
                    '</fieldset>';
            }).join('') +
            '<button type="submit" class="bg-blue-700 text-white px-4 py-2 rounded font-bold text-sm">Submit quiz</button>' +
            '<span class="course-quiz-message text-sm font-bold ml-3" role="status"></span></form></section>'
        : '<p class="text-sm text-amber-700 mt-4">No quiz is configured for this week.</p>';
    const completedWeeks = normalizeListResponse(parseCourseJson(course.completedWeeks, course.completedWeeks)).map(Number);
    const startQuizMarkup = quiz.length && completedWeeks.indexOf(Number(weekNumber)) < 0
        ? '<div class="course-start-quiz-wrap mt-5 border-t border-gray-200 pt-5">' +
            '<p class="mb-3 text-sm text-gray-600">Finish Day 7, then take the five-question weekly progress quiz.</p>' +
            '<button type="button" class="course-start-quiz rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-800" data-course-id="' +
            esc(courseId) + '" data-week="' + weekNumber + '">Start Quiz</button></div>'
        : '';
    return '<div class="course-lessons-view"><h3 class="mb-3 text-lg font-extrabold text-gray-900">Week ' + weekNumber + ': ' +
        esc(weekTitle) + '</h3>' + sourceMarkup + readingMarkup + learningPathMarkup + lessonsMarkup + startQuizMarkup +
        '</div>' + quizMarkup;
}

function renderCourseWeek(course, weekNumber) {
    const courseId = subjectField(course, ['courseId', 'courseCode', 'id']);
    const completed = normalizeListResponse(parseCourseJson(course.completedWeeks, course.completedWeeks)).map(Number);
    const isComplete = completed.indexOf(weekNumber) >= 0;
    const locked = weekNumber > 1 && !isComplete && completed.indexOf(weekNumber - 1) < 0;
    const weeks = normalizeListResponse(parseCourseJson(course.modules, course.modules));
    const week = weeks[weekNumber - 1] || {};
    const storedTitle = subjectField(week, ['title', 'name', 'weekTitle']);
    const title = isCurrentCourseModule(week) && storedTitle && !courseModuleHasGenericContent(week)
        ? storedTitle
        : courseWeekTitle(course, weekNumber);
    const loaded = courseHasWeekContent(week);
    const content = locked
        ? '<p class="text-sm text-gray-500">Complete the previous week to unlock this week.</p>'
        : loaded
            ? renderCourseWeekContent(course, weekNumber, week)
            : '<p class="text-sm text-gray-500">Open this week to load its lesson and quiz.</p>';
    return '<details class="course-week border rounded-lg bg-white overflow-hidden" data-course-id="' +
        esc(courseId) + '" data-week="' + weekNumber + '">' +
        '<summary class="cursor-pointer list-none p-4 flex items-center justify-between gap-3 font-bold text-gray-800">' +
        '<span>' + esc(title) + '</span><span class="text-xs ' + (isComplete ? 'text-green-700' : locked ? 'text-gray-400' : 'text-blue-700') + '">' +
        (isComplete ? 'Completed' : locked ? 'Locked' : 'Available') + '</span></summary>' +
        '<div class="course-week-content p-4 border-t">' + content + '</div></details>';
}

function completedCourseWeeks(course) {
    return normalizeListResponse(parseCourseJson(course && course.completedWeeks, []))
        .map(Number)
        .filter((week, index, weeks) =>
            Number.isInteger(week) && week >= 1 && week <= 8 && weeks.indexOf(week) === index
        );
}

function courseHasCompletedAllWeeks(course) {
    const completedWeeks = completedCourseWeeks(course);
    return [1, 2, 3, 4, 5, 6, 7, 8].every(week => completedWeeks.indexOf(week) >= 0);
}

function mergeCourseSubjectLists() {
    const subjects = [];
    const seen = Object.create(null);
    Array.prototype.slice.call(arguments).forEach(list => {
        normalizeListResponse(list).forEach(subject => {
            if (!isExamCourseSubject(subject)) return;
            const code = normalizedSubjectCode(subjectField(subject, [
                'examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode', 'subject'
            ]));
            const name = normalizedSubjectCode(subjectField(subject, ['subjectName', 'name', 'title', 'courseTitle']));
            const key = code || name;
            if (!key || seen[key]) return;
            seen[key] = true;
            subjects.push(subject);
        });
    });
    return subjects;
}

function courseMatchesExamSubject(course, subject) {
    const subjectCode = normalizedSubjectCode(subjectField(subject, [
        'examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode', 'subject'
    ]));
    const courseCode = normalizedSubjectCode(subjectField(course, [
        'examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode', 'courseId', 'id', 'subject'
    ]));
    if (subjectCode && courseCode === subjectCode) return true;
    const subjectName = normalizedSubjectCode(subjectField(subject, ['subjectName', 'name', 'title', 'courseTitle']));
    const courseName = normalizedSubjectCode(subjectField(course, ['subjectName', 'courseTitle', 'name', 'title']));
    return Boolean(subjectName && courseName && subjectName === courseName);
}

function mergeExamSubjectsWithCourses(subjects, courses) {
    const serverCourses = normalizeListResponse(courses).filter(isExamCourseSubject);
    const merged = subjects.map(subject => {
        const existing = serverCourses.find(course => courseMatchesExamSubject(course, subject));
        const code = subjectField(subject, [
            'examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode', 'subject'
        ]);
        const courseId = subjectField(existing, ['courseId', 'courseCode', 'id']) ||
            subjectField(subject, ['courseId', 'courseCode']) || code;
        const title = subjectField(existing, ['courseTitle', 'title', 'name']) ||
            subjectField(subject, ['subjectName', 'name', 'title', 'courseTitle']) || code;
        return Object.assign({}, subject, existing || {}, {
            courseId: courseId,
            courseTitle: title,
            examSubjectCode: code,
            sem: subjectField(subject, ['sem', 'semester']) ||
                subjectField(existing, ['sem', 'semester']) ||
                String(studentData.details && (studentData.details.semester || studentData.details.Sem || studentData.details.sem) || '')
        });
    }).filter(course =>
        isExamCourseSubject(course) && subjectField(course, ['courseId', 'courseCode', 'id'])
    );
    const seen = Object.create(null);
    merged.forEach(course => {
        const code = normalizedSubjectCode(subjectField(course, [
            'examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode', 'courseId', 'id'
        ]));
        const name = normalizedSubjectCode(subjectField(course, [
            'subjectName', 'courseTitle', 'name', 'title'
        ]));
        if (code) seen['code:' + code] = true;
        if (name) seen['name:' + name] = true;
    });
    serverCourses.forEach(course => {
        const explicitlyAssigned = typeof isExplicitlyAssignedCourse === 'function' &&
            isExplicitlyAssignedCourse(course);
        const semesterCourse = typeof isSemesterCourse === 'function' && isSemesterCourse(course);
        if (!explicitlyAssigned && !semesterCourse) return;
        const code = normalizedSubjectCode(subjectField(course, [
            'examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode', 'courseId', 'id'
        ]));
        const name = normalizedSubjectCode(subjectField(course, [
            'subjectName', 'courseTitle', 'name', 'title'
        ]));
        if (!code && !name) return;
        if ((code && seen['code:' + code]) || (name && seen['name:' + name])) return;
        if (code) seen['code:' + code] = true;
        if (name) seen['name:' + name] = true;
        merged.push(course);
    });
    return merged;
}

function courseIdentifier(course) {
    return String(subjectField(course, ['courseId', 'courseCode', 'id']) || '');
}

function renderCourseCard(course) {
    const id = courseIdentifier(course);
    const title = subjectField(course, ['courseTitle', 'title', 'name']) || id || 'Course';
    const code = subjectField(course, ['examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode']) || id;
    const weeks = completedCourseWeeks(course);
    const completed = courseHasCompletedAllWeeks(course);
    const nextWeek = [1, 2, 3, 4, 5, 6, 7, 8].find(week => weeks.indexOf(week) < 0) || 8;
    const completionDate = subjectField(course.completion, ['completedAt']);
    const modules = normalizeListResponse(parseCourseJson(course.modules, course.modules));
    course.modules = Array.from({ length: 8 }, (_, index) => {
        const module = modules[index] || {};
        return isCurrentCourseModule(module)
            ? module
            : {
                week: index + 1,
                title: courseWeekTitle(course, index + 1),
                curriculumVersion: 0
            };
    });
    return '<article class="course-active-card bg-white border rounded-xl shadow-sm p-4 md:p-6" data-course-card="' + esc(id) + '">' +
        '<div class="flex flex-wrap items-start justify-between gap-3 mb-4"><div><h2 class="text-lg font-bold text-gray-800">' + esc(title) + '</h2>' +
        '<p class="text-xs text-gray-500 mt-1">Course code: ' + esc(code || '-') + '</p></div>' +
        '<span class="text-xs font-bold rounded-full px-3 py-1 ' + (completed ? 'bg-green-100 text-green-800' : 'bg-blue-50 text-blue-800') + '">' +
        weeks.length + ' / 8 weeks complete</span></div>' +
        '<div class="mb-4" role="progressbar" aria-label="' + weeks.length + ' of 8 weeks completed" aria-valuemin="0" aria-valuemax="8" aria-valuenow="' +
        weeks.length + '"><div class="h-2 overflow-hidden rounded-full bg-gray-100"><div class="h-full rounded-full bg-blue-700" style="width:' +
        (weeks.length * 12.5) + '%"></div></div></div>' +
        (!completed ? '<button type="button" class="course-start mb-4 bg-blue-700 text-white px-4 py-2 rounded font-bold text-sm" data-course-id="' +
            esc(id) + '" data-week="' + nextWeek + '">' + (weeks.length ? 'Continue course' : 'Start course') + '</button>' : '') +
        '<div class="course-week-grid">' + Array.from({ length: 8 }, (_, index) => renderCourseWeek(course, index + 1)).join('') + '</div>' +
        '<section class="course-completion-area mt-5 rounded-xl border ' + (completed ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50') +
        ' p-4" aria-label="Course Completion Certificate"><h3 class="font-bold text-gray-900">Course Completion Certificate</h3>' +
        (completed
            ? '<p class="mt-1 mb-3 text-sm text-green-800">Course completed' + (completionDate ? ' on ' + esc(formatCourseDate(completionDate)) : '') + '. Your certificate is ready.</p>' +
                '<button type="button" class="course-certificate bg-green-700 hover:bg-green-800 text-white px-4 py-2 rounded-lg font-bold text-sm" data-course-id="' +
                esc(id) + '">Download Certificate</button>'
            : '<p class="mt-1 text-sm text-gray-600">' + weeks.length + ' of 8 weeks complete. Complete all eight weeks to unlock your certificate.</p>' +
                '<button type="button" class="mt-3 cursor-not-allowed bg-gray-200 text-gray-500 px-4 py-2 rounded-lg font-bold text-sm" disabled>In progress</button>') +
        '</section></article>';
}

function selectMyCourse(courseId) {
    const course = myCourses.find(item => courseIdentifier(item) === String(courseId));
    if (!course) return;
    activeCourseId = courseIdentifier(course);
    const activeIndex = myCourses.indexOf(course);
    const container = $('myCoursesList');
    container.querySelectorAll('.course-tab').forEach(tab => {
        tab.setAttribute('aria-selected', String(tab.dataset.courseId === activeCourseId));
    });
    const panel = $('courseActivePanel');
    if (panel) {
        panel.setAttribute('aria-labelledby', 'course-tab-' + activeIndex);
        panel.innerHTML = renderCourseCard(course);
    }
}

function renderMyCourses(courses) {
    myCourses = normalizeListResponse(courses).filter(isExamCourseSubject);
    updateCourseCount(myCourses.length);
    const container = $('myCoursesList');
    if (!myCourses.length) {
        activeCourseId = '';
        container.innerHTML = '<div class="bg-white border rounded-xl p-5 text-sm text-gray-600">No semester exam subjects were found for your enrollment.</div>';
        return;
    }

    let activeCourse = myCourses.find(course => courseIdentifier(course) === activeCourseId);
    if (!activeCourse) {
        activeCourse = myCourses[0];
        activeCourseId = courseIdentifier(activeCourse);
    }
    const tabs = myCourses.map((course, index) => {
        const id = courseIdentifier(course);
        const title = subjectField(course, ['courseTitle', 'title', 'name']) || id || 'Course';
        const code = subjectField(course, ['examSubjectCode', 'subjectCode', 'subCode', 'code', 'courseCode']) || id || title;
        return '<button type="button" class="course-tab" role="tab" id="course-tab-' + index +
            '" aria-controls="courseActivePanel" aria-selected="' + String(id === activeCourseId) +
            '" data-course-id="' + esc(id) + '" title="' + esc(title) + '">' +
            '<span class="course-tab-code">' + esc(code) + '</span>' +
            (title !== code ? '<span class="course-tab-title">' + esc(title) + '</span>' : '') + '</button>';
    }).join('');
    const activeIndex = myCourses.indexOf(activeCourse);
    container.innerHTML = '<div class="course-tab-bar" role="tablist" aria-label="Your courses">' + tabs + '</div>' +
        '<div id="courseActivePanel" class="course-active-panel" role="tabpanel" aria-labelledby="course-tab-' +
        activeIndex + '">' + renderCourseCard(activeCourse) + '</div>';
}

function formatCourseDate(value) {
    const date = new Date(value);
    if (isNaN(date.getTime())) return String(value || '');
    return date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC'
    });
}

async function loadCourseWeek(courseId, weekNumber) {
    const course = myCourses.find(item => String(subjectField(item, ['courseId', 'courseCode', 'id'])) === String(courseId));
    const details = Array.from($('myCoursesList').querySelectorAll('details.course-week'))
        .find(item => item.dataset.courseId === String(courseId) && Number(item.dataset.week) === Number(weekNumber));
    if (!course || !details) return;
    const completed = normalizeListResponse(parseCourseJson(course.completedWeeks, course.completedWeeks)).map(Number);
    if (Number(weekNumber) > 1 && completed.indexOf(Number(weekNumber) - 1) < 0 &&
        completed.indexOf(Number(weekNumber)) < 0) return;
    const module = normalizeListResponse(parseCourseJson(course.modules, course.modules))[Number(weekNumber) - 1];
    if (courseHasWeekContent(module)) {
        details.querySelector('.course-week-content').innerHTML =
            renderCourseWeekContent(course, Number(weekNumber), module);
        notifyCourseQuizAvailable(course, weekNumber, module);
        return;
    }

    const requestKey = String(courseId) + ':' + Number(weekNumber);
    if (courseWeekRequests[requestKey]) return courseWeekRequests[requestKey];
    const body = details.querySelector('.course-week-content');
    body.innerHTML = '<p class="text-sm text-blue-700">Generating this week’s AI teaching content and quiz…</p>';
    courseWeekRequests[requestKey] = apiCall('getCourseWeek', {
        courseId: courseId,
        week: Number(weekNumber),
        curriculumVersion: COURSE_CONTENT_VERSION
    }).then(response => {
        const module = response && response.module;
        if (!courseHasWeekContent(module)) {
            throw new Error('The server returned stale or incomplete course content. Update the course curriculum backend and retry.');
        }
        course.modules[Number(weekNumber) - 1] = module;
        body.innerHTML = renderCourseWeekContent(course, Number(weekNumber), module);
        notifyCourseQuizAvailable(course, weekNumber, module);
        return module;
    }).catch(error => {
        body.innerHTML = '<p class="text-sm text-red-700">' + esc(error.message) +
            '</p><button type="button" class="course-retry mt-2 text-sm font-bold text-blue-700 underline" data-course-id="' +
            esc(courseId) + '" data-week="' + Number(weekNumber) + '">Retry</button>';
        throw error;
    }).finally(() => {
        delete courseWeekRequests[requestKey];
    });
    try {
        return await courseWeekRequests[requestKey];
    } catch (error) {
        showError('Could not load course week: ' + error.message);
    }
}

function openCourseWeek(courseId, weekNumber) {
    const allWeeks = Array.from($('myCoursesList').querySelectorAll('details.course-week'));
    const details = allWeeks
        .find(item => item.dataset.courseId === String(courseId) && Number(item.dataset.week) === Number(weekNumber));
    if (!details) return;
    allWeeks.forEach(item => {
        if (item !== details) item.open = false;
    });
    details.open = true;
    details.scrollIntoView({ behavior: 'smooth', block: 'center' });
    loadCourseWeek(courseId, weekNumber);
}

async function showMyCourses(force) {
    hideAllViews();
    $('btnMyCourses').classList.add('active');
    $('viewTitle').innerText = 'My Courses';
    $('myCoursesPanel').classList.remove('hidden');
    const currentEnrollment = String(currentUser.enrollment || currentUser.enrollmentNo ||
        currentUser.loginId || currentUser.id || '').trim().toUpperCase();
    const hasCurrentCourses = myCoursesLoaded && myCoursesLoadedFor === currentEnrollment;
    if (myCoursesLoaded && !hasCurrentCourses) {
        myCourses = [];
        activeCourseId = '';
        myCoursesLoaded = false;
        updateCourseCount(0);
    }
    if (hasCurrentCourses && force !== true) {
        renderMyCourses(myCourses);
        return;
    }
    const showLoading = !hasCurrentCourses;
    if (showLoading) $('loading').classList.remove('hidden');
    try {
        const enrollment = String(currentUser.enrollment || currentUser.enrollmentNo ||
            currentUser.loginId || currentUser.id || '').trim();
        const loginId = String(currentUser.loginId || currentUser.id || enrollment).trim();
        const semester = String(studentData.details &&
            (studentData.details.semester || studentData.details.Sem || studentData.details.sem) ||
            currentUser.semester || '').replace(/\D/g, '');
        const requestPayload = {
            enrollment: enrollment,
            loginId: loginId,
            sem: semester,
            semester: semester,
            role: 'STUDENT'
        };
        const sidebarSubjects = Array.from($('studentSubjectNavs').querySelectorAll('button[data-sub]'))
            .map(button => ({
                subjectCode: button.dataset.sub,
                subjectName: button.textContent.trim(),
                semester: semester
            }));
        let examSubjects = mergeCourseSubjectLists(
            getStudentExamSubjects(),
            getStudentExamSubjects({ subjects: sidebarSubjects })
        );
        let serverCourses = [];
        let courseLoadError = null;
        let subjectLoadError = null;
        stale('getCourses');
        let response = {};
        try {
            response = await load('getCourses', true, requestPayload);
            serverCourses = normalizeListResponse(response && response.courses)
                .filter(course => course && typeof course === 'object');
            examSubjects = mergeCourseSubjectLists(examSubjects, getStudentExamSubjects(response));
        } catch (error) {
            courseLoadError = error;
        }
        if (!examSubjects.length) {
            try {
                stale('getAssignedSubjects');
                const assignedSubjects = await load('getAssignedSubjects', true, requestPayload);
                examSubjects = mergeCourseSubjectLists(
                    examSubjects,
                    getStudentExamSubjects({ subjects: normalizeListResponse(assignedSubjects) })
                );
            } catch (error) {
                subjectLoadError = error;
            }
        }
        if (!examSubjects.length && serverCourses.length) {
            examSubjects = getStudentExamSubjects({ subjects: serverCourses });
        }
        if (courseLoadError && !examSubjects.length) throw courseLoadError;
        if (courseLoadError) showError('Could not load saved course progress: ' + courseLoadError.message);
        if (subjectLoadError && !serverCourses.length && !examSubjects.length) {
            showError('Could not load semester subjects: ' + subjectLoadError.message);
        }
        const previous = myCourses.slice();
        const freshCourses = mergeExamSubjectsWithCourses(examSubjects, serverCourses).map(course => {
            const old = previous.find(item =>
                String(subjectField(item, ['courseId', 'courseCode', 'id'])) ===
                String(subjectField(course, ['courseId', 'courseCode', 'id']))
            );
            if (!old) return course;
            const freshWeeks = normalizeListResponse(parseCourseJson(course.modules, course.modules));
            const oldWeeks = normalizeListResponse(parseCourseJson(old.modules, old.modules));
            course.modules = Array.from({ length: 8 }, (_, index) =>
                courseHasWeekContent(oldWeeks[index]) ? oldWeeks[index] : freshWeeks[index] || {}
            );
            return course;
        });
        renderMyCourses(freshCourses);
        myCoursesLoaded = true;
        myCoursesLoadedFor = currentEnrollment;
    } catch (error) {
        showError('Could not load courses: ' + error.message);
        if (hasCurrentCourses) renderMyCourses(myCourses);
        else {
            myCourses = [];
            activeCourseId = '';
            updateCourseCount(0);
            $('myCoursesList').innerHTML = '<p class="text-red-600 text-sm">Courses could not be loaded.</p>';
        }
    } finally {
        if (showLoading) $('loading').classList.add('hidden');
    }
}

$('myCoursesList').addEventListener('submit', async event => {
    const form = event.target.closest('.course-quiz');
    if (!form) return;
    event.preventDefault();
    const courseId = form.dataset.courseId;
    const week = Number(form.dataset.week);
    const answers = {};
    form.querySelectorAll('input[type="radio"]:checked').forEach(input => {
        answers[input.name.slice(2)] = input.value;
    });
    const message = form.querySelector('.course-quiz-message');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    message.textContent = 'Checking answers...';
    message.className = 'course-quiz-message text-sm font-bold ml-3 text-gray-500';
    try {
        const result = await apiCall('submitQuiz', { courseId: courseId, week: week, answers: answers });
        message.textContent = result.message + ' Score: ' + result.score + '%';
        message.className = 'course-quiz-message text-sm font-bold ml-3 ' + (result.passed ? 'text-green-700' : 'text-red-700');
        if (result.passed) {
            const completedCourse = myCourses.find(item =>
                String(subjectField(item, ['courseId', 'courseCode', 'id'])) === String(courseId)
            );
            if (completedCourse) {
                const reportedWeeks = normalizeListResponse(parseCourseJson(
                    result.completedWeeks,
                    []
                )).map(Number);
                const completedWeeks = normalizeListResponse(parseCourseJson(
                    completedCourse.completedWeeks,
                    []
                )).map(Number).concat(reportedWeeks);
                if (completedWeeks.indexOf(week) < 0) completedWeeks.push(week);
                completedCourse.completedWeeks = completedWeeks
                    .filter((item, index, list) => item >= 1 && item <= 8 && list.indexOf(item) === index)
                    .sort((left, right) => left - right);
                completedCourse.completed = courseHasCompletedAllWeeks(completedCourse);
                if (result.completedAt) {
                    completedCourse.completion = Object.assign({}, completedCourse.completion || {}, {
                        completedAt: result.completedAt
                    });
                }
            }
            stale('getCourses');
            renderMyCourses(myCourses);
        } else {
            button.disabled = false;
        }
    } catch (error) {
        button.disabled = false;
        message.textContent = error.message;
        message.className = 'course-quiz-message text-sm font-bold ml-3 text-red-700';
    }
});

$('myCoursesList').addEventListener('click', async event => {
    const courseTab = event.target.closest('.course-tab');
    if (courseTab) {
        selectMyCourse(courseTab.dataset.courseId);
        return;
    }
    const startButton = event.target.closest('.course-start');
    if (startButton) {
        openCourseWeek(startButton.dataset.courseId, Number(startButton.dataset.week));
        return;
    }
    const retryButton = event.target.closest('.course-retry');
    if (retryButton) {
        loadCourseWeek(retryButton.dataset.courseId, Number(retryButton.dataset.week));
        return;
    }
    const startQuizButton = event.target.closest('.course-start-quiz');
    if (startQuizButton) {
        const details = Array.from($('myCoursesList').querySelectorAll('details.course-week'))
            .find(item => item.dataset.courseId === startQuizButton.dataset.courseId &&
                Number(item.dataset.week) === Number(startQuizButton.dataset.week));
        if (!details) return;
        const lessonsView = details.querySelector('.course-lessons-view');
        const quizView = details.querySelector('.course-quiz-view');
        if (!lessonsView || !quizView) return;
        const course = myCourses.find(item =>
            String(subjectField(item, ['courseId', 'courseCode', 'id'])) === startQuizButton.dataset.courseId
        );
        if (course) {
            const module = normalizeListResponse(parseCourseJson(course.modules, course.modules))[
                Number(startQuizButton.dataset.week) - 1
            ];
            notifyCourseQuizAvailable(course, Number(startQuizButton.dataset.week), module);
        }
        lessonsView.classList.add('hidden');
        quizView.classList.remove('hidden');
        quizView.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const firstAnswer = quizView.querySelector('input[type="radio"]');
        if (firstAnswer) firstAnswer.focus({ preventScroll: true });
        return;
    }
    const backToLessonsButton = event.target.closest('.course-back-to-lessons');
    if (backToLessonsButton) {
        const details = Array.from($('myCoursesList').querySelectorAll('details.course-week'))
            .find(item => item.dataset.courseId === backToLessonsButton.dataset.courseId &&
                Number(item.dataset.week) === Number(backToLessonsButton.dataset.week));
        if (!details) return;
        const lessonsView = details.querySelector('.course-lessons-view');
        const quizView = details.querySelector('.course-quiz-view');
        if (lessonsView) lessonsView.classList.remove('hidden');
        if (quizView) quizView.classList.add('hidden');
        if (lessonsView) lessonsView.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }
    const certificateButton = event.target.closest('.course-certificate');
    if (certificateButton) {
        const course = myCourses.find(item =>
            String(subjectField(item, ['courseId', 'courseCode', 'id'])) === certificateButton.dataset.courseId
        );
        if (course && courseHasCompletedAllWeeks(course)) printCourseCertificate(course);
    }
});

$('myCoursesList').addEventListener('toggle', event => {
    const details = event.target;
    if (!details || details.tagName !== 'DETAILS' || !details.open || !details.classList.contains('course-week')) return;
    loadCourseWeek(details.dataset.courseId, Number(details.dataset.week));
}, true);

function printCourseCertificate(course) {
    if (!courseHasCompletedAllWeeks(course)) {
        showError('Complete all 8 course weeks before generating the certificate.');
        return;
    }
    if (typeof window.renderCourseCertificate !== 'function') {
        showError('Certificate renderer is unavailable.');
        return;
    }
    window.renderCourseCertificate({
        completedWeeks: completedCourseWeeks(course),
        studentName: currentUser.name || currentUser.fullName ||
            subjectField(course.completion, ['studentName']) ||
            subjectField(course, ['studentName']) || '',
        enrollmentNumber: subjectField(course.completion, ['enrollment', 'enrollmentNumber']) ||
            currentUser.enrollment || currentUser.enrollmentNumber || currentUser.enrollmentNo ||
            subjectField(course, ['enrollment', 'enrollmentNumber']) || currentUser.loginId || currentUser.id || '',
        courseTitle: subjectField(course, ['courseTitle', 'title', 'name']) ||
            subjectField(course.completion, ['courseTitle']) || '',
        issueDate: formatCourseDate(
            subjectField(course.completion, ['completedAt', 'completionDate', 'issueDate']) ||
            new Date().toISOString()
        )
    });
}

window.subCats = subCats;
window.fillSubjectDropdowns = fillSubjectDropdowns;
window.refreshSubjects = refreshSubjects;
window.renderMaterialsGrid = renderMaterialsGrid;
window.fillStaffSubjectSelect = fillStaffSubjectSelect;
window.showStaffSubjects = showStaffSubjects;
window.renderStaffSubject = renderStaffSubject;
window.showStudentPerformance = showStudentPerformance;
window.loadStudentSubject = loadStudentSubject;
window.updateTaskBadge = updateTaskBadge;
window.showTasks = showTasks;
window.renderTasks = renderTasks;
window.showMyCourses = showMyCourses;
window.loadCourseWeek = loadCourseWeek;
