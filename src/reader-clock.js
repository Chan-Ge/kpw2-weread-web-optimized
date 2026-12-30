    var readerClockTimer = null;

    function readerClockText(now) {
        var local = new Date(now + 8 * 60 * 60 * 1000);
        var hour = local.getUTCHours();
        var minute = local.getUTCMinutes();
        return (hour < 12 ? '上午 ' : '下午 ') + (hour % 12 || 12) + ':' +
            (minute < 10 ? '0' : '') + minute;
    }

    function stopReaderClock() {
        if (readerClockTimer === null) return;
        window.clearTimeout(readerClockTimer);
        readerClockTimer = null;
    }

    function refreshReaderClock() {
        readerClockTimer = null;
        var doc = currentView && currentView.mode && currentView.doc;
        var footer = doc && doc.getElementById(WR_PROGRESS_ID);
        if (!footer || !footer._wrClockText) return;
        var now = new Date().getTime();
        var text = readerClockText(now);
        if (footer._wrClockText.nodeValue !== text) footer._wrClockText.nodeValue = text;
        if (hostProgress && hostProgress._footer === footer) {
            var hostText = hostProgress.childNodes[1].firstChild;
            if (hostText.nodeValue !== text) hostText.nodeValue = text;
        }
        readerClockTimer = window.setTimeout(refreshReaderClock, 60000 - now % 60000);
    }
