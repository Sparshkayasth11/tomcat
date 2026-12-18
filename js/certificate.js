(function () {
    function escapeCertificateText(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function renderCourseCertificate(certificate) {
        const details = certificate || {};
        const completedWeeks = Array.isArray(details.completedWeeks)
            ? details.completedWeeks.map(Number)
            : [];
        const courseCompleted = [1, 2, 3, 4, 5, 6, 7, 8]
            .every(week => completedWeeks.indexOf(week) >= 0);
        if (!courseCompleted) {
            if (typeof showError === 'function') {
                showError('Complete all 8 course weeks before generating the certificate.');
            }
            return;
        }
        const studentName = escapeCertificateText(details.studentName);
        const enrollmentNumber = escapeCertificateText(details.enrollmentNumber);
        const courseTitle = escapeCertificateText(details.courseTitle);
        const issueDate = escapeCertificateText(details.issueDate);
        const popup = window.open('', '_blank');
        if (!popup) {
            if (typeof showError === 'function') {
                showError('Allow pop-ups to open and download your certificate.');
            }
            return;
        }
        const certificateCssUrl = new URL('css/certificate.css', window.location.href).href;
        const bannerLogoUrl = new URL('assets/jnct-banner-logo.webp', window.location.href).href;
        const watermarkEmblemUrl = new URL('assets/jnct-watermark-emblem.webp', window.location.href).href;

        const markup = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' +
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
            '<title>Course Completion Certificate</title>' +
            '<script src="https://cdn.tailwindcss.com/3.4.17"><\/script>' +
            '<link rel="stylesheet" href="' + escapeCertificateText(certificateCssUrl) + '"></head>' +
            '<body><div class="certificate-shell flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 print:bg-white print:p-0">' +
            '<div class="certificate-page w-full max-w-4xl bg-white p-8 md:p-12 shadow-2xl relative print:shadow-none">' +
            '<img class="certificate-watermark" src="' + escapeCertificateText(watermarkEmblemUrl) + '" width="474" height="480" alt="" aria-hidden="true">' +
            '<div class="certificate-content">' +
            '<div class="text-center border-b-2 border-gray-200 pb-6 mb-6">' +
            '<img class="certificate-banner-logo" src="' + escapeCertificateText(bannerLogoUrl) + '" width="440" height="120" alt="JNCT Group of Colleges">' +
            '<p class="certificate-kicker text-xs text-gray-500 tracking-widest mt-1">ONLINE COURSE COMPLETION</p>' +
            '<h3 class="certificate-heading text-2xl md:text-3xl font-extrabold text-blue-900 mt-2 uppercase tracking-wide">Certificate of Completion</h3></div>' +
            '<div class="text-center my-6"><p class="certificate-body text-gray-600 italic text-sm md:text-base">This certificate is proudly presented to</p>' +
            '<div class="my-4"><h1 class="certificate-recipient-name text-3xl md:text-4xl font-black text-gray-900 uppercase tracking-wider border-b-2 border-blue-900 inline-block pb-1 px-6">' +
            studentName + '</h1></div><p class="certificate-enrollment text-gray-700 font-semibold text-sm md:text-base mt-2">Enrollment Number: <span class="text-gray-900">' +
            enrollmentNumber + '</span></p><p class="certificate-body text-gray-600 text-xs md:text-sm max-w-2xl mx-auto mt-3 leading-relaxed">' +
            'of the Department of Computer Science &amp; Engineering (Artificial Intelligence &amp; Data Science), JNCT, Bhopal, for successfully completing an 8-week online course.</p></div>' +
            '<div class="certificate-course-banner text-center bg-blue-50 border border-blue-200 rounded-lg p-4 max-w-xl mx-auto"><p class="certificate-course-label text-xs font-bold text-blue-800 tracking-widest uppercase">Course Title</p>' +
            '<h2 class="certificate-course-title text-xl md:text-2xl font-extrabold text-blue-950 mt-1 uppercase">' + courseTitle + '</h2></div>' +
            '<div class="certificate-details max-w-xl mx-auto border border-gray-200 rounded-lg overflow-hidden text-sm">' +
            '<div class="certificate-details-heading grid grid-cols-2 bg-gray-50 px-4 py-2 border-b border-gray-200 font-semibold text-gray-700"><div>Course Detail</div><div>Information</div></div>' +
            '<div class="grid grid-cols-2 px-4 py-1.5 border-b border-gray-100 text-gray-600"><div>Course Duration</div><div class="font-medium text-gray-800">8 Weeks</div></div>' +
            '<div class="grid grid-cols-2 px-4 py-1.5 border-b border-gray-100 text-gray-600"><div>Department</div><div class="font-medium text-gray-800">Artificial Intelligence &amp; Data Science</div></div>' +
            '<div class="grid grid-cols-2 px-4 py-1.5 border-b border-gray-100 text-gray-600"><div>Course Mode</div><div class="font-medium text-gray-800">Online</div></div>' +
            '<div class="grid grid-cols-2 px-4 py-1.5 border-b border-gray-100 text-gray-600"><div>Issue Date</div><div class="font-medium text-gray-800">' +
            issueDate + '</div></div><div class="grid grid-cols-2 px-4 py-1.5 text-gray-600"><div>Institution</div><div class="font-medium text-gray-800">JNCT, Bhopal</div></div></div>' +
            '<p class="text-center text-gray-500 text-xs md:text-sm max-w-2xl mx-auto my-4 leading-relaxed">' +
            'We appreciate the dedication, commitment and enthusiasm demonstrated during the course and wish the student continued success in future academic and professional endeavors.</p>' +
            '<div class="certificate-footer mt-8 flex justify-between items-end px-6"><div class="text-left text-xs text-gray-400"><p>Verified Online Certification</p><p>JNCT Completions Portal</p></div>' +
            '<div class="certificate-signatory text-right"><div class="certificate-signatory-name mb-2 font-serif text-lg font-bold text-blue-900 tracking-wider">Prof. Ravinder Tanwar</div>' +
            '<div class="border-t border-gray-400 pt-1 text-xs font-semibold text-gray-700 uppercase">Authorized Signatory</div>' +
            '<div class="text-xs text-gray-500">HOD, CSE (AI&amp;DS)</div><div class="text-xs text-gray-500">JNCT, Bhopal</div></div></div></div></div>' +
            '<div class="certificate-toolbar mt-6 print:hidden"><button id="certificate-print-button" type="button" disabled onclick="window.print()" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-6 rounded-lg shadow-lg transition duration-200">Download / Print Certificate</button>' +
            '<p id="certificate-load-status" class="certificate-load-status" role="status">Loading certificate images...</p></div>' +
            '<script>(function(){var button=document.getElementById("certificate-print-button");var status=document.getElementById("certificate-load-status");' +
            'window.addEventListener("load",function(){var images=Array.prototype.slice.call(document.querySelectorAll(".certificate-page img"));' +
            'var failed=images.some(function(image){return !image.complete||image.naturalWidth===0;});' +
            'if(failed){status.textContent="Unable to load certificate branding images. Refresh or contact support before printing.";return;}' +
            'button.disabled=false;status.hidden=true;});})();<\/script>' +
            '</div></body></html>';

        popup.document.open();
        popup.document.write(markup);
        popup.document.close();
        popup.focus();
    }

    window.renderCourseCertificate = renderCourseCertificate;
})();
