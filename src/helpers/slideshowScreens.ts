import type { SlideUnit } from './slideshow';
import type { Slide, SlideLangs } from '../composables/useSlidePagination';
import { canFullscreen, enterFullscreen } from './fullscreen';

// A computer with a second screen (a projector, a TV) that extends the desktop:
// the slideshow goes fullscreen on that screen, and a second window, the copy,
// shows the very same slides on the main screen (no presenter view). The Window
// Management API places them (Chrome and Edge); the browser asks once for the
// right to. Elsewhere the slideshow goes fullscreen where the page is, as before.

/** A screen as the Window Management API describes it. */
interface ScreenDetailed extends Screen {
    readonly availLeft: number;
    readonly availTop: number;
    readonly isPrimary: boolean;
    readonly isInternal: boolean;
}

interface ScreenDetails {
    readonly screens: readonly ScreenDetailed[];
    readonly currentScreen: ScreenDetailed;
}

type ScreensWindow = Window & { getScreenDetails?: () => Promise<ScreenDetails> };

/** At the end of the copy's address: what makes the slideshow page a copy. */
export const COPY_HASH = '#copy';

/** What the copy needs to draw the slides of the second screen. */
export interface ShownSlides {
    units: SlideUnit[];
    slides: Slide[];
    starts: number[];
    langs: SlideLangs;
    zoom: number;
    /** The slideshow's size on the second screen, in CSS pixels: the copy draws it at that size, scaled to its own */
    width: number;
    height: number;
    dateLabel: string;
    /** Set when the readings could not load */
    error: '' | 'error' | 'noConnection';
    index: number;
}

/** What the slideshow and its copy tell each other. */
export type CopyMessage =
    | { type: 'hello' }                         // copy: send me the slides
    | { type: 'slides', slides: ShownSlides }   // slideshow: what is on screen
    | { type: 'index', index: number }          // both: the slide on screen
    | { type: 'lang', code: string }            // both: the language of the address
    | { type: 'second', id: number | null }     // copy: the second language chosen there
    | { type: 'reload' }                        // copy: the readings could not load, try again
    | { type: 'end' };                          // copy: the slideshow was closed there

const MESSAGE_KEY = 'katamerosSlideshow';
const COPY_WINDOW = 'katameros-slideshow-copy';

let copyWindow: Window | null = null;

/** Another screen extends the desktop, and the browser can place windows on it. */
export function hasSecondScreen(): boolean {
    if (typeof window === 'undefined' || !canFullscreen())
        return false;
    const screen = window.screen as Screen & { isExtended?: boolean };
    return screen.isExtended === true && typeof (window as ScreensWindow).getScreenDetails === 'function';
}

/**
 * Fullscreen for the slideshow: must run during a click or a key press. With a
 * second screen, on that screen, and the copy opens on this one.
 */
export async function presentSlideshow(copyAddress: string): Promise<void> {
    if (!hasSecondScreen())
        return enterFullscreen();
    let details: ScreenDetails | null = null;
    try {
        // The first time, the browser asks whether the site may use every screen
        details = await (window as ScreensWindow).getScreenDetails!();
    }
    catch {
        // Refused: fullscreen on this screen
    }
    await pageFocused();
    const target = details && details.screens.length > 1 ? presentationScreen(details.screens) : undefined;
    if (!details || !target)
        return enterFullscreen();
    // Already on that screen: the copy goes to the other one
    const home = target === details.currentScreen ? otherScreen(details.screens, target) : details.currentScreen;
    try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide', screen: target } as FullscreenOptions);
    }
    catch {
        // The click is too far back (the question took long): the fullscreen button does it again
        return;
    }
    // Opened right after, from the same click; on another screen it leaves the fullscreen as it is
    if (home && !copyOpen())
        openCopy(copyAddress, home);
}

// Answering the browser's question takes the focus from the page for a moment,
// and the browser only lets a page that has the focus go fullscreen
function pageFocused(): Promise<void> {
    if (document.hasFocus())
        return Promise.resolve();
    return new Promise(resolve => {
        const done = () => {
            window.removeEventListener('focus', done);
            clearTimeout(timer);
            resolve();
        };
        const timer = setTimeout(done, 1000);
        window.addEventListener('focus', done);
    });
}

// A projector or a TV rather than the laptop's own panel, and the second
// monitor rather than the main one
function presentationScreen(screens: readonly ScreenDetailed[]): ScreenDetailed | undefined {
    const rank = (s: ScreenDetailed) => (s.isInternal ? 2 : 0) + (s.isPrimary ? 1 : 0);
    return [...screens].sort((a, b) => rank(a) - rank(b))[0];
}

function otherScreen(screens: readonly ScreenDetailed[], target: ScreenDetailed): ScreenDetailed | undefined {
    const others = screens.filter(s => s !== target);
    return others.find(s => s.isPrimary) ?? others.find(s => s.isInternal) ?? others[0];
}

function openCopy(address: string, screen: ScreenDetailed) {
    // As large as the screen's free area: the browser keeps the window within it
    const features = `popup,left=${screen.availLeft},top=${screen.availTop},width=${screen.availWidth},height=${screen.availHeight}`;
    copyWindow = window.open(address, COPY_WINDOW, features);
}

function copyOpen(): boolean {
    return !!copyWindow && !copyWindow.closed;
}

export function closeCopy() {
    if (copyOpen())
        copyWindow!.close();
    copyWindow = null;
}

/** This window is the copy, opened by a slideshow on the other screen. */
export function isSlideshowCopy(): boolean {
    if (typeof window === 'undefined' || location.hash !== COPY_HASH || !window.opener)
        return false;
    try {
        // Opened by this site's slideshow (another site's window can't be read)
        return (window.opener as Window).location.origin === location.origin;
    }
    catch {
        return false;
    }
}

/** The window at the other end: the copy, or for the copy the slideshow that opened it. */
function peer(fromCopy: boolean): Window | null {
    return fromCopy ? window.opener as Window | null : copyWindow;
}

export function sendToPeer(fromCopy: boolean, message: CopyMessage) {
    const other = peer(fromCopy);
    if (!other || other.closed)
        return;
    try {
        other.postMessage({ [MESSAGE_KEY]: message }, location.origin);
    }
    catch {
        // The other window is closing
    }
}

/** Calls back with each message from the other window; returns the function that stops listening. */
export function onPeerMessage(fromCopy: boolean, callback: (message: CopyMessage) => void): () => void {
    // Also from a window closed since: the copy says it ends, then closes
    const listener = (e: MessageEvent) => {
        const message = e.data?.[MESSAGE_KEY] as CopyMessage | undefined;
        if (message && e.origin === location.origin && e.source && e.source === peer(fromCopy))
            callback(message);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
}
