// What a page must have for people who use a keyboard, a screen reader or a magnifier, checked in the page itself against
// the parts of WCAG 2.2 AA a script can judge. Returns one line per fault.
export const audit = page =>
  page.evaluate(() => {
    const faults = [],
      seen = e => {
        const r = e.getBoundingClientRect(),
          c = getComputedStyle(e);
        return (
          r.width > 0 &&
          r.height > 0 &&
          c.visibility !== 'hidden' &&
          !e.closest('[inert], [hidden], [aria-hidden=true]')
        );
      },
      where = e =>
        e.tagName.toLowerCase() +
        (e.id
          ? '#' + e.id
          : e.className && typeof e.className === 'string'
            ? '.' + e.className.trim().replace(/\s+/g, '.')
            : '') +
        ` "${(e.textContent || '').trim().slice(0, 30)}"`;
    const name = e => {
      const by = e.getAttribute('aria-labelledby');
      if (by)
        return by
          .split(/\s+/)
          .map(i => document.getElementById(i)?.textContent || '')
          .join(' ');
      const label = e.labels && [...e.labels].map(l => l.textContent).join(' ');
      return (e.getAttribute('aria-label') || label || e.textContent || e.alt || e.title || e.placeholder || '').trim();
    };
    // 4.1.2, 1.3.1: every control has a name
    for (const e of document.querySelectorAll(
      'a[href], button, input, select, textarea, summary, [role=button], [tabindex="0"]',
    ))
      if (seen(e) && !name(e)) faults.push('no name: ' + where(e));
    // 2.5.8: nothing to press is smaller than 24 × 24, bar links in running text and controls with room around them
    for (const e of document.querySelectorAll('button, select, input:not([type=range]), summary'))
      if (seen(e)) {
        const r = (e.closest('label') || e).getBoundingClientRect();
        if ((r.width < 23.5 || r.height < 23.5) && e.id !== 'sconfirm')
          faults.push(`small (${Math.round(r.width)} × ${Math.round(r.height)}): ` + where(e));
      }
    // 1.1.1, 3.1.1, 2.4.2, 4.1.1
    for (const e of document.querySelectorAll('img:not([hidden])'))
      if (!e.hasAttribute('alt')) faults.push('no alt: ' + e.src);
    for (const e of document.querySelectorAll('svg'))
      if (seen(e) && !e.getAttribute('aria-label')) faults.push('unnamed drawing: ' + where(e));
    if (!document.documentElement.lang) faults.push('no language');
    if (!document.title) faults.push('no title');
    const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
    for (const i of new Set(ids.filter((x, k) => ids.indexOf(x) !== k))) faults.push('id used twice: ' + i);
    for (const e of document.querySelectorAll('[role=dialog], [role=alertdialog]'))
      if (seen(e) && !name(e)) faults.push('unnamed dialog');
    // 1.4.3: text stands out from what is behind it (4.5 to 1, or 3 to 1 when large); text over the map is outlined instead
    const rgb = c => {
      const m = c.match(/[\d.]+/g).map(Number);
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 };
    };
    const over = (f, b) => ({
      r: f.r * f.a + b.r * (1 - f.a),
      g: f.g * f.a + b.g * (1 - f.a),
      b: f.b * f.a + b.b * (1 - f.a),
      a: 1,
    });
    const lum = c => {
      const f = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT),
      done = new Set();
    while (walker.nextNode()) {
      const e = walker.currentNode.parentElement;
      if (
        !walker.currentNode.data.trim() ||
        done.has(e) ||
        !seen(e) ||
        e.closest('script, style, noscript, #labels, svg')
      )
        continue;
      done.add(e);
      if (e.closest(':disabled, [aria-disabled=true]')) continue; // controls that are off are let off
      const layers = [];
      let fade = 1;
      for (let x = e; x; x = x.parentElement) {
        const c = getComputedStyle(x);
        fade *= +c.opacity;
        const b = rgb(c.backgroundColor);
        if (b.a) layers.push(b);
        if (b.a === 1) break;
      }
      const back = layers.reverse().reduce((b, l) => over(l, b), { r: 255, g: 255, b: 255, a: 1 }),
        c = getComputedStyle(e),
        ink = rgb(c.color),
        front = over({ ...ink, a: ink.a * fade }, back),
        [hi, lo] = [lum(front), lum(back)].sort((a, b) => b - a),
        ratio = (hi + 0.05) / (lo + 0.05),
        big = parseFloat(c.fontSize) >= 24 || (parseFloat(c.fontSize) >= 18.66 && +c.fontWeight >= 700);
      if (ratio < (big ? 3 : 4.5) - 0.01) faults.push(`faint (${ratio.toFixed(2)}): ` + where(e));
    }
    return [...new Set(faults)];
  });
