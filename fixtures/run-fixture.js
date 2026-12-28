async (page) => {
  const url = '__MEO_URL__';
  const base = 'http://localhost:8199';

  await page.goto(url);
  await page.addScriptTag({ url: base + '/fixtures/measure.js' });
  const before = await page.evaluate(() => window.__meoMetrics());

  await page.addScriptTag({ url: base + '/overlay.js?v=' + Date.now() });
  await page.evaluate(() => {
    document.querySelectorAll('#meo-panel input[type=checkbox]').forEach((cb) => {
      if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  });
  await page.waitForTimeout(300);

  const after = await page.evaluate(() => window.__meoMetrics());
  const rootRect = await page.evaluate(() => {
    const r = document.getElementById('meo-overlay-root');
    if (!r) return null;
    const b = r.getBoundingClientRect();
    const de = document.documentElement;
    return {
      rootRect: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(','),
      docScroll: [de.scrollWidth, de.scrollHeight].join(','),
      rootRightPastDoc: Math.round(b.right + window.scrollX - de.scrollWidth),
      rootBottomPastDoc: Math.round(b.bottom + window.scrollY - de.scrollHeight),
    };
  });
  const diffs = await page.evaluate(([b, a]) => window.__meoDiff(b, a), [before, after]);

  const failures = diffs.map((diff) => `page geometry changed: ${diff}`);

  // Positions worked out by hand from the CSS in iframes.html, in page viewport pixels.
  if (url.includes('iframes.html')) {
    const checkBoxes = async (when, expected) => {
      const problems = await page.evaluate((boxes) => {
        const labels = [...document.querySelectorAll('.meo-outline > .meo-label')];
        return Object.entries(boxes).flatMap(([text, want]) => {
          const label = labels.find((el) => el.textContent === text);
          if (!label) return [`no box labelled "${text}"`];
          const r = label.parentElement.getBoundingClientRect();
          const got = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
          return got === want ? [] : [`"${text}" drawn at ${got}, expected ${want}`];
        });
      }, expected);
      failures.push(...problems.map((problem) => `${when}: ${problem}`));
    };

    await checkBoxes('at first draw', {
      'div · 200 × 100': '127,67,100,50', // scaled: 100 + (4 + 10 + 40) * 0.5
      'div · 150 × 60': '530,170,150,60', // scrolled
      'div · 120 × 50': '130,345,120,50', // nested: 100 + 20 + 10
    });
    failures.push(
      ...(await page.evaluate(() => {
        const problems = [];
        const outlineOf = (text) => [...document.querySelectorAll('.meo-outline')].find((el) => el.textContent.startsWith(text));
        const notes = document.querySelectorAll('.meo-frame-note').length;
        if (notes !== 1) problems.push(`${notes} "can't measure" notes, expected 1`);
        if (!outlineOf('iframe · 150 × 30 · not readable')) problems.push('the small blocked iframe is not marked');
        if (outlineOf('div · 60 × 18')) problems.push('a row drawn 15px wide got a label');
        const menu = outlineOf('div · 120 × 40');
        const underMenu = outlineOf('div · 150 × 60');
        if (!menu || !underMenu || !(underMenu.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING)) {
          problems.push('the menu over an iframe is drawn under the labels of that iframe');
        }
        return problems;
      }))
    );

    // Wait for the scroll events and the redraw themselves, because a busy machine can take a while.
    await page.evaluate(async () => {
      const frame = document.querySelector('#scrolled').contentWindow;
      const scrolled = [window, frame].map(
        (view) => new Promise((resolve) => view.addEventListener('scroll', resolve, { once: true }))
      );
      document.querySelectorAll('.meo-outline').forEach((el) => el.setAttribute('data-first-draw', ''));
      frame.scrollTo(0, 100);
      window.scrollTo(0, 40);
      await Promise.all(scrolled);
    });
    await checkBoxes('after scrolling', { 'div · 150 × 60': '530,30,150,60' });
    await page.waitForFunction(() => !document.querySelector('[data-first-draw]'), null, { polling: 50 });
    await checkBoxes('after the redraw', { 'div · 150 × 60': '530,30,150,60', 'div · 200 × 100': '127,27,100,50' });

    const notesWithLayersOff = await page.evaluate(() => {
      const checkboxes = [...document.querySelectorAll('#meo-panel input[type=checkbox]')];
      checkboxes.forEach((cb) => cb.click());
      const count = document.querySelectorAll('.meo-frame-note').length;
      checkboxes.forEach((cb) => cb.click());
      return count;
    });
    if (notesWithLayersOff !== 0) failures.push('the "can\'t measure" note stays with every layer off');
  }

  // Once closed, scrolling must not measure the page again.
  const measuredAfterClose = await page.evaluate(async () => {
    document.querySelector('#meo-panel .meo-close').click();
    const original = Element.prototype.getBoundingClientRect;
    let calls = 0;
    Element.prototype.getBoundingClientRect = function () {
      calls += 1;
      return original.call(this);
    };
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await new Promise((resolve) => setTimeout(resolve, 300));
    Element.prototype.getBoundingClientRect = original;
    return calls;
  });
  if (measuredAfterClose !== 0) failures.push(`still measuring after close: ${measuredAfterClose} elements read`);

  const compact = (m) => ({ cw: m.clientWidth, iw: m.innerWidth, ch: m.clientHeight, ih: m.innerHeight, sw: m.scrollWidth, sh: m.scrollHeight, v: m.hasVScroll, h: m.hasHScroll });
  return { url, before: compact(before), after: compact(after), root: rootRect, diffs, failures };
}
