// Paste into the console of the trait page: shows the tip of every tab, heading and word on every tab, as a mouse would, and says what is
// wrong: none, too long, outside the screen, or a scroll bar that wasn't there. {} for a tab means all is well.
(() => {
  const all = s => [...document.querySelectorAll(s)], box = document.getElementById('tip'), root = document.documentElement, out = {}
  for (const name of all('#tabs button').map(b => b.textContent)) {
    all('#tabs button').find(b => b.textContent == name).click()
    const wrong = {}, note = (what, e) => (wrong[what] ??= []).push(e.textContent), bar = root.scrollWidth > root.clientWidth
    for (const h of all('#head th button, #tabs button, #sides button')) if (!h.dataset.tip) note('no tip', h)
    const seen = new Set()
    for (const e of all('[data-tip]')) {
      const key = e.dataset.tip + (e.dataset.example || '')
      if (!e.checkVisibility() || e.closest("details:not([open])") || seen.has(key)) continue
      seen.add(key)
      e.scrollIntoView({ block: 'center' })
      e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
      const b = box.getBoundingClientRect()
      if (box.hidden || /undefined|[{@]/.test(box.textContent)) note('empty', e)
      if (b.left < 0 || b.right > root.clientWidth || b.top < 0 || b.bottom > innerHeight) note('outside', e)
      if (box.firstChild.textContent.length > 220) note('long', e)
      if (!bar && root.scrollWidth > root.clientWidth) note('scroll bar', e)
      const o = e.getBoundingClientRect()
      if (b.top < o.bottom && b.bottom > o.top) note('covers its own word', e)
      document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
    }
    out[name] = { tips: seen.size, ...wrong }
  }
  return out
})()
