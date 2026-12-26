import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue';
import { headHtml, rowClass, storyHtml, type SlideUnit, type StoryUnit, type VerseUnit } from '../helpers/slideshow';

export interface LangAttrs {
    code: string;
    dir: 'ltr' | 'rtl';
}

export interface SlideLangs {
    primary: LangAttrs;
    /** null: one language */
    secondary: LangAttrs | null;
}

export interface Slide {
    unit: number;
    /** Verse rows, or the main language's story pieces, from `from` to before `to` */
    from: number;
    to: number;
    /** The second language's story pieces */
    secondFrom: number;
    secondTo: number;
    /**
     * The text's size, times the size the screen gives it: above 1 when the
     * reading grows to fill its slides, below 1 when a verse longer than a
     * whole slide shrinks to fit
     */
    scale: number;
    /** Two columns: the first one's share of the width */
    split: number;
}

export interface SlideDeck {
    units: SlideUnit[];
    slides: Slide[];
    /** The first slide of each unit */
    starts: number[];
}

type Cut = Omit<Slide, 'unit'>;

/** The height left for the text on a reading's slide `k` (the first one has the full heading). */
type Room = (k: number) => number;

// Kept free under the last line, against rounding
const SAFETY = 2;
const MIN_SCALE = 0.3;
// How much a reading's text may grow to fill its slides, as long as its
// lines keep MIN_LINE em (some 16 letters): two columns on a phone held
// upright are narrow already
const MAX_SCALE = 2;
const MIN_LINE = 8;
// From one reading to the next, the text grows or shrinks this much at most:
// a short reading between long ones would otherwise be twice their size
const MAX_STEP = 1.25;
// With two languages, the first column's share of the width stays within these
const MIN_SPLIT = 0.36;
const MAX_SPLIT = 0.64;
// How much further a story column may stop (in share of the slide's text) to
// end a paragraph together with the other column
const PARAGRAPH_PULL = 0.1;

/** Two columns only when the second language has this reading too. */
export function twoColumns(unit: SlideUnit, langs: SlideLangs): boolean {
    return !!unit.secondHead && !!langs.secondary;
}

function div(className: string, lang?: LangAttrs | null, html?: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = className;
    if (lang) {
        el.lang = lang.code;
        el.dir = lang.dir;
    }
    if (html !== undefined)
        el.innerHTML = html;
    return el;
}

const heightOf = (el: Element) => el.getBoundingClientRect().height;
const px = (value: string) => parseFloat(value) || 0;

/** The same elements and classes as slide-view.vue, so that they measure the same. */
function skeleton(unit: SlideUnit, langs: SlideLangs) {
    const two = twoColumns(unit, langs);
    const slide = div(two ? 'ss-slide' : 'ss-slide ss-slide--single');
    const head = div('ss-head');
    head.append(div('ss-head-cell', langs.primary, headHtml(unit.head)));
    if (two)
        head.append(div('ss-head-cell', langs.secondary, headHtml(unit.secondHead!)));
    const body = div('ss-body');
    slide.append(head, body);
    return { slide, head, body, two };
}

function setScale(slide: HTMLElement, scale: number) {
    if (scale === 1)
        slide.style.removeProperty('--ss-fit');
    else
        slide.style.setProperty('--ss-fit', String(scale));
}

function setSplit(slide: HTMLElement, split: number) {
    slide.style.setProperty('--ss-split', String(split));
}

/** The room under the heading: full on a reading's first slide, one short line on the next ones. */
function roomOf(slide: HTMLElement, head: HTMLElement, height: number): Room {
    const first = height - heightOf(head) - SAFETY;
    slide.classList.add('ss-slide--cont');
    const next = height - heightOf(head) - SAFETY;
    slide.classList.remove('ss-slide--cont');
    return k => k === 0 ? first : next;
}

/**
 * How the body is laid out at another text size, measured without changing
 * the size: in a body that much narrower the lines break at the same words,
 * and every height is that much larger. A new size has the browser shape the
 * whole text again, some ten times slower than breaking it into other lines.
 * Only a guess, though: some systems round each letter's width at each size.
 */
