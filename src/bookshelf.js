    var WR_RESUME_AFTER_RECYCLE = 'wr_resume_after_recycle';
    var WR_RESUME_READER_PATH = /^\/wrwebsimplenjlogic\/reader\?bc=[a-z0-9_-]{1,512}(?:&sect=\d{1,5})?$/i;

    function savedReaderPath(win) {
        var path = win.location.pathname + win.location.search;
        return WR_RESUME_READER_PATH.test(path) ? path : '';
    }

    function releaseReadingMemory(win) {
        var doc = win.document;
        if (doc.getElementById('wr_manual_recycle') || !logger || typeof logger.info !== 'function') return;
        var now = new Date().getTime();
        var path = savedReaderPath(win);
        try {
            if (path && win.localStorage) {
                win.localStorage.setItem(WR_RESUME_AFTER_RECYCLE, JSON.stringify({path: path, expires: now + 60000}));
            }
        } catch (e) {}
        destroyPreNext();
        var notice = doc.createElement('div');
        notice.id = 'wr_manual_recycle';
        notice.style.cssText = 'position:fixed;left:10%;right:10%;top:44%;text-align:center;' +
            'padding:14px;background:#fff;color:#000;border:1px solid #000;z-index:100000;pointer-events:none;';
        notice.appendChild(doc.createTextNode('正在释放内存…'));
        doc.body.appendChild(notice);
        win.setTimeout(function () {
            if (notice.parentNode) notice.parentNode.removeChild(notice);
        }, 5000);
        try { logger.info('[WRBEAUTY] recycle-reader-now ' + (Math.floor(now / 1000) + 3)); }
        catch (err) { notice.firstChild.nodeValue = '无法请求释放内存'; }
    }

    function prepareReaderViewport(win) {
        var shelfView = currentView;
        if (!shelfView || shelfView.doc !== win.document || shelfView.mode) return;
        // Start hiding native chrome while the reader document is loading.
        // This lets the first collection use the enlarged viewport.
        if (shelfView.chromeMode !== 2) {
            shelfView.chromeMode = 2;
            log('view983 2 ' + shelfView.w + ' ' + shelfView.h);
        }
        window.clearTimeout(shelfView.readerOpenTimer);
        shelfView.readerOpenTimer = window.setTimeout(function () {
            if (currentView !== shelfView || shelfView.chromeMode !== 2) return;
            shelfView.chromeMode = 0;
            log('view983 0 ' + shelfView.w + ' ' + shelfView.h);
        }, 3000);
    }

    function resumeAfterMemoryRelease(win) {
        if (win.location.search !== '?wr_resume=1') return false;
        try {
            var saved = JSON.parse(win.localStorage.getItem(WR_RESUME_AFTER_RECYCLE) || 'null');
            win.localStorage.removeItem(WR_RESUME_AFTER_RECYCLE);
            if (!saved || saved.expires <= new Date().getTime() ||
                !WR_RESUME_READER_PATH.test(saved.path)) return false;
            prepareReaderViewport(win);
            win.location.replace(saved.path);
            return true;
        } catch (e) { return false; }
    }

    function checkShelfAfterBookExit(win, doc) {
        if (!wrShelfRecycleRequested || !doc.body || !/\/shelf\/?$/.test(win.location.pathname)) return;
        var requested = wrShelfRecycleRequested;
        wrShelfRecycleRequested = 0;
        var now = new Date().getTime();
        if (now - requested > 20000 || !logger || typeof logger.info !== 'function') return;
        var expires = Math.floor(now / 1000) + 2;
        try {
            logger.info('[WRBEAUTY] inspect-browser-at-shelf ' + expires);
            // Let the shelf render while the device helper decides whether to recycle.
            doc._wrShelfMemoryUntil = expires * 1000 + 350;
        } catch (e) {}
    }

    function prepareBookshelf(win, doc, toolbar) {
        if (doc._wrCustomShelf) return;
        if (doc._wrMemoryResume || resumeAfterMemoryRelease(win)) {
            doc._wrMemoryResume = true;
            return;
        }
        checkShelfAfterBookExit(win, doc);
        var pending = doc.getElementById('wr_shelf_pending');
        if (!pending && !doc._wrShelfWaited && doc.head && /\/shelf\/?$/.test(win.location.pathname)) {
            doc._wrShelfWaited = true;
            pending = doc.createElement('style');
            pending.id = 'wr_shelf_pending';
            pending.type = 'text/css';
            pending.appendChild(doc.createTextNode(
                '#shelfTable,#shelfToolBar,#shelfHeader_buyReader{visibility:hidden!important;}'
            ));
            doc.head.appendChild(pending);
            win.setTimeout(function () {
                if (pending.parentNode) pending.parentNode.removeChild(pending);
            }, 1800);
        }
        if (!toolbar || !doc.body) return;
        installCustomShelf(win, doc, toolbar);
        if (doc._wrCustomShelf && pending && pending.parentNode) pending.parentNode.removeChild(pending);
    }

    function parseCatalogBooks(json) {
        var data = JSON.parse(json);
        if (!data || !Array.isArray(data.books)) throw new Error('Missing search results');
        var results = [];
        for (var i = 0; i < data.books.length && results.length < 40; i++) {
            var book = data.books[i] && data.books[i].bookInfo;
            if (!book || !book.bookId || typeof book.title !== 'string') continue;
            results.push({
                bookId: String(book.bookId),
                title: book.title,
                author: typeof book.author === 'string' ? book.author : '',
                cover: typeof book.cover === 'string' ? book.cover : ''
            });
        }
        return results;
    }

    function installCustomShelf(win, doc, toolbar) {
        if (doc._wrCustomShelf) return;
        var page = doc.getElementById('shelfPage');
        var header = doc.getElementById('shelfHeader');
        var original = doc.getElementById('shelfTable');
        var buy = doc.getElementById('shelfHeader_buyReader');
        var app = win.__NUXT__ && win.__NUXT__.state;
        var shelf = app && app.shelf;
        var api = win.k_common;
        if (!page || !header || !original || !toolbar || !shelf || shelf.errorInfo ||
            !app.basePath || !api || typeof api.request !== 'function') return;

        var pageSize = 8;
        var footerHeight = 58;
        var books = (shelf.books || []).slice();
        var total = Math.max(Number(shelf.totalCount) || 0, books.length);
        var urls = {};
        var visibleOffset = 0;
        var requestedOffset = 0;
        var renderedKey = '';
        var query = '';
        var loading = false;
        var notice = '';
        var searchOpen = false;
        var searchScope = 'shelf';
        var catalog = { active: false, pending: false, serial: 0, books: [], message: '' };

        function addUrls(items) {
            for (var i = 0; i < items.length; i++) {
                if (items[i] && items[i].bId != null && items[i].param) {
                    urls['book:' + items[i].bId] = items[i].param;
                }
            }
        }
        addUrls(shelf.bookReaderUrls || []);

        function element(tag, className, text) {
            var node = doc.createElement(tag);
            if (className) node.className = className;
            if (text) node.appendChild(doc.createTextNode(text));
            return node;
        }

        var style = element('style');
        style.type = 'text/css';
        style.innerText =
            '#shelfHeader_buyReader,.shelfHeader_buyLink{display:none!important;}' +
            '#wr_shelf_find{position:fixed;z-index:10201;right:5%;}' +
            '#wr_shelf_find,#wr_shelf_grid button,#wr_shelf_footer button' +
            '{-webkit-appearance:none;-webkit-border-radius:22px;border-radius:22px;border:1px solid #000;' +
            'background:#fff;color:#000;font-size:18px;line-height:40px;padding:0 15px;height:42px;text-align:center;' +
            '-webkit-box-sizing:border-box;box-sizing:border-box;}' +
            '#wr_shelf_footer{position:fixed;left:0;right:0;bottom:0;z-index:10201;background:#fff;border-top:1px solid #999;' +
            '-webkit-box-sizing:border-box;box-sizing:border-box;padding:7px 4%;white-space:nowrap;}' +
            '#wr_shelf_footer button{vertical-align:top;min-width:82px;}' +
            '#wr_shelf_footer .wr_shelf_paging{float:right;}' +
            '#wr_shelf_footer .wr_shelf_status{position:absolute;left:25%;right:34%;text-align:center;line-height:42px;font-size:13px;overflow:hidden;text-overflow:ellipsis;pointer-events:none;}' +
            '#wr_shelf_footer .wr_shelf_paging button{margin-left:9px;}' +
            '#wr_shelf_grid{position:fixed;z-index:10200;left:0;right:0;background:#fff;color:#000;overflow:hidden;}' +
            '#wr_shelf_grid .wr_shelf_search{padding:4px 3% 8px;text-align:center;}' +
            '#wr_shelf_grid .wr_shelf_search form{margin:7px 0 0;white-space:nowrap;}' +
            '#wr_shelf_grid input{width:58%;height:42px;margin:0 3px 0 0;padding:0 12px;font-size:19px;color:#000;' +
            'background:#fff;border:1px solid #000;-webkit-border-radius:22px;border-radius:22px;' +
            '-webkit-box-sizing:border-box;box-sizing:border-box;vertical-align:middle;}' +
            '#wr_shelf_grid button{display:inline-block;margin:0 3px;vertical-align:middle;}' +
            '#wr_shelf_grid .wr_shelf_selected{background:#000;color:#fff;}' +
            '#wr_shelf_grid table{width:100%;border-collapse:collapse;table-layout:fixed;}' +
            '#wr_shelf_grid td{width:25%;vertical-align:top;text-align:center;padding:0;}' +
            '#wr_shelf_grid .wr_shelf_card{display:block;width:91%;margin:0 auto;text-decoration:none;color:#000;}' +
            '#wr_shelf_grid .wr_shelf_cover{display:block;margin:0 auto;border:1px solid #666;position:relative;overflow:hidden;}' +
            '#wr_shelf_grid .wr_shelf_cover img{display:block;width:100%;height:100%;}' +
            '#wr_shelf_grid .wr_shelf_title{display:block;margin:5px auto 0;font-size:17px;line-height:21px;height:42px;overflow:hidden;}' +
            '#wr_shelf_grid .wr_shelf_author{display:block;margin:0 auto;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
            '#wr_shelf_grid .wr_shelf_private{position:absolute;right:0;top:0;padding:1px 3px;background:#fff;color:#000;font-size:11px;}' +
            '#wr_shelf_grid .wr_shelf_notice{text-align:center;font-size:17px;padding-top:10px;}' +
            '#wr_shelf_confirm{position:fixed;z-index:10202;top:0;right:0;bottom:0;left:0;text-align:center;background:rgba(0,0,0,0.18);}' +
            '#wr_shelf_confirm .wr_shelf_confirm_panel{margin:32% auto 0;width:72%;max-width:420px;background:#fff;color:#000;' +
            'border:2px solid #000;-webkit-border-radius:16px;border-radius:16px;padding:18px;font-size:21px;}' +
            '#wr_shelf_confirm .wr_shelf_confirm_status{font-size:17px;margin:12px 0;}' +
            '#wr_shelf_confirm button{min-height:42px;line-height:24px;padding:7px 16px;margin:0 5px;font-size:19px;' +
            'border:1px solid #000;-webkit-border-radius:22px;border-radius:22px;background:#fff;color:#000;}' +
            '#wr_shelf_confirm button:first-of-type{background:#000;color:#fff;}';
        (doc.head || doc.getElementsByTagName('head')[0]).appendChild(style);

        var find = element('button', '', '搜书');
        find.id = 'wr_shelf_find';
        find.type = 'button';
        var footer = element('div');
        footer.id = 'wr_shelf_footer';
        footer.style.height = footerHeight + 'px';
        var paging = element('span', 'wr_shelf_paging');
        var home = element('button', '', '主页');
        var prev = element('button', '', '上一页');
        var next = element('button', '', '下一页');
        home.type = prev.type = next.type = 'button';
        home.onclick = function () { goKindleHome(); };
        paging.appendChild(prev);
        paging.appendChild(next);
        var shelfStatus = element('span', 'wr_shelf_status');
        shelfStatus.setAttribute('role', 'status');
        footer.appendChild(home);
        footer.appendChild(shelfStatus);
        footer.appendChild(paging);
        var grid = element('div');
        grid.id = 'wr_shelf_grid';
        var searchPanel = element('div', 'wr_shelf_search');
        searchPanel.style.display = 'none';
        var scopeBar = element('div');
        var form = element('form');
        var input = element('input');
        input.type = 'text';
        input.setAttribute('placeholder', '书名或作者');
        input.setAttribute('aria-label', '书名或作者');
        var shelfButton = element('button', 'wr_shelf_selected', '搜书架');
        shelfButton.type = 'button';
        shelfButton.setAttribute('aria-pressed', 'true');
        var catalogButton = element('button', '', '搜书城');
        catalogButton.type = 'button';
        catalogButton.setAttribute('aria-pressed', 'false');
        var submit = element('button', '', '搜索');
        submit.type = 'submit';
        var clear = element('button', '', '返回');
        clear.type = 'button';
        scopeBar.appendChild(shelfButton);
        scopeBar.appendChild(catalogButton);
        scopeBar.appendChild(clear);
        form.appendChild(input);
        form.appendChild(submit);
        searchPanel.appendChild(scopeBar);
        searchPanel.appendChild(form);
        var results = element('div');
        grid.appendChild(searchPanel);
        grid.appendChild(results);

        function reposition() {
            var scale = readerZoom(doc);
            var height = readerViewportHeight(win) / scale;
            var top = Math.max(0, header.getBoundingClientRect().bottom / scale);
            var bottom = height - footerHeight;
            grid.style.top = Math.round(top) + 'px';
            grid.style.height = Math.max(0, Math.round(bottom - top)) + 'px';
            var headerTop = Math.max(0, header.getBoundingClientRect().top / scale);
            find.style.top = Math.round(headerTop + Math.max(0, (top - headerTop - find.offsetHeight) / 2)) + 'px';
        }

        function matchBooks() {
            if (!query) return books;
            var terms = query.toLowerCase().split(/\s+/);
            var filtered = [];
            for (var i = 0; i < books.length; i++) {
                var book = books[i];
                if (!book) continue;
                var text = String(book.title || '') + ' ' + String(book.author || book.authorName || '');
                text = text.toLowerCase();
                var matches = true;
                for (var j = 0; j < terms.length; j++) {
                    if (text.indexOf(terms[j]) === -1) { matches = false; break; }
                }
                if (matches) filtered.push(book);
            }
            return filtered;
        }

        function confirmCatalogBook(book) {
            var previous = doc.getElementById('wr_shelf_confirm');
            if (previous && previous.parentNode) previous.parentNode.removeChild(previous);

            var dialog = element('div');
            dialog.id = 'wr_shelf_confirm';
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-label', '加入书架');
            var panel = element('div', 'wr_shelf_confirm_panel');
            var title = element('div', '', String(book.title || '加入书架'));
            var status = element('div', 'wr_shelf_confirm_status', '加入书架后可在 Kindle 上阅读。');
            status.setAttribute('role', 'status');
            var add = element('button', '', '加入书架');
            var close = element('button', '', '取消');
            add.type = close.type = 'button';
            panel.appendChild(title);
            panel.appendChild(status);
            panel.appendChild(add);
            panel.appendChild(close);
            dialog.appendChild(panel);
            doc.body.appendChild(dialog);

            var saving = false;
            var saved = false;
            close.onclick = function () {
                if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
            };

            add.onclick = function () {
                if (saved) {
                    win.location.href = WR_SHELF_URL;
                    return;
                }
                if (saving) return;
                if (!/^\d+$/.test(String(book.bookId))) {
                    status.textContent = '请在手机微信读书里加入书架。';
                    return;
                }
                saving = true;
                add.disabled = true;
                status.textContent = '正在加入书架…';

                function complete(success, message) {
                    saving = false;
                    if (win.document !== doc || !dialog.parentNode) return;
                    saved = success;
                    status.textContent = message;
                    add.disabled = false;
                    if (saved) {
                        add.textContent = '刷新书架';
                        close.textContent = '关闭';
                    }
                }

                try {
                    var request = new win.XMLHttpRequest();
                    request.open('POST', '/web/shelf/add', true);
                    request.setRequestHeader('Content-Type', 'application/json');
                    request.setRequestHeader('Accept', 'application/json');
                    request.onreadystatechange = function () {
                        if (request.readyState !== 4) return;
                        var reply = null;
                        try { reply = JSON.parse(request.responseText); } catch (e) {}
                        if (request.status === 200 && reply && reply.succ === 1) {
                            complete(true, '已加入。刷新书架后即可查找。');
                        } else if (reply && (reply.errCode === -2010 || reply.errCode === -2012)) {
                            complete(false, '当前 Kindle 会话无法加入，请在手机微信读书操作。');
                        } else {
                            complete(false, '微信读书未确认加入成功，请重试或用手机加入。');
                        }
                    };
                    request.send(JSON.stringify({ bookIds: [String(book.bookId)] }));
                } catch (e) {
                    complete(false, '暂时无法加入，请重试。');
                }
            };
        }

        function openShelfBook(book) {
            var wait = (doc._wrShelfMemoryUntil || 0) - new Date().getTime();
            if (wait > 0) {
                if (doc._wrShelfOpenTimer) win.clearTimeout(doc._wrShelfOpenTimer);
                doc._wrShelfOpenTimer = win.setTimeout(function () {
                    doc._wrShelfOpenTimer = null;
                    if (win.document === doc) openShelfBook(book);
                }, wait + 30);
                return;
            }
            var id = String(book.bookId || '');
            var param = urls['book:' + id];
            if (catalog.active && !param) {
                confirmCatalogBook(book);
                return;
            }
            if (id.indexOf('MP') === 0) {
                api.request('GET', app.basePath + '/api/reviewId', { data: { bookId: id } }, function (review) {
                    if (typeof review === 'string' && review.indexOf('MP') === 0) {
                        win.location.href = app.basePath + '/mpdetail?reviewId=' + encodeURIComponent(review) + '&fs=2';
                    } else if (review && (review.errCode === -2010 || review.errCode === -2012)) {
                        win.location.reload();
                    } else {
                        win.alert('暂时无法打开这篇文章');
                    }
                }, function () { win.alert('暂时无法打开这篇文章'); });
            } else if (param) {
                prepareReaderViewport(win);
                win.location.href = app.basePath + '/reader?bc=' + encodeURIComponent(param);
            } else {
                win.alert('暂时无法打开这本书，请刷新书架后重试');
            }
        }

        function card(book, width, height) {
            var link = element('a', 'wr_shelf_card');
            link.href = '#';
            var cover = element('span', 'wr_shelf_cover');
            cover.style.width = width + 'px';
            cover.style.height = height + 'px';
            if (typeof book.cover === 'string' && /^(https?:)?\/\//i.test(book.cover)) {
                var image = element('img');
                image.alt = '';
                image.src = book.cover.replace(/^http:/i, 'https:').replace('wfqqreader.3g.qq.com', 'static.reader.qq.com')
                    .replace(/(\/)([a-z][0-9]{0,2})_(\d+\.\w+)(?=[?#]|$)/i, function (match, slash, size, file) {
                        return /^(s|t[1-3])$/i.test(size) ? match : slash + 't3_' + file;
                    });
                cover.appendChild(image);
            }
            if (book.secret === 1) cover.appendChild(element('span', 'wr_shelf_private', '私密'));
            link.appendChild(cover);
            link.appendChild(element('span', 'wr_shelf_title', String(book.title || '未命名')));
            if (catalog.active && book.author) link.appendChild(element('span', 'wr_shelf_author', book.author));
            link.onclick = function (event) {
                if (event && event.preventDefault) event.preventDefault();
                if (event && event.stopPropagation) event.stopPropagation();
                openShelfBook(book);
                return false;
            };
            return link;
        }

        function render() {
            var matches = catalog.active ? catalog.books : matchBooks();
            var message = catalog.active ? catalog.message : notice;
            prev.disabled = visibleOffset === 0;
            next.disabled = visibleOffset + pageSize >= matches.length && (catalog.active || books.length >= total);
            prev.style.opacity = prev.disabled ? '0.45' : '1';
            next.style.opacity = next.disabled ? '0.45' : '1';
            shelfStatus.textContent = message;
            var keys = [catalog.active, query, visibleOffset, grid.clientWidth, grid.clientHeight, searchPanel.offsetHeight];
            for (var k = visibleOffset; k < visibleOffset + pageSize && k < matches.length; k++) {
                keys.push(matches[k] && matches[k].bookId);
            }
            if (visibleOffset >= matches.length) keys.push(message ? 'status' : 'empty');
            var key = keys.join('|');
            if (key === renderedKey) return;
            renderedKey = key;
            results.innerHTML = '';
            if (matches.length <= visibleOffset) {
                if (!message) results.appendChild(element('div', 'wr_shelf_notice', query ? '未找到相关书籍' : '书架暂无书籍'));
                return;
            }
            var height = Math.max(100, grid.clientHeight - searchPanel.offsetHeight);
            var edge = Math.max(12, Math.round(grid.clientWidth * 0.035));
            var innerWidth = grid.clientWidth - 2 * edge;
            var labelHeight = catalog.active ? 63 : 47;
            var width = Math.max(16, Math.floor(Math.min(innerWidth * 0.232, (height / 2 - labelHeight - 12) * 0.7)));
            var coverHeight = Math.round(width / 0.7);
            var spare = Math.max(0, height - 2 * (coverHeight + labelHeight));
            var gap = Math.max(8, Math.round(spare / 3));
            var table = element('table');
            table.style.width = innerWidth + 'px';
            table.style.margin = gap + 'px auto 0';
            var body = element('tbody');
            table.appendChild(body);
            for (var row = 0; row < 2; row++) {
                var tr = element('tr');
                for (var col = 0; col < 4; col++) {
                    var td = element('td');
                    var book = matches[visibleOffset + row * 4 + col];
                    if (row === 0) td.style.paddingBottom = gap + 'px';
                    if (book) td.appendChild(card(book, width, coverHeight));
                    tr.appendChild(td);
                }
                body.appendChild(tr);
            }
            results.appendChild(table);
        }

        function requestShelfBatch(index, success, failure) {
            var request;
            var timer = null;
            var finished = false;
            function finish(result) {
                if (finished) return;
                finished = true;
                if (timer !== null) win.clearTimeout(timer);
                if (result) success(result);
                else failure();
            }

            try {
                request = new win.XMLHttpRequest();
                var url = app.basePath + '/api/shelfloadmore?idx=' + encodeURIComponent(index) +
                    '&kkIdx=' + encodeURIComponent(shelf.kkIdx == null ? '' : shelf.kkIdx) + '&platform=desktop';
                request.open('GET', url, true);
                request.onreadystatechange = function () {
                    if (request.readyState !== 4 || finished) return;
                    var result = null;
                    if (request.status >= 200 && request.status < 300) {
                        try { result = JSON.parse(request.responseText); } catch (e) {}
                    }
                    finish(result);
                };
                timer = win.setTimeout(function () {
                    finish(null);
                    try { request.abort(); } catch (e) {}
                }, 12000);
                request.send(null);
            } catch (e) { finish(null); }
        }

        function loadPage() {
            if (loading || catalog.active) return;
            var matches = matchBooks();
            if (matches.length >= requestedOffset + pageSize || books.length >= total) {
                visibleOffset = requestedOffset < matches.length ? requestedOffset :
                    Math.max(0, Math.floor((matches.length - 1) / pageSize) * pageSize);
                notice = '';
                render();
                return;
            }
            loading = true;
            var busyMessage = query ? '正在搜索书架…' : '正在加载书籍…';
            if (notice !== busyMessage) {
                notice = busyMessage;
                render();
            }
            var index = books.length;
            function failed() {
                if (win.document !== doc) return;
                loading = false;
                notice = '加载失败，请点下一页重试';
                render();
            }
            requestShelfBatch(index, function (response) {
                if (win.document !== doc) return;
                    if (!response || !response.books || !response.bookReaderUrls) { failed(); return; }
                loading = false;
                books = books.concat(response.books);
                addUrls(response.bookReaderUrls);
                total = Math.max(Number(response.totalCount) || total, books.length);
                if (books.length === index) total = index;
                loadPage();
            }, failed);
        }

        function runCatalogSearch() {
            var serial = ++catalog.serial;
            catalog.pending = true;
            catalog.message = '正在搜索书城…';
            log('shelf catalog search requested');
            catalog.books = [];
            visibleOffset = 0;
            render();

            function done(items, message) {
                if (!catalog.active || serial !== catalog.serial || win.document !== doc) return;
                catalog.pending = false;
                catalog.books = items;
                catalog.message = message;
                render();
            }

            try {
                var request = new win.XMLHttpRequest();
                request.open('GET', '/web/search/global?keyword=' + encodeURIComponent(query), true);
                request.setRequestHeader('Accept', 'application/json');
                request.onreadystatechange = function () {
                    if (request.readyState !== 4 || serial !== catalog.serial) return;
                    if (request.status < 200 || request.status >= 300 || !request.responseText ||
                        request.responseText.length > 1500000) {
                        done([], '书城搜索失败，请重试');
                        return;
                    }
                    try {
                        var items = parseCatalogBooks(request.responseText);
                        done(items, items.length ? '' : '书城没有找到相关书籍');
                    } catch (e) {
                        done([], '暂时无法读取书城结果');
                    }
                };
                request.send(null);
            } catch (e) {
                done([], '书城搜索失败，请重试');
            }
        }

        function navigate(delta, event) {
            if (event && event.preventDefault) event.preventDefault();
            if (event && event.stopImmediatePropagation) event.stopImmediatePropagation();
            else if (event && event.stopPropagation) event.stopPropagation();
            if (catalog.active) {
                if (catalog.pending) return;
                var offset = visibleOffset + delta * pageSize;
                if (offset >= 0 && offset < catalog.books.length) { visibleOffset = offset; render(); }
                return;
            }
            if (loading) return;
            if (notice && delta > 0) { loadPage(); return; }
            var matches = matchBooks();
            if (delta > 0 && visibleOffset + pageSize >= matches.length && books.length >= total) return;
            requestedOffset = Math.max(0, visibleOffset + delta * pageSize);
            loadPage();
        }

        function stopSearchEvent(event) {
            if (event && event.preventDefault) event.preventDefault();
            if (event && event.stopPropagation) event.stopPropagation();
        }

        function selectSearchScope(scope) {
            searchScope = scope;
            var inCatalog = scope === 'catalog';
            shelfButton.className = inCatalog ? '' : 'wr_shelf_selected';
            catalogButton.className = inCatalog ? 'wr_shelf_selected' : '';
            shelfButton.setAttribute('aria-pressed', inCatalog ? 'false' : 'true');
            catalogButton.setAttribute('aria-pressed', inCatalog ? 'true' : 'false');
        }

        function runSearch() {
            query = String(input.value || '').replace(/^\s+|\s+$/g, '');
            if (!query) { input.focus(); return; }
            visibleOffset = requestedOffset = 0;
            input.blur();
            catalog.active = searchScope === 'catalog';
            if (catalog.active) runCatalogSearch();
            else {
                catalog.serial++;
                loadPage();
            }
        }

        form.onsubmit = function (event) {
            stopSearchEvent(event);
            runSearch();
            return false;
        };
        submit.onclick = form.onsubmit;
        shelfButton.onclick = function (event) {
            stopSearchEvent(event);
            selectSearchScope('shelf');
            runSearch();
            return false;
        };
        catalogButton.onclick = function (event) {
            stopSearchEvent(event);
            selectSearchScope('catalog');
            runSearch();
            return false;
        };
        find.onclick = function () {
            if (searchOpen) { input.focus(); return; }
            searchOpen = true;
            searchPanel.style.display = 'block';
            render();
            input.focus();
        };
        clear.onclick = function (event) {
            stopSearchEvent(event);
            selectSearchScope('shelf');
            catalog.active = false;
            catalog.serial++;
            query = '';
            input.value = '';
            input.blur();
            searchOpen = false;
            searchPanel.style.display = 'none';
            visibleOffset = requestedOffset = 0;
            loadPage();
        };

        if (buy) buy.style.display = 'none';
        var safeCaller = api.safeCaller;
        if (typeof safeCaller === 'function') {
            api.safeCaller = function (namespace, handler, action) {
                if (doc._wrCustomShelf && namespace === 'Shelf' && action === 'updateShelfHtml') return function () {};
                return safeCaller.apply(this, arguments);
            };
        }
        original.style.visibility = 'hidden';
        original.innerHTML = '';
        toolbar.style.visibility = 'hidden';
        doc.body.appendChild(footer);
        doc.body.appendChild(grid);
        doc.body.appendChild(find);
        doc._wrCustomShelf = true;
        prev.onclick = function (event) { navigate(-1, event); };
        next.onclick = function (event) { navigate(1, event); };
        win.addEventListener('resize', function () { reposition(); render(); }, false);
        reposition();
        loadPage();
    }
