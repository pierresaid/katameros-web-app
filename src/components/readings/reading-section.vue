<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { scrollProgressive, scrollToId, scrollToSection } from '../../helpers/scrollTo.js';
import { displayRef } from '../../helpers/readingPairs';
import { useReadings } from '../../store/readings.js';
import { type Section, type SubSection } from '../../types/readings.js';
import ReadingSubsection from './reading-subsection.vue';

const props = defineProps<{
    section: Section,
    idx: number,
    // The title of the service that follows, for the button at the end
    nextTitle?: string,
}>();

function menuItemClick(index: number) {
    scrollToId(`sub-section-${props.idx}-${index}`);
}

function sectionTitleClick(idx: number) {
    if (readings.panel.includes(idx))
        scrollProgressive(idx);

}

function goToNext() {
    scrollToSection(props.idx + 1);
}

function backToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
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

// The time of day of each service (SectionType in the API): evening, morning,
// the Liturgy, and the hours of Holy Week
const SECTION_ICONS: Record<number, string> = {
    1: 'mdi-weather-sunset',
    2: 'mdi-white-balance-sunny',
    3: 'mdi-cross',
    9: 'mdi-weather-night',
    10: 'mdi-weather-night',
    11: 'mdi-weather-night',
    12: 'mdi-weather-night',
    13: 'mdi-weather-night',
};
const icon = computed(() => SECTION_ICONS[props.section.id] ?? 'mdi-clock-outline');

const PSALM_AND_GOSPEL = 1;
const PROPHECY = 2;
const SYNAXARIUM = 10;

function bookOf(subSection: SubSection) {
    return subSection.readings[0]?.passages?.[0]?.bookTranslation ?? '';
}

// The line under a service's title, to know what it holds before opening it:
// the Gospel's reference, the books of the epistles and prophecies, the
// synaxarium by its name
function summaryPart(subSection: SubSection): string {
    if (subSection.id === PSALM_AND_GOSPEL)
        return displayRef(subSection.readings[subSection.readings.length - 1]?.passages);
    if (subSection.id === SYNAXARIUM)
        return subSection.title;
    if (subSection.id === PROPHECY)
        return [...new Set(subSection.readings.map(r => r.passages?.[0]?.bookTranslation).filter(Boolean))].join(' · ');
    return bookOf(subSection) || subSection.title;
}

// The space before each dot does not break: a wrapped line never starts with one
const summary = computed(() => props.section.subSections.map(summaryPart).filter(Boolean).join('\u00a0· '));

// What each entry of the contents leads to: its references, or the saints of the day
function contentsDetail(subSection: SubSection): string {
    if (subSection.id === SYNAXARIUM)
        return subSection.readings.map(r => r.title?.trim()).filter(Boolean).join(' · ');
    return subSection.readings.map(r => displayRef(r.passages)).filter(Boolean).join(' · ');
}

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
    const words = (props.section.title ?? '').split(/\s+/);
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
    <v-expansion-panel-title :id="`section-${idx}`" class="section-head" @click="sectionTitleClick(idx)">
        <span class="section-medallion" aria-hidden="true">
            <v-icon :icon="icon" size="22" />
        </span>
        <span class="section-head-text">
            <h2 ref="titleEl" class="section-title"
                :style="widestWordEm ? { '--widest-word': widestWordEm } : undefined">
                {{ section.title }}
            </h2>
            <span v-if="summary" class="section-summary">{{ summary }}</span>
        </span>
    </v-expansion-panel-title>
    <v-expansion-panel-text v-intersect="onIntersect">
        <nav v-if="section.subSections.length > 1" class="section-contents" :aria-label="section.title">
            <button v-for="(subSection, index) in section.subSections" :key="index" type="button"
                class="section-contents-item" @click="menuItemClick(index)">
                <span class="section-contents-text">
                    <span class="section-contents-title">
                        {{ subSection.title || bookOf(subSection) }}
                    </span>
                    <span class="section-contents-detail">{{ contentsDetail(subSection) }}</span>
                </span>
                <v-icon icon="mdi-chevron-down" size="20" class="section-contents-icon" />
            </button>
        </nav>
        <div v-else class="my-4" />

        <ReadingSubsection v-for="(item, index) in section.subSections" :id="`sub-section-${idx}-${index}`"
            :sub-section="item" :section-idx="idx" :sub-section-idx="index" />

        <div class="section-end">
            <v-btn v-if="nextTitle" variant="tonal" rounded="pill" size="large" class="section-end-btn"
                append-icon="mdi-arrow-down" @click="goToNext">
                {{ $t('readings.next', { section: nextTitle }) }}
            </v-btn>
            <v-btn v-else variant="text" rounded="pill" class="section-end-btn" prepend-icon="mdi-arrow-up"
                @click="backToTop">
                {{ $t('readings.backToTop') }}
            </v-btn>
        </div>
    </v-expansion-panel-text>
