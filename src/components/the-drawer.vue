<script setup lang="ts">
import { useMenu } from '../store/menu.js';

import LangPicker from './lang-picker.vue';
import ThemePicker from './theme-picker.vue';
import SpacePicker from './space-picker.vue';
import BiblePicker from './bible-picker.vue';
import ZoomPicker from './zoom-picker.vue';
import SecondLangPicker from './second-lang-picker.vue';
import SecondLangDisplayMode from './second-lang-display-mode.vue';
import { useI18n } from 'vue-i18n';
import { computed, onMounted, ref, watch } from 'vue';
import { useReadings } from '@/store/readings.js';
import { hydrating } from '@/helpers/hydrating';
import { useCurrentLang } from '@/composables/useCurrentLang';
import { SYNAX_LANGS } from '@/consts/supportedLangs';
import { useDisplay } from 'vuetify';
import { useBackClose } from '@/composables/useBackClose';
import { COPY_HASH, presentSlideshow } from '@/helpers/slideshowScreens';
import { preloadSlideshow } from '@/helpers/loadSlideshow';
import { track } from '@/helpers/track';
import { useRouter } from 'vue-router';
const menu = useMenu()
const { mobile, width } = useDisplay()
useBackClose(() => menu.navOpen && mobile.value, () => { menu.navOpen = false })

// While a prerendered page is adopted (helpers/hydrating.ts), Vuetify starts as a
// small screen and measures the real one once the page is in place. Its drawer
// would take that for a window being widened and open by itself on a desktop:
// it follows the screen's size only after that first measure.
const measured = ref(!hydrating)
if (hydrating) {
    const stop = watch(width, () => {
        measured.value = true
        stop()
    })
}
const { t } = useI18n()
const readings = useReadings();
const lang = useCurrentLang();
const router = useRouter();

onMounted(preloadSlideshow)

function openSlideshow() {
    // The browser only allows fullscreen during the click itself, so ask now,
    // before the route changes. With a second screen, the slides go fullscreen
    // there and a copy opens on this screen (helpers/slideshowScreens.ts).
    void presentSlideshow(router.resolve({ name: 'slideshow', params: { lang: lang.value }, hash: COPY_HASH }).href)
    // The drawer is not shown in the slideshow: close it for the way back
    if (mobile.value)
        menu.navOpen = false
    track('slideshow-open')
}

const items = computed(() => {
    const m: { title: string, name: string, icon: string }[] = [
        { title: 'home', name: 'home', icon: 'mdi-book-open-page-variant' },
    ]
    if (SYNAX_LANGS.includes(lang.value))
        m.push({ title: 'synaxarium.title', name: 'synaxarium', icon: 'mdi-book-cross' })

    m.push({ title: 'feasts.title', name: 'feasts', icon: 'mdi-calendar-star' })
    m.push({ title: 'about', name: 'about', icon: 'mdi-information-outline' })
    m.push({ title: 'contact.contact', name: 'contact', icon: 'mdi-chat' })
    return m;
})
</script>


<template>
    <v-navigation-drawer v-model="menu.navOpen" order="2" width="290" :disable-resize-watcher="!measured">
        <div class="drawer-body">
            <v-list nav role="navigation" class="drawer-nav pa-0">
                <v-list-item v-for="item in items" :key="item.name"
                    :to="{ name: item.name, params: { lang } }"
                    :title="$t(item.title)" role="link"
                    :prepend-icon="item.icon" rounded="lg" />
            </v-list>

            <div role="group" :aria-label="t('aria.settings')">
                <div class="drawer-card">
                    <div class="drawer-card-row">
                        <lang-picker />
                    </div>
                    <div class="drawer-card-row">
                        <bible-picker />
                    </div>
                    <div class="drawer-card-row">
                        <second-lang-picker />
                        <second-lang-display-mode v-if="readings.secondLanguage !== null" class="mt-4" />
                    </div>
                </div>

                <div class="drawer-card">
                    <div class="drawer-card-row">
                        <zoom-picker />
                    </div>
                    <div class="drawer-card-row">
                        <theme-picker />
                    </div>
                    <div class="drawer-card-row">
                        <v-btn :to="{ name: 'slideshow', params: { lang } }" @click="openSlideshow" block
                            variant="text" prepend-icon="mdi-presentation-play" class="slideshow-btn">
                            {{ t('slideshow.title') }}
                        </v-btn>
                    </div>
                    <div class="drawer-card-row">
                        <space-picker />
                    </div>
                </div>
            </div>
        </div>
    </v-navigation-drawer>
</template>

<style scoped>
.drawer-body {
    padding: 12px 14px 28px;
}

.drawer-nav {
    margin-bottom: 10px;
}

/* Settings live in soft grouped cards with hairlines between rows */
.drawer-card {
    border-radius: 8px;
    background-color: rgba(var(--v-theme-on-surface), 0.03);
    border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
    margin-bottom: 12px;
}

.drawer-card-row {
    padding: 12px 14px;
}

.drawer-card-row+.drawer-card-row {
    border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}

/* A button among the settings: the same quiet wash as the toggles' track */
.slideshow-btn {
    background-color: rgba(var(--v-theme-on-surface), 0.06);
    border-radius: 10px;
    text-transform: none;
    letter-spacing: normal;
}
</style>
