/** The slideshow's page: the only one that is not in the app's main file. */
export const loadSlideshow = () => import('@/views/slideshow.vue');

/**
 * Loads the slideshow ahead of the click, once the page is in place. After a
 * new version is published, the page a visitor has open still asks for its own
 * version's files, but the service worker replaces the saved ones within
 * seconds and the host only has the new ones: the slideshow button went
 * fullscreen and stayed on the readings.
 */
export function preloadSlideshow() {
    // Not loaded: the click tries again, then main.ts opens the page itself
    const load = () => { loadSlideshow().catch(() => { }); };
    // Safari has no requestIdleCallback
    if (typeof window.requestIdleCallback === 'function')
        window.requestIdleCallback(load, { timeout: 2000 });
    else
        setTimeout(load, 500);
}
