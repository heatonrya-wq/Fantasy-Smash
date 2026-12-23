// Paste into the console of the trait page: sorts every column of every tab both ways. At a computer's width each tab must say "table",
// at a phone's (600 or less) "list", and nothing "too wide" (Ryan, December 23, 2026: "sorting fighters ascending breaks the table").
(() => {
  const all = s => [...document.querySelectorAll(s)], found = document.getElementById('found'), out = {}
  for (const name of all('#tabs button').map(b => b.textContent)) {
    all('#tabs button').find(b => b.textContent == name).click()
    const seen = new Set()
    for (let i = 0; i < all('#head th button').length; i++) for (let twice = 0; twice < 2; twice++) {
      all('#head th button')[i].click()
      seen.add((found.classList.contains('cards') ? 'list' : 'table') + (found.scrollWidth > found.clientWidth + 1 ? ', too wide' : ''))
    }
    out[name] = [...seen].join(' / ')
  }
  return out
})()
