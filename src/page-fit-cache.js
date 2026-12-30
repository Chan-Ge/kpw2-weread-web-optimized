    function getFitCacheKey(doc, content, state, runs, clip, width) {
        var layout = doc.getElementById(WR_STYLE_ID);
        if (!state || state.page < 1 || !layout || !layout._wrLayoutKey || runs.length < 12 ||
            !content.querySelector || content.querySelector('img,svg,table,pre,iframe,object,video,embed,canvas')) return '';
        // Sample actual, untransformed geometry so a font or viewport change invalidates the result.
        var key = [state.block, state.page, layout._wrLayoutKey, content.className, runs.length,
            width, clip.left, clip.right, clip.top, clip.bottom, content.offsetWidth, content.offsetHeight];
        var samples = [0, Math.floor(runs.length / 2), runs.length - 1];
        for (var i = 0; i < samples.length; i++) {
            var run = runs[samples[i]];
            var rect = run.getBoundingClientRect();
            key.push(run.getAttribute('wid'), rect.left, rect.right, rect.top, rect.bottom);
        }
        return key.join('|');
    }

    function setPageFit(doc, content, style, transform) {
        if (!transform) return;
        if (!style) {
            style = doc.createElement('style');
            style.id = WR_PAGE_FIT_ID;
            (doc.head || doc.getElementsByTagName('head')[0]).appendChild(style);
        }
        if (style._wrTransform !== transform) {
            style.innerText = '#readerContentRenderContainer[data-wr-fit]{-webkit-transform-origin:0 0;transform-origin:0 0;' +
                '-webkit-transform:' + transform + ';transform:' + transform + ';}';
            style._wrTransform = transform;
        }
        content.setAttribute('data-wr-fit', '1');
    }
