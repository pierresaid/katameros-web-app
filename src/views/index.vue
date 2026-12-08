<script setup lang="ts">
import { capitalize } from 'vue';
import ReadingSections from '../components/readings/reading-sections.vue';
import DatePickerDialog from '../components/date-picker-dialog.vue';
import { computed } from '@vue/reactivity';
import CopticCrossOutline from '../components/coptic-cross-outline.vue';
import OfflineBar from '../components/offline-bar.vue';
import { useReadings } from '@/store/readings';
import { getCopticMonth } from '@/helpers/copticMonth';
import { useMenu } from '@/store/menu';
import { useSeo } from '@/composables/useSeo';
import { useFeasts } from '@/store/feasts';

useSeo({ brandOnly: true });

const readings = useReadings();

const menu = useMenu()

let date = computed(() => new Intl.DateTimeFormat(readings.languageCode, { day: "numeric", month: "long", weekday: 'long' }).format(readings.date).split(' ').map(x => capitalize(x)).join(' '));
// "29 Hatour 1743": the year too, so the line reads as a date of its own
let copticDate = computed(() => {
    const [day, month, year] = readings.copticDate;
    return `${day} ${getCopticMonth(month ?? 1)} ${year}`;
});

const DAY_MS = 86400000;
function startOfDay(d: Date) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Both the build and the browser start on their own today: equal at
// hydration, so the button is drawn the same on both sides
const isToday = computed(() => +startOfDay(readings.date) === +startOfDay(new Date()));

function goToToday() {
    readings.date = startOfDay(new Date());
    readings.getReadings();
}

// The fast the day falls in, and which of its days it is. The calendar dialog
// already loads this year's fasts and last year's (the Nativity fast starts in
// November); nothing is asked for here.
const feasts = useFeasts();
const fast = computed(() => {
    const day = startOfDay(readings.date);
    const year = day.getFullYear();
    const periods = [...feasts.fastsForYear(year), ...feasts.fastsForYear(year - 1)];
    for (const period of periods) {
        const start = startOfDay(new Date(period.start));
        const end = startOfDay(new Date(period.end));
        if (period.name && start <= day && day <= end)
            return {
                name: period.name,
                day: Math.round((+day - +start) / DAY_MS) + 1,
                days: Math.round((+end - +start) / DAY_MS) + 1,
            };
    }
    return null;
});

function setDate(inc: number) {
    readings.date = new Date(readings.date.setDate(readings.date.getDate() + inc))
    readings.getReadings();
}
</script>

<template>
    <header class="day-hero" :class="{ 'is-loading': readings.preloading }">
        <h1 class="d-sr-only">{{ $t('seo.homeHeading') }}</h1>
        <CopticCrossOutline class="day-hero-cross" :animate="readings.preloading" />
        <div class="day-hero-date">
            <ClientOnly>
                <template #placeholder><span class="date-placeholder" aria-hidden="true">&nbsp;</span></template>
                {{ date }}
            </ClientOnly>
        </div>
        <div class="day-hero-coptic">
            <ClientOnly>
                <template #placeholder><span class="date-placeholder" aria-hidden="true">&nbsp;</span></template>
                {{ copticDate }}
            </ClientOnly>
        </div>

        <!-- What sets the day apart: its feast, the Sunday of the month, the
             fast it falls in. All of it arrives after the page is shown. -->
        <ClientOnly>
            <Transition name="fade">
                <div v-if="readings.title || readings.periodInfo || fast" class="day-hero-tags">
                    <span v-if="readings.title" class="day-tag day-tag--feast">
                        <v-icon icon="mdi-star-four-points" size="14" />
                        {{ readings.title }}
                    </span>
                    <span v-if="readings.periodInfo" class="day-tag">{{ readings.periodInfo }}</span>
                    <router-link v-if="fast" :to="{ name: 'feasts', params: { lang: readings.languageCode } }"
                        class="day-tag day-tag--fast">
                        {{ fast.name }}
                        <span class="day-tag-detail">· {{ $t('readings.dayOfFast', { n: fast.day, total: fast.days }) }}</span>
                    </router-link>
                </div>
            </Transition>
        </ClientOnly>

        <v-locale-provider :rtl="false" class="date-control-wrap">
            <div class="date-control">
                <v-btn icon="mdi-chevron-left" @click="setDate(-1)" variant="text"
                    :aria-label="$t('aria.prevDay')" />
                <v-btn variant="text" class="date-control-cal" prepend-icon="mdi-calendar-month-outline"
                    @click="menu.dateDialog = true" :aria-label="$t('aria.openDatePicker')">
                    {{ $t('date') }}
                </v-btn>
                <v-btn icon="mdi-chevron-right" @click="setDate(1)" variant="text"
                    :aria-label="$t('aria.nextDay')" />
                <DatePickerDialog v-model="menu.dateDialog" />
            </div>
            <ClientOnly>
                <Transition name="fade">
                    <v-btn v-if="!isToday" variant="tonal" color="primary" class="date-today" rounded="pill"
                        prepend-icon="mdi-calendar-today" @click="goToToday">
                        {{ $t('readings.today') }}
                    </v-btn>
                </Transition>
            </ClientOnly>
        </v-locale-provider>
    </header>
    <ReadingSections />

    <!-- The service failed: the red bar. The device is offline: a quiet pill,
         after a moment (see OFFLINE_DELAY in the store) -->
    <v-snackbar :model-value="readings.error && !readings.noConnection" color="red" :timeout="-1">
        {{ $t('error.loadingReadings') }}
        <template v-slot:actions>
            <v-btn variant="elevated" size="small" class="reload-btn" @click="readings.getReadings">
                {{ $t('reload') }}
            </v-btn>
        </template>
    </v-snackbar>
    <OfflineBar :show="readings.error && readings.noConnection" />
