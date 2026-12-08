<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useDisplay } from 'vuetify';
import { scrollProgressive, scrollToId, scrollToSection } from '../../helpers/scrollTo.js';
import { displayRef } from '../../helpers/readingPairs';
import { useReadings } from '../../store/readings.js';
import { type Section } from '../../types/readings.js';
import ReadingSubsection from './reading-subsection.vue';

const props = defineProps<{
    section: Section,
    idx: number,
    // The title of the service that follows, for the button at its end
    nextTitle?: string,
}>();

// The service's Gospel, under its title: what it holds, before opening it
// (SubSectionType in the API: 1 Psalm & Gospel, 7 Gospel)
const gospelRef = computed(() => {
    const gospels = props.section.subSections.filter(s => s.id === 1 || s.id === 7);
    const last = gospels[gospels.length - 1];
    return displayRef(last?.readings[last.readings.length - 1]?.passages);
});

// What each entry of the menu leads to: its references, or the saints of the day
function subSectionDetail(subSection: Section['subSections'][number]): string {
    if (subSection.id === 10)
        return subSection.readings.map(r => r.title?.trim()).filter(Boolean).join(' · ');
    return subSection.readings.map(r => displayRef(r.passages)).filter(Boolean).join(' · ');
}

function goToNext() {
    scrollToSection(props.idx + 1);
}

function backToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function menuItemClick(index: number) {
    scrollToId(`sub-section-${props.idx}-${index}`);
}

function sectionTitleClick(idx: number) {
    if (readings.panel.includes(idx))
        scrollProgressive(idx);

}

const readings = useReadings();
function onIntersect(visible: Boolean) {
    if (visible) {
        if (readings.panel.find(x => x === props.idx) !== undefined) {
            if (readings.visibleSections.find(x => x === props.idx) === undefined) {
                readings.visibleSections.push(props.idx);
            }
        }
    }
    else {
        if (readings.visibleSections.find(x => x === props.idx) !== undefined) {
            readings.visibleSections.splice(readings.visibleSections.findIndex(x => x === props.idx), 1);
        }
    }

}

const { xs } = useDisplay();

// A word wider than a phone's line (German "Morgenweihrauchopfer", Dutch
// "Eucharistieviering") would break mid-word. The widest word is measured
// here, in em of the title's font; the CSS turns it into the size that fits
// the screen, so the title only shrinks as much as that word needs.
const titleEl = ref<HTMLElement | null>(null);
const widestWordEm = ref(0);

function titleFont(el: HTMLElement) {
    const style = getComputedStyle(el);
    return `${style.fontWeight} 100px ${style.fontFamily}`;
}

function measureTitle() {
    const el = titleEl.value;
    const ctx = el && document.createElement('canvas').getContext('2d');
    if (!el || !ctx) return;
    ctx.font = titleFont(el);
    const words = (props.section.title ?? '').toLocaleUpperCase().split(/\s+/);
    widestWordEm.value = Math.max(0, ...words.map(word => ctx.measureText(word).width / 100));
}

onMounted(() => {
    measureTitle();
    // Again once the title's font is loaded: on a first visit the measure
    // above used a fallback font
    if (titleEl.value)
        document.fonts?.load(titleFont(titleEl.value)).then(measureTitle).catch(() => { });
});
watch(() => props.section.title, measureTitle, { flush: 'post' });

</script>

