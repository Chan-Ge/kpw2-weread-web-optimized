    var lastWeReadNativeTitle = '';

    function shortenNativeTitle(title) {
        var limit = 26, width = 0, end = 0, withEllipsis = 0;
        for (var i = 0; i < title.length;) {
            var ch = title.charCodeAt(i);
            var pair = ch >= 0xD800 && ch <= 0xDBFF &&
                title.charCodeAt(i + 1) >= 0xDC00 && title.charCodeAt(i + 1) <= 0xDFFF;
            width += ch < 0x80 ? 1 : 2;
            if (width > limit) return title.slice(0, withEllipsis) + '…';
            i += pair ? 2 : 1;
            end = i;
            if (width <= limit - 2) withEllipsis = end;
        }
        return title.slice(0, end);
    }

    function setWeReadTitleBar(view) {
        try {
            if (hostFrame) {
                if (view && hostFrame.contentWindow !== view) return;
                view = hostFrame.contentWindow;
            } else if (!view && currentView) {
                view = currentView.win;
            }
            if (view && view._wrPreActive === false) return;
            var doc = view && view.document;
            var title = '微信读书';
            if (view && /\/reader\/?$/.test(view.location.pathname || '')) {
                var reader = readerData(view);
                var info = reader && reader.bookInfo;
                var name = info && (info.title || info.bookName);
                if (typeof name === 'string') {
                    name = name.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').replace(/^ | $/g, '');
                    if (name) title = shortenNativeTitle(name);
                }
            }
            if (title === lastWeReadNativeTitle && (!doc || doc._wrNativeTitle === title)) return;
            var applied = false;
            if (b.ui && b.ui.titleBar && typeof b.ui.titleBar.set === 'function') {
                try { applied = b.ui.titleBar.set(title) !== false; } catch (titleError) {}
            }
            if (!applied && typeof kindle !== 'undefined' && kindle.chrome &&
                typeof kindle.chrome.setTitleBar === 'function') {
                applied = kindle.chrome.setTitleBar('', title) !== false;
            }
            if (applied) {
                lastWeReadNativeTitle = title;
                if (doc) doc._wrNativeTitle = title;
            }
        } catch (eTitle) {}
    }
