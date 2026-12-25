import type { Reading, Section, Verse } from '../types/readings';
import { formatRef, pairSecond } from './readingPairs';

/** A slide's heading in one language: "LITURGIE · ÉPÎTRE DE SAINT PAUL", then the reference. */
export interface SlideHead {
    label: string;
    main: string;
}

/**
 * What is said around a reading, in red as on the reading page: an
 * introduction before it (its subsection's, then its own), a conclusion after.
 */
export type SaidKind = 'intro' | 'end';

/** A verse in both languages: the two cells start at the same height. */
export interface VerseRow {
    /** Passage and verse number (s, r or e and the line for what is said around them): the same in every language and Bible */
    key: string;
    /** HTML: the verse number and its text */
    primary: string;
    /** Empty when the second language has no such verse */
    secondary: string;
    /** An introduction or a conclusion's line rather than a verse */
    said?: SaidKind;
}

/** A sentence of a synaxarium story, or a part of a long one: the smallest bit a slide can end on. */
export interface StoryPiece {
    /** The paragraph it belongs to */
    para: number;
    html: string;
    /** Its length in characters: what keeps the two languages level */
    weight: number;
    /** Part of an introduction or a conclusion rather than of the story */
    said?: SaidKind;
}

interface UnitBase {
    /** Stable across languages, to stay on the same reading when they change */
    key: string;
    /** Section and subsection: a story missing in the new language falls back to its subsection */
    group: string;
    sectionIdx: number;
    sectionId: number;
    sectionTitle: string;
    /** What the readings menu lists */
    navTitle: string;
    navSubtitle: string;
    head: SlideHead;
    /** null when the second language has no version of this reading: one column */
    secondHead: SlideHead | null;
}

export interface VerseUnit extends UnitBase {
    kind: 'verses';
    rows: VerseRow[];
}

export interface StoryUnit extends UnitBase {
    kind: 'story';
    pieces: StoryPiece[];
    secondPieces: StoryPiece[] | null;
}

/** One reading, cut into as many slides as it needs. */
export type SlideUnit = VerseUnit | StoryUnit;

/** A section in the slideshow's readings menu. */
export interface NavGroup {
    sectionIdx: number;
    title: string;
    units: { index: number, key: string, title: string, subtitle: string }[];
}

/**
 * The day's readings as the slideshow shows them: their text, with what is
 * said around each one, as on the reading page. A subsection's introduction
 * opens its first reading's slides, then comes the reading's own; its
 * conclusion closes them. `showSaid` false: the readings' text alone.
 */
export function buildSlideUnits(sections: Section[] | null, secondSections: Section[] | null, showSaid = true): SlideUnit[] {
    const units: SlideUnit[] = [];
    const said = (text: string | null | undefined) => showSaid ? lines(text) : [];
    sections?.forEach((section, sectionIdx) => {
        section.subSections.forEach((subSection, subIdx) => {
            // Shown with the subsection's first reading that has a slide
            let subIntroShown = false;
            subSection.readings.forEach((reading, readingIdx) => {
                const second = pairSecond(section, subSection, readingIdx, secondSections);
                const label = joinLabel(section.title, subSection.title);
                const secondLabel = joinLabel(second.section?.title, second.subSection?.title);
                // A subsection with one reading is named by its title, the others by their reference
                const named = subSection.readings.length === 1 && !!subSection.title;
                const base = {
                    group: `${section.id}-${subIdx}`,
                    sectionIdx,
                    sectionId: section.id,
                    sectionTitle: section.title,
                };
                const subIntro = subIntroShown ? [] : said(subSection.introduction);
                const secondSubIntro = subIntroShown ? [] : said(second.subSection?.introduction);

                if (hasVerses(reading)) {
                    const ref = readingRef(reading);
                    const secondReading = hasVerses(second.reading) ? second.reading : undefined;
                    const other = (value: string[]) => secondReading ? value : [];
                    units.push({
                        ...base,
                        kind: 'verses',
                        key: `${section.id}-${subIdx}-${readingIdx}`,
                        navTitle: named ? subSection.title : ref,
                        navSubtitle: named ? ref : '',
                        head: { label, main: ref },
                        secondHead: secondReading ? { label: secondLabel, main: readingRef(secondReading) } : null,
                        rows: [
                            ...saidRows('intro', 's', subIntro, other(secondSubIntro)),
                            ...saidRows('intro', 'r', said(reading.introduction), other(said(secondReading?.introduction))),
                            ...verseRows(reading, secondReading),
                            ...saidRows('end', 'e', said(reading.conclusion), other(said(secondReading?.conclusion))),
                        ],
                    });
                    subIntroShown = true;
                }
                else if (reading.html) {
                    const title = plainText(reading.title);
                    const secondReading = second.reading?.html ? second.reading : undefined;
                    const pieces = (of: Reading, intro: string[]) =>
                        storyPieces(of.html, [...intro, ...said(of.introduction)], said(of.conclusion));
                    units.push({
                        ...base,
                        kind: 'story',
                        key: `${section.id}-${subIdx}-story-${reading.storyId ?? readingIdx}`,
                        navTitle: subSection.title || title,
                        navSubtitle: subSection.title ? title : '',
                        head: { label, main: title },
                        secondHead: secondReading ? { label: secondLabel, main: plainText(secondReading.title) } : null,
                        ...levelSaid(pieces(reading, subIntro), secondReading ? pieces(secondReading, secondSubIntro) : null),
                    });
                    subIntroShown = true;
                }
            });
        });
    });
    return units;
}

