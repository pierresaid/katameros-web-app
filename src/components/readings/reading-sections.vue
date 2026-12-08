    <template>
    <transition name="fade" mode="out-in">
        <v-container v-if="!readings.apiLoading || readings.sections" key="content" class="reading-shell"
            :class="{ 'reading-shell--wide': sideBySide }">
            <v-expansion-panels v-model="readings.panel" :multiple="true" variant="accordion" class="reading-panels">
                <v-expansion-panel v-for="(section, idx) in readings.sections" :key="section.id" :elevation="0">
                    <reading-section :section="section" :idx="idx" :next-title="readings.sections?.[idx + 1]?.title" />
                </v-expansion-panel>
            </v-expansion-panels>
        </v-container>
        <v-container v-else key="skeleton" class="reading-shell" aria-busy="true">
            <div class="reading-skeleton" v-for="i in 3" :key="i">
                <span class="reading-skeleton-dot" />
                <span class="reading-skeleton-lines">
                    <span class="reading-skeleton-line" />
                    <span class="reading-skeleton-line reading-skeleton-line--short" />
                </span>
            </div>
        </v-container>
    </transition>

</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useReadings } from '../../store/readings.js';
import ReadingSection from './reading-section.vue';

const readings = useReadings()

// Two languages side by side need the room of two reading columns
const sideBySide = computed(() => !!readings.secondLanguage && readings.secondLanguageDisplaySetting === 'side-by-side')
</script>

<style>
/* The readings keep a reading width: some 70 characters a line on a
   computer, the whole width on a phone. Side by side, two such columns. */
.reading-shell.v-container {
    max-width: 760px;
    padding-top: 20px;
}

.reading-shell--wide.v-container {
    max-width: 1280px;
}

/* Each service is a card of its own rather than one amber block: the
   cards stay quiet, and the open one reads as a page of the book */
.reading-panels.v-expansion-panels {
    gap: 12px;
}

/* Vuetify squares the joined corners of an accordion with !important rules
   of four classes: these cards are apart, all their corners round */
.reading-panels.v-expansion-panels > .v-expansion-panel.v-expansion-panel {
    border-radius: 18px !important;
    margin: 0 !important;
    background-color: rgb(var(--v-theme-surface));
    border: 1px solid rgba(var(--v-theme-on-surface), 0.09);
    transition: border-color 0.2s, box-shadow 0.2s;
}

.reading-panels > .v-expansion-panel::after {
    display: none;
}

.reading-panels > .v-expansion-panel--active {
    border-color: rgba(var(--v-theme-on-surface), 0.12);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px -12px rgba(0, 0, 0, 0.18);
}

.v-theme--dark .reading-panels > .v-expansion-panel--active {
    box-shadow: none;
    border-color: rgba(var(--v-theme-on-surface), 0.16);
}

.reading-skeleton {
    display: flex;
    align-items: center;
    gap: 16px;
    height: 84px;
    padding: 0 20px;
    margin-bottom: 12px;
    border-radius: 18px;
    border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
    animation: reading-skeleton-pulse 1.6s ease-in-out infinite;
}

.reading-skeleton-dot {
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background-color: rgba(var(--v-theme-on-surface), 0.08);
}

.reading-skeleton-lines {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1;
}

.reading-skeleton-line {
    height: 14px;
    width: 40%;
    border-radius: 7px;
    background-color: rgba(var(--v-theme-on-surface), 0.08);
}

.reading-skeleton-line--short {
    width: 62%;
    height: 10px;
}

@keyframes reading-skeleton-pulse {
    0%, 100% { opacity: 0.6; }
    50% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
    .reading-skeleton {
        animation: none;
        opacity: 0.7;
    }
}
</style>
