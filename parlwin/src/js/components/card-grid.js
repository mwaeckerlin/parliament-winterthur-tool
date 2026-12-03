import Masonry from 'masonry-layout'

const grids = new WeakMap()
const cardSelector = '.pw-data-card, .pw-kommission-karte, .pw-mitglied-karte'

function start(element) {
  if (typeof ResizeObserver !== 'function' || typeof window.matchMedia !== 'function'
    || typeof window.requestAnimationFrame !== 'function') return

  let engine = null
  let cards = []
  let frame = null
  let printing = false
  let disposed = false
  let observer = null
  const sizes = new WeakMap()
  const media = window.matchMedia('print')

  const stop = () => {
    engine?.destroy()
    engine = null
    element.classList.remove('pw-card-grid-masonry')
    element.style.removeProperty('--pw-card-columns')
  }

  const layout = () => {
    frame = null
    const width = element.clientWidth
    if (disposed || printing || media.matches || width <= 0) {
      stop()
      return
    }
    const visible = cards.filter(card => card.getClientRects().length > 0)
    if (!visible.length || cards.length !== element.children.length) {
      stop()
      return
    }
    observe()
    const minimum = Number.parseFloat(getComputedStyle(element, '::before').width)
    const style = getComputedStyle(element)
    const gap = Number.parseFloat(style.columnGap)
    if (!(minimum > 0) || !Number.isFinite(gap) || gap < 0) {
      stop()
      return
    }
    const columns = Math.max(1, Math.floor((width + gap) / (minimum + gap)))
    element.style.setProperty('--pw-card-columns', String(columns))
    element.classList.add('pw-card-grid-masonry')
    if (!engine) {
      // Ohne itemSelector berücksichtigt Outlayer nur direkte Kinder und erhält verschachtelte Raster.
      engine = new Masonry(element, {
        columnWidth: visible[0],
        gutter: gap,
        percentPosition: true,
        transitionDuration: 0,
        resize: false,
        originLeft: style.direction !== 'rtl',
      })
    } else {
      engine.option({ columnWidth: visible[0], gutter: gap, originLeft: style.direction !== 'rtl' })
      engine.reloadItems()
      engine.layout()
    }
  }

  const request = () => {
    if (disposed || printing || media.matches || frame !== null) return
    frame = window.requestAnimationFrame(layout)
  }

  const observe = () => {
    if (observer) return
    observer = new ResizeObserver(entries => {
      let changed = false
      for (const { target, contentRect: { width, height } } of entries) {
        const previous = sizes.get(target)
        if (!previous || previous.width !== width || (target !== element && previous.height !== height)) changed = true
        sizes.set(target, { width, height })
      }
      if (changed) request()
    })
    observer.observe(element)
    cards.forEach(card => observer.observe(card))
  }

  const sync = () => {
    const next = [...element.children].filter(child => child.matches(cardSelector))
    if (next.length === cards.length && next.every((card, index) => card === cards[index])) {
      if (!observer) request()
      return
    }
    for (const card of cards) {
      if (!next.includes(card)) {
        observer?.unobserve(card)
        sizes.delete(card)
      }
    }
    for (const card of next) {
      if (!cards.includes(card)) observer?.observe(card)
    }
    cards = next
    request()
  }

  const beforePrint = () => {
    printing = true
    if (frame !== null) window.cancelAnimationFrame(frame)
    frame = null
    stop()
  }
  const afterPrint = () => {
    printing = false
    request()
  }
  const mediaChanged = () => {
    if (media.matches) stop()
    else request()
  }
  media.addEventListener('change', mediaChanged)
  window.addEventListener('beforeprint', beforePrint)
  window.addEventListener('afterprint', afterPrint)
  window.addEventListener('resize', request)
  grids.set(element, {
    sync,
    dispose() {
      disposed = true
      observer?.disconnect()
      media.removeEventListener('change', mediaChanged)
      window.removeEventListener('beforeprint', beforePrint)
      window.removeEventListener('afterprint', afterPrint)
      window.removeEventListener('resize', request)
      if (frame !== null) window.cancelAnimationFrame(frame)
      stop()
      cards = []
    },
  })
  sync()
}

export default {
  mounted: start,
  updated(element) { grids.get(element)?.sync() },
  beforeUnmount(element) {
    grids.get(element)?.dispose()
    grids.delete(element)
  },
}