function scaledLayout(body: HTMLElement, gapEl: Element) {
    // One column keeps a readable line length (max-width, in the text's em)
    const width = body.getBoundingClientRect().width;
    const maxWidth = px(getComputedStyle(body).maxWidth) || Infinity;
    const gap = px(getComputedStyle(gapEl).columnGap);
    const full = body.parentElement!.getBoundingClientRect().width;
    return function measureAt<T>(scale: number, measure: () => T): T {
        const realWidth = maxWidth === Infinity ? width : Math.min(full, maxWidth * scale);
        body.style.width = `${realWidth / scale}px`;
        body.style.maxWidth = 'none';
        body.style.setProperty('--ss-gap', `${gap / scale}px`);
        const value = measure();
        body.style.removeProperty('width');
        body.style.removeProperty('max-width');
        body.style.removeProperty('--ss-gap');
        return value;
    };
}

/**
 * How much a reading's text may grow: MAX_SCALE, or less where the lines of
 * its narrower column would hold less than MIN_LINE em. `split`: two columns.
 */
function mostScale(body: HTMLElement, gapEl: Element, width: number, split: number | null): number {
    const narrower = split === null ? width : (width - px(getComputedStyle(gapEl).columnGap)) * Math.min(split, 1 - split);
    const most = Math.min(MAX_SCALE, narrower / (MIN_LINE * px(getComputedStyle(body).fontSize)));
    return Math.max(1, Math.floor(most * 1000) / 1000);
}

/** The largest scale, from 1 to `max`, at which `fits` holds. */
function largestScale(max: number, fits: (scale: number) => boolean): number {
    if (fits(max))
        return max;
    let lo = 1;
    let hi = max;
    for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid))
            lo = mid;
        else
            hi = mid;
    }
    return Math.floor(lo * 1000) / 1000;
}

/** The largest scale (from MIN_SCALE to `max`) at which `measure` fits. */
function fitScale(slide: HTMLElement, measure: () => number, available: number, max: number): number {
    let lo = MIN_SCALE;
    let hi = max;
    for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        setScale(slide, mid);
        if (measure() <= available)
            lo = mid;
        else
            hi = mid;
    }
    setScale(slide, max);
    return Math.floor(lo * 1000) / 1000;
}

/** Rows in order, a new slide whenever the next one doesn't fit. */
function pack(heights: number[], gap: number, room: Room): [number, number][] {
    const ranges: [number, number][] = [];
    let start = 0;
    let used = 0;
    heights.forEach((height, i) => {
        if (i > start && used + gap + height > room(ranges.length)) {
            ranges.push([start, i]);
            start = i;
            used = height;
        }
        else
            used += (i > start ? gap : 0) + height;
    });
    if (start < heights.length)
        ranges.push([start, heights.length]);
    return ranges;
}

/** A slide holding a lone row taller than the slide. */
function overflows(ranges: [number, number][], heights: number[], room: Room): boolean {
    return ranges.some(([from, to], k) => to - from === 1 && heights[from]! > room(k));
}

/**
 * As few slides as possible, the verses shared out so that the slides are
 * filled alike (the least sum of the squares of the room each one leaves
 * free), so the last one is not a stray verse. Long verses are too few to
 * even out by leaving the same room free on every slide.
 */
function packEvenly(heights: number[], gap: number, room: Room): [number, number][] {
    const fewest = pack(heights, gap, room);
    const count = fewest.length;
    const n = heights.length;
    if (count < 2)
        return fewest;
    // cost[j]: the least cost of the first j rows on the slides so far; from[k][j]: where slide k starts when it ends before row j
    let cost = [0, ...new Array<number>(n).fill(Infinity)];
    const from: number[][] = [];
    for (let k = 0; k < count; k++) {
        const next = new Array<number>(n + 1).fill(Infinity);
        const start = new Array<number>(n + 1).fill(-1);
        for (let j = 1; j <= n; j++) {
            let used = -gap;
            for (let i = j - 1; i >= 0; i--) {
                used += gap + heights[i]!;
                // A lone verse taller than the slide shrinks to fill it
                if (used > room(k) && i < j - 1)
                    break;
                const free = Math.max(0, room(k) - used);
                if (cost[i]! + free * free < next[j]!) {
                    next[j] = cost[i]! + free * free;
                    start[j] = i;
                }
            }
        }
        from.push(start);
        cost = next;
    }
    const ranges: [number, number][] = [];
    for (let k = count - 1, j = n; k >= 0; k--) {
        const i = from[k]![j]!;
        ranges.unshift([i, j]);
        j = i;
    }
    return ranges;
}

