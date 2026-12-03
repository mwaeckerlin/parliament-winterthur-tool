<template>
  <section class="pw-view-content pw-anleitung">
    <header class="pw-view-header">
      <h2 class="pw-view-title">Bedienungsanleitung</h2>
    </header>
    <!-- Das README des Projekts, als formatiertes Markdown gerendert — damit die
         Anleitung direkt im Tool auffindbar ist. -->
    <div ref="inhalt" class="pw-data-card pw-anleitung-inhalt" @click="verweisAnklicken" v-html="html" />
  </section>
</template>

<script>
import readmeText from '@readme'
import { imagePath } from '@nextcloud/router'
import { readmeZuHtml } from '../utils'

export default {
  name: 'Bedienungsanleitung',
  data() {
    return { html: readmeZuHtml(String(readmeText), { bildUrl: (name) => imagePath('parlwin', name) }) }
  },
  methods: {
    // Ein Verweis auf eine Überschrift des README springt dorthin, ohne die
    // Adresse der App zu ändern.
    verweisAnklicken(ereignis) {
      const verweis = ereignis.target.closest?.('a[href^="#"]')
      if (!verweis) return
      // markdown-it kodiert den Anker («%C3%BC» für «ü»); die Kennung der
      // Überschrift trägt das Zeichen selbst.
      let kennung = verweis.getAttribute('href').slice(1)
      try {
        kennung = decodeURIComponent(kennung)
      } catch {
        // Ein ungültig kodierter Anker bleibt, wie er ist, und trifft keine Überschrift.
      }
      const ziel = [...this.$refs.inhalt.querySelectorAll('[id]')].find((e) => e.id === kennung)
      if (!ziel) return
      ereignis.preventDefault()
      ziel.scrollIntoView?.()
    },
  },
}
</script>

<style scoped lang="scss">
.pw-anleitung-inhalt { padding: 1rem 1.25rem; line-height: 1.6; max-inline-size: 60rem; }
/* Titelregel: über einer Überschrift viel Abstand, darunter wenig. */
.pw-anleitung-inhalt :deep(h1) { font-size: 1.5rem; margin-block: 0 0.5rem; }
.pw-anleitung-inhalt :deep(h2) { font-size: 1.25rem; margin-block: 1.75rem 0.4rem; }
.pw-anleitung-inhalt :deep(h3) { font-size: 1.1rem; margin-block: 1.25rem 0.3rem; }
.pw-anleitung-inhalt :deep(h4) { font-size: 1rem; margin-block: 1rem 0.25rem; }
.pw-anleitung-inhalt :deep(p) { margin-block: 0.5rem 0; }
.pw-anleitung-inhalt :deep(ul), .pw-anleitung-inhalt :deep(ol) { margin-block: 0.4rem; padding-inline-start: 1.5rem; }
.pw-anleitung-inhalt :deep(a) { color: var(--color-primary-element); }
.pw-anleitung-inhalt :deep(code) { background: var(--pw-surface-soft); padding: 0.05rem 0.3rem; border-radius: var(--pw-radius-small); }
.pw-anleitung-inhalt :deep(pre) { overflow-x: auto; background: var(--pw-surface-soft); padding: 0.6rem 0.8rem; border-radius: var(--pw-radius-small); }
.pw-anleitung-inhalt :deep(pre) code { background: none; padding: 0; }
</style>