/** An introduction or a conclusion, line by line. */
function lines(text: string | null | undefined): string[] {
    return typeof text === 'string' ? text.split(/\r?\n/).map(line => line.trim()).filter(Boolean) : [];
}

/**
 * An introduction or a conclusion as rows above or below the verses: a row
 * per line when the two languages have as many (the same words, translated),
 * otherwise all its lines in one row, so that the two start at the same height.
 */
function saidRows(said: SaidKind, prefix: string, primary: string[], secondary: string[]): VerseRow[] {
    const linesHtml = (value: string[]) => value.map(line => `<div>${escapeHtml(line)}</div>`).join('');
    const perLine = !primary.length || !secondary.length || primary.length === secondary.length;
    const groups: [string[], string[]][] = perLine
        ? Array.from({ length: Math.max(primary.length, secondary.length) }, (_, i) =>
            [primary.slice(i, i + 1), secondary.slice(i, i + 1)])
        : [[primary, secondary]];
    return groups.map(([a, b], i) => ({ key: `${prefix}${i}`, primary: linesHtml(a), secondary: linesHtml(b), said }));
}

/** A story's pieces, after its introductions (its subsection's and its own), before its conclusion. */
function storyPieces(html: string, intro: string[], conclusion: string[]): StoryPiece[] {
    const pieces: StoryPiece[] = [];
    const add = (more: StoryPiece[]) => {
        const para = pieces.length ? pieces[pieces.length - 1]!.para + 1 : 0;
        pieces.push(...more.map(piece => ({ ...piece, para: piece.para + para })));
    };
    add(saidPieces('intro', intro));
    add(splitStory(html));
    add(saidPieces('end', conclusion));
    return pieces;
}

/**
 * Two columns of a story stop at the same share of their text: the
 * introduction and the conclusion take the same share in both (their pieces
 * weigh more or less), or a longer introduction in one language left that
 * column behind, cut before its last words with the rest of the slide empty.
 */
function levelSaid(pieces: StoryPiece[], secondPieces: StoryPiece[] | null): { pieces: StoryPiece[], secondPieces: StoryPiece[] | null } {
    if (!secondPieces)
        return { pieces, secondPieces };
    const columns = [pieces, secondPieces];
    const weightOf = (col: StoryPiece[], said?: SaidKind) =>
        col.reduce((sum, piece) => piece.said === said ? sum + piece.weight : sum, 0);
    const totals = columns.map(col => col.reduce((sum, piece) => sum + piece.weight, 0));
    // The share of each part, the mean of the two languages', when both have it
    const shares = new Map<SaidKind, number>();
    for (const said of ['intro', 'end'] as const) {
        const own = columns.map((col, i) => weightOf(col, said) / (totals[i] || 1));
        if (own.every(share => share > 0))
            shares.set(said, (own[0]! + own[1]!) / 2);
    }
    // What keeps its weight: the story, and a part only one language has
    const fixed = columns.map(col => col.reduce((sum, piece) => piece.said && shares.has(piece.said) ? sum : sum + piece.weight, 0));
    if (!shares.size || fixed.some(weight => weight <= 0))
        return { pieces, secondPieces };
    const leveled = columns.map((col, i) => {
        const total = fixed[i]! / (1 - [...shares.values()].reduce((a, b) => a + b, 0));
        const factor = new Map([...shares].map(([said, share]) => [said, share * total / weightOf(col, said)]));
        return col.map(piece => piece.said && factor.has(piece.said) ? { ...piece, weight: piece.weight * factor.get(piece.said)! } : piece);
    });
    return { pieces: leveled[0]!, secondPieces: leveled[1]! };
}

