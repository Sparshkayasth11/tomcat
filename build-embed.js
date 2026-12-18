'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const sourcePath = path.join(root, 'index.html');
const outputPath = path.join(root, 'jnct-lms-google-site-embed.html');

const mimeTypes = {
    '.avif': 'image/avif',
    '.bmp': 'image/bmp',
    '.css': 'text/css',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.otf': 'font/otf',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.webp': 'image/webp',
    '.eot': 'application/vnd.ms-fontobject',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};

function toPosixPath(value) {
    return value.split(path.sep).join('/');
}

function listFiles(directory, extension) {
    return fs.readdirSync(directory, { withFileTypes: true })
        .flatMap(entry => {
            const fullPath = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                return listFiles(fullPath, extension);
            }
            return entry.isFile() && (!extension || path.extname(entry.name).toLowerCase() === extension)
                ? [fullPath]
                : [];
        });
}

function escapeAttribute(value) {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function readDataUrl(filePath) {
    const extension = path.extname(filePath).toLowerCase();
    const mimeType = mimeTypes[extension];
    if (!mimeType) {
        throw new Error(`Unsupported asset type "${extension}" for ${path.relative(root, filePath)}`);
    }
    return `data:${mimeType};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function resolveLocalFile(baseDirectory, reference) {
    const cleanReference = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
    if (!cleanReference || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(cleanReference)) {
        return null;
    }

    const filePath = path.resolve(baseDirectory, cleanReference);
    const relativePath = path.relative(root, filePath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        throw new Error(`Local reference escapes project directory: ${reference}`);
    }
    return filePath;
}

function replaceLocalAssetUrls(css, cssPath, resourceDataUrls) {
    return css.replace(/url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi, (match, quote, quotedUrl, unquotedUrl) => {
        const reference = (quotedUrl || unquotedUrl || '').trim();
        const filePath = resolveLocalFile(path.dirname(cssPath), reference);
        if (!filePath) {
            return match;
        }

        const bundlePath = toPosixPath(path.relative(root, filePath));
        const dataUrl = resourceDataUrls.get(bundlePath);
        if (!dataUrl) {
            throw new Error(`CSS asset was not found or is not embeddable: ${bundlePath}`);
        }
        return `url("${dataUrl}")`;
    });
}

function replaceBundledReferencesInScript(script, resourceDataUrls) {
    return script.replace(/(["'`])((?:\.\/)?(?:assets|css)\/[^"'`]+)\1/g, (match, quote, reference) => {
        const bundlePath = path.posix.normalize(reference.replace(/^\.\//, ''));
        const dataUrl = resourceDataUrls.get(bundlePath);
        return dataUrl ? `${quote}${dataUrl}${quote}` : match;
    });
}

function inlineStylesheets(html, resourceDataUrls, bundledStylesheets) {
    return html.replace(/<link\b[^>]*>/gi, tag => {
        const rel = /\brel\s*=\s*(["'])(.*?)\1/i.exec(tag);
        const href = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(tag);
        if (!rel || !/\bstylesheet\b/i.test(rel[2]) || !href) {
            return tag;
        }

        const filePath = resolveLocalFile(root, href[2]);
        if (!filePath || path.extname(filePath).toLowerCase() !== '.css') {
            return tag;
        }

        const bundlePath = toPosixPath(path.relative(root, filePath));
        const css = replaceLocalAssetUrls(fs.readFileSync(filePath, 'utf8'), filePath, resourceDataUrls);
        const media = /\bmedia\s*=\s*(["'])(.*?)\1/i.exec(tag);
        bundledStylesheets.add(bundlePath);
        return `<style data-bundle-source="${escapeAttribute(bundlePath)}"${media ? ` media="${escapeAttribute(media[2])}"` : ''}>\n${css}\n</style>`;
    });
}

function inlineScripts(html, resourceDataUrls, bundledScripts) {
    return html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, block => {
        const openingTag = /^<script\b[^>]*>/i.exec(block);
        const src = openingTag && /\bsrc\s*=\s*(["'])(.*?)\1/i.exec(openingTag[0]);
        if (!openingTag || !src) {
            return block;
        }

        const filePath = resolveLocalFile(root, src[2]);
        if (!filePath || path.extname(filePath).toLowerCase() !== '.js') {
            return block;
        }

        const bundlePath = toPosixPath(path.relative(root, filePath));
        let script = fs.readFileSync(filePath, 'utf8');
        script = replaceBundledReferencesInScript(script, resourceDataUrls);
        script = script.replace(/<\/script/gi, '<\\/script');

        const type = /\btype\s*=\s*(["'])(.*?)\1/i.exec(openingTag[0]);
        bundledScripts.add(bundlePath);
        return `<script data-bundle-source="${escapeAttribute(bundlePath)}"${type ? ` type="${escapeAttribute(type[2])}"` : ''}>\n${script}\n</script>`;
    });
}

function assertAllFilesBundled(directory, extension, bundledFiles, label) {
    const expected = listFiles(directory, extension).map(file => toPosixPath(path.relative(root, file)));
    const missing = expected.filter(file => !bundledFiles.has(file));
    if (missing.length) {
        throw new Error(`These ${label} files are not referenced by index.html: ${missing.join(', ')}`);
    }
}

function build() {
    if (!fs.existsSync(sourcePath)) {
        throw new Error(`Source HTML was not found: ${sourcePath}`);
    }

    const resourceDataUrls = new Map();
    for (const assetPath of listFiles(path.join(root, 'assets'))) {
        const bundlePath = toPosixPath(path.relative(root, assetPath));
        resourceDataUrls.set(bundlePath, readDataUrl(assetPath));
    }
    for (const stylesheetPath of listFiles(path.join(root, 'css'), '.css')) {
        const bundlePath = toPosixPath(path.relative(root, stylesheetPath));
        resourceDataUrls.set(bundlePath, readDataUrl(stylesheetPath));
    }

    const bundledStylesheets = new Set();
    const bundledScripts = new Set();
    let html = fs.readFileSync(sourcePath, 'utf8');
    html = inlineStylesheets(html, resourceDataUrls, bundledStylesheets);

    html = html.replace(/\b(src|href|poster)\s*=\s*(["'])(assets\/[^"']+)\2/gi, (match, attribute, quote, reference) => {
        const bundlePath = path.posix.normalize(reference);
        const dataUrl = resourceDataUrls.get(bundlePath);
        if (!dataUrl) {
            throw new Error(`HTML asset was not found or is not embeddable: ${bundlePath}`);
        }
        return `${attribute}=${quote}${dataUrl}${quote}`;
    });

    html = inlineScripts(html, resourceDataUrls, bundledScripts);
    assertAllFilesBundled(path.join(root, 'css'), '.css', bundledStylesheets, 'CSS');
    assertAllFilesBundled(path.join(root, 'js'), '.js', bundledScripts, 'JavaScript');

    const remainingLocalReferences = html.match(/(?:src|href)\s*=\s*["'](?:css|js|assets)\//gi);
    if (remainingLocalReferences) {
        throw new Error(`Unbundled local references remain: ${remainingLocalReferences.join(', ')}`);
    }

    fs.writeFileSync(outputPath, html, 'utf8');
    const dataUrlCount = (html.match(/data:(?:image|font)\/[^;]+;base64,/g) || []).length;
    console.log(`Built ${path.basename(outputPath)} from index.html`);
    console.log(`Inlined ${bundledStylesheets.size} CSS files, ${bundledScripts.size} JavaScript files, and ${dataUrlCount} asset references.`);
}

try {
    build();
} catch (error) {
    console.error(`Embed build failed: ${error.message}`);
    process.exitCode = 1;
}
