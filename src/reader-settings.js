    var WR_AUTO_REFRESH_DEFAULT = 5;
    var WR_AUTO_REFRESH_MAX = 20;
    var autoRefreshInterval = null;
    var pagesSinceRefresh = 0;
    var readerHasPaintedPage = false;

    function normalizeAutoRefresh(value) {
        return typeof value === 'number' && value === Math.floor(value) && value >= 0 &&
            value <= WR_AUTO_REFRESH_MAX ? value : WR_AUTO_REFRESH_DEFAULT;
    }

    function resetReaderRefreshSession() {
        cancelNativeRefresh();
        pagesSinceRefresh = 0;
        readerHasPaintedPage = false;
    }

    var pendingNativeRefresh = null;

    function cancelNativeRefresh() {
        pendingNativeRefresh = null;
    }

    function queueNativeRefresh(win) {
        var doc = win.document;
        if (!logger || typeof logger.info !== 'function') return false;
        if (pendingNativeRefresh && pendingNativeRefresh.doc === doc) return true;
        var request = { doc: doc };
        pendingNativeRefresh = request;

        function submit() {
            if (pendingNativeRefresh !== request) return;
            pendingNativeRefresh = null;
            if (win.document !== doc || !currentView || currentView.doc !== doc ||
                currentView.chromeMode !== 2 || doc.hidden || doc.getElementById(WR_PANEL_ID) ||
                doc.getElementById(WR_TOP_ID) || doc.getElementById(WR_BOT_ID) ||
                doc.getElementById(WR_IMAGE_ID)) return;
            log('native-screen-refresh ' + (Math.floor(new Date().getTime() / 1000) + 3));
            pagesSinceRefresh = 0;
        }

        // The framebuffer tool needs the new page, so submit after one WebKit paint.
        var frame = win.requestAnimationFrame || win.webkitRequestAnimationFrame;
        if (frame) {
            frame.call(win, function () { frame.call(win, submit); });
        } else {
            window.setTimeout(submit, 32);
        }
        return true;
    }

    function notePageForRefresh(win, state) {
        var doc = win.document;
        if (!state || !(state.page > 0) || win._wrPreActive === false || !currentView ||
            !currentView.mode || currentView.doc !== doc || doc.hidden || isReaderCoverPage(doc)) return;
        if (state.refreshBlock === state.block && state.refreshPage === state.page) return;
        state.refreshBlock = state.block;
        state.refreshPage = state.page;
        if (!readerHasPaintedPage) {
            readerHasPaintedPage = true;
            return;
        }
        if (autoRefreshInterval === null) autoRefreshInterval = loadCfg(win).autoRefreshPages;
        if (autoRefreshInterval && ++pagesSinceRefresh >= autoRefreshInterval) refreshReader(win);
    }

    function appendReaderStepper(doc, parent, label, value, min, max, step, unit, slider, apply, live) {
        var row = doc.createElement('div');
        row.className = 'wr_control_row';
        var caption = doc.createElement('span');
        caption.textContent = label;
        row.appendChild(caption);

        var range;
        if (slider) {
            range = doc.createElement('input');
            range.type = 'range';
            range.className = 'wr_control_range';
            range.min = min;
            range.max = max;
            range.step = step;
            range.setAttribute('aria-label', label);
            range.onchange = function () { commit(Number(range.value), 0); };
            if (live) {
                range = doc.createElement('div');
                range.className = 'wr_control_range wr_touch_range';
                range.setAttribute('role', 'slider');
                range.setAttribute('aria-label', label);
                range.setAttribute('aria-valuemin', min);
                range.setAttribute('aria-valuemax', max);
                var thumb = doc.createElement('span');
                range.appendChild(thumb);
                var active = false;
                var lastInput = -Infinity;
                function move(event, point, force) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!point) return;
                    var rect = range.getBoundingClientRect();
                    if (rect.right <= rect.left) return;
                    var fraction = Math.max(0, Math.min(1, (point.clientX - rect.left) / (rect.right - rect.left)));
                    var next = min + Math.round(fraction * (max - min) / step) * step;
                    paintThumb(next);
                    var now = new Date().getTime();
                    if (force || now - lastInput >= 100) {
                        lastInput = now;
                        commit(next, 0);
                    }
                }
                range.addEventListener('touchstart', function (event) {
                    if (event.touches.length !== 1) return;
                    active = true;
                    move(event, event.touches[0], true);
                }, false);
                range.addEventListener('touchmove', function (event) {
                    if (active) move(event, event.touches[0], false);
                }, false);
                range.addEventListener('touchend', function (event) {
                    if (!active) return;
                    active = false;
                    move(event, event.changedTouches[0], true);
                }, false);
                range.addEventListener('touchcancel', function () {
                    active = false;
                    render();
                }, false);
                range.onclick = function (event) { move(event, event, true); };
            }
            row.appendChild(range);
        }

        var box = doc.createElement('div');
        box.className = 'wr_control_stepper';
        var minus = doc.createElement('button');
        var plus = doc.createElement('button');
        var number = doc.createElement('span');
        minus.type = plus.type = 'button';
        minus.textContent = '−';
        plus.textContent = '+';
        minus.setAttribute('aria-label', '减少' + label);
        plus.setAttribute('aria-label', '增加' + label);
        minus.onclick = function () { adjust(-step); };
        plus.onclick = function () { adjust(step); };
        box.appendChild(minus);
        box.appendChild(number);
        box.appendChild(plus);
        row.appendChild(box);
        parent.appendChild(row);

        function render() {
            number.textContent = value === null ? '—' : value === 0 && unit ? '关' : value + unit;
            minus.disabled = value === min;
            plus.disabled = value === max;
            if (range) paintThumb(value === null ? min : value);
        }

        function paintThumb(level) {
            var fill = (level - min) * 100 / (max - min);
            var gradient = '-webkit-linear-gradient(left,#444 ' + fill + '%,#ccc ' + fill + '%)';
            if (live) {
                thumb.style.left = fill + '%';
                range.style.backgroundImage = gradient;
                range.setAttribute('aria-valuenow', level);
            } else {
                range.value = level;
                range.style.backgroundImage = gradient;
            }
        }

        function commit(next, delta) {
            if (next !== null && next === value) return;
            if (apply(next, delta) !== false) value = next;
            render();
        }

        function adjust(delta) {
            commit(value === null ? null : Math.max(min, Math.min(max, value + delta)), delta);
        }

        render();
    }

    var requestedFrontlight = /* WR_START_LIGHT */ null;

    function openReaderSettings(win) {
        var doc = win.document;
        if (finishRefresh) finishRefresh();
        closeMenu(doc);
        closePanel(doc);
        var cfg = loadCfg(win);

        var panel = doc.createElement('div');
        panel.id = WR_PANEL_ID;
        panel.className = 'wr_reader_settings';
        panel.setAttribute('data-ignore-page-click', '1');

        var header = doc.createElement('div');
        header.className = 'lg_p_hd';
        var title = doc.createElement('span');
        title.className = 'lg_p_title';
        title.textContent = '设备设置';
        header.appendChild(title);
        var actions = doc.createElement('div');
        actions.className = 'lg_p_actions';
        var close = doc.createElement('button');
        close.type = 'button';
        close.className = 'lg_p_back';
        close.textContent = '‹ 返回';
        close.onclick = function () { openMenu(win, 'both'); };
        actions.appendChild(close);
        header.appendChild(actions);
        panel.appendChild(header);

        function addLink(label, open) {
            var link = doc.createElement('button');
            link.type = 'button';
            link.className = 'wr_settings_link';
            link.textContent = label;
            link.onclick = open;
            panel.appendChild(link);
        }

        appendReaderStepper(doc, panel, '全刷频率', cfg.autoRefreshPages, 0, WR_AUTO_REFRESH_MAX, 1, ' 页', false, function (count) {
            cfg.autoRefreshPages = count;
            autoRefreshInterval = count;
            cancelNativeRefresh();
            pagesSinceRefresh = 0;
            saveCfg(win, cfg);
        });
        appendReaderStepper(doc, panel, '亮度', requestedFrontlight, 0, 24, 1, '', true, function (level, delta) {
            if (!changeFrontlight(level === null ? delta : level, level === null)) return false;
            requestedFrontlight = level;
        }, true);
        addLink('立即全刷', function () {
            closePanel(doc);
            refreshReader(win);
        });
        addLink('预读与内存', function () { openPanel(win, cfg, false, 'performance'); });
        doc.body.appendChild(panel);
    }

    function readerSettingsCss() {
        var panel = '#' + WR_PANEL_ID + '.wr_reader_settings';
        var icon = '#' + WR_BOT_ID + ' .wr_menu_icon';
        var type = '#' + WR_PANEL_ID + '.wr_type_settings';
        var sheets = panel + ',' + type;
        var row = '#' + WR_PANEL_ID + ' .wr_control_row';
        var range = '#' + WR_PANEL_ID + ' .wr_control_range';
        var stepper = '#' + WR_PANEL_ID + ' .wr_control_stepper';
        return sheets + '{left:0;right:0;bottom:0;width:auto;margin:0;height:auto;max-height:72%;' +
            'border:0;border-top:1px solid #aaa;border-radius:0;background:#f2f2f2;padding:0 4% 10pt;}' +
            row + '{position:relative;height:30pt;line-height:30pt;border-bottom:1px solid #d6d6d6;' +
            'font-size:10.5pt;color:#111;text-align:left;}' +
            range + '{position:absolute;left:27%;width:42%;top:50%;margin:-3px 0 0;height:6px;' +
            '-webkit-appearance:none;border-radius:3px;background:#ccc;}' +
            range + '.wr_touch_range{height:26pt;margin-top:-13pt;background-color:transparent;' +
            'background-size:100% 5px;background-repeat:no-repeat;background-position:center;}' +
            range + '.wr_touch_range span{position:absolute;top:50%;width:14px;height:14px;margin:-8px 0 0 -8px;' +
            'border:1px solid #444;border-radius:50%;background:#fafafa;pointer-events:none;}' +
            range + '::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;' +
            'border:1px solid #444;border-radius:50%;background:#fafafa;}' +
            stepper + '{position:absolute;right:0;top:4pt;width:27%;height:22pt;line-height:22pt;' +
            'border-radius:11pt;background:#ddd;overflow:hidden;text-align:center;white-space:nowrap;font-size:0;}' +
            stepper + ' button,' + stepper + ' span{display:inline-block;width:33%;height:22pt;line-height:22pt;' +
            'padding:0;vertical-align:top;border:0;background:transparent;font-family:inherit;font-size:10pt;color:#111;}' +
            stepper + ' span{background:#f7f7f7;border-radius:4pt;}' +
            stepper + ' button:disabled{color:#888;}' +
            type + '{height:62%;max-height:100%;overflow:hidden;padding:0 5% 3%;background:#f2f2f2;}' +
            type + ' .lg_p_hd{height:12%;min-height:0;background:transparent;border-bottom:1px solid #ccc;}' +
            type + ' .lg_p_title,' + type + ' .lg_p_actions,' + type + ' .lg_p_lbl,' + type + ' .lg_p_ctrl{' +
            'top:50%;height:38px;line-height:38px;margin-top:-19px;}' +
            type + ' .lg_p_title{left:0;font-size:23px;}' +
            type + ' .lg_p_actions{right:0;}' +
            type + ' .lg_p_back,' + type + ' .lg_p_more{vertical-align:top;font-size:20px;line-height:38px;padding:0 13px;margin-left:8px;}' +
            type + ' .lg_p_more{background:#383838;color:#fff;}' +
            type + ' .wr_control_row,' + type + ' .lg_p_row{height:9.5%;min-height:0;' +
            'margin:0;box-sizing:border-box;font-size:22px;border-bottom:1px solid #ccc;}' +
            type + ' .wr_control_row > span{position:absolute;left:0;top:50%;height:38px;line-height:38px;margin-top:-19px;}' +
            type + ' .lg_p_font_btn{box-sizing:border-box;height:38px;line-height:34px;padding:0 10px;font-size:22px;}' +
            type + ' .wr_control_range{left:22%;width:45%;}' +
            type + ' .wr_control_stepper{top:50%;margin-top:-18px;width:29%;height:36px;line-height:36px;border-radius:18px;}' +
            type + ' .wr_control_stepper button,' + type + ' .wr_control_stepper span{' +
            'height:36px;line-height:36px;font-size:21px;}' +
            type + ' .wr_control_stepper span{color:#111;}' +
            type + ' .wr_type_toggles{height:9.5%;font-size:0;}' +
            type + ' .wr_type_toggles .lg_p_row{display:inline-block;width:47%;height:100%;border:0;vertical-align:top;}' +
            type + ' .wr_type_toggles .lg_p_row + .lg_p_row{margin-left:6%;}' +
            type + ' .lg_tg{width:62px;height:30px;margin-top:4px;border-radius:15px;}' +
            type + ' .lg_tg_knob{box-sizing:border-box;width:24px;height:24px;top:2px;border-radius:12px;}' +
            type + ' .lg_tg_off .lg_tg_knob{left:2px;}' +
            type + ' .lg_tg_on .lg_tg_knob{right:2px;}' +

            panel + ' .lg_p_hd{height:33pt;background:transparent;border:0;}' +
            panel + ' .lg_p_title{left:0;font-size:13pt;font-weight:bold;}' +
            panel + ' .lg_p_actions{right:0;}' +
            panel + ' button{-webkit-appearance:none;font-family:inherit;color:#111;}' +
            panel + ' .lg_p_back{border:0;}' +
            panel + ' .wr_settings_link{display:block;width:100%;height:28pt;text-align:left;' +
            'border:0;border-top:1px solid #ddd;background:#fff;padding:0 18pt 0 4pt;' +
            'position:relative;font-size:11pt;}' +
            panel + ' .wr_settings_link:after{content:"›";position:absolute;right:5pt;top:0;line-height:28pt;font-size:14pt;}' +
            panel + ' .wr_settings_caption{height:25pt;line-height:25pt;border-top:1px solid #ddd;' +
            'padding-left:4pt;font-size:11pt;}' +
            icon + '{display:inline-block;position:relative;vertical-align:middle;width:16px;height:16px;}' +
            icon + ':before,' + icon + ':after{content:"";position:absolute;left:50%;top:50%;}' +
            icon + ':before{width:2px;height:2px;margin:-1px;box-shadow:0 -6px #111,4px -4px #111,6px 0 #111,' +
            '4px 4px #111,0 6px #111,-4px 4px #111,-6px 0 #111,-4px -4px #111;}' +
            icon + ':after{box-sizing:border-box;border:1px solid #111;border-radius:50%;width:6px;height:6px;margin:-3px;}' +
            icon + '.wr_gear:before{left:0;top:2px;width:16px;height:2px;margin:0;box-shadow:0 6px #111,0 12px #111;background:#111;}' +
            icon + '.wr_gear:after{width:4px;height:4px;left:10px;top:1px;margin:0;border:0;background:#111;box-shadow:-6px 6px #111,0 12px #111;}';
    }
