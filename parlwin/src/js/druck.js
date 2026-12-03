import { lokalisiereZeitstempel } from './zeitstempel'

const drucken = () => {
  lokalisiereZeitstempel()
  window.print()
}

lokalisiereZeitstempel()
window.addEventListener('beforeprint', () => lokalisiereZeitstempel())
window.addEventListener('load', () => {
  let gedruckt = false
  const automatischDrucken = () => {
    if (gedruckt) return
    gedruckt = true
    drucken()
  }
  if (document.fonts?.ready) document.fonts.ready.then(automatischDrucken)
  setTimeout(automatischDrucken, 500)
})
document.getElementById('druck-knopf')?.addEventListener('click', drucken)
