(function () {
    let returnFocus = null;
    let currentAction = null;
    let lastInteractionAt = Date.now();
    let queuedToasts = [];
    let toastSequenceActive = false;
    let toastSequenceShown = false;
    const shownToastKeys = Object.create(null);
    const rotationNotices = new Map();
    let rotationTimer;
    let rotationGroupIndex = 0;
    const rotationIndexes = Object.create(null);
    const variants = {
        info: {
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><path d="M12 8h.01"></path></svg>'
        },
        success: {
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="m8 12 2.5 2.5L16 9"></path></svg>'
        },
        warning: {
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.7 2.9 17.5A1.7 1.7 0 0 0 4.4 20h15.2a1.7 1.7 0 0 0 1.5-2.5L13.7 4.7a2 2 0 0 0-3.4 0Z"></path><path d="M12 9v4"></path><path d="M12 16.5h.01"></path></svg>'
        },
        error: {
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="m9 9 6 6"></path><path d="m15 9-6 6"></path></svg>'
        }
    };

    document.addEventListener('click', () => { lastInteractionAt = Date.now(); }, true);
    document.addEventListener('keydown', () => { lastInteractionAt = Date.now(); }, true);
    document.addEventListener('input', () => { lastInteractionAt = Date.now(); }, true);

    function parseToast(message, variant) {
        if (message && typeof message === 'object') {
            const type = variants[message.variant || variant] ? (message.variant || variant) : 'info';
            return {
                variant: type,
                title: String(message.title || 'Portal Update'),
                badge: String(message.badge || type.toUpperCase()),
                message: String(message.message || ''),
                announcements: Array.isArray(message.announcements)
                    ? message.announcements.map(announcement => ({
                        badge: String(announcement.badge || 'ANNOUNCEMENT'),
                        title: String(announcement.title || 'Announcement'),
                        message: String(announcement.message || ''),
                        metadata: String(announcement.metadata || '')
                    }))
                    : [],
                action: String(message.action || ''),
                iconEmoji: String(message.iconEmoji || '')
            };
        }
        const text = String(message || '');
        const quizMatch = text.match(/^Quiz Assigned by Teacher:\s*([\s\S]*)$/i);
        const detailedAnnouncementMatch = text.match(/^Announcements?:\s*\[([^\]]+)\]\s*([^\n]*)(?:\n([\s\S]*))?$/i);
        const announcementMatch = text.match(/^Announcements?:\s*([\s\S]*)$/i);
        const type = variants[variant] ? variant : 'info';
        return {
            variant: type,
            title: quizMatch ? 'Teacher Quiz / Course' : detailedAnnouncementMatch ? detailedAnnouncementMatch[2] : announcementMatch ? 'Announcement' : 'Portal Update',
            badge: quizMatch ? 'COURSE' : detailedAnnouncementMatch ? detailedAnnouncementMatch[1] : announcementMatch ? 'ANNOUNCEMENT' : type.toUpperCase(),
            message: quizMatch ? quizMatch[1] : detailedAnnouncementMatch ? (detailedAnnouncementMatch[3] || '') : announcementMatch ? announcementMatch[1] : text,
            action: quizMatch ? 'quiz' : announcementMatch ? 'announcement' : '',
            iconEmoji: quizMatch ? '🎓' : announcementMatch ? '📢' : ''
        };
    }

    function isToastBlocked() {
        const existingDialog = document.querySelector('[role="dialog"]:not(#lmsToast)');
        if (existingDialog && !existingDialog.classList.contains('hidden') &&
            existingDialog.getAttribute('aria-hidden') !== 'true') return true;

        return Array.prototype.some.call(document.querySelectorAll('.course-quiz'), form =>
            form.getClientRects().length > 0);
    }

    function dismissToast(restorePreviousFocus, preserveFocus) {
        const backdrop = document.getElementById('lmsToastBackdrop');
        if (backdrop) {
            backdrop.classList.remove('lms-toast-visible');
            backdrop.setAttribute('aria-hidden', 'true');
        }
        if (restorePreviousFocus && returnFocus && returnFocus.isConnected &&
            typeof returnFocus.focus === 'function') returnFocus.focus();
        if (!preserveFocus) returnFocus = null;
        currentAction = null;
    }

    function showNextQueuedToast(preserveFocus) {
        const next = queuedToasts.shift();
        if (!next) {
            toastSequenceActive = false;
            return false;
        }
        window.showToast(next, undefined, next.variant, preserveFocus);
        return true;
    }

    function closeCurrentToast() {
        if (toastSequenceActive && queuedToasts.length) {
            dismissToast(false, true);
            showNextQueuedToast(true);
            return;
        }
        toastSequenceActive = false;
        queuedToasts = [];
        toastSequenceShown = true;
        window.clearInterval(rotationTimer);
        rotationTimer = null;
        dismissToast(true);
    }

    function viewCurrentToast() {
        const action = currentAction;
        const hasNext = toastSequenceActive && queuedToasts.length > 0;
        dismissToast(!hasNext, hasNext);
        if (action) action();
        if (hasNext) showNextQueuedToast(true);
        else {
            toastSequenceActive = false;
            queuedToasts = [];
            toastSequenceShown = true;
            window.clearInterval(rotationTimer);
            rotationTimer = null;
        }
    }

    function createToast() {
        const backdrop = document.createElement('div');
        backdrop.id = 'lmsToastBackdrop';
        backdrop.className = 'lms-toast-backdrop';
        backdrop.setAttribute('aria-hidden', 'true');
        backdrop.innerHTML =
            '<section id="lmsToast" class="lms-toast lms-toast--info" role="dialog" aria-modal="true" aria-labelledby="lmsToastTitle" aria-describedby="lmsToastMessage">' +
                '<header class="lms-toast__header">' +
                    '<span class="lms-toast__icon" aria-hidden="true"></span>' +
                    '<div class="lms-toast__brand">' +
                        '<p class="lms-toast__brand-title">JNCT CSE - AI &amp; Data Science</p>' +
                        '<p class="lms-toast__brand-subtitle">Student Learning Portal</p>' +
                    '</div>' +
                    '<button class="lms-toast__close-icon" type="button" aria-label="Close notification">' +
                        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m7 7 10 10M17 7 7 17"></path></svg>' +
                    '</button>' +
                '</header>' +
                '<div class="lms-toast__body">' +
                    '<h2 id="lmsToastTitle" class="lms-toast__sr-only"></h2>' +
                    '<div id="lmsToastMessage" class="lms-toast__content"></div>' +
                '</div>' +
                '<footer class="lms-toast__footer">' +
                    '<button class="lms-toast__button lms-toast__view" type="button" hidden></button>' +
                    '<button class="lms-toast__button lms-toast__button--primary lms-toast__close" type="button">Close</button>' +
                '</footer>' +
            '</section>';

        const closeButtons = backdrop.querySelectorAll('.lms-toast__close, .lms-toast__close-icon');
        Array.prototype.forEach.call(closeButtons, button =>
            button.addEventListener('click', closeCurrentToast));
        backdrop.querySelector('.lms-toast__view').addEventListener('click', function () {
            viewCurrentToast();
        });
        document.addEventListener('keydown', event => {
            if (!backdrop.classList.contains('lms-toast-visible') || event.key !== 'Tab') return;
            const focusableElements = Array.prototype.filter.call(
                backdrop.querySelectorAll('button:not([hidden]):not(:disabled):not([tabindex="-1"]), a[href], [tabindex="0"]'),
                element => element.getClientRects().length > 0
            );
            if (!focusableElements.length) return;
            const first = focusableElements[0];
            const last = focusableElements[focusableElements.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        });

        document.body.appendChild(backdrop);
        return backdrop;
    }

    function appendLinkedText(container, value) {
        const text = String(value || '');
        const urlPattern = /https?:\/\/[^\s<>"']+/gi;
        let lastIndex = 0;
        let match;

        while ((match = urlPattern.exec(text))) {
            container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
            let url = match[0];
            let trailing = '';
            while (/[.,!?;:]$/.test(url)) {
                trailing = url.slice(-1) + trailing;
                url = url.slice(0, -1);
            }
            while (/[)\]}]$/.test(url)) {
                const closing = url.slice(-1);
                const opening = closing === ')' ? '(' : closing === ']' ? '[' : '{';
                const openCount = (url.match(new RegExp('\\' + opening, 'g')) || []).length;
                const closeCount = (url.match(new RegExp('\\' + closing, 'g')) || []).length;
                if (closeCount <= openCount) break;
                trailing = closing + trailing;
                url = url.slice(0, -1);
            }

            let link;
            const parsed = document.createElement('a');
            parsed.href = url;
            if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
                link = parsed;
                link.className = 'lms-toast__message-link';
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.textContent = url;
            }

            container.appendChild(link || document.createTextNode(url));
            if (trailing) container.appendChild(document.createTextNode(trailing));
            lastIndex = match.index + match[0].length;
        }

        container.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    function renderAnnouncementReader(reader, announcement, tabId) {
        reader.textContent = '';
        reader.setAttribute('aria-labelledby', tabId);

        const metadataRow = document.createElement('div');
        metadataRow.className = 'lms-toast__reader-meta';

        const badge = document.createElement('span');
        badge.className = 'lms-toast__badge';
        badge.textContent = announcement.badge;
        metadataRow.appendChild(badge);

        if (announcement.metadata) {
            const metadata = document.createElement('span');
            metadata.className = 'lms-toast__metadata-pill';
            metadata.textContent = announcement.metadata;
            metadataRow.appendChild(metadata);
        }

        const title = document.createElement('h3');
        title.className = 'lms-toast__reader-title';
        title.textContent = announcement.title;

        const message = document.createElement('div');
        message.className = 'lms-toast__message';
        appendLinkedText(message, announcement.message);

        reader.appendChild(metadataRow);
        reader.appendChild(title);
        reader.appendChild(message);
    }

    function renderToastBody(container, text) {
        container.textContent = '';
        if (text.announcements.length) {
            const layout = document.createElement('div');
            layout.className = 'lms-toast__announcement-layout';

            const tabs = document.createElement('div');
            tabs.className = 'lms-toast__announcement-tabs';
            tabs.setAttribute('role', 'tablist');
            tabs.setAttribute('aria-label', 'Announcements');
            tabs.setAttribute('aria-orientation', 'vertical');

            const reader = document.createElement('article');
            reader.id = 'lmsToastAnnouncementReader';
            reader.className = 'lms-toast__announcement-reader';
            reader.setAttribute('role', 'tabpanel');
            reader.tabIndex = 0;

            const tabButtons = [];
            function selectAnnouncement(index, moveFocus) {
                tabButtons.forEach(function (tab, tabIndex) {
                    const selected = tabIndex === index;
                    tab.setAttribute('aria-selected', String(selected));
                    tab.tabIndex = selected ? 0 : -1;
                    tab.classList.toggle('lms-toast__announcement-tab--active', selected);
                });
                const activeTab = tabButtons[index];
                renderAnnouncementReader(reader, text.announcements[index], activeTab.id);
                if (moveFocus) activeTab.focus();
            }

            text.announcements.forEach(function (announcement, index) {
                const tab = document.createElement('button');
                tab.type = 'button';
                tab.id = 'lmsToastAnnouncementTab' + index;
                tab.className = 'lms-toast__announcement-tab';
                tab.setAttribute('role', 'tab');
                tab.setAttribute('aria-controls', reader.id);
                tab.setAttribute('aria-selected', 'false');
                tab.tabIndex = -1;
                tab.setAttribute('aria-label', announcement.badge + ': ' + announcement.title);

                const badge = document.createElement('span');
                badge.className = 'lms-toast__announcement-tab-badge';
                badge.textContent = announcement.badge;
                const title = document.createElement('span');
                title.className = 'lms-toast__announcement-tab-title';
                title.textContent = announcement.title;
                tab.appendChild(badge);
                tab.appendChild(title);
                tab.addEventListener('click', function () {
                    selectAnnouncement(index, false);
                });
                tabButtons.push(tab);
                tabs.appendChild(tab);
            });

            tabs.addEventListener('keydown', function (event) {
                const currentIndex = tabButtons.indexOf(document.activeElement);
                let nextIndex = currentIndex;
                if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                    nextIndex = (currentIndex + 1) % tabButtons.length;
                } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                    nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
                } else if (event.key === 'Home') {
                    nextIndex = 0;
                } else if (event.key === 'End') {
                    nextIndex = tabButtons.length - 1;
                } else {
                    return;
                }
                event.preventDefault();
                selectAnnouncement(nextIndex, true);
            });

            layout.appendChild(tabs);
            layout.appendChild(reader);
            container.appendChild(layout);
            selectAnnouncement(0, false);
            return;
        }

        const card = document.createElement('div');
        card.className = 'lms-toast__body-card';

        const badge = document.createElement('span');
        badge.className = 'lms-toast__badge';
        badge.textContent = text.badge;
        card.appendChild(badge);

        const title = document.createElement('h2');
        title.className = 'lms-toast__title';
        title.textContent = text.title;
        card.appendChild(title);

        const message = document.createElement('p');
        message.id = 'lmsToastMessageFallback';
        message.className = 'lms-toast__message';
        appendLinkedText(message, text.message);
        card.appendChild(message);
        container.appendChild(card);
    }

    window.showToast = function (message, duration, variant, preserveFocus) {
        if (isToastBlocked()) return;

        let backdrop = document.getElementById('lmsToastBackdrop');
        if (backdrop && backdrop.classList.contains('lms-toast-visible')) return;
        if (!backdrop) backdrop = createToast();
        const toast = backdrop.querySelector('#lmsToast');
        const text = parseToast(message, variant);
        const viewButton = backdrop.querySelector('.lms-toast__view');

        if (!preserveFocus) returnFocus = document.activeElement;
        toast.classList.remove('lms-toast--success', 'lms-toast--error', 'lms-toast--warning', 'lms-toast--info');
        toast.classList.add('lms-toast--' + text.variant);
        toast.classList.toggle('lms-toast--announcements', text.announcements.length > 0);
        const icon = toast.querySelector('.lms-toast__icon');
        icon.textContent = text.iconEmoji;
        if (!text.iconEmoji) icon.innerHTML = variants[text.variant].icon;
        icon.classList.toggle('lms-toast__icon--emoji', Boolean(text.iconEmoji));
        toast.querySelector('#lmsToastTitle').textContent = text.title;
        renderToastBody(toast.querySelector('.lms-toast__content'), text);

        currentAction = text.action === 'announcement' && typeof window.showStudentAnnouncements === 'function'
            ? () => window.showStudentAnnouncements(document.getElementById('btnStuAnn'))
            : text.action === 'quiz' && typeof window.showMyCourses === 'function'
                ? () => window.showMyCourses()
                : null;
        viewButton.hidden = !currentAction;
        viewButton.textContent = text.action === 'announcement' ? 'View Announcements' : 'View My Courses';

        backdrop.classList.remove('lms-toast-visible');
        backdrop.setAttribute('aria-hidden', 'false');
        void backdrop.offsetWidth;
        backdrop.classList.add('lms-toast-visible');
        backdrop.querySelector('.lms-toast__close').focus();
        void duration;
    };

    window.showToastSequence = function (items) {
        const sequence = Array.isArray(items)
            ? items.filter(item => item && (item.message || Array.isArray(item.announcements) && item.announcements.length))
            : [];
        const backdrop = document.getElementById('lmsToastBackdrop');
        if (toastSequenceShown || !sequence.length || isToastBlocked() ||
            backdrop && backdrop.classList.contains('lms-toast-visible')) return false;
        window.clearInterval(rotationTimer);
        rotationTimer = null;
        queuedToasts = sequence.slice(1).map(item => Object.assign({}, item, {
            key: String(item.key || ''),
            message: item.message,
            variant: item.variant
        }));
        toastSequenceActive = queuedToasts.length > 0;
        toastSequenceShown = true;
        window.showToast(sequence[0], undefined, sequence[0].variant);
        return true;
    };

    window.updateToastSequenceItem = function (key, message, variant) {
        const pending = queuedToasts.find(item => item.key === String(key || ''));
        if (!pending || !message) return false;
        pending.message = String(message);
        pending.variant = variant;
        return true;
    };

    window.showToastOnce = function (key, message, duration, variant) {
        const toastKey = String(key || '');
        if (!toastKey || shownToastKeys[toastKey]) return;
        shownToastKeys[toastKey] = true;
        window.showToast(message, duration, variant);
    };

    window.resetToastHistory = function () {
        Object.keys(shownToastKeys).forEach(key => delete shownToastKeys[key]);
        toastSequenceShown = false;
    };

    window.addToastRotationNotice = function (key, message, variant, group) {
        const noticeKey = String(group || 'general') + ':' + String(key || '');
        if (!key || !message) return;
        rotationNotices.set(noticeKey, {
            group: String(group || 'general'),
            message: String(message),
            variant: variant
        });
    };

    window.removeToastRotationNotice = function (key, group) {
        rotationNotices.delete(String(group || 'general') + ':' + String(key || ''));
    };

    window.setToastRotationNotices = function (group, notices) {
        const noticeGroup = String(group || 'general');
        rotationNotices.forEach(function (notice, key) {
            if (notice.group === noticeGroup) rotationNotices.delete(key);
        });
        (Array.isArray(notices) ? notices : []).forEach(function (notice) {
            if (notice && notice.key && notice.message) {
                window.addToastRotationNotice(notice.key, notice.message, notice.variant, noticeGroup);
            }
        });
        rotationGroupIndex = 0;
        Object.keys(rotationIndexes).forEach(key => delete rotationIndexes[key]);
    };

    window.startToastRotation = function (interval) {
        window.clearInterval(rotationTimer);
        rotationTimer = null;
        rotationGroupIndex = 0;
        Object.keys(rotationIndexes).forEach(key => delete rotationIndexes[key]);
        if (toastSequenceShown || !rotationNotices.size) return;

        const delay = Number(interval) > 0 ? Number(interval) : 25000;
        rotationTimer = window.setInterval(function () {
            const backdrop = document.getElementById('lmsToastBackdrop');
            if (document.hidden || Date.now() - lastInteractionAt < 6000 ||
                isToastBlocked() || backdrop && backdrop.classList.contains('lms-toast-visible') ||
                !rotationNotices.size) return;
            const notices = Array.from(rotationNotices.values());
            const groups = Array.from(new Set(notices.map(notice => notice.group)));
            const group = groups[rotationGroupIndex % groups.length];
            rotationGroupIndex = (rotationGroupIndex + 1) % groups.length;
            const groupNotices = notices.filter(notice => notice.group === group);
            const index = rotationIndexes[group] || 0;
            const notice = groupNotices[index % groupNotices.length];
            rotationIndexes[group] = (index + 1) % groupNotices.length;
            window.showToast(notice.message, 6500, notice.variant);
        }, delay);
    };

    window.stopToastRotation = function (clearNotices) {
        window.clearInterval(rotationTimer);
        rotationTimer = null;
        rotationGroupIndex = 0;
        Object.keys(rotationIndexes).forEach(key => delete rotationIndexes[key]);
        if (clearNotices) {
            rotationNotices.clear();
            queuedToasts = [];
            toastSequenceActive = false;
            toastSequenceShown = true;
            const backdrop = document.getElementById('lmsToastBackdrop');
            if (backdrop && backdrop.classList.contains('lms-toast-visible')) dismissToast(false);
        }
    };
})();
