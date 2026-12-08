<script setup lang="ts">
import { useTheme } from 'vuetify';
import { Capacitor } from '@capacitor/core';
import Notif from './components/notif.vue';
import FeastDetailSheet from './components/feast-detail-sheet.vue';
import TheDrawer from './components/the-drawer.vue';
import TheHeader from './components/the-header.vue';
import { useMenu } from './store/menu';
import { computed, onMounted, watch } from 'vue';
import { useReadings } from './store/readings';
import { useRoute, useRouter } from 'vue-router';
import { track } from './helpers/track';
import LANGUAGES from './consts/languages';
import { useHead } from '@unhead/vue';
import { useCurrentLang } from './composables/useCurrentLang';
import { RTL_LANGS } from './consts/supportedLangs';
import { enableKeepAwake } from './helpers/keepAwake';
import { setupAndroidBackButton } from './helpers/androidBack';

const route = useRoute()
const router = useRouter()
// While the browser adopts a prerendered page, the saved settings are read once
// that page is in place (helpers/hydrating.ts). Their stores are created here so
// that this moment is this component's, before its own onMounted below.
useMenu()
useReadings()
const currentLang = useCurrentLang()
const currentDir = computed(() => RTL_LANGS.has(currentLang.value) ? 'rtl' : 'ltr')
// The slideshow takes the whole screen: no header, no menu
const immersive = computed(() => !!route.meta.immersive)

useHead({
  htmlAttrs: {
    lang: currentLang,
    dir: currentDir,
  },
  // Arabic text has its own face, which the browser only asks for once the
  // stylesheet has arrived and the text is laid out. Asked for from the page
  // itself, it is there for the first paint.
  link: () => currentLang.value === 'ar'
    ? [{ rel: 'preload', as: 'font', type: 'font/ttf', href: '/fonts/ScheherazadeNew-Regular.ttf', crossorigin: 'anonymous' }]
    : [],
})

onMounted(() => {
  const readings = useReadings()
  const menu = useMenu()
  const theme = useTheme()

  // Keep the screen awake while the native app is open (no-op on web).
  enableKeepAwake()

  // Android back button: closes sheets, dialogs and the drawer before leaving a page.
  setupAndroidBackButton(router)

  function syncLanguage() {
    const code = route.params.lang as string | undefined
    if (!code) return
    const langId = Object.values(LANGUAGES).find(l => l.code === code)?.id
    if (langId && readings.language !== langId) {
      // Choosing the second language as the main one swaps the two, instead
      // of showing the same language twice
      if (readings.secondLanguage === langId)
        readings.secondLanguage = readings.language
      readings.language = langId
    }
  }

  const dateParam = route.query.date
  if (typeof dateParam === 'string') {
    const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(dateParam)
    if (match) {
      const day = Number(match[1])
      const month = Number(match[2])
      const year = Number(match[3])
      const parsed = new Date(year, month - 1, day)
      if (parsed.getDate() === day && parsed.getMonth() === month - 1) {
        readings.date = parsed
      }
    }
  }

  // The offline downloads (every reading of the coming months, every
  // synaxarium story) start where the readings are read: on every screen of
  // the phone app, and on the website's readings page and slideshow. A
  // visitor who came for one story or the About page downloads none of them.
  const readsReadings = () => Capacitor.isNativePlatform() || route.name === 'home' || route.name === 'slideshow'
  if (readsReadings())
    readings.startOfflineDownloads()
  watch(() => route.name, () => {
    if (readsReadings())
      readings.startOfflineDownloads()
  })

  syncLanguage()
  if (route.params.lang) {
    readings.getReadings()
    track(route.params.lang as string)
  }

  watch(() => route.params.lang, (newLang, oldLang) => {
    if (!newLang || newLang === oldLang) return
    syncLanguage()
    readings.getReadings()
    track('language-change', { lang: newLang as string })
  })

  // The boot script in index.html stamps v-theme--dark/light on <html> before
  // hydration to avoid a theme flash; keep that class in sync on runtime
  // switches too — the cross swap and the :root token overrides key off the
  // ancestor class, so a stale one leaves dark styling on a light app.
  function applyTheme() {
    theme.change(menu.theme)
    const root = document.documentElement
    root.classList.remove('v-theme--dark', 'v-theme--light')
    root.classList.add(`v-theme--${menu.theme}`)
  }
  applyTheme()
  watch(menu, applyTheme)
})
</script>

