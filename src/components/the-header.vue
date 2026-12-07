<script setup lang="ts">
import { useRoute } from 'vue-router';
import { useMenu } from '../store/menu';
import { useReadings } from '../store/readings';
import CurrentReading from './current-reading.vue';
import LangPickerSmall from './lang-picker-small.vue';
import { useDisplay } from 'vuetify';
import { useCurrentLang } from '@/composables/useCurrentLang';

const readings = useReadings()
const menu = useMenu()
const { xs } = useDisplay()
const route = useRoute();
const lang = useCurrentLang();
</script>


<template>
    <v-app-bar color="primary" class="header-main">
        <template v-slot:prepend>
            <v-app-bar-nav-icon @click="menu.navOpen = !menu.navOpen"
                :aria-label="$t('aria.toggleNav')" />
        </template>
        <v-app-bar-title style="display: flex; margin-left: 0px;">
            <router-link :to="{ name: 'home', params: { lang } }" aria-label="Katameros">
                <!-- Not a heading: search engines were surfacing the logo as a
                     page title. The link's label reads it out. -->
                <span class="coptic kt" aria-hidden="true">Ⲕⲁⲧⲁⲙⲉⲣⲟⲥ</span>
            </router-link>
        </v-app-bar-title>

        <template v-slot:append>
            <Transition v-if="xs && route.name === 'home'" name="fade" mode="out-in">
                <div v-if="readings.currentSection">
                    <CurrentReading />
                </div>
                <div v-else>
                    <LangPickerSmall />
                </div>
            </Transition>
            <div v-else class="flex">
                <CurrentReading v-if="route.name === 'home'" />
                <LangPickerSmall />
            </div>
        </template>
    </v-app-bar>
</template>

<style>
.fade-enter-active {
    transition: all 0.3s ease-out;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}

@media (max-width: 376px) {
    #app .v-toolbar__prepend+.v-toolbar-title {
        padding-inline-start: 5px;

    }
}
</style>