/** How wide a text would be on one line: the widths of its lines added up. */
function lineLength(el: Element): number {
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let length = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects()))
            length += rect.width;
    }
    return length;
}

/** The lines a text of that length takes at that width: seldom full, as words don't break. */
function linesOf(length: number, width: number): number {
    return length > 0 ? Math.max(1, Math.ceil(length / (width * 0.95))) : 0;
}

/**
 * The first column's share of the width at which `heightAt` is the least;
 * of those within 1% of it, the nearest to even columns.
 */
function bestSplit(heightAt: (split: number) => number): number {
    const splits: number[] = [];
    for (let i = Math.round(MIN_SPLIT * 100); i <= Math.round(MAX_SPLIT * 100); i++)
        splits.push(i / 100);
    const heights = splits.map(heightAt);
    const least = Math.min(...heights);
    let best = 0.5;
    let distance = Infinity;
    splits.forEach((split, i) => {
        if (heights[i]! <= least * 1.01 && Math.abs(split - 0.5) < distance) {
            best = split;
            distance = Math.abs(split - 0.5);
        }
    });
    return best;
}

/**
 * Two languages: the share of the width at which the verses take the least
 * height (a row is as tall as the longer of its two cells), counted from the
 * length of each cell's text rather than laid out again at each share.
 */
function verseSplit(rowEls: Element[], width: number): number {
    const first = rowEls[0];
    if (!first || first.children.length < 2)
        return 0.5;
    const lengths = rowEls.map(row => Array.from(row.children, lineLength));
    const [lineHeight0 = 0, lineHeight1 = 0] = Array.from(first.children, cell => px(getComputedStyle(cell).lineHeight));
    const inner = width - px(getComputedStyle(first).columnGap);
    return bestSplit(split => lengths.reduce((sum, [a = 0, b = 0]) => sum + Math.max(
        linesOf(a, inner * split) * lineHeight0, linesOf(b, inner * (1 - split)) * lineHeight1), 0));
}

/**
 * Two languages: the share of the width at which both columns of the story
 * are as tall, so that they fill their slides alike. Counted, like the
 * verses', from the length of each paragraph.
 */
function storySplit(story: HTMLElement, cols: HTMLElement[], html: string[], width: number): number {
    cols.forEach((col, i) => { col.innerHTML = html[i]!; });
    const inner = width - px(getComputedStyle(story).columnGap);
    const columns = cols.map(col => {
        const paragraphs = Array.from(col.children);
        return {
            lengths: paragraphs.map(lineLength),
            lineHeight: px(getComputedStyle(col).lineHeight),
            gaps: Math.max(0, paragraphs.length - 1) * (paragraphs[0] ? px(getComputedStyle(paragraphs[0]).marginBottom) : 0),
        };
    });
    const columnHeight = (c: typeof columns[number], w: number) =>
        c.lengths.reduce((sum, length) => sum + linesOf(length, w) * c.lineHeight, c.gaps);
    return bestSplit(split => Math.max(columnHeight(columns[0]!, inner * split), columnHeight(columns[1]!, inner * (1 - split))));
}

/**
 * Whole verses, as many as fit, at the largest size (up to mostScale) that
 * needs no more slides than the screen's own size does: the text grows to
 * fill its slides. `size`: at that size instead, known to need no more.
 */
