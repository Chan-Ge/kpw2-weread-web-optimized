    function reportPageTurn(win, nativeMs, fitMs, footerMs, cachedFit) {
        if (win._wrPreActive === false) return;
        var doc = win.document;
        var stats = doc._wrTurnTiming || (doc._wrTurnTiming = { count: 0, nativeMs: 0, fitMs: 0, footerMs: 0, maxMs: 0, fitHits: 0 });
        stats.count++;
        if (cachedFit) stats.fitHits++;
        stats.nativeMs += nativeMs;
        stats.fitMs += fitMs;
        stats.footerMs += footerMs;
        stats.maxMs = Math.max(stats.maxMs, nativeMs + fitMs + footerMs);
        if (stats.count < 8 && doc._wrTurnTimingReported) return;
        log('page-turn samples=' + stats.count + ' render-ms=' + Math.round(stats.nativeMs / stats.count) +
            ' fit-ms=' + Math.round(stats.fitMs / stats.count) + ' footer-ms=' + Math.round(stats.footerMs / stats.count) +
            ' max-script-ms=' + stats.maxMs + ' fit-cache-hits=' + stats.fitHits);
        doc._wrTurnTimingReported = true;
        doc._wrTurnTiming = null;
    }