</template>

<style>
/* The day, as the head of the page: the cross, the date, the Coptic date
   and what sets the day apart, then the controls to move through the days.
   One centered column on every screen, so SSR and the client agree. */
.day-hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    max-width: 760px;
    margin: 0 auto;
    padding: 28px 16px 8px;
}

.day-hero .day-hero-cross {
    width: 84px;
    height: 84px;
    margin-bottom: 14px;
}

.day-hero-date {
    font-family: 'Suez one';
    font-size: clamp(1.75rem, 1.2rem + 2.4vw, 2.5rem);
    line-height: 1.15;
    letter-spacing: -0.01em;
    text-wrap: balance;
}

.day-hero-coptic {
    margin-top: 4px;
    font-size: 1.05rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: rgba(var(--v-theme-on-surface), 0.62);
}

.day-hero-tags {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 14px;
}

.day-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border-radius: 999px;
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.3;
    color: rgba(var(--v-theme-on-surface), 0.78);
    background-color: rgba(var(--v-theme-on-surface), 0.06);
}

.day-tag--feast {
    color: var(--feast-lord);
    background-color: color-mix(in srgb, var(--feast-lord) 12%, transparent);
}

.day-tag--fast {
    color: var(--fast-accent);
    background-color: var(--fast-accent-soft);
    transition: background-color 0.15s;
}

.day-tag--fast:hover {
    background-color: var(--fast-accent-hover);
}

.day-tag-detail {
    font-weight: 500;
    opacity: 0.85;
}

.date-control-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin-top: 18px;
}

/* One quiet pill grouping prev / calendar / next, matching the app's
   segmented controls; the calendar is the main action, so it carries a
   label and a slightly deeper wash */
.date-control {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border-radius: 999px;
    background-color: rgba(var(--v-theme-on-surface), 0.035);
    border: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}

.date-control .v-btn {
    border-radius: 999px;
}

.date-control .v-btn--icon {
    width: 44px;
    height: 44px;
}

.date-control-cal.v-btn {
    height: 44px;
    padding: 0 18px;
    font-weight: 600;
    background-color: rgba(var(--v-theme-on-surface), 0.05);
}

.v-theme--dark .date-control-cal.v-btn {
    background-color: rgba(var(--v-theme-on-surface), 0.08);
}

.date-today.v-btn {
    height: 44px;
    font-weight: 600;
}

/* The amber on the light page is too pale for text: a darker amber, same hue */
.v-theme--light .date-today.v-btn {
    color: #8a5a00 !important;
}

/* Inside the red bar the light theme gives this button a white label on
   its white background */
.reload-btn.v-theme--light {
    color: #c62828;
}


:root {
    font-synthesis: none;
    text-rendering: optimizeLegibility;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    -webkit-text-size-adjust: 100%;
}

.justify-center {
    justify-content: center;
}

.items-baseline {
    align-items: baseline;
}

.items-center {
    align-items: center;
}

.flex {
    display: flex;
}

.mx-a,
.mx-auto {
    margin-left: auto;
    margin-right: auto;
}

.p-u {
    position: unset !important;
}

a {
    text-decoration: none;
    color: inherit;
}
</style>