function cutVerses(unit: VerseUnit, langs: SlideLangs, root: HTMLElement, height: number, size?: number): Cut[] {
    const { slide, head, body, two } = skeleton(unit, langs);
    const rows = div('ss-rows');
    for (const row of unit.rows) {
        const rowEl = div(rowClass(row));
        rowEl.append(div('ss-cell', langs.primary, row.primary));
        if (two)
            rowEl.append(div('ss-cell', langs.secondary, row.secondary));
        rows.append(rowEl);
    }
    body.append(rows);
    root.replaceChildren(slide);
    const rowEls = Array.from(rows.children);
    const measured = () => ({
        heights: rowEls.map(heightOf),
        gap: px(getComputedStyle(rows).rowGap),
    });
    const total = (m: { heights: number[], gap: number }) => m.heights.reduce((a, b) => a + b, 0);

    const width = body.getBoundingClientRect().width;
    let split = 0.5;
    if (two) {
        const even = total(measured());
        split = verseSplit(rowEls, width);
        setSplit(slide, split);
        // Counted, not measured: kept only when the real verses agree
        if (split !== 0.5 && total(measured()) > even) {
            split = 0.5;
            setSplit(slide, split);
        }
    }

    const room = roomOf(slide, head, height);
    const base = measured();
    const fewest = pack(base.heights, base.gap, room);
    const fits = (m: { heights: number[], gap: number }) => {
        const ranges = pack(m.heights, m.gap, room);
        return ranges.length <= fewest.length && !overflows(ranges, m.heights, room);
    };

    let scale = 1;
    let at = base;
    if (!overflows(fewest, base.heights, room)) {
        if (size !== undefined)
            scale = size;
        else {
            const measureAt = scaledLayout(body, rowEls[0] ?? rows);
            const most = mostScale(body, rowEls[0] ?? rows, width, two ? split : null);
            scale = largestScale(most, s => fits(measureAt(s, () => {
                const m = measured();
                return { heights: m.heights.map(h => h * s), gap: m.gap * s };
            })));
        }
        // Then at that size for real, a little smaller if it wraps more than guessed
        for (let tries = 0; scale > 1; tries++) {
            setScale(slide, scale);
            at = measured();
            if (fits(at))
                break;
            scale = tries < 3 ? Math.max(1, Math.floor((scale - 0.03) * 1000) / 1000) : 1;
        }
        if (scale === 1) {
            setScale(slide, 1);
            at = base;
        }
    }

    return packEvenly(at.heights, at.gap, room).map(([from, to], k) => {
        // Only a lone verse can be taller than the slide: it shrinks to fit
        const lone = to - from === 1 && at.heights[from]! > room(k);
        return {
            from, to, secondFrom: 0, secondTo: 0, split,
            scale: lone ? fitScale(slide, () => heightOf(rowEls[from]!), room(k), scale) : scale,
        };
    });
}

/**
 * A synaxarium story, at the largest size (up to mostScale) that needs no more
 * slides than the screen's own size does, or at `size`, known to need no more.
 * In two columns it can't be matched sentence by sentence: each slide ends
 * where the column that fits less text ends, and the other column stops at
 * the same share of its story, so the two stay level.
 */