<template>
  <v-app>
    <the-header v-if="!immersive" />
    <the-drawer v-if="!immersive" />
    <v-main>
      <router-view></router-view>
    </v-main>
    <notif />
    <feast-detail-sheet />
  </v-app>
</template>

<style>
/* Body font shortlist:
   - "Atkinson Hyperlegible Next" (active). Sized up via size-adjust: 108% on
     its @font-face blocks: the glyphs render larger everywhere (verses, titles,
     UI) while every CSS font-size and the other faces stay untouched.
   - "Source Sans 3" (saved option: liked)
   - Serifs tried and not picked: Literata, Source Serif 4, Gentium Book Plus */
:root {
  --primary-color: #FFC107;
  /* Warm neutral (taupe) for the feast markers, lists and page,
     so the amber primary stays the only real accent */
  --feast-accent: #79695c;
  --feast-accent-soft: rgba(121, 105, 92, 0.09);
  /* Liturgical feast-category colors (see consts/feastCategories.ts): red
     for the Lord's feasts, blue for the Virgin, green for church
     celebrations. Both theme trios pass the categorical checks (CVD
     separation, chroma, contrast) on their surface. Fasting periods are
     teal — carried by washes and swatches, never dots, so it does not
     need dot-level separation from the blue. */
  --feast-lord: #b23c35;
  --feast-marian: #3d6ea5;
  --feast-church: #3f7d45;
  --fast-accent: #11808f;
  --fast-accent-soft: rgba(17, 128, 143, 0.16);
  --fast-accent-hover: rgba(17, 128, 143, 0.22);
  --fast-accent-border: rgba(17, 128, 143, 0.45);
  /* The rubrics (introductions and conclusions of the readings), in the red
     of the church books: 5.6:1 on white */
  --rubric: #c0362c;
}

.v-theme--dark {
  --feast-accent: #b3a08f;
  --feast-accent-soft: rgba(179, 160, 143, 0.13);
  --feast-lord: #d95f53;
  --feast-marian: #5697dd;
  --feast-church: #4aa658;
  --fast-accent: #3fb0bf;
  --fast-accent-soft: rgba(63, 176, 191, 0.22);
  --fast-accent-hover: rgba(63, 176, 191, 0.30);
  --fast-accent-border: rgba(63, 176, 191, 0.55);
  --rubric: #ff7a6e;
}

@font-face {
  font-family: "Avva Shenouda";
  src: url("/fonts/Avva_Shenouda.ttf");
}

@font-face {
  font-family: "Suez One";
  src: url("/fonts/SuezOne-Regular.ttf");
}

@font-face {
  font-family: "ScheherazadeNew";
  src: url("/fonts/ScheherazadeNew-Regular.ttf");
}

@font-face {
  font-family: "Source Sans 3";
  src: url("/fonts/SourceSans3-Latin.woff2") format("woff2");
  font-weight: 200 900;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: "Source Sans 3";
  src: url("/fonts/SourceSans3-LatinExt.woff2") format("woff2");
  font-weight: 200 900;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: "Source Sans 3";
  src: url("/fonts/SourceSans3-Italic-Latin.woff2") format("woff2");
  font-weight: 200 900;
  font-style: italic;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: "Source Sans 3";
  src: url("/fonts/SourceSans3-Italic-LatinExt.woff2") format("woff2");
  font-weight: 200 900;
  font-style: italic;
  font-display: swap;
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: "Atkinson Hyperlegible Next";
  src: url("/fonts/AtkinsonNext-Latin.woff2") format("woff2");
  font-weight: 200 800;
  font-style: normal;
  font-display: swap;
  size-adjust: 108%;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: "Atkinson Hyperlegible Next";
  src: url("/fonts/AtkinsonNext-LatinExt.woff2") format("woff2");
  font-weight: 200 800;
  font-style: normal;
  font-display: swap;
  size-adjust: 108%;
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: "Atkinson Hyperlegible Next";
  src: url("/fonts/AtkinsonNext-Italic-Latin.woff2") format("woff2");
  font-weight: 200 800;
  font-style: italic;
  font-display: swap;
  size-adjust: 108%;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: "Atkinson Hyperlegible Next";
  src: url("/fonts/AtkinsonNext-Italic-LatinExt.woff2") format("woff2");
  font-weight: 200 800;
  font-style: italic;
  font-display: swap;
  size-adjust: 108%;
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}