/** An introduction or a conclusion around a story: a paragraph per line, cut like the story. */
function saidPieces(said: SaidKind, text: string[]): StoryPiece[] {
    return text.flatMap((line, para) => splitSentences(line).flatMap(splitClauses)
        .map(part => part.trim())
        .filter(Boolean)
        .map(part => ({ para, html: escapeHtml(part), weight: part.length, said })));
}

function joinLabel(...parts: (string | null | undefined)[]): string {
    return parts.filter(Boolean).join(' · ');
}

function plainText(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function hasVerses(reading: Reading | undefined): boolean {
    return !!reading?.passages?.some(p => p.verses?.length);
}

function readingRef(reading: Reading): string {
    const ref = formatRef(reading.passages);
    const title = plainText(reading.title);
    return title && ref ? `${title} — ${ref}` : title || ref;
}

/** The verses side by side, matched on their number within the same passage. */
function verseRows(reading: Reading, second: Reading | undefined): VerseRow[] {
    const rows: VerseRow[] = [];
    const keys = new Set<string>();
    reading.passages?.forEach((passage, passageIdx) => {
        const secondVerses = second?.passages?.[passageIdx]?.verses ?? [];
        const used = new Set<Verse>();
        const pairs = passage.verses.map(verse => {
            const match = secondVerses.find(v => v.number === verse.number && !used.has(v));
            if (match)
                used.add(match);
            return { verse, second: match ? [match] : [] };
        });
        // A verse only the second Bible has joins the verse before it, rather than being lost
        for (const verse of secondVerses) {
            if (used.has(verse) || !pairs.length)
                continue;
            const before = pairs.filter(p => p.verse.number < verse.number).pop() ?? pairs[0]!;
            before.second.push(verse);
            before.second.sort((a, b) => a.number - b.number);
        }
        for (const pair of pairs) {
            let key = `${passageIdx}:${pair.verse.number}`;
            while (keys.has(key))
                key += "'";
            keys.add(key);
            rows.push({ key, primary: versesHtml([pair.verse]), secondary: versesHtml(pair.second) });
        }
    });
    return rows;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, c => ESCAPES[c] ?? c);
}

export function versesHtml(verses: Pick<Verse, 'number' | 'text'>[]): string {
    return verses
        .map(v => `<span class="ss-num">${v.number}</span> ${escapeHtml(v.text.trim())}`)
        .join(' ');
}

/** A verse row's classes; an introduction or a conclusion is in red (slide-view.vue and its measured copies). */
export function rowClass(row: VerseRow): string {
    return row.said ? `ss-row ss-said ss-said--${row.said}` : 'ss-row';
}

export function headHtml(head: SlideHead): string {
    const main = head.main ? `<div class="ss-main">${escapeHtml(head.main)}</div>` : '';
    return `<div class="ss-label">${escapeHtml(head.label)}</div>${main}`;
}

/** Story pieces `from` to before `to`, back in their paragraphs. */
export function storyHtml(pieces: StoryPiece[], from: number, to: number): string {
    let html = '';
    let para = -1;
    for (let i = from; i < to; i++) {
        const piece = pieces[i];
        if (!piece)
            break;
        if (piece.para !== para) {
            if (para !== -1)
                html += '</p>';
            html += piece.said ? `<p class="ss-said ss-said--${piece.said}">` : '<p>';
            para = piece.para;
        }
        else
            html += ' ';
        html += piece.html;
    }
    if (para !== -1)
        html += '</p>';
    return html;
}

const BLOCKS = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const LISTS = new Set(['UL', 'OL']);

function tagOf(node: Node): string {
    return node.nodeType === Node.ELEMENT_NODE ? (node as Element).tagName : '';
}

function holdsBlocks(node: Node): boolean {
    return Array.from(node.childNodes).some(c => BLOCKS.has(tagOf(c)) || LISTS.has(tagOf(c)));
}

/**
 * A synaxarium story cut into sentences (a long one in parts, splitClauses),
 * in their paragraphs. The two columns of a story can't be matched paragraph
 * by paragraph (the translations don't split them the same way), so slides
 * end between sentences and each column stops at the same share of its story.
 */