function cutStory(unit: StoryUnit, langs: SlideLangs, root: HTMLElement, height: number, size?: number): Cut[] {
    const { slide, head, body, two } = skeleton(unit, langs);
    const story = div('ss-story');
    const cols = [div('ss-col', langs.primary)];
    if (two)
        cols.push(div('ss-col', langs.secondary));
    story.append(...cols);
    body.append(story);
    root.replaceChildren(slide);

    const columns = [unit.pieces, two ? unit.secondPieces ?? [] : []];
    const wholeHtml = columns.map(pieces => storyHtml(pieces, 0, pieces.length));
    const width = body.getBoundingClientRect().width;
    const split = two ? storySplit(story, cols, wholeHtml, width) : 0.5;
    setSplit(slide, split);
    const room = roomOf(slide, head, height);

    // Running total of the text length, to compare the columns' progress
    const sums = columns.map(pieces => {
        const sum = [0];
        for (const piece of pieces)
            sum.push(sum[sum.length - 1]! + piece.weight);
        return sum;
    });
    const share = (col: number, b: number) => {
        const sum = sums[col]!;
        const total = sum[sum.length - 1]!;
        return total ? sum[b]! / total : 1;
    };

    // The text's line height, at the size set on the slide
    const lineHeight = () => Math.max(...cols.map(col => px(getComputedStyle(col).lineHeight)));

    // At the size set on the slide (setSize forgets what was measured at another)
    let measured = new Map<string, number>();
    let measuredAt = 1;
    const measure = (col: number, a: number, b: number) => {
        if (a >= b)
            return 0;
        const key = `${col}:${a}:${b}`;
        let value = measured.get(key);
        if (value === undefined) {
            cols[col]!.innerHTML = storyHtml(columns[col]!, a, b);
            value = heightOf(cols[col]!);
            measured.set(key, value);
        }
        return value;
    };
    const setSize = (scale: number) => {
        if (scale === measuredAt)
            return;
        setScale(slide, scale);
        measured = new Map();
        measuredAt = scale;
    };

    // The piece after which a column holds about `capacity` of text, from its
    // text per pixel (the whole story's, at this size)
    const guessEnd = (col: number, a: number, capacity: number) => {
        const sum = sums[col]!;
        const n = sum.length - 1;
        const whole = measure(col, 0, n);
        const weight = sum[a]! + (whole ? capacity * sum[n]! / whole : 0);
        let b = a + 1;
        while (b < n && sum[b]! < weight)
            b++;
        return b;
    };

    // The most pieces from `a` that fit; a lone piece when even it is too tall.
    // Searched from the guess outwards: laying out the whole rest of the story
    // first, as a plain halving does, made the longest measures.
    const fit = (col: number, a: number, capacity: number) => {
        const n = columns[col]!.length;
        if (a >= n)
            return a;
        let lo = a;         // fits
        let hi = n + 1;     // too tall
        let b = guessEnd(col, a, capacity);
        let step = Math.max(1, Math.round((b - a) / 8));
        for (;;) {
            if (measure(col, a, b) <= capacity)
                lo = b;
            else
                hi = b;
            if (hi - lo <= 1)
                break;
            if (hi > n)
                b = Math.min(n, lo + step);
            else if (lo === a)
                b = Math.max(a + 1, hi - step);
            else
                b = Math.floor((lo + hi) / 2);
            step *= 2;
        }
        return Math.max(lo, a + 1);
    };

    // Whether the boundary before piece `b` ends a paragraph
    const paragraphEnd = (col: number, b: number) => {
        const pieces = columns[col]!;
        return b >= pieces.length || pieces[b]!.para !== pieces[b - 1]?.para;
    };

    // The boundary between `lo` and `hi` nearest to the given share of the
    // story; when the other column ends a paragraph, one that ends a paragraph
    // too wins if it is almost as near (PARAGRAPH_PULL of the slide's text)
    const nearest = (col: number, lo: number, hi: number, target: number, preferParagraph: boolean) => {
        const pull = preferParagraph ? PARAGRAPH_PULL * Math.max(0, target - share(col, lo - 1)) : 0;
        const score = (b: number) => Math.abs(share(col, b) - target) - (paragraphEnd(col, b) ? pull : 0);
        let best = hi;
        for (let b = lo; b < hi; b++)
            if (score(b) < score(best))
                best = b;
        return best;
    };

    // As much as fits on each slide. With `count`, the slides even out: each
    // one about as tall as the rest of the story (guessed from the whole
    // story's height) shared over the slides left, the last one what is left.
    // Leaving the same room free on every slide can't even them out: a
    // sentence can be a sixth of a phone's slide.
    const cut = (count = 0) => {
        const ranges: [number, number, number, number][] = [];
        const [n0, n1] = [columns[0]!.length, columns[1]!.length];
        const line = count ? lineHeight() : 0;
        let a = 0;
        let c = 0;
        while (a < n0 || c < n1) {
            const k = ranges.length;
            let capacity = room(k);
            if (k < count - 1) {
                const left = count - k;
                const rest = Math.max(measure(0, 0, n0) * (1 - share(0, a)), measure(1, 0, n1) * (1 - share(1, c)));
                capacity = Math.min(capacity, (rest + (left - 1) * line) / left + line);
            }
            let b = fit(0, a, capacity);
            let d = fit(1, c, capacity);
            if (a < n0 && c < n1) {
                // The column that fits less sets the pace
                const pacing = share(0, b) <= share(1, d) ? 0 : 1;
                const target = Math.min(share(0, b), share(1, d));
                const atParagraphEnd = paragraphEnd(pacing, pacing === 0 ? b : d);
                b = nearest(0, a + 1, b, target, atParagraphEnd);
                d = nearest(1, c + 1, d, target, atParagraphEnd);
            }
            ranges.push([a, b, c, d]);
            a = b;
            c = d;
        }
        return ranges;
    };

    const tooTall = ([from, to, secondFrom, secondTo]: [number, number, number, number], k: number) =>
        Math.max(measure(0, from, to), measure(1, secondFrom, secondTo)) > room(k);

    let ranges = cut();
    const count = ranges.length;
    let scale = 1;
    if (!ranges.some(tooTall)) {
        const fitsAt = (s: number) => {
            setSize(s);
            const r = cut();
            if (r.length > count || r.some(tooTall))
                return false;
            ranges = r;
            return true;
        };
        // Guessed from the whole story's height (on narrowed copies) and what
        // each slide break costs: the line it ends on is seldom full, and half
        // a sentence on average doesn't fit at the bottom
        const guessed = () => {
            const line = lineHeight();
            const piece = Math.max(...columns.map((pieces, col) => measure(col, 0, pieces.length) / Math.max(1, pieces.length)));
            cols.forEach((col, i) => { col.innerHTML = wholeHtml[i]!; });
            let rooms = 0;
            for (let k = 0; k < count; k++)
                rooms += room(k);
            const measureAt = scaledLayout(body, story);
            const most = mostScale(body, story, width, two ? split : null);
            return largestScale(most, s => measureAt(s, () => Math.max(...cols.map(heightOf)) * s)
                + (count - 1) * (line + piece / 2) * s <= rooms);
        };
        const guess = size ?? guessed();
        // Then cut for real, a little smaller if that's too much (each try
        // cuts the whole story at a new size)
        if (guess > 1)
            scale = [1, 0.7, 0.35].map(f => Math.floor((1 + (guess - 1) * f) * 1000) / 1000).find(fitsAt) ?? 1;
        // `ranges` were cut at that size, which the last try may have left
        setSize(scale);
    }

    // Evened out, if the same slides still hold it all
    if (ranges.length > 1) {
        const even = cut(ranges.length);
        if (even.length <= ranges.length)
            ranges = even;
    }

    return ranges.map((range, k) => {
        const [from, to, secondFrom, secondTo] = range;
        let slideScale = scale;
        if (tooTall(range, k)) {
            cols[0]!.innerHTML = storyHtml(columns[0]!, from, to);
            if (two)
                cols[1]!.innerHTML = storyHtml(columns[1]!, secondFrom, secondTo);
            slideScale = fitScale(slide, () => Math.max(...cols.map(heightOf)), room(k), scale);
        }
        return { from, to, secondFrom, secondTo, scale: slideScale, split };
    });
}