<template>
    <v-expansion-panel-title color="primary" :id="`section-${idx}`" @click="sectionTitleClick(idx)"Subsection menu>
        <div class="section-head-text">
            <h2 ref="titleEl" class="section-title" style="word-wrap: break-word;"
                :class="{ 'condensed': section.title?.length > 20 && xs }"
                :style="widestWordEm ? { '--widest-word': widestWordEm } : undefined">
                    {{ section.title }}
            </h2>
            <div v-if="gospelRef" class="section-subtitle">{{ gospelRef }}</div>
        </div>
    </v-expansion-panel-title>
    <v-expansion-panel-text v-intersect="onIntersect">
        <div v-if="section.subSections.length > 1" class="d-flex justify-center my-4 mt-4 mx-4 flex-column">
            <v-btn v-for="(subSection, index) in section.subSections" :key="index" variant="tonal" size="large"
                @click="menuItemClick(index)" class="sub-section-link">
                <span class="sub-section-link-title">
                    {{ subSection.title || subSection.readings[0]?.passages?.[0]?.bookTranslation }}
                </span>
                <span v-if="subSectionDetail(subSection)" class="sub-section-link-detail">{{ subSectionDetail(subSection) }}</span>
            </v-btn>
        </div>
        <div v-else class="my-4" />

        <ReadingSubsection v-for="(item, index) in section.subSections" :id="`sub-section-${idx}-${index}`"
            :sub-section="item" :section-idx="idx" :sub-section-idx="index" />

        <!-- Finished a service: on to the next one, without scrolling back up to open it -->
        <div class="section-end">
            <v-btn v-if="nextTitle" variant="tonal" size="large" append-icon="mdi-arrow-down" @click="goToNext">
                {{ $t('readings.next', { section: nextTitle }) }}
            </v-btn>
            <v-btn v-else variant="text" prepend-icon="mdi-arrow-up" @click="backToTop">
                {{ $t('readings.backToTop') }}
            </v-btn>
        </div>
    </v-expansion-panel-text>
</template>


<style>
.section-title.condensed {
    font-size: 1.3em !important;
}

.v-expansion-panel-title:hover {
    background-color: #e0e0e0;
}

.section-head-text {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    min-width: 0;
}

.section-subtitle {
    margin-top: 2px;
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.3;
    color: rgba(0, 0, 0, 0.62);
    text-align: center;
}

/* Each entry of the menu with what it leads to, on a second line */
.v-btn.sub-section-link {
    height: auto;
    min-height: 52px;
    padding-top: 8px;
    padding-bottom: 8px;
}

.sub-section-link .v-btn__content {
    flex-direction: column;
    gap: 2px;
    white-space: normal;
    width: 100%;
    min-width: 0;
}

.sub-section-link-title {
    max-width: 100%;
}

.sub-section-link-detail {
    display: block;
    max-width: 100%;
    font-size: 0.8rem;
    font-weight: 500;
    text-transform: none;
    letter-spacing: normal;
    opacity: 0.7;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.section-end {
    display: flex;
    justify-content: center;
    margin: 8px 0 12px;
}
.v-expansion-panel-title .section-title {
    font-family: "Suez One";
    width: 100%;
    margin-left: auto;
    margin-right: auto;
    text-transform: uppercase;
    font-weight: 300;
    font-size: 2em;
    color: black;
    text-align: center
}

/* Phones: the title shrinks only when its widest word (--widest-word, set
   in the script) can't fit the line. 100px: the page's and the panel's
   padding, the arrow, and a little room to spare. */
@media (max-width: 599px) {
    .v-expansion-panel-title .section-title {
        font-size: min(2em, calc((100vw - 100px) / var(--widest-word, 0.01)));
    }

    .section-title.condensed {
        font-size: min(1.3em, calc((100vw - 100px) / var(--widest-word, 0.01))) !important;
    }
}

.sub-section-link {
    border-radius: 0px;
    border-bottom-width: 0;
}

.sub-section-link:first-child {
    border-radius: 4px 4px 0 0;
}

.sub-section-link:last-child {
    border-radius: 0 0 4px 4px;
    border-bottom-width: 1px;
}

.v-expansion-panels .v-expansion-panel-header .v-expansion-panel-header__icon .v-icon {
    color: black !important;
}

.v-expansion-panel-content__wrap {
    padding: 12px !important;
}

.v-expansion-panel-title {
    min-height: 64px;
}

/* With the Gospel under the title, the bar takes the room it needs */
.v-expansion-panel-title:has(.section-subtitle) {
    height: auto;
    padding-top: 12px;
    padding-bottom: 12px;
}


.sub-section-link:not(:last-child, :first-child) {
    border-radius: 0px !important;
}

.v-theme--dark .v-btn.sub-section-link {
    border: 1px solid #9c9c9c;
    border-top: none;
}

.v-theme--dark .v-btn.sub-section-link:first-child {
    border-top: 1px solid #9c9c9c;
}
</style>