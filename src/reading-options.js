    var WR_CUSTOM_TOGGLES = [
        {
            key: 'customHighContrastMenu',
            label: '高对比菜单',
            defaultValue: 0,
            css: function () {
                var top = '#' + WR_TOP_ID;
                var bottom = '#' + WR_BOT_ID;
                var panel = '#' + WR_PANEL_ID;
                return top + ',' + bottom + ',' +
                    panel + ',' + panel + ' .lg_p_hd,' + panel + ' .lg_p_row:not(.lg_p_row_last)' +
                    '{border-color:#000;}' +
                    top + ' .lg_t_link,' +
                    bottom + ' .lg_b_txt,' + panel + ' .lg_p_lbl,' + panel + ' .lg_tg_txt' +
                    '{color:#000;}' +
                    top + ' .lg_pill,' + panel + ' .lg_p_back,' + panel + ' .lg_p_more' +
                    '{color:#fff;background:#000;border-color:#000;}' +
                    panel + ' .lg_tg_off{background:#fff;border-color:#000;}' +
                    panel + ' .lg_tg_on{background:#000;border-color:#000;}' +
                    panel + ' .lg_tg_off .lg_tg_knob{background:#000;border-color:#000;}';
            }
        },
        {
            key: 'customRecycleAtShelf',
            label: '返回书架时按需释放内存',
            section: 'performance',
            defaultValue: 1
        },
        {
            key: 'customPreloadAfterOpening',
            label: '预读下一章',
            section: 'performance',
            defaultValue: 1,
            onChange: function (win, cfg) {
                if (cfg.customPreloadAfterOpening) schedulePreNext(win);
                else destroyPreNext();
            }
        }
    ];

    function customReadingCss(cfg) {
        var css = '';
        for (var i = 0; i < WR_CUSTOM_TOGGLES.length; i++) {
            var option = WR_CUSTOM_TOGGLES[i];
            if (cfg[option.key] && option.css) css += option.css();
        }
        return css;
    }
