<template>
    <div class="subSection mb-10">
        <div class="subSection-ornament" aria-hidden="true"><span>✠</span></div>
        <h2 v-if="subSection.title" class="subSection-title">{{ subSection.title }}</h2>
        <div v-if="subSection.introduction" class="subSection-introduction" v-html="subSection.introduction.replace(/\n/g, '<br>')"></div>

        <!-- Side-by-side mode -->
        <template v-if="readings.secondLanguage && readings.secondLanguageDisplaySetting === 'side-by-side'">
            <div v-for="(reading, readingIdx) in subSection.readings" :key="reading.id || readingIdx" class="bilingual-row">
                <div class="primary-column">
                    <Reading :reading="reading" :section-idx="sectionIdx" :sub-section-idx="subSectionIdx" :reading-idx="readingIdx" />
                </div>
                <div class="secondary-column" :dir="secondLanguageDir">
                    <Reading v-if="getSecondLanguageReading(readingIdx)"
                        :reading="getSecondLanguageReading(readingIdx)!"
                        :section-idx="sectionIdx" :sub-section-idx="subSectionIdx" :reading-idx="readingIdx" />
                </div>
            </div>
        </template>

        <!-- Line-by-line mode or no second language -->
        <Reading v-else v-for="(reading, readingIdx) in subSection.readings" :key="reading.id || readingIdx"
            :reading="reading"
            :second-language-reading="readings.secondLanguage && readings.secondLanguageDisplaySetting === 'line-by-line' ? getSecondLanguageReading(readingIdx) : undefined"
            :section-idx="sectionIdx" :sub-section-idx="subSectionIdx" :reading-idx="readingIdx" />
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useMenu } from '../../store/menu';
import { useReadings } from '../../store/readings';
import { type SubSection, type Reading as ReadingType } from '../../types/readings.js';
import Reading from './reading.vue';
import { pairSecond } from '../../helpers/readingPairs';
import { languageDir } from '../../helpers/languages';

const props = defineProps<{
    subSection: SubSection,
    sectionIdx: number,
    subSectionIdx: number
}>();

const menu = useMenu();
const readings = useReadings();

// Get matching second language reading
const getSecondLanguageReading = (readingIdx: number): ReadingType | undefined => {
    if (!readings.secondLanguage || !readings.sections) {
        return undefined;
    }
    return pairSecond(readings.sections[props.sectionIdx], props.subSection, readingIdx, readings.secondSections).reading;
};

// Get text direction for second language
const secondLanguageDir = computed(() => languageDir(readings.secondLanguage));

const subSectionTitleBaseSize = 1.6;
const subSectionTitleSize  = computed(() => {
    return Number((menu.zoom * subSectionTitleBaseSize).toFixed(2));
});

const verseBaseSize = 1
const verseFontSize = computed(() => {
    return Number((menu.zoom * verseBaseSize).toFixed(2));
});

</script>

<style>
.subSection {
    scroll-margin-top: 80px;
}

/* A thin rule with a cross between the readings of a service, as in the
   printed lectionaries: the eye finds where one reading ends */
.subSection-ornament {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 8px auto 12px;
    max-width: 220px;
    color: rgb(var(--v-theme-primary));
    font-size: 1.1rem;
    line-height: 1;
}

.subSection-ornament::before,
.subSection-ornament::after {
    content: "";
    flex: 1;
    height: 1px;
    background: linear-gradient(to var(--ornament-fade, right), transparent, rgba(var(--v-theme-on-surface), 0.2));
}

.subSection-ornament::after {
    background: linear-gradient(to var(--ornament-fade, right), rgba(var(--v-theme-on-surface), 0.2), transparent);
}

.v-theme--light .subSection-ornament {
    color: #c79100;
}

/* The rubrics: in red, as the church books print them */
.subSection-introduction {
    color: var(--rubric);
    margin-top: 14px;
    margin-bottom: 18px;
    font-size: v-bind('verseFontSize + "rem"');
    line-height: 1.55;
    text-wrap: pretty;
}

.subSection-title {
    font-family: "Suez one";
    text-align: center;
    font-weight: 400;
    line-height: 1.2;
    margin-bottom: 4px;
    text-wrap: balance;
    font-size: v-bind('subSectionTitleSize + "rem"');
}

.reading {
    margin-top: 10px;
    margin-bottom: 36px;
}

/* Bilingual side-by-side layout */
.bilingual-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2rem;
    align-items: start;
}

.primary-column,
.secondary-column {
    min-width: 0; /* Prevent grid overflow */
}

.bilingual-row .reading {
    margin-bottom: 20px;
}
</style>