export function splitStory(html: string): StoryPiece[] {
    if (typeof document === 'undefined')
        return [{ para: 0, html, weight: html.length }];
    const template = document.createElement('template');
    template.innerHTML = html;

    const paragraphs: { nodes: Node[], item: boolean }[] = [];
    let loose: Node[] = [];
    const flush = () => {
        if (loose.length)
            paragraphs.push({ nodes: loose, item: false });
        loose = [];
    };
    const walk = (parent: Node) => {
        for (const node of Array.from(parent.childNodes)) {
            const tag = tagOf(node);
            if (LISTS.has(tag) || (BLOCKS.has(tag) && holdsBlocks(node))) {
                flush();
                walk(node);
            }
            else if (BLOCKS.has(tag)) {
                flush();
                paragraphs.push({ nodes: Array.from(node.childNodes), item: tag === 'LI' });
            }
            else if (node.nodeType === Node.TEXT_NODE) {
                // Stories without markup put their paragraphs on separate lines
                (node.textContent ?? '').split(/\r?\n/).forEach((line, i) => {
                    if (i > 0)
                        flush();
                    if (line)
                        loose.push(document.createTextNode(line));
                });
            }
            else if (node.nodeType === Node.ELEMENT_NODE)
                loose.push(node);
        }
    };
    walk(template.content);
    flush();

    const pieces: StoryPiece[] = [];
    paragraphs.forEach(({ nodes, item }, para) => {
        let html = item ? '• ' : '';
        let text = '';
        const push = () => {
            if (text.trim())
                pieces.push({ para, html: html.trim(), weight: text.trim().length });
            html = '';
            text = '';
        };
        for (const node of nodes) {
            if (node.nodeType === Node.TEXT_NODE) {
                splitSentences(node.textContent ?? '').flatMap(splitClauses).forEach((sentence, i) => {
                    if (i > 0)
                        push();
                    html += escapeHtml(sentence);
                    text += sentence;
                });
            }
            else if (node.nodeType === Node.ELEMENT_NODE) {
                html += (node as Element).outerHTML;
                text += node.textContent ?? '';
            }
        }
        push();
    });
    return pieces;
}

// A dot, ! or ? (Arabic ؟ too), closing quotes or brackets, then a space
const SENTENCE_END = /[.!?؟…]+(?:\s*["'»”’)\]])*\s+/g;
// Words ending with a dot that don't end a sentence: "St. Mark", "Mgr. ..."
const ABBREVIATIONS = new Set(['st', 'sts', 'ste', 'sta', 'sto', 'ss', 'mt', 'mr', 'mrs', 'dr', 'fr', 'br', 'sr',
    'rev', 'hl', 'nr', 'no', 'vol', 'ch', 'cf', 'ca', 'mgr', 'abp', 'bp', 'chr', 'ap', 'etc', 'vs', 'pp']);

export function splitSentences(text: string): string[] {
    const sentences: string[] = [];
    let start = 0;
    for (const match of text.matchAll(SENTENCE_END)) {
        const at = match.index ?? 0;
        const end = at + match[0].length;
        // A sentence starts after: not a lowercase letter, and not the end of the text
        if (end >= text.length || /\p{Ll}/u.test(text.charAt(end)))
            continue;
        const word = text.slice(start, at).split(/\s/).pop() ?? '';
        if (!endsSentence(word))
            continue;
        sentences.push(text.slice(start, end));
        start = end;
    }
    sentences.push(text.slice(start));
    return sentences;
}

// A comma, a semicolon or a colon (Arabic ، and ؛ too), then a space
const CLAUSE_END = /[,;:،؛]\s+/g;
// In characters: a sentence longer than this may also end a slide after a comma,
// in parts no shorter than CLAUSE_MIN
const LONG_SENTENCE = 120;
const CLAUSE_MIN = 40;

/**
 * A long sentence in parts, at its commas and semicolons: whole sentences of
 * three or four lines (Arabic stories have few full stops) left a quarter of
 * a slide empty when the next one didn't fit.
 */
export function splitClauses(sentence: string): string[] {
    if (sentence.length <= LONG_SENTENCE)
        return [sentence];
    const parts: string[] = [];
    let start = 0;
    for (const match of sentence.matchAll(CLAUSE_END)) {
        const end = (match.index ?? 0) + match[0].length;
        if (end - start < CLAUSE_MIN || sentence.length - end < CLAUSE_MIN)
            continue;
        parts.push(sentence.slice(start, end));
        start = end;
    }
    parts.push(sentence.slice(start));
    return parts;
}

function endsSentence(word: string): boolean {
    const bare = word.replace(/^[(«"“'‘]+/, '');
    if (/^\p{L}$/u.test(bare))       // an initial: "J. Smith"
        return false;
    if (bare.includes('.'))           // "A.D.", "J.-C.", "d.C."
        return false;
    if (/^\d+$/.test(bare))           // German ordinals: "im 4. Jahrhundert"
        return false;
    return !ABBREVIATIONS.has(bare.toLowerCase());
}