/**
 * The sizes the readings keep: each one's own (the largest that fills its
 * slides), but no more than MAX_STEP times the size of the reading before and
 * after it. Only made smaller: a larger size would need more slides.
 */
function steadySizes(sizes: number[]): number[] {
    const steady = [...sizes];
    for (let i = 1; i < steady.length; i++)
        steady[i] = Math.min(steady[i]!, steady[i - 1]! * MAX_STEP);
    for (let i = steady.length - 2; i >= 0; i--)
        steady[i] = Math.min(steady[i]!, steady[i + 1]! * MAX_STEP);
    return steady.map(size => Math.floor(size * 1000) / 1000);
}

// A window hidden by another one, or a tab behind another, gets no animation
// frames, and its fonts may never be said to be ready. Its slides are cut all
// the same: the copy on the main screen shows them (helpers/slideshowScreens.ts).
const FRAME_LIMIT = 250;
const FONTS_LIMIT = 1000;

function fontsReady(): Promise<unknown> {
    const ready = document.fonts?.ready;
    if (!ready)
        return Promise.resolve();
    return new Promise<void>(resolve => {
        const done = () => {
            clearInterval(timer);
            resolve();
        };
        const timer = setInterval(() => {
            if (document.hidden)
                done();
        }, FONTS_LIMIT);
        ready.then(done, done);
    });
}

