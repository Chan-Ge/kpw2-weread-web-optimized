    function changeFrontlight(level, relative) {
        if (!logger || typeof logger.info !== 'function') return false;
        var action = level;
        if (relative) {
            if (level === 1) action = 'up';
            else if (level === -1) action = 'down';
            else return false;
        } else if (typeof level !== 'number' || level !== Math.floor(level) || level < 0 || level > 24) {
            return false;
        }
        try {
            logger.info('[WRBEAUTY] frontlight-adjust ' + action);
            return true;
        } catch (e) { return false; }
    }

    function openFrontlightPanel(win) {
        var doc = win.document;
        closeMenu(doc);
        closePanel(doc);

        var panel = doc.createElement('div');
        panel.id = WR_PANEL_ID;
        panel.className = 'wr_frontlight';
        panel.setAttribute('data-ignore-page-click', '1');

        var header = doc.createElement('div');
        header.className = 'lg_p_hd';
        var title = doc.createElement('span');
        title.className = 'lg_p_title';
        title.appendChild(doc.createTextNode('亮度'));
        header.appendChild(title);

        var actions = doc.createElement('div');
        actions.className = 'lg_p_actions';
        var back = doc.createElement('button');
        back.type = 'button';
        back.className = 'lg_p_back';
        back.appendChild(doc.createTextNode('‹ 返回'));
        back.onclick = function (e) {
            if (e && e.stopPropagation) e.stopPropagation();
            openReaderSettings(win);
        };
        actions.appendChild(back);
        header.appendChild(actions);
        panel.appendChild(header);

        function addButton(row, label, level, relative) {
            var button = doc.createElement('button');
            button.type = 'button';
            if (relative) {
                var icon = doc.createElement('span');
                icon.className = level > 0 ? 'wr_fl_step_icon wr_fl_plus' : 'wr_fl_step_icon';
                icon.setAttribute('aria-hidden', 'true');
                button.appendChild(icon);
            }
            var text = doc.createElement('span');
            text.className = 'wr_fl_label';
            text.appendChild(doc.createTextNode(label));
            button.appendChild(text);
            button.onclick = function (e) {
                if (e && e.stopPropagation) e.stopPropagation();
                changeFrontlight(level, relative);
            };
            row.appendChild(button);
        }

        var steps = doc.createElement('div');
        steps.className = 'wr_fl_row wr_fl_steps';
        addButton(steps, '降一档', -1, true);
        addButton(steps, '升一档', 1, true);
        panel.appendChild(steps);

        var presets = doc.createElement('div');
        presets.className = 'wr_fl_row';
        addButton(presets, '关', 0, false);
        addButton(presets, '6', 6, false);
        addButton(presets, '12', 12, false);
        addButton(presets, '18', 18, false);
        addButton(presets, '24', 24, false);
        panel.appendChild(presets);
        doc.body.appendChild(panel);
    }

    function frontlightCss() {
        var panel = '#' + WR_PANEL_ID + '.wr_frontlight';
        return panel + '{left:0;right:0;bottom:24pt;width:80%;max-width:480px;margin:0 auto;height:auto;max-height:80%;' +
            'border:1px solid #999;border-radius:13pt;background:#fff;padding:0 9pt 8pt;}' +
            panel + ' .lg_p_hd{height:33pt;background:#fff;border:0;}' +
            panel + ' .lg_p_title{left:0;font-size:13pt;font-weight:bold;}' +
            panel + ' .lg_p_actions{right:0;height:24pt;line-height:24pt;margin-top:-12pt;}' +
            panel + ' .lg_p_back{-webkit-appearance:none;height:24pt;line-height:24pt;margin:0;' +
            'padding:0 8pt;border:0;border-radius:12pt;background:#ececec;' +
            'font-family:inherit;font-size:10pt;color:#111;}' +
            panel + ' .wr_fl_row{overflow:hidden;border:1px solid #b5b5b5;border-radius:8pt;' +
            'background:#f2f2f2;font-size:0;text-align:center;white-space:nowrap;}' +
            panel + ' .wr_fl_steps{margin-bottom:5pt;}' +
            panel + ' .wr_fl_row button{-webkit-appearance:none;-webkit-box-sizing:border-box;box-sizing:border-box;' +
            'width:20%;height:28pt;line-height:28pt;margin:0;padding:0;border:0;border-radius:0;' +
            'background:transparent;color:#111;font-family:inherit;font-size:11pt;vertical-align:top;}' +
            panel + ' .wr_fl_row button + button{border-left:1px solid #c4c4c4;}' +
            panel + ' .wr_fl_steps button{width:50%;height:30pt;line-height:30pt;}' +
            panel + ' .wr_fl_row button:active,' + panel + ' .lg_p_back:active{background:#d6d6d6;}' +
            panel + ' .wr_fl_label{vertical-align:middle;}' +
            panel + ' .wr_fl_step_icon{display:inline-block;position:relative;vertical-align:middle;' +
            'width:9pt;height:9pt;margin-right:4pt;border:1px solid #333;border-radius:50%;}' +
            panel + ' .wr_fl_step_icon:before,' + panel + ' .wr_fl_plus:after{content:"";position:absolute;' +
            'top:50%;left:50%;background:#333;border-radius:2pt;}' +
            panel + ' .wr_fl_step_icon:before{width:5pt;height:1.5pt;margin:-0.75pt 0 0 -2.5pt;}' +
            panel + ' .wr_fl_plus:after{width:1.5pt;height:5pt;margin:-2.5pt 0 0 -0.75pt;}';
    }
