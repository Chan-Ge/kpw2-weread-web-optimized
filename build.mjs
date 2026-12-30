import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const project = dirname(fileURLToPath(import.meta.url));
export const output = join(project, 'dist', 'weread-beauty', 'cssInjections.js');

function replaceOnce(source, anchor, replacement) {
    const first = source.indexOf(anchor);
    if (first === -1 || source.indexOf(anchor, first + anchor.length) !== -1) {
        throw new Error('原包源码找不到唯一的接入点：' + anchor.split('\n')[0].trim());
    }
    return source.slice(0, first) + replacement + source.slice(first + anchor.length);
}

export async function build(packageRoot) {
    const [base, options, frontlight, tapZones, timing, bookshelf, fitCache, nativeTitle, readerClock, readerSettings] = await Promise.all([
        readFile(resolve(packageRoot, 'weread-beauty', 'cssInjections.js'), 'utf8'),
        readFile(join(project, 'src', 'reading-options.js'), 'utf8'),
        readFile(join(project, 'src', 'frontlight.js'), 'utf8'),
        readFile(join(project, 'src', 'tap-zones.js'), 'utf8'),
        readFile(join(project, 'src', 'page-timing.js'), 'utf8'),
        readFile(join(project, 'src', 'bookshelf.js'), 'utf8'),
        readFile(join(project, 'src', 'page-fit-cache.js'), 'utf8'),
        readFile(join(project, 'src', 'native-title.js'), 'utf8'),
        readFile(join(project, 'src', 'reader-clock.js'), 'utf8'),
        readFile(join(project, 'src', 'reader-settings.js'), 'utf8')
    ]);
    const normalize = text => text.replace(/\r\n/g, '\n');
    let source = normalize(base);
    source = replaceOnce(source,
        "    // Mode 0 restores the browser's own chrome, 1 is portrait, 2 landscape.",
        "    // The window helper restores native chrome for mode 0 and hides it for mode 2.");
    const viewState = '    var currentView = null, hostProgress = null;';
    source = replaceOnce(source, viewState, viewState + '\n' + normalize(readerClock).trimEnd() + '\n');
    source = replaceOnce(source,
        `        if (!confirm && currentView && currentView.doc === doc && currentView.mode === mode &&
            currentView.w === w && currentView.h === h) return;
        currentView = { win: win, doc: doc, mode: mode, w: w, h: h };
        log('view983 ' + mode + ' ' + w + ' ' + h);`,
        `        var chromeMode = mode ? 2 : 0;
        var previous = currentView;
        var sameView = previous && previous.doc === doc && previous.mode === mode;
        if (!sameView) stopReaderClock();
        if (!confirm && sameView && previous.chromeMode === chromeMode &&
            previous.w === w && previous.h === h) return;
        currentView = { win: win, doc: doc, mode: mode, chromeMode: chromeMode, w: w, h: h };
        if (chromeMode || !sameView || previous.chromeMode !== chromeMode) {
            log('view983 ' + chromeMode + ' ' + w + ' ' + h);
        }`);
    source = replaceOnce(source, '    function releaseView() {\n        clearHostProgress();',
        '    function releaseView() {\n        stopReaderClock();\n        clearHostProgress();');
    source = replaceOnce(source,
        '        if (currentView && currentView.mode) {\n            currentView.doc._wrLeaving = true;',
        `        if (currentView && (currentView.mode || currentView.chromeMode === 2)) {
            if (currentView.mode && currentView.doc) currentView.doc._wrLeaving = true;`);
    const constants = '    var PROGRESS_HEIGHT = 18;';
    source = replaceOnce(source, constants, normalize(options) + '\n' + constants);
    const normalizeClean = '        cfg.clean = cfg.clean ? 1 : 0;';
    source = replaceOnce(source, normalizeClean, normalizeClean + `
        for (var i = 0; i < WR_CUSTOM_TOGGLES.length; i++) {
            var option = WR_CUSTOM_TOGGLES[i];
            var value = parsed && parsed[option.key];
            cfg[option.key] = value === 0 || value === 1 ? value : option.defaultValue;
        }`);
    source = replaceOnce(source,
        '    function bindReaderProgress(win, cfg) {',
        '    function bindReaderProgress(win) {');
    source = replaceOnce(source,
        '            bindReaderProgress(win, cfg);',
        '            bindReaderProgress(win);');
    source = replaceOnce(source,
        '                            applyDynamicCss(win, cfg);',
        '                            applyDynamicCss(win, loadCfg(win));');
    source = replaceOnce(source,
        '            var key = [turnCss, cfg.font,',
        '            var customCss = customReadingCss(cfg);\n            var key = [turnCss, customCss, cfg.font,');
    source = replaceOnce(source,
        '            el.innerText = buildCss(cfg) + turnCss;',
        '            el.innerText = buildCss(cfg) + turnCss + customCss;');
    source = replaceOnce(source,
        "            addToggleRow('去除划线', 'clean', true, false, true);",
        `            addToggleRow('去除划线', 'clean', true, false, WR_CUSTOM_TOGGLES.length === 0);
            for (var i = 0; i < WR_CUSTOM_TOGGLES.length; i++) {
                var option = WR_CUSTOM_TOGGLES[i];
                addToggleRow(option.label, option.key, true, false, i === WR_CUSTOM_TOGGLES.length - 1);
            }`);
    const menu = '    function openMenu(win) {';
    source = replaceOnce(source, menu, normalize(frontlight) + '\n' + normalize(readerSettings) + menu);
    source = replaceOnce(source,
        '            el.innerText = buildCss(cfg) + turnCss + customCss;',
        '            el.innerText = buildCss(cfg) + turnCss + frontlightCss() + readerSettingsCss() + customCss;');
    const bindTap = '    function bindReaderCenterTap(win, doc) {';
    source = replaceOnce(source, bindTap, normalize(tapZones) + '\n    function bindReaderTapZones(win, doc) {');
    source = replaceOnce(source, '                bindReaderCenterTap(win, doc);', '                bindReaderTapZones(win, doc);');
    source = source.replaceAll('_wrCenterTapBound', '_wrTapZonesBound');
    const gestureStart = '                    // Pure reading mode: center third toggles Legado menu!';
    const gestureEnd = '                } catch (err) {}\n            }, true);';
    const gestureSection = source.slice(source.indexOf(gestureStart), source.indexOf(gestureEnd, source.indexOf(gestureStart)));
    if (!gestureSection.startsWith(gestureStart) || !gestureSection.includes('openMenu(win);')) {
        throw new Error('原包源码找不到阅读点击处理');
    }
    source = replaceOnce(source, gestureSection, '                    handleReaderTapZone(win, doc, e);\n');
    source = replaceOnce(source, '    function openMenu(win) {', '    function openMenu(win, section) {');
    source = replaceOnce(source, "        mid.innerHTML = '点击中间呼出/收起菜单';", "        mid.innerHTML = '点击正文收起';");
    source = replaceOnce(source, '        // 1. Top floating bar:',
        "        if (section === 'top') {\n        // 1. Top floating bar:");
    const topEnd = '        top.appendChild(rightWrap);';
    const topBlockStart = source.indexOf('        // 1. Top floating bar:');
    const topBlockEnd = source.indexOf(topEnd, topBlockStart) + topEnd.length;
    const topBlock = source.slice(topBlockStart, topBlockEnd);
    source = replaceOnce(source, topBlock, topBlock.split('\n').map(line => line ? '    ' + line : line).join('\n') +
        '\n            doc.body.appendChild(top);\n            return;\n        }');
    source = replaceOnce(source, '        doc.body.appendChild(top);\n        doc.body.appendChild(bot);',
        '        doc.body.appendChild(bot);');
    source = replaceOnce(source,
        ' * - Tap left 1/3 = Prev page, Tap right 1/3 = Next page, Tap center 1/3 = Toggle Legado-style Top + Bottom floating menu!',
        ' * - Reader tap zones for page turns and separate top and bottom menus.');
    source = replaceOnce(source, '            doc._wrTapZonesBound = true;',
        '            doc._wrTapZonesBound = true;\n            var isSwipeClick = bindReaderSwipe(win, doc);');
    const tapListener = '            doc.addEventListener(\'click\', function (e) {\n                try {\n                    if (!e) return;';
    source = replaceOnce(source, tapListener, tapListener.replace('if (!e)', 'if (!e || isSwipeClick(e))'));
    const fitReader = '    function fitRenderedReader(win) {';
    source = replaceOnce(source, fitReader, normalize(timing) + '\n' + fitReader);
    source = replaceOnce(source,
        "        if (style) content.removeAttribute('data-wr-fit');",
        "        if (style && content.getAttribute('data-wr-fit') === '1') content.removeAttribute('data-wr-fit');");
    const pageRender = `                var result = returnedCall.apply(this, arguments);
                try {
                    if (action === 'handleToPage' || action === 'handleLastPage') {
                        state.page = action === 'handleToPage' ? parseInt(arguments[0], 10) || 0 : 0;
                        showReaderProgress(win, state);
                        fitRenderedReader(win);`;
    source = replaceOnce(source, pageRender,
        `                var measureTurn = action === 'handleToPage' && win._wrPreActive !== false;
                var renderStart = measureTurn ? new Date().getTime() : 0;
                var result = returnedCall.apply(this, arguments);
                try {
                    if (action === 'handleToPage' || action === 'handleLastPage') {
                        state.page = action === 'handleToPage' ? parseInt(arguments[0], 10) || 0 : 0;
                        var fitStart = measureTurn ? new Date().getTime() : 0;
                        // Read page bounds before changing the footer DOM.
                        try { fitRenderedReader(win); } catch (fitError) { log('page fit unavailable'); }
                        var footerStart = measureTurn ? new Date().getTime() : 0;
                        showReaderProgress(win, state);
                        if (measureTurn) {
                            reportPageTurn(win, fitStart - renderStart, footerStart - fitStart, new Date().getTime() - footerStart);
                        }`);
    source = replaceOnce(source,
        'function addToggleRow(label, key, showText, affectsLayout, isLast)',
        'function addToggleRow(label, key, showText, affectsLayout, isLast, onChange)');
    source = replaceOnce(source,
        '                openPanel(win, cfg, needReload || !!affectsLayout, section);',
        '                if (onChange) onChange(win, cfg);\n                openPanel(win, cfg, needReload || !!affectsLayout, section);');
    source = replaceOnce(source,
        '                addToggleRow(option.label, option.key, true, false, i === WR_CUSTOM_TOGGLES.length - 1);',
        '                addToggleRow(option.label, option.key, true, false, i === WR_CUSTOM_TOGGLES.length - 1, option.onChange);');
    source = replaceOnce(source,
        '        if (hostFrame.contentWindow !== activeWin) return;\n        var nextPath = nextReaderPath(activeWin);',
        '        if (hostFrame.contentWindow !== activeWin || !loadCfg(activeWin).customPreloadAfterOpening) return;\n        var nextPath = nextReaderPath(activeWin);');
    source = replaceOnce(source,
        '            if (!hostFrame || hostFrame.contentWindow !== activeWin) return;\n            var latestPath = nextReaderPath(activeWin);',
        '            if (!hostFrame || hostFrame.contentWindow !== activeWin || !loadCfg(activeWin).customPreloadAfterOpening) return;\n            var latestPath = nextReaderPath(activeWin);');
    const landing = '    function checkLanding(win, doc, tag) {';
    source = replaceOnce(source, landing, normalize(bookshelf) + '\n' + landing);
    source = replaceOnce(source, '            shelfBar.appendChild(ex);\n        }',
        '            shelfBar.appendChild(ex);\n        }\n        if (ready && route === "shelf" && shelfBar) installCustomShelf(win, doc, shelfBar);');
    source = replaceOnce(source,
        "pt!important;top:' + cfg.vmg + 'pt!important;width:auto!important;min-width:0!important;max-width:none!important;margin-left:0!important;",
        "pt!important;width:auto!important;min-width:0!important;max-width:none!important;margin-left:0!important;");
    const renderedContainer = "            'html body #readerContentRenderContainer{position:relative!important;";
    source = replaceOnce(source, renderedContainer,
        `            'html body #readerPage:not(.readerPage_CoverPage) #readerContent{top:' + cfg.vmg + 'pt!important;}' +
            'html body #readerPage.readerPage_CoverPage #readerContent{visibility:hidden!important;}' +
` + renderedContainer);
    source = replaceOnce(source,
        '                    var tgt = e.target;\n                    if (doc.getElementById(WR_IMAGE_ID)) return;',
        '                    var tgt = e.target;\n                    if (isReaderCoverPage(doc) || isInsideId(tgt, "readerReadButton")) return;\n                    if (doc.getElementById(WR_IMAGE_ID)) return;');
    source = replaceOnce(source,
        'var measureTurn = action === \'handleToPage\' && win._wrPreActive !== false;',
        'var measureTurn = action === \'handleToPage\' && parseInt(arguments[0], 10) > 0 && win._wrPreActive !== false;');
    source = replaceOnce(source,
        "                        try { fitRenderedReader(win); } catch (fitError) { log('page fit unavailable'); }",
        "                        if (!isReaderCoverPage(doc)) {\n                            try { fitRenderedReader(win); } catch (fitError) { log('page fit unavailable'); }\n                        }");
    source = replaceOnce(source,
        "        if (tag !== 'onload+500' && tag !== '2500ms' && tag !== '8000ms') return;\n        var shelfBar = doc.getElementById('shelfToolBar');",
        `        var shelfBar = doc.getElementById('shelfToolBar');
        if (shelfBar || /\\/shelf\\/?$/.test(win.location.pathname)) prepareBookshelf(win, doc, shelfBar);
        if (tag !== 'onload+500' && tag !== '2500ms' && tag !== '8000ms') return;`);
    source = replaceOnce(source,
        '            shelfBar.appendChild(ex);\n        }\n        if (ready && route === "shelf" && shelfBar) installCustomShelf(win, doc, shelfBar);',
        '            shelfBar.appendChild(ex);\n        }');
    const measureStart = '                var mParts = [];';
    const measureEnd = '            } catch (eMeas) {';
    const startIndex = source.indexOf(measureStart);
    const endIndex = source.indexOf(measureEnd, startIndex);
    if (startIndex < 0 || endIndex < 0) throw new Error('找不到正文行宽测量接入点');
    const originalMeasure = source.slice(startIndex, endIndex);
    const itemStart = '                    var item = measureQueue[mj];';
    const itemIndex = originalMeasure.indexOf(itemStart);
    if (itemIndex < 0 || !originalMeasure.endsWith('                }\n')) {
        throw new Error('找不到逐行测量区域');
    }
    const measureBody = originalMeasure.slice(itemIndex, -'                }\n'.length).trimEnd()
        .split('\n').map(line => '    ' + line).join('\n')
        .replaceAll('mKids[mj]', 'mKids[mj - start]');
    source = replaceOnce(source, originalMeasure,
        `                box.appendChild(mBox);
                // Keep the same line measurements with a bounded temporary DOM.
                var batchSize = 128;
                for (var start = 0; start < measureQueue.length; start += batchSize) {
                    var end = Math.min(start + batchSize, measureQueue.length);
                    var mParts = [];
                    for (var mi = start; mi < end; mi++) {
                        var mq = measureQueue[mi];
                        mParts.push('<div class="' + mq.lnCls + '" style="left:0;top:0;">' + escHtml(mq.ln.text) + '</div>');
                    }
                    mBox.innerHTML = mParts.join('');
                    var mKids = mBox.children;
                    for (var mj = start; mj < end; mj++) {
` + measureBody + '\n                    }\n                }\n');
    source = replaceOnce(source,
        '                        if (state.page > 0) onReaderPageRendered(win);',
        `                        if (state.page > 0) {
                            if (win._wrPreActive !== false && (doc._wrPrefetchPages || 0) < 3) {
                                var stamp = state.block + ':' + state.page;
                                var seen = doc._wrPrefetchSeen || (doc._wrPrefetchSeen = {});
                                if (!seen[stamp]) {
                                    seen[stamp] = true;
                                    doc._wrPrefetchPages = (doc._wrPrefetchPages || 0) + 1;
                                }
                            }
                            onReaderPageRendered(win);
                        }`);
    source = replaceOnce(source,
        '        if (hostFrame.contentWindow !== activeWin || !loadCfg(activeWin).customPreloadAfterOpening) return;',
        '        if (hostFrame.contentWindow !== activeWin || (activeWin.document._wrPrefetchPages || 0) < 3 ||\n            !loadCfg(activeWin).customPreloadAfterOpening) return;');
    source = replaceOnce(source,
        '            if (!hostFrame || hostFrame.contentWindow !== activeWin || !loadCfg(activeWin).customPreloadAfterOpening) return;',
        '            if (!hostFrame || hostFrame.contentWindow !== activeWin || (activeWin.document._wrPrefetchPages || 0) < 3 ||\n                !loadCfg(activeWin).customPreloadAfterOpening) return;');
    const fitCacheEntry = '    function fitRenderedReader(win) {';
    source = replaceOnce(source, fitCacheEntry, normalize(fitCache) + '    function fitRenderedReader(win, state) {');
    source = replaceOnce(source,
        '        var textLeft = Infinity, textRight = -Infinity;',
        `        var key = getFitCacheKey(doc, content, state, runs, clip, width);
        var cache = key ? (state.fitCache || (state.fitCache = [])) : null;
        for (var entry = 0; cache && entry < cache.length; entry++) {
            if (cache[entry].key === key) {
                setPageFit(doc, content, style, cache[entry].transform);
                return true;
            }
        }
        var textLeft = Infinity, textRight = -Infinity;`);
    source = replaceOnce(source, '        var offset = 0, scale = 1;', '        var offset = 0, scale = 1, transform = "";');
    const applyFitStart = source.indexOf('            if (!style) {', source.indexOf('    function fitRenderedReader(win, state) {'));
    const applyFitEnd = source.indexOf('        // Log the first example of each fit mode', applyFitStart);
    if (applyFitStart < 0 || applyFitEnd < 0) throw new Error('找不到正文边界样式接入点');
    source = replaceOnce(source, source.slice(applyFitStart, applyFitEnd),
        `            transform = 'translateX(' + offset + 'px) scaleX(' + scale + ')';
            setPageFit(doc, content, style, transform);
        }
        if (cache) {
            if (cache.length >= 12) cache.shift();
            cache.push({ key: key, transform: transform });
        }
`);
    source = replaceOnce(source,
        '        if (!state || !result || !result.content) return;',
        '        if (!state || !result || !result.content) return;\n        state.fitCache = null;');
    source = replaceOnce(source,
        '                        state.blocks = { 1: { pageStarts: [] } };',
        '                        state.blocks = { 1: { pageStarts: [] } };\n                        state.fitCache = null;');
    source = replaceOnce(source,
        '                        if (!isReaderCoverPage(doc)) {\n                            try { fitRenderedReader(win); }',
        '                        var cachedFit = false;\n                        if (!isReaderCoverPage(doc)) {\n                            try { cachedFit = fitRenderedReader(win, state) === true; }');
    source = replaceOnce(source,
        'new Date().getTime() - footerStart);',
        'new Date().getTime() - footerStart, cachedFit);');
    const releaseFlag = '    var WR_PROGRESS_ID =';
    source = replaceOnce(source, releaseFlag, '    var wrShelfRecycleRequested = 0;\n' + releaseFlag);
    const shelfExit = '                if (!triggerElClick(win, doc, \'readerToolBar_shelf\')) {';
    source = replaceOnce(source, shelfExit,
        `                if (loadCfg(win).customRecycleAtShelf) wrShelfRecycleRequested = new Date().getTime();
` + shelfExit);
    const pageHide = "                    win.addEventListener('pagehide', function () {\n                        clearTimers();";
    source = replaceOnce(source, pageHide, pageHide + `
                        var progress = doc._wrReadingProgress;
                        if (progress) progress.fitCache = null;
                        doc._wrTurnTiming = null;
                        if (doc._wrShelfOpenTimer) {
                            win.clearTimeout(doc._wrShelfOpenTimer);
                            doc._wrShelfOpenTimer = null;
                        }`);
    const titleStart = source.indexOf('    function setWeReadTitleBar() {');
    const titleEnd = source.indexOf('    // Stop and blank the stock contentWindow', titleStart);
    if (titleStart < 0 || titleEnd < 0) throw new Error('找不到原生阅读标题接入点');
    source = replaceOnce(source, source.slice(titleStart, titleEnd), normalize(nativeTitle));
    source = replaceOnce(source,
        '            var isPre = win._wrPreActive === false;\n            var page = doc.getElementById(\'readerPage\');',
        '            var isPre = win._wrPreActive === false;\n            if (!isPre) setWeReadTitleBar(win);\n            var page = doc.getElementById(\'readerPage\');');
    const percentStart = source.indexOf('    // Display only. Never write a guessed value back');
    const percentEnd = source.indexOf('    function showReaderProgress(win, state) {', percentStart);
    if (percentStart < 0 || percentEnd < 0) throw new Error('找不到阅读底栏接入点');
    source = replaceOnce(source, source.slice(percentStart, percentEnd), '');
    source = replaceOnce(source,
        "        var percent = bookPercent(reader, state, block);\n        var textKey = percent + '|' + chapter + '|' + page;",
        "        var textKey = chapter + '|' + page;");
    source = replaceOnce(source,
        "            left.className = 'lg_progress_percent';\n            left.appendChild(doc.createTextNode(percent));",
        "            left.className = 'lg_progress_chapter';\n            left.appendChild(doc.createTextNode(chapter));");
    source = replaceOnce(source,
        '            footer.appendChild(doc.createTextNode(chapter));\n', '');
    source = replaceOnce(source,
        '            var percentText = footer.firstChild.nextSibling.firstChild;\n            if (percentText.nodeValue !== percent) percentText.nodeValue = percent;\n            if (footer.firstChild.nodeValue !== chapter) footer.firstChild.nodeValue = chapter;',
        '            var chapterText = footer.firstChild.firstChild;\n            if (chapterText.nodeValue !== chapter) chapterText.nodeValue = chapter;');
    source = replaceOnce(source, ' .lg_progress_percent{', ' .lg_progress_chapter{');
    source = replaceOnce(source,
        '            // Normal page turn. Update only the three short labels, without\n            // appending a new shell element or forcing a WebKit layout pass.\n            hostProgress.firstChild.firstChild.nodeValue = footer.firstChild.nodeValue;\n            hostProgress.childNodes[1].firstChild.nodeValue = footer.firstChild.nextSibling.textContent;',
        '            hostProgress.firstChild.firstChild.nodeValue = footer.firstChild.textContent;');
    source = replaceOnce(source,
        "            part(footer.firstChild, '');\n            part(footer.firstChild.nextSibling, 'left');",
        "            part(footer.firstChild, 'left');");
    source = replaceOnce(source,
        '        var bottomInset = Math.max(PROGRESS_HEIGHT + PROGRESS_BOTTOM_GAP - 4, PROGRESS_HEIGHT + PROGRESS_BOTTOM_GAP - pagePadding);',
        `        // Reserve the footer, the article's top offset, and glyph descent in the paginator itself.
        var glyphClearance = Math.max(12, Math.ceil(cfg.fs * 2 / 3));
        var bottomInset = PROGRESS_HEIGHT + PROGRESS_BOTTOM_GAP + Math.ceil(cfg.vmg * 4 / 3) + glyphClearance;`);
    source = replaceOnce(source,
        '            requestView(nw, 1, false);',
        '            requestView(nw, 1, false);\n            var activeFooter = nw.document.getElementById(WR_PROGRESS_ID);\n            if (activeFooter) placeProgress(nw, activeFooter);');
    source = replaceOnce(source, '        var pagePadding = Math.floor(cfg.vmg * 4 / 3);\n', '');
    source = replaceOnce(source, '    var PREFETCH_MAX_BYTES = 768 * 1024;\n', '');
    source = replaceOnce(source, `    function queueNextReaderPage(win) {
        // Disabled on 256MB Kindle 7 to avoid extra XHR/HTTP-cache memory spikes near OOM.
        return;
    }

`, '');
    source = replaceOnce(source, "        log('ultraCollect ' + outContent.length", `        var elapsed = new Date().getTime() - t0;
        var readingDoc = win.document;
        if (outContent.length >= 350 || elapsed >= 600) readingDoc._wrHeavyChapter = true;
        log('ultraCollect ' + outContent.length`);
    source = replaceOnce(source,
        " + ' subpx=' + Number(!!subpxLs)",
        " + ' phase=' + (win._wrPreActive === false ? 'preload' : 'active') + ' subpx=' + Number(!!subpxLs)");
    const prefetchSchedule = '    function schedulePreNext(activeWin) {';
    source = replaceOnce(source, prefetchSchedule, `    function readyToPreload(win) {
        var doc = win.document;
        if (!loadCfg(win).customPreloadAfterOpening || (doc._wrPrefetchPages || 0) < 3) return false;
        if (!doc._wrHeavyChapter) return true;
        var state = doc._wrReadingProgress;
        var block = state && state.blocks[state.block];
        if (block && block.count >= state.page && state.page > 0) {
            return block.completeChapter && block.count - state.page <= 4;
        }
        return (doc._wrPrefetchPages || 0) >= 8;
    }

` + prefetchSchedule);
    source = replaceOnce(source,
        'if (hostFrame.contentWindow !== activeWin || (activeWin.document._wrPrefetchPages || 0) < 3 ||\n            !loadCfg(activeWin).customPreloadAfterOpening) return;',
        'if (hostFrame.contentWindow !== activeWin || !readyToPreload(activeWin)) return;');
    source = replaceOnce(source,
        'if (!hostFrame || hostFrame.contentWindow !== activeWin || (activeWin.document._wrPrefetchPages || 0) < 3 ||\n                !loadCfg(activeWin).customPreloadAfterOpening) return;',
        'if (!hostFrame || hostFrame.contentWindow !== activeWin || !readyToPreload(activeWin)) return;');
    source = replaceOnce(source, 'if (win._wrPreActive !== false && (doc._wrPrefetchPages || 0) < 3)', 'if (win._wrPreActive !== false && (doc._wrPrefetchPages || 0) < 8)');
    source = replaceOnce(source,
        '        if (measureQueue.length > 0 && win.document) {',
        '        var widthMeasureStart = new Date().getTime();\n        if (measureQueue.length > 0 && win.document) {');
    source = replaceOnce(source,
        " + ' phase=' + (win._wrPreActive === false ? 'preload' : 'active')",
        " + ' width-ms=' + (new Date().getTime() - widthMeasureStart) + ' phase=' + (win._wrPreActive === false ? 'preload' : 'active')");

    source = replaceOnce(source, '            footer.appendChild(left);\n            footer.appendChild(right);',
        `            var clock = doc.createElement('span');
            footer._wrClockText = doc.createTextNode(readerClockText(new Date().getTime()));
            clock.appendChild(footer._wrClockText);
            footer.appendChild(left);
            footer.appendChild(clock);
            footer.appendChild(right);`);
    source = replaceOnce(source, '    function placeProgress(win, footer) {\n        var doc = win.document;',
        `    function placeProgress(win, footer) {
        var doc = win.document;
        if (readerClockTimer === null && currentView && currentView.mode && currentView.doc === doc) {
            refreshReaderClock();
        }`);
    source = replaceOnce(source, "            part(footer.firstChild, 'left');\n            part(footer.lastChild, 'right');",
        "            part(footer.firstChild, 'left');\n            part(footer.firstChild.nextSibling, '');\n            part(footer.lastChild, 'right');");
    source = replaceOnce(source, '                        clearHostProgress();\n                        var leaving = currentView;',
        '                        stopReaderClock();\n                        clearHostProgress();\n                        var leaving = currentView;');
    source = replaceOnce(source, '                        if (currentView && currentView.doc === doc) currentView.doc = null;',
        `                        if (currentView && currentView.doc === doc) {
                            stopReaderClock();
                            currentView.doc = null;
                        }`);
    source = replaceOnce(source,
        "            // Prefer a high-quality update for the final text. Older firmware may lack this API.\n" +
        "            timer = window.setTimeout(finish, 250);\n" +
        "            try {\n" +
        "                if (typeof kindle !== 'undefined' && kindle.device && typeof kindle.device.setSensitivity === 'function') {",
        `            // Mesquite's sensitivity switch can bring native chrome back on the KPW2.
            // Keep the black/white repaint when the reader owns the fullscreen viewport.
            var fullscreen = currentView && currentView.doc === doc && currentView.chromeMode === 2;
            timer = window.setTimeout(finish, 250);
            try {
                if (!fullscreen && typeof kindle !== 'undefined' && kindle.device &&
                    typeof kindle.device.setSensitivity === 'function') {`);
    source = replaceOnce(source,
        '        if (!doc._wrInitialHeight) doc._wrInitialHeight = win.innerHeight;\n        try {',
        `        if (!doc._wrInitialHeight) doc._wrInitialHeight = win.innerHeight;
        try {
            // The host can already be fullscreen while its reader iframe is still
            // waiting for the resize listener. Sync it before the paginator measures.
            if (hostFrame && hostFrame.contentWindow === win) {
                syncHostFrameSize();
                return;
            }`);
    source = replaceOnce(source, ' .lg_b_nav{height:22pt;line-height:22pt;', ' .lg_b_nav{height:18pt;line-height:18pt;');
    source = replaceOnce(source, ' .lg_b_tab{text-align:center;padding:6pt 0 7pt 0;',
        ' .lg_b_tab{text-align:center;padding:3pt 0 4pt 0;');
    source = replaceOnce(source, ' .lg_b_ico{display:block;font-size:13pt;line-height:15pt;',
        ' .lg_b_ico{display:block;font-size:11pt;line-height:13pt;');
    source = replaceOnce(source, ' .lg_b_txt{display:block;font-size:8pt;line-height:11pt;',
        ' .lg_b_txt{display:block;font-size:8pt;line-height:10pt;');
    source = replaceOnce(source, "            if (!isPre) requestView(win, 1, tag === '2500ms');",
        `            if (!isPre) {
                var confirmFullscreen = tag === '2500ms' || ((tag === '4500ms' || tag === '8000ms') &&
                    win.screen && win.screen.height - readerViewportHeight(win) > 24);
                requestView(win, 1, confirmFullscreen);
            }`);
    const oldExitStart = source.indexOf('    function exitBrowser() {');
    const oldExitEnd = source.indexOf('    function triggerElClick(', oldExitStart);
    if (oldExitStart < 0 || oldExitEnd < 0) throw new Error('找不到旧版浏览器退出函数');
    source = replaceOnce(source, source.slice(oldExitStart, oldExitEnd), '');
    source = replaceOnce(source, '        if (hostProgress && hostProgress._footer === footer && hostProgress.parentNode &&',
        `        if (hostFrame && hostFrame.contentWindow === win) {
            clearHostProgress();
            return;
        }
        if (preNextFrame && preNextFrame.contentWindow === win) return;
        if (hostProgress && hostProgress._footer === footer && hostProgress.parentNode &&`);
    source = replaceOnce(source, '        if (migrate) saveCfg(win, cfg);',
        '        cfg.autoRefreshPages = normalizeAutoRefresh(parsed && parsed.autoRefreshPages);\n        if (migrate) saveCfg(win, cfg);');
    source = replaceOnce(source, '        var chromeMode = mode ? 2 : 0;',
        '        if (!mode) resetReaderRefreshSession();\n        var chromeMode = mode ? 2 : 0;');
    source = replaceOnce(source, '    function releaseView() {\n        stopReaderClock();',
        '    function releaseView() {\n        resetReaderRefreshSession();\n        stopReaderClock();');
    source = replaceOnce(source, "            doc.getElementById(WR_IMAGE_ID)) return;\n        var layer = doc.createElement('div');",
        `            doc.getElementById(WR_IMAGE_ID) || doc.getElementById(WR_BOT_ID)) return;
        if (finishRefresh) finishRefresh();
        var layer = doc.createElement('div');`);
    source = replaceOnce(source, '                            onReaderPageRendered(win);',
        '                            notePageForRefresh(win, state);\n                            onReaderPageRendered(win);');
    source = replaceOnce(source, '            if (activeFooter) placeProgress(nw, activeFooter);',
        '            if (activeFooter) placeProgress(nw, activeFooter);\n            notePageForRefresh(nw, nw.document._wrReadingProgress);');
    source = replaceOnce(source, '        var pageSettings = section === \'page\';',
        '        var pageSettings = section === \'page\';\n        var performanceSettings = section === \'performance\';');
    source = replaceOnce(source, "pickingFont ? '正文字体' : pageSettings ? '页边距与显示' : '排版设置';",
        "pickingFont ? '正文字体' : pageSettings ? '页边距与显示' : performanceSettings ? '预读与内存' : '排版设置';");
    source = replaceOnce(source, `            if (section) {
                openPanel(win, cfg, needReload);
                return;
            }
            closePanel(doc);
            if (needReload) {
                destroyPreNext();
                win.location.reload();
            }`,
        `            if (section && !performanceSettings) {
                openPanel(win, cfg, needReload);
                return;
            }
            if (needReload) {
                closePanel(doc);
                destroyPreNext();
                win.location.reload();
            } else {
                if (performanceSettings) openReaderSettings(win);
                else openMenu(win, 'bottom');
            }`);
    source = replaceOnce(source, `        if (pageSettings) {
            addStepperRow('左右页边距', 'mg', 2, 4, 32, false);
            addStepperRow('上下页边距', 'vmg', 2, 2, 24, false);
            addToggleRow('去除划线', 'clean', true, false, WR_CUSTOM_TOGGLES.length === 0);
            for (var i = 0; i < WR_CUSTOM_TOGGLES.length; i++) {
                var option = WR_CUSTOM_TOGGLES[i];
                addToggleRow(option.label, option.key, true, false, i === WR_CUSTOM_TOGGLES.length - 1, option.onChange);
            }
        } else {`,
        `        if (pageSettings || performanceSettings) {
            if (pageSettings) {
                addStepperRow('左右页边距', 'mg', 2, 4, 32, false);
                addStepperRow('上下页边距', 'vmg', 2, 2, 24, false);
                addToggleRow('去除划线', 'clean', true, false, false);
            }
            var toggles = WR_CUSTOM_TOGGLES.filter(function (option) {
                return (option.section === 'performance') === performanceSettings;
            });
            for (var i = 0; i < toggles.length; i++) {
                var option = toggles[i];
                addToggleRow(option.label, option.key, true, false, pageSettings && i === toggles.length - 1, option.onChange);
            }
            if (performanceSettings) {
                var releaseRow = doc.createElement('div');
                releaseRow.className = 'lg_p_row lg_p_row_last';
                var release = doc.createElement('button');
                release.type = 'button';
                release.className = 'lg_p_font_btn lg_p_lbl';
                release.textContent = '释放内存';
                release.onclick = function () {
                    closePanel(doc);
                    releaseReadingMemory(win);
                };
                releaseRow.appendChild(release);
                panel.appendChild(releaseRow);
            }
        } else {`);
    source = replaceOnce(source, "                    // Ignore taps inside our own menu / panel / WeRead catalog\n                    if (isInsideId(tgt, WR_TOP_ID) || isInsideId(tgt, WR_BOT_ID) || isInsideId(tgt, WR_PANEL_ID) || isInsideId(tgt, 'readerCatalog')) {",
        "                    // Ignore taps inside our own menu / panel / footer / WeRead catalog\n                    if (isInsideId(tgt, WR_TOP_ID) || isInsideId(tgt, WR_BOT_ID) || isInsideId(tgt, WR_PANEL_ID) ||\n                        isInsideId(tgt, WR_PROGRESS_ID) || isInsideId(tgt, 'readerCatalog')) {");
    source = replaceOnce(source, "        var layer = doc.createElement('div');\n        layer.id = 'wr_refresh_layer';",
        "        if (currentView && currentView.doc === doc && currentView.chromeMode === 2 && queueNativeRefresh(win)) return;\n        pagesSinceRefresh = 0;\n        var layer = doc.createElement('div');\n        layer.id = 'wr_refresh_layer';");
    source = replaceOnce(source, "        // 2. Bottom floating bar: [‹ 上一页   本章   下一页 ›] + [≡ 目录 | A 排版 | ↻ 全刷]\n",
        "");
    source = replaceOnce(source, "        var nav = doc.createElement('div');\n        nav.className = 'lg_b_nav';\n\n        var prevBtn = doc.createElement('span');\n        prevBtn.className = 'lg_b_prev';\n        prevBtn.innerHTML = '&#8249; 上一页';\n        prevBtn.setAttribute('data-ignore-page-click', '1');\n        prevBtn.onclick = function (e) {\n            if (e && e.stopPropagation) e.stopPropagation();\n            closeMenu(doc);\n            triggerElClick(win, doc, 'readerToolBar_prevPage');\n        };\n\n        var nextBtn = doc.createElement('span');\n        nextBtn.className = 'lg_b_next';\n        nextBtn.innerHTML = '下一页 &#8250;';\n        nextBtn.setAttribute('data-ignore-page-click', '1');\n        nextBtn.onclick = function (e) {\n            if (e && e.stopPropagation) e.stopPropagation();\n            closeMenu(doc);\n            triggerElClick(win, doc, 'readerToolBar_nextPage');\n        };\n\n        var mid = doc.createElement('div');\n        mid.className = 'lg_b_mid';\n        mid.innerHTML = '点击正文收起';\n\n        nav.appendChild(prevBtn);\n        nav.appendChild(nextBtn);\n        nav.appendChild(mid);\n        bot.appendChild(nav);\n\n",
        "");
    source = replaceOnce(source, "            '#' + WR_BOT_ID + ' .lg_b_nav{height:18pt;line-height:18pt;border-bottom:1px solid #e6e6e6;padding:0 14pt;overflow:hidden;font-size:8.5pt;color:#333;}' +\n            '#' + WR_BOT_ID + ' .lg_b_prev{float:left;padding:0 6pt;cursor:pointer;}' +\n            '#' + WR_BOT_ID + ' .lg_b_next{float:right;padding:0 6pt;cursor:pointer;}' +\n            '#' + WR_BOT_ID + ' .lg_b_mid{text-align:center;color:#777;font-size:8pt;}' +\n",
        "");
    source = replaceOnce(source, "            '#' + WR_BOT_ID + '{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #ccc;z-index:99990;color:#000;box-sizing:border-box;' + uiFont + '}' +",
        "            '#' + WR_BOT_ID + '{position:fixed;left:4%;right:4%;bottom:5pt;background:#f2f2f2;border:1px solid #aaa;border-radius:9pt;overflow:hidden;z-index:99990;color:#000;box-sizing:border-box;' + uiFont + '}' +");
    source = replaceOnce(source, "            '#' + WR_BOT_ID + ' .lg_b_tab{text-align:center;padding:3pt 0 4pt 0;cursor:pointer;vertical-align:middle;color:#111;}' +",
        "            '#' + WR_BOT_ID + ' .lg_b_tab{text-align:center;padding:5pt 0 6pt 0;cursor:pointer;vertical-align:middle;color:#111;}' +");
    source = replaceOnce(source, "    function openMenu(win, section) {\n        var doc = win.document;\n        if (finishRefresh) finishRefresh();\n        closePanel(doc);\n        closeMenu(doc);\n\n        if (section === 'top') {",
        "    function openMenu(win, section) {\n        var doc = win.document;\n        if (finishRefresh) finishRefresh();\n        closePanel(doc);\n        closeMenu(doc);\n\n        if (section !== 'bottom') {");
    source = replaceOnce(source, "            doc.body.appendChild(top);\n            return;\n        }",
        "            doc.body.appendChild(top);\n            if (section === 'top') return;\n        }");
    source = replaceOnce(source, "        tr.appendChild(mkTab('&#8801;', '目录', function () {\n            closeMenu(doc);\n            destroyPreNext();\n            triggerElClick(win, doc, 'readerToolBar_catalog');\n        }));\n        tr.appendChild(mkTab('A', '排版', function () {\n            openPanel(win, loadCfg(win), false);\n        }));\n        tr.appendChild(mkTab('&#8635;', '全刷', function () {\n            closeMenu(doc);\n            refreshReader(win);\n        }));\n\n",
        "        tr.appendChild(mkTab('&#8801;', '目录', function () {\n            closeMenu(doc);\n            destroyPreNext();\n            triggerElClick(win, doc, 'readerToolBar_catalog');\n        }));\n        tr.appendChild(mkTab('A', '排版', function () {\n            openPanel(win, loadCfg(win), false);\n        }));\n        tr.appendChild(mkTab('<span class=\"wr_menu_icon wr_gear\" aria-hidden=\"true\"></span>', '设备', function () {\n            openReaderSettings(win);\n        }));\n");
    source = replaceOnce(source, "        cfg.autoRefreshPages = normalizeAutoRefresh(parsed && parsed.autoRefreshPages);",
        "        cfg.topMargin = clamp(parsed && parsed.topMargin, 2, 24, cfg.vmg);\n        cfg.bottomMargin = clamp(parsed && parsed.bottomMargin, 2, 24, cfg.vmg);\n        cfg.autoRefreshPages = normalizeAutoRefresh(parsed && parsed.autoRefreshPages);");
    source = replaceOnce(source, "        cfg.bold = cfg.bold ? 1 : 0;",
        "        cfg.bold = clamp(cfg.bold, 0, 5, 0);");
    source = replaceOnce(source, "var wRule = cfg.bold ? 'font-weight:bold!important;' : 'font-weight:normal!important;';",
        "var wRule = cfg.bold ? 'font-weight:bold!important;' : 'font-weight:normal!important;';\n        if (cfg.bold > 1) wRule += '-webkit-text-stroke-width:' + ((cfg.bold - 1) * 0.1).toFixed(1) + 'px;';");
    source = replaceOnce(source, "Math.ceil(cfg.vmg * 4 / 3) + glyphClearance",
        "Math.ceil(Math.max(cfg.vmg, cfg.topMargin + cfg.bottomMargin - cfg.vmg) * 4 / 3) + glyphClearance");
    source = replaceOnce(source, " #readerContent{top:' + cfg.vmg + 'pt!important;}",
        " #readerContent{top:' + cfg.topMargin + 'pt!important;}");
    source = replaceOnce(source, "cfg.mg, cfg.vmg, cfg.clean].join",
        "cfg.mg, cfg.vmg, cfg.topMargin, cfg.bottomMargin, cfg.clean].join");
    source = replaceOnce(source, "        panel.id = WR_PANEL_ID;\n        var viewportHeight = Math.floor(readerViewportHeight(win) / readerZoom(doc));\n        if (viewportHeight) {\n            var panelHeight = Math.min(viewportHeight, Math.max(280, Math.round(viewportHeight * 0.68)));\n            panel.style.top = (viewportHeight - panelHeight) + 'px';\n            panel.style.height = panelHeight + 'px';\n            panel.style.bottom = 'auto';\n        }\n",
        "        panel.id = WR_PANEL_ID;\n        if (!section) panel.className = 'wr_type_settings';\n        var viewportHeight = Math.floor(readerViewportHeight(win) / readerZoom(doc));\n        if (!panel.className && viewportHeight) {\n            var panelHeight = Math.min(viewportHeight, Math.max(280, Math.round(viewportHeight * 0.68)));\n            panel.style.top = (viewportHeight - panelHeight) + 'px';\n            panel.style.height = panelHeight + 'px';\n            panel.style.bottom = 'auto';\n        }\n");
    source = replaceOnce(source, "more.innerHTML = '边距与显示 &#8250;';",
        "more.innerHTML = '显示设置 &#8250;';");
    source = replaceOnce(source, "                addStepperRow('左右页边距', 'mg', 2, 4, 32, false);\n                addStepperRow('上下页边距', 'vmg', 2, 2, 24, false);\n",
        "");
    source = replaceOnce(source, "        function addStepperRow(label, key, step, min, max, isLast, onChange) {\n            var row = doc.createElement('div');\n            row.className = 'lg_p_row' + (isLast ? ' lg_p_row_last' : '');\n            var lb = doc.createElement('span');\n            lb.className = 'lg_p_lbl';\n            lb.innerHTML = label;\n\n            var ctrl = doc.createElement('div');\n            ctrl.className = 'lg_p_ctrl lg_p_stepper';\n\n            var box = doc.createElement('div');\n            box.className = 'lg_step';\n\n            function adjust(delta) {\n                var nv = Math.min(max, Math.max(min, cfg[key] + delta));\n                if (nv === cfg[key]) return;\n                cfg[key] = nv;\n                saveCfg(win, cfg);\n                if (onChange) {\n                    onChange(nv);\n                    val.innerHTML = String(nv);\n                    return;\n                }\n                applyDynamicCss(win, cfg);\n                openPanel(win, cfg, true, section);\n            }\n\n            var minus = doc.createElement('span');\n            minus.className = 'lg_step_btn';\n            minus.innerHTML = '&#8722;';\n            minus.setAttribute('data-ignore-page-click', '1');\n            minus.onclick = function (e) {\n                if (e && e.stopPropagation) e.stopPropagation();\n                adjust(-step);\n            };\n\n            var val = doc.createElement('span');\n            val.className = 'lg_step_val';\n            val.innerHTML = String(cfg[key]);\n\n            var plus = doc.createElement('span');\n            plus.className = 'lg_step_btn';\n            plus.innerHTML = '+';\n            plus.setAttribute('data-ignore-page-click', '1');\n            plus.onclick = function (e) {\n                if (e && e.stopPropagation) e.stopPropagation();\n                adjust(step);\n            };\n\n            box.appendChild(minus);\n            box.appendChild(val);\n            box.appendChild(plus);\n            ctrl.appendChild(box);\n            row.appendChild(lb);\n            row.appendChild(ctrl);\n            panel.appendChild(row);\n        }\n\n",
        "        function addLayoutControl(label, key, min, max) {\n            appendReaderStepper(doc, panel, label, cfg[key], min, max, 1, '', true, function (value) {\n                cfg[key] = value;\n                saveCfg(win, cfg);\n                needReload = true;\n                back.innerHTML = '&#8249; 完成重排';\n                applyDynamicCss(win, cfg);\n            });\n        }\n\n");
    source = replaceOnce(source, "            addStepperRow('正文字号', 'fs', 1, 8, 28, false);\n            addToggleRow('加粗', 'bold', true, false, false);\n            addStepperRow('行间距', 'lh', 1, 11, 24, false);\n            addStepperRow('段间距', 'ps', 1, 0, 15, false);\n            addToggleRow('首行缩进', 'indent', false, true, false);\n            addToggleRow('去除空行', 'noBlank', false, true, true);",
        "            addLayoutControl('正文字号', 'fs', 8, 28);\n            addLayoutControl('加粗程度', 'bold', 0, 5);\n            addLayoutControl('行间距', 'lh', 11, 24);\n            addLayoutControl('段间距', 'ps', 0, 15);\n            addLayoutControl('左右页边距', 'mg', 4, 32);\n            addLayoutControl('上页边距', 'topMargin', 2, 24);\n            addLayoutControl('下页边距', 'bottomMargin', 2, 24);\n            var togglesRow = doc.createElement('div');\n            togglesRow.className = 'wr_type_toggles';\n            addToggleRow('首行缩进', 'indent', false, true, false);\n            togglesRow.appendChild(panel.lastChild);\n            addToggleRow('去除空行', 'noBlank', false, true, true);\n            togglesRow.appendChild(panel.lastChild);\n            panel.appendChild(togglesRow);");
    source = replaceOnce(source, "left:4%;right:4%;bottom:5pt;background:#f2f2f2;border:1px solid #aaa;border-radius:9pt;",
        "left:0;right:0;bottom:0;background:#f2f2f2;border-top:1px solid #aaa;");
    source = replaceOnce(source, "        var key = getFitCacheKey(doc, content, state, runs, clip, width);",
        "        var page = doc.getElementById('readerPage');\n        var footer = doc.getElementById(WR_PROGRESS_ID);\n        var bottom = footer ? footer.getBoundingClientRect().top :\n            readerViewportHeight(win) - (PROGRESS_HEIGHT + PROGRESS_BOTTOM_GAP) * readerZoom(doc);\n        if (page) bottom = Math.min(bottom, page.getBoundingClientRect().bottom);\n        if (clip.bottom > clip.top) bottom = Math.min(bottom, clip.bottom);\n        var key = getFitCacheKey(doc, content, state, runs, clip, width);\n        if (key) key += '|' + bottom;");
    source = replaceOnce(source, "        var textLeft = Infinity, textRight = -Infinity;",
        "        var textLeft = Infinity, textRight = -Infinity, textBottom = -Infinity;");
    source = replaceOnce(source, "            textRight = Math.max(textRight, rect.right);",
        "            textRight = Math.max(textRight, rect.right);\n            if (rect.top < bottom) textBottom = Math.max(textBottom, rect.bottom);");
    source = replaceOnce(source, "            setPageFit(doc, content, style, transform);\n        }\n        if (cache)",
        "        }\n        // Keep a partially clipped line on this page. The next page already\n        // starts after it, so hiding the line would lose readable text.\n        if (textBottom > bottom - 2) {\n            var origin = content.getBoundingClientRect().top;\n            var span = textBottom - origin;\n            var room = bottom - origin - 3;\n            if (room > 0 && span > room) {\n                transform += (transform ? ' ' : '') + 'scaleY(' + (room / span) + ')';\n                if (!doc._wrBottomFitLogged) {\n                    doc._wrBottomFitLogged = true;\n                    log('reader bottom fit overflow=' + Math.round(textBottom - bottom));\n                }\n            }\n        }\n        if (transform) setPageFit(doc, content, style, transform);\n        if (cache)");
    source = replaceOnce(source, "        if (page) bottom = Math.min(bottom, page.getBoundingClientRect().bottom);",
        "        var top = Math.max(0, clip.top);\n        if (page) {\n            var pageRect = page.getBoundingClientRect();\n            top = Math.max(top, pageRect.top);\n            bottom = Math.min(bottom, pageRect.bottom);\n        }");
    source = replaceOnce(source, "        if (key) key += '|' + bottom;",
        "        if (key) key += '|' + top + '|' + bottom;");
    source = replaceOnce(source, "textRight = -Infinity, textBottom = -Infinity;",
        "textRight = -Infinity, textTop = Infinity, textBottom = -Infinity;");
    source = replaceOnce(source, "            if (rect.top < bottom) textBottom = Math.max(textBottom, rect.bottom);",
        "            if (rect.top < bottom && rect.bottom > top) {\n                textTop = Math.min(textTop, rect.top);\n                textBottom = Math.max(textBottom, rect.bottom);\n            }");
    source = replaceOnce(source, "        // Keep a partially clipped line on this page. The next page already\n        // starts after it, so hiding the line would lose readable text.\n        if (textBottom > bottom - 2) {\n            var origin = content.getBoundingClientRect().top;\n            var span = textBottom - origin;\n            var room = bottom - origin - 3;\n            if (room > 0 && span > room) {\n                transform += (transform ? ' ' : '') + 'scaleY(' + (room / span) + ')';\n                if (!doc._wrBottomFitLogged) {\n                    doc._wrBottomFitLogged = true;\n                    log('reader bottom fit overflow=' + Math.round(textBottom - bottom));\n                }\n            }\n        }\n",
        "        // Fit any clipped edge using the same origin as the horizontal fit.\n        if (textTop < top + 2 || textBottom > bottom - 2) {\n            var origin = content.getBoundingClientRect().top;\n            var span = textBottom - textTop;\n            var room = bottom - top - 6;\n            if (span > 0 && room > 0) {\n                var verticalScale = Math.min(1, room / span);\n                var projectedTop = origin + (textTop - origin) * verticalScale;\n                var projectedBottom = projectedTop + span * verticalScale;\n                var shift = Math.max(top + 3 - projectedTop,\n                    Math.min(0, bottom - 3 - projectedBottom));\n                transform += (transform ? ' ' : '') +\n                    'translateY(' + (shift / readerZoom(doc)) + 'px) scaleY(' + verticalScale + ')';\n            }\n        }\n");
    new Script(source, { filename: 'cssInjections.js' });
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, source, 'utf8');
    return output;
}

