import { storyCache } from './synaxCache';
import { normalizeSearchText } from '@/helpers/searchText';
import type { SynaxStory } from '@/types/synaxarium';

export interface StoryText {
    /** The story without its markup */
    text: string;
    /** The same, folded for searching */
    folded: string;
}

// Saved next to the stories, per synaxarium version and language: after the
// first search the texts are read in one go instead of story by story. A new
// version replaces the stories, and removes these with the older ones.
const bundleKey = (version: number, languageId: number) => `__texts-${version}-${languageId}`;

// About 10 ms of folding on a phone
const FOLD_AT_ONCE = 100;

const loading = new Map<string, Promise<Map<string, StoryText>>>();

/** The text of every saved story of a language, by slug, for searching. */
export function loadStoryTexts(languageId: number, version: number): Promise<Map<string, StoryText>> {
    const key = bundleKey(version, languageId);
    let texts = loading.get(key);
    if (!texts) {
        texts = readTexts(languageId, version);
        loading.set(key, texts);
        texts.catch(() => loading.delete(key));
    }
    return texts;
}

async function readTexts(languageId: number, version: number): Promise<Map<string, StoryText>> {
    const key = bundleKey(version, languageId);
    let list = await storyCache.getItem<[string, string][]>(key).catch(() => null);
    if (!list) {
        const found: [string, string][] = [];
        const template = document.createElement('template');
        await storyCache.iterate<unknown, void>((value, itemKey) => {
            const story = value as SynaxStory | null;
            if (!story?.slug || !story.html || itemKey !== `${story.slug}-${languageId}`)
                return;
            // A space after each paragraph, so the words of two paragraphs don't run together
            template.innerHTML = story.html.replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, '$& ');
            found.push([story.slug, (template.content.textContent ?? '').replace(/\s+/g, ' ').trim()]);
        });
        list = found;
        storyCache.setItem(key, list).catch(() => { });
    }
    // Folded a few stories at a time: all at once, the page could not answer
    // for a moment on a phone, while the first word was still being typed
    const texts = new Map<string, StoryText>();
    for (let i = 0; i < list.length; i += FOLD_AT_ONCE) {
        if (i)
            await new Promise(resolve => setTimeout(resolve));
        for (const [slug, text] of list.slice(i, i + FOLD_AT_ONCE))
            texts.set(slug, { text, folded: normalizeSearchText(text) });
    }
    return texts;
}