.coptic {
  font-family: "Avva Shenouda";
}

.kt {
  display: inline-block;
  font-size: 1.4em;
  font-weight: bold;
  height: 44px;
  margin-top: 15px;
}

a { text-decoration: none;
color: inherit;
}

/* iOS reads two fast taps on the same control (e.g. the zoom stepper) as
   the double-tap page-zoom gesture, even with user-scalable=no. This
   disables only that gesture on controls; pinch zoom and double-tap zoom
   on reading content stay available. */
button, a, input, textarea, select, [role="button"] {
  touch-action: manipulation;
}

/* The app-wide body face, on every page. Vuetify says Roboto on html, and
   the overlay container (dialogs, menus, snackbars) mounts OUTSIDE
   .v-application, so all three roots must carry the family. Arabic glyphs
   fall through to ScheherazadeNew; the RTL overrides below still win
   through their !important. Display faces (Suez One, Avva Shenouda) and
   the mdi icon font set their own family on more specific selectors. */
html,
.v-application,
.v-overlay-container {
  font-family: "Atkinson Hyperlegible Next", "ScheherazadeNew", sans-serif !important;
}

/* Vuetify's typography utility classes (e.g. the synaxarium
   title/description) hardcode Roboto directly on the element, which beats
   the inherited app font */
:is(.v-application, .v-overlay-container) :is(.text-h1, .text-h2, .text-h3,
.text-h4, .text-h5, .text-h6, .text-subtitle-1, .text-subtitle-2,
.text-body-1, .text-body-2, .text-button, .text-caption, .text-overline) {
  font-family: "Atkinson Hyperlegible Next", "ScheherazadeNew", sans-serif !important;
}

.v-locale--is-rtl .subSection-introduction,
.v-locale--is-rtl .ref,
.v-locale--is-rtl .verse-text,
.v-locale--is-rtl .section-title,
.v-locale--is-rtl .introduction,
.v-locale--is-rtl .subSection-title,
.v-locale--is-rtl .section-contents-item,
.v-locale--is-rtl .reading-conclusion {
  font-family: "ScheherazadeNew", "Raleway" !important;
}

/* Override Arabic font for LTR secondary language text */
.v-locale--is-rtl [dir="ltr"] .subSection-introduction,
.v-locale--is-rtl [dir="ltr"] .ref,
.v-locale--is-rtl [dir="ltr"] .verse-text,
.v-locale--is-rtl [dir="ltr"] .section-title,
.v-locale--is-rtl [dir="ltr"] .introduction,
.v-locale--is-rtl [dir="ltr"] .subSection-title,
.v-locale--is-rtl [dir="ltr"] .reading-conclusion,
.v-locale--is-rtl .verse-text[dir="ltr"],
.v-locale--is-rtl .introduction[dir="ltr"],
.v-locale--is-rtl .reading-introduction[dir="ltr"],
.v-locale--is-rtl .reading-conclusion[dir="ltr"] {
  font-family: inherit !important;
  font-style: italic;
}

/* Safe area insets for landscape mode (notch on left/right) */
.v-main {
  padding-left: env(safe-area-inset-left) !important;
  padding-right: env(safe-area-inset-right) !important;
  /* Bake the v-app-bar offset so SSR HTML doesn't render content under the fixed header
     before Vuetify's layout composable runs on the client. */
  padding-top: 64px !important;
}

.v-expansion-panel-text__wrapper {
  padding: 8px 18px 16px !important;
}

/* The open service reads as a page: a little more margin on wider screens */
@media (min-width: 600px) {
  .reading-panels .v-expansion-panel-text__wrapper {
    padding: 8px 32px 20px !important;
  }
}

.v-locale--is-rtl .subSection-ornament {
  --ornament-fade: left;
}

/* Buttons in sentence case, as the rest of the text: Material's capitals
   and wide tracking read as shouting next to the readings */
.v-btn.v-btn {
  text-transform: none;
  letter-spacing: 0.005em;
}


@media (max-width: 768px) {
  .v-container {
    /* Your mobile styles */
    padding: 8px;
  }

}
</style>