</template>


<style>
.v-expansion-panel-title.section-head {
    min-height: 84px;
    padding: 16px 20px;
    gap: 16px;
    border-radius: inherit;
}

.v-expansion-panel--active > .v-expansion-panel-title.section-head {
    min-height: 84px;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
}

/* A soft hover in the card's own color, instead of a grey slab */
.section-head .v-expansion-panel-title__overlay {
    background-color: rgb(var(--v-theme-on-surface));
}

.section-head:hover .v-expansion-panel-title__overlay {
    opacity: 0.03;
}

.section-head .v-expansion-panel-title__icon .v-icon {
    opacity: 0.55;
}

.section-medallion {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    color: #4a3500;
    background-color: rgb(var(--v-theme-primary));
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.06);
}

.section-head-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
}

.section-head .section-title {
    font-family: "Suez One";
    font-weight: 400;
    font-size: 1.5rem;
    line-height: 1.2;
    margin: 0;
    color: rgb(var(--v-theme-on-surface));
    overflow-wrap: break-word;
}

.section-summary {
    font-size: 0.875rem;
    line-height: 1.35;
    color: rgba(var(--v-theme-on-surface), 0.6);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}

/* Phones: the title shrinks only when its widest word (--widest-word, set
   in the script) can't fit the line. 170px: the page's and the card's
   padding, the medallion, the arrow, and a little room to spare. */
@media (max-width: 599px) {
    .section-head .section-title {
        font-size: min(1.5rem, calc((100vw - 170px) / var(--widest-word, 0.01)));
    }

    .v-expansion-panel-title.section-head {
        padding: 14px 16px;
        gap: 14px;
    }
}

/* The contents of an open service: each entry with what it leads to */
.section-contents {
    display: flex;
    flex-direction: column;
    margin: 8px 0 28px;
    border-radius: 14px;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
    overflow: hidden;
}

.section-contents-item {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    text-align: start;
    color: inherit;
    font: inherit;
    background: none;
    border: 0;
    cursor: pointer;
    transition: background-color 0.15s;
}

.section-contents-item + .section-contents-item {
    border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.section-contents-item:hover {
    background-color: rgba(var(--v-theme-on-surface), 0.04);
}

.section-contents-item:focus-visible {
    outline: 2px solid rgb(var(--v-theme-primary));
    outline-offset: -2px;
}

.section-contents-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
}

.section-contents-title {
    font-weight: 700;
    font-size: 1rem;
}

.section-contents-detail {
    font-size: 0.875rem;
    color: rgba(var(--v-theme-on-surface), 0.62);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.section-contents-icon {
    flex: none;
    opacity: 0.45;
}

.section-end {
    display: flex;
    justify-content: center;
    padding: 8px 0 12px;
}

.section-end-btn.v-btn {
    font-weight: 600;
}

.v-expansion-panel-content__wrap {
    padding: 12px !important;
}
</style>
