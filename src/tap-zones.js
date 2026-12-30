    function isReaderCoverPage(doc) {
        var page = doc.getElementById('readerPage');
        return !!(page && /(^|\s)readerPage_CoverPage(\s|$)/.test(page.className || ''));
    }

    // Coordinates are relative to the visible reader viewport.
    function readerTapAction(x, y) {
        var centerHalf = x >= 0.25 && x < 0.75;
        var corner = x < 0.125 || x >= 0.875;
        var outerBand = y < 0.125 || y >= 0.875;
        if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return '';
        if ((corner && outerBand) || y >= 0.92) return 'reserved';
        if (y < 0.125 || (centerHalf && y < 0.20)) return 'top';
        if (y >= 0.875 || (centerHalf && y >= 0.80)) return 'bottom';
        return x < 0.25 ? 'previous' : 'next';
    }

    function readerTapTargetIsInteractive(target) {
        for (var node = target; node; node = node.parentNode) {
            var tag = node.nodeName && node.nodeName.toLowerCase();
            if (/^(a|button|input|select|textarea|label)$/.test(tag || '') ||
                (node.getAttribute && node.getAttribute('data-ignore-page-click') === '1')) return true;
            if (node.id === 'readerPage') break;
        }
        return false;
    }

    function handleReaderTapZone(win, doc, e) {
        if (readerTapTargetIsInteractive(e.target) || isInsideId(e.target, 'readerToolBar')) return;
        var width = readerViewportWidth(win);
        var height = readerViewportHeight(win);
        if (!width || !height || typeof e.clientX !== 'number' || typeof e.clientY !== 'number') return;
        var action = readerTapAction(e.clientX / width, e.clientY / height);
        if (!action) return;
        if (e.preventDefault) e.preventDefault();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        else if (e.stopPropagation) e.stopPropagation();
        if (action === 'top' || action === 'bottom') {
            openMenu(win, 'both');
        } else if (action !== 'reserved') {
            triggerElClick(win, doc, action === 'previous' ? 'readerToolBar_prevPage' : 'readerToolBar_nextPage');
        }
    }

    function bindReaderSwipe(win, doc) {
        var touchGesture = null;
        var mouseGesture = null;
        var lastSwipe = null;

        function swipeControl(target) {
            for (var node = target; node; node = node.parentNode) {
                var name = (node.nodeName || '').toLowerCase();
                if (/^(button|input|select|textarea|label)$/.test(name)) return true;
                if (node.id === 'readerPage') break;
            }
            return isInsideId(target, 'readerToolBar');
        }

        function canSwipe(target) {
            var catalog = doc.getElementById('readerCatalog');
            return !!doc.getElementById('readerPage') && !isReaderCoverPage(doc) && win.document === doc &&
                !doc.getElementById(WR_TOP_ID) && !doc.getElementById(WR_BOT_ID) &&
                !doc.getElementById(WR_PANEL_ID) && !doc.getElementById(WR_IMAGE_ID) &&
                !isInsideId(target, 'readerCatalog') && !(catalog && catalog.style.left === '0px') &&
                !swipeControl(target);
        }

        function swallow(event) {
            if (event.cancelable !== false && event.preventDefault) event.preventDefault();
            if (event.stopImmediatePropagation) event.stopImmediatePropagation();
            else if (event.stopPropagation) event.stopPropagation();
        }

        function begin(point) {
            return {
                id: point.identifier,
                x: point.clientX,
                y: point.clientY,
                endX: point.clientX,
                endY: point.clientY,
                dx: 0,
                threshold: Math.max(12, readerViewportWidth(win) * 0.018)
            };
        }

        function track(gesture, point) {
            gesture.endX = point.clientX;
            gesture.endY = point.clientY;
            var dx = point.clientX - gesture.x;
            var dy = point.clientY - gesture.y;
            if (Math.abs(dx) >= gesture.threshold && Math.abs(dx) >= Math.abs(dy) &&
                Math.abs(dx) > Math.abs(gesture.dx)) gesture.dx = dx;
        }

        function nearSwipe(event, trace) {
            return (Math.abs(event.clientX - trace.endX) <= 24 && Math.abs(event.clientY - trace.endY) <= 24) ||
                (Math.abs(event.clientX - trace.x) <= 24 && Math.abs(event.clientY - trace.y) <= 24);
        }

        function recentSwipe(event) {
            return lastSwipe && new Date().getTime() - lastSwipe.time <= 500 && nearSwipe(event, lastSwipe);
        }

        function finish(gesture, event) {
            if (!gesture || !gesture.dx || !canSwipe(event.target)) return false;
            gesture.time = new Date().getTime();
            lastSwipe = gesture;
            swallow(event);
            triggerElClick(win, doc, gesture.dx < 0 ? 'readerToolBar_nextPage' : 'readerToolBar_prevPage');
            return true;
        }

        doc.addEventListener('touchstart', function (event) {
            touchGesture = null;
            mouseGesture = null;
            lastSwipe = null;
            if (event.touches.length === 1 && canSwipe(event.target)) touchGesture = begin(event.touches[0]);
        }, true);

        doc.addEventListener('touchmove', function (event) {
            var point = event.touches[0];
            if (!touchGesture || event.touches.length !== 1 || point.identifier !== touchGesture.id) {
                touchGesture = null;
                return;
            }
            track(touchGesture, point);
            var dx = Math.abs(point.clientX - touchGesture.x);
            var dy = Math.abs(point.clientY - touchGesture.y);
            if ((touchGesture.dx || (dx >= 8 && dx >= dy)) && event.cancelable !== false && event.preventDefault) {
                event.preventDefault();
            }
        }, true);

        function finishTouch(event) {
            var gesture = touchGesture;
            touchGesture = null;
            mouseGesture = null;
            if (!gesture || event.touches.length) return;
            for (var i = 0; i < event.changedTouches.length; i++) {
                var point = event.changedTouches[i];
                if (point.identifier !== gesture.id) continue;
                track(gesture, point);
                break;
            }
            finish(gesture, event);
        }
        doc.addEventListener('touchend', finishTouch, true);
        doc.addEventListener('touchcancel', finishTouch, true);

        // Some Mesquite views expose a drag as mouse events.
        doc.addEventListener('mousedown', function (event) {
            mouseGesture = null;
            if (!recentSwipe(event) && (event.button == null || event.button === 0) && canSwipe(event.target)) {
                mouseGesture = begin(event);
            }
        }, true);
        doc.addEventListener('mousemove', function (event) {
            if (mouseGesture) track(mouseGesture, event);
        }, true);
        doc.addEventListener('mouseup', function (event) {
            var gesture = mouseGesture;
            mouseGesture = null;
            if (!gesture || recentSwipe(event)) return;
            track(gesture, event);
            if (finish(gesture, event)) touchGesture = null;
        }, true);

        return function (event) {
            if (swipeControl(event.target)) return false;
            if (recentSwipe(event)) {
                lastSwipe = null;
                swallow(event);
                return true;
            }
            var pending = touchGesture;
            touchGesture = null;
            return !!(pending && nearSwipe(event, pending) && finish(pending, event));
        };
    }