/**
 * Cuts the readings into slides that fit the screen: whole verses (or whole
 * sentences of a story) as many as fit, measured on hidden copies of the
 * slides at the real size, each reading at the size that fills its slides
 * best, as long as it stays close to the size of the readings around it.
 * Cuts again when the screen size, the text size, the languages or the fonts
 * change.
 */
export function useSlidePagination(options: {
    units: Ref<SlideUnit[]>,
    langs: Ref<SlideLangs>,
    zoom: Ref<number>,
    /** The area the slides fill */
    frame: Ref<HTMLElement | null>,
    /** A hidden element inside the frame, to measure in */
    measurer: Ref<HTMLElement | null>,
    /** false: nothing is cut (the copy on the main screen shows the slides it is sent) */
    enabled?: Ref<boolean>,
}) {
    const deck = shallowRef<SlideDeck>({ units: [], slides: [], starts: [] });
    let run = 0;
    let frameRequest = 0;
    let frameTimer: ReturnType<typeof setTimeout> | undefined;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    let observer: ResizeObserver | null = null;
    let lastSize = '';
    let mounted = false;

    function schedule() {
        if (!mounted || frameRequest || options.enabled?.value === false)
            return;
        const start = () => {
            cancelFrame();
            void cutAll();
        };
        frameRequest = requestAnimationFrame(start);
        frameTimer = setTimeout(start, FRAME_LIMIT);
    }

    function cancelFrame() {
        cancelAnimationFrame(frameRequest);
        clearTimeout(frameTimer);
        frameRequest = 0;
    }

    async function cutAll() {
        const current = ++run;
        // Measuring with a fallback font would cut in the wrong places
        await fontsReady();
        if (current !== run || !mounted || options.enabled?.value === false)
            return;
        const frame = options.frame.value;
        const root = options.measurer.value;
        const units = options.units.value;
        if (!frame || !root)
            return;
        const height = heightOf(frame);
        if (!units.length || height <= 0) {
            deck.value = { units, slides: [], starts: [] };
            return;
        }
        const langs = options.langs.value;
        const cutUnit = (unit: SlideUnit, size?: number) => unit.kind === 'verses'
            ? cutVerses(unit, langs, root, height, size)
            : cutStory(unit, langs, root, height, size);
        const cuts = units.map(unit => cutUnit(unit));
        // Then smaller where a reading grew much more than the one before or
        // after it (within 2% it is kept: cutting it again takes time)
        const sizes = cuts.map(unitCuts => Math.max(1, ...unitCuts.map(c => c.scale)));
        steadySizes(sizes).forEach((size, i) => {
            if (size < sizes[i]! * 0.98)
                cuts[i] = cutUnit(units[i]!, size);
        });
        const slides: Slide[] = [];
        const starts: number[] = [];
        cuts.forEach((unitCuts, idx) => {
            starts.push(slides.length);
            for (const c of unitCuts)
                slides.push({ unit: idx, ...c });
        });
        root.replaceChildren();
        deck.value = { units, slides, starts };
    }

    watch([options.units, options.langs, options.zoom, () => options.enabled?.value], schedule);

    onMounted(() => {
        mounted = true;
        const frame = options.frame.value;
        if (frame && typeof ResizeObserver !== 'undefined') {
            const rect = frame.getBoundingClientRect();
            lastSize = `${Math.round(rect.width)}x${Math.round(rect.height)}`;
            observer = new ResizeObserver(entries => {
                const box = entries[0]?.contentRect;
                const size = box ? `${Math.round(box.width)}x${Math.round(box.height)}` : '';
                if (size === lastSize)
                    return;
                lastSize = size;
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(schedule, 120);
            });
            observer.observe(frame);
        }
        // A font that loads late (Arabic is only fetched once some is shown) changes the measures
        document.fonts?.addEventListener?.('loadingdone', schedule);
        schedule();
    });

    onBeforeUnmount(() => {
        mounted = false;
        run++;
        cancelFrame();
        clearTimeout(resizeTimer);
        observer?.disconnect();
        document.fonts?.removeEventListener?.('loadingdone', schedule);
    });

    return { deck };
}