export async function buildLauncher(launcherPath) {
    const [launcher, watcher] = await Promise.all([
        readFile(launcherPath, 'utf8'),
        readFile(join(project, 'src', 'frontlight-watch.sh'), 'utf8')
    ]);
    let source = launcher.replace(/\r\n/g, '\n');
    source = replaceOnce(source, '# Name: 微信读书网页版\n', '# Name: 微信读书网页优化版\n');
    source = replaceOnce(source,
        '        # Portrait-only mode uses hostFrame fullscreen inside Mesquite directly;\n' +
        '        # skip wr-window background daemon to save 2-4MB RAM on 256MB Kindle 7.\n', '');
    const cleanup = 'cleanup_guard() {';
    source = replaceOnce(source, cleanup, watcher + '\n' + cleanup + `
    if [ -n "$frontlight_pid" ]; then
        kill "$frontlight_pid" 2>/dev/null || true
        wait "$frontlight_pid" 2>/dev/null || true
    fi`);
    const init = '    listener=\n    trap cleanup_guard EXIT';
    source = replaceOnce(source, init, '    frontlight_pid=\n' + init);
    const start = '    first=0\n    cycles=0\n    asleep=0\n    echo "Power shortcut listening"';
    source = replaceOnce(source, start, '    frontlight_watch &\n    frontlight_pid=$!\n' + start);
    source = replaceOnce(source, '            if [ "$asleep" = 0 ]; then browser_in_front || break; fi',
        '            if [ "$asleep" = 0 ] && [ ! -f "$guard_dir/recycling" ]; then browser_in_front || break; fi');
    source = replaceOnce(source, '        if [ "$asleep" = 0 ] && [ "$cycles" = 1 ]; then',
        '        if [ "$asleep" = 0 ] && [ "$cycles" = 1 ] && [ ! -f "$guard_dir/recycling" ]; then');
    const diagnosticsStart = source.indexOf('        # Capture only our timing and geometry events');
    const diagnosticsEnd = source.indexOf('    } >>"$LOG" 2>&1', diagnosticsStart);
    if (diagnosticsStart < 0 || diagnosticsEnd < 0) throw new Error('找不到启动诊断区块');
    const diagnostics = source.slice(diagnosticsStart, diagnosticsEnd);
    source = replaceOnce(source, diagnostics,
        '        if [ -f "$WR_DIR/debug-diagnostics" ] || [ -f "$WR_DIR/check-reader-width" ]; then\n' +
        diagnostics.trimEnd().split('\n').map(line => '    ' + line).join('\n') + '\n        fi\n');
    const memoryDump = '    sh /mnt/us/weread-beauty/memdiag.sh "pre-launch" >/dev/null 2>&1 || true\n';
    const preLaunchCapture = '    capture_crash_log "pre-launch"\n';
    const preLaunchDiagnostics = preLaunchCapture + (source.includes(preLaunchCapture + memoryDump) ? memoryDump : '');
    source = replaceOnce(source, preLaunchDiagnostics, '    if [ -f "$WR_DIR/debug-diagnostics" ]; then\n' +
        preLaunchDiagnostics.trimEnd().split('\n').map(line => '    ' + line).join('\n') + '\n    fi\n');
    const guardCapture = '    capture_crash_log "guard-stop"';
    source = replaceOnce(source, guardCapture, '    if [ -f "$WR_DIR/debug-diagnostics" ]; then\n' +
        '    ' + guardCapture + '\n    fi');
    const oldProbeStart = source.indexOf('    if [ ! -f "$ORIG_DIR/mesquite-chrome-strings.txt" ]');
    if (oldProbeStart !== -1) {
        const oldProbeEnd = source.indexOf('\n    fi\n', oldProbeStart);
        if (oldProbeEnd < 0) throw new Error('找不到旧版窗口探测区块结尾');
        source = replaceOnce(source, source.slice(oldProbeStart, oldProbeEnd + '\n    fi\n'.length), '');
    }
    source = replaceOnce(source, "    # 2. Install cssInjections.js (backing up original once)",
        "    # Seed the reader's brightness control with the hardware value at startup.\n    if [ -n \"$work\" ] && grep -Fq '/* WR_START_LIGHT */ null' \"$SRC\"; then\n        light_level=$(lipc-get-prop com.lab126.powerd flIntensity 2>/dev/null) || light_level=\n        case \"$light_level\" in\n            [0-9]|1[0-9]|2[0-4])\n                if sed \"s@/\\\\* WR_START_LIGHT \\\\*/ null@$light_level@\" \"$SRC\" >\"$work/light.js\" &&\n                    [ -s \"$work/light.js\" ]; then\n                    SRC=\"$work/light.js\"\n                fi\n                ;;\n        esac\n    fi\n    # 2. Install cssInjections.js (backing up original once)");
    source = replaceOnce(source, '"$work/browser.js" "$work/families"',
        '"$work/browser.js" "$work/light.js" "$work/families"');
    const target = join(project, 'dist', 'documents', '微信读书网页版.sh');
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, source, 'utf8');
    return target;
}

if (typeof process !== 'undefined' && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const packageRoot = process.argv[2];
    if (!packageRoot) {
        console.error('用法：node build.mjs <原安装包目录>');
        process.exitCode = 1;
    } else {
        try {
            console.log(await build(packageRoot));
            console.log(await buildLauncher(process.argv[3] || resolve(packageRoot, 'documents', '微信读书网页版.sh')));
        } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
}
