// update((s) => ...) edits state the easy way (s.a.b = 1, list.push(x)), but
// screens need to see which parts changed. So the function gets a draft: each
// object it touches is copied first, and only the copies are edited. What
// nobody touched keeps its identity.
//
// The top-level state object itself stays the same object (code all over the
// app holds on to getState()); everything inside it is replaced, never edited.

const isPlain = (v) => {
  if (!v || typeof v !== 'object') return false
  if (Array.isArray(v)) return true
  const p = Object.getPrototypeOf(v)
  return p === Object.prototype || p === null
}

function draftOf(base, nodes) {
  const copy = Array.isArray(base) ? base.slice() : { ...base }
  const node = { base, copy, kids: new Map(), set: new Set(), changed: false, done: null }
  const proxy = new Proxy(copy, {
    get(target, key) {
      const v = Reflect.get(target, key)
      if (typeof key === 'symbol' || !isPlain(v) || nodes.has(v) || node.set.has(key) || !Object.prototype.hasOwnProperty.call(target, key)) return v
      let kid = node.kids.get(key)
      if (!kid) node.kids.set(key, (kid = draftOf(v, nodes)))
      return kid
    },
    set(target, key, value) {
      if (Object.is(target[key], value) && key in target) return true
      if (value !== undefined && node.kids.get(key) === value) return true // s.a = s.a
      node.kids.delete(key)
      node.set.add(key)
      node.changed = true
      return Reflect.set(target, key, value)
    },
    deleteProperty(target, key) {
      if (!(key in target)) return true
      node.kids.delete(key)
      node.set.delete(key)
      node.changed = true
      return Reflect.deleteProperty(target, key)
    },
  })
  nodes.set(proxy, node)
  return proxy
}

function finish(node, nodes, seen) {
  if (node.done) return node.done
  node.done = node.base // a loop back to here means "unchanged"
  for (const [key, kid] of node.kids) {
    const v = finish(nodes.get(kid), nodes, seen)
    if (v !== node.copy[key]) {
      node.copy[key] = v
      node.changed = true
    }
  }
  for (const key of node.set) if (key in node.copy) node.copy[key] = plain(node.copy[key], nodes, seen)
  return (node.done = node.changed ? node.copy : node.base)
}

// New values may have drafts inside them (s.x = { ...s.x, y }): swap those for the real thing.
function plain(v, nodes, seen) {
  const node = nodes.get(v)
  if (node) return finish(node, nodes, seen)
  if (!isPlain(v) || seen.has(v)) return v
  seen.add(v)
  for (const key of Object.keys(v)) {
    const was = v[key]
    if (!was || typeof was !== 'object') continue
    const now = plain(was, nodes, seen)
    if (now !== was) v[key] = now
  }
  return v
}

/** Run fn on a draft of `root`, then apply what changed to it. Returns whether anything did. */
export function edit(root, fn) {
  if (!root) return false
  const nodes = new Map()
  const before = { ...root }
  const proxy = draftOf(root, nodes)
  fn(proxy)
  const node = nodes.get(proxy)
  const next = finish(node, nodes, new Set())
  if (next === root) return false
  // Only write the keys this call changed: fn may have called update() itself.
  for (const key of Object.keys(next)) if (next[key] !== before[key] || !(key in before)) root[key] = next[key]
  for (const key of Object.keys(before)) if (!(key in next)) delete root[key]
  return true
}
