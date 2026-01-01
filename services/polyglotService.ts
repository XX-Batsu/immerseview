import { toRomaji, toHiragana, toKatakana, isKana, isKanji, isJapanese, isRomaji, isHiragana, isKatakana } from 'wanakana';
import { KeywordData } from "../types";
import { getAllStopwords } from "./stopwords";

// --- Configuration & Stopwords ---

// fetch every stop-word via the standalone module
const COMMON_STOPWORDS = getAllStopwords();

// --- Helper Functions ---

const isHangul = (char: string) => /[\uAC00-\uD7AF\u1100-\u11FF]/.test(char);
const isHanzi = (char: string) => /[\u4E00-\u9FFF]/.test(char);
const isLatin = (text: string) => /^[a-zA-Z0-9\s.,'-]+$/.test(text);

// Heuristic to detect language of a single word/token
export const detectLanguage = (text: string): 'JA' | 'KO' | 'ZH' | 'EN' | 'MIXED' | 'OTHER' => {
  let hasKana = false;
  let hasHangul = false;
  let hasHanzi = false;
  let hasLatin = false;

  for (const char of text) {
    if (isJapanese(char) && (isKana(char) || isKanji(char))) {
      if (isKana(char)) hasKana = true;
      if (isKanji(char)) hasHanzi = true; // Kanji is structurally Hanzi
    } else if (isHangul(char)) {
      hasHangul = true;
    } else if (isHanzi(char)) {
      hasHanzi = true;
    } else if (/[a-zA-Z]/.test(char)) {
      hasLatin = true;
    }
  }

  if (hasHangul) return hasLatin ? 'MIXED' : 'KO';
  if (hasKana) return hasLatin ? 'MIXED' : 'JA'; // Kana implies Japanese
  if (hasHanzi && !hasKana && !hasHangul) return hasLatin ? 'MIXED' : 'ZH'; // Hanzi alone usually ZH
  if (hasLatin) return 'EN';
  
  return 'OTHER';
};

// --- Interactive Helpers ---

export const attemptRomajiToKana = (text: string): string | null => {
  if (!isRomaji(text)) return null;
  const converted = toHiragana(text);
  // Validation: If it still contains latin characters, it likely failed to convert cleanly
  // e.g. "react" -> "れあct"
  if (/[a-zA-Z]/.test(converted)) return null; 
  return converted;
};

export const generateRomanizationForLang = (text: string, lang: string): string | undefined => {
  if (lang === 'JA') {
    const result = toRomaji(text);
    // Strict Check: If result still contains Kanji, Kana, or Hangul, it means we couldn't fully romanize it
    // We only return it if it looks like Latin (allowing punctuation)
    // AND it must be different from the original (to avoid redundancy)
    if (!/[^\u0000-\u007F]/.test(result) && result !== text) return result;
    return undefined;
  }
  // Korean Romanization disabled as requested
  return undefined;
};

/**
 * Determine whether the text is hiragana (or contains hiragana within mixed text).
 */
export const hasHiragana = (text: string): boolean => {
  return Array.from(text).some(char => isHiragana(char));
};

/**
 * Determine whether the text is katakana (or contains katakana within mixed text).
 */
export const hasKatakana = (text: string): boolean => {
  return Array.from(text).some(char => isKatakana(char));
};

/**
 * Convert hiragana to katakana; leave other characters unchanged.
 */
export const convertHiraganaToKatakana = (text: string): string => {
  return toKatakana(text);
};

/**
 * Convert katakana to hiragana; leave other characters unchanged.
 */
export const convertKatakanaToHiragana = (text: string): string => {
  return toHiragana(text);
};

/**
 * Toggle between hiragana and katakana.
 * If the text contains hiragana, convert to katakana; if it contains katakana, convert to hiragana.
 * Does not rely on isJapanese; inspects the string directly for hiragana/katakana characters.
 */
export const toggleKanaType = (text: string): string | null => {
  const hasHira = hasHiragana(text);
  const hasKata = hasKatakana(text);
  
  // if there's no hiragana or katakana at all, conversion isn't possible
  if (!hasHira && !hasKata) {
    return null;
  }
  
  // if mostly hiragana, convert to katakana
  if (hasHira && !hasKata) {
    return convertHiraganaToKatakana(text);
  }
  
  // if mostly katakana, convert to hiragana
  if (hasKata && !hasHira) {
    return convertKatakanaToHiragana(text);
  }
  
  // when both are present, prefer converting to katakana (if hiragana is more common) or hiragana (if katakana is more common)
  if (hasHira && hasKata) {
    const hiraCount = Array.from(text).filter(char => isHiragana(char)).length;
    const kataCount = Array.from(text).filter(char => isKatakana(char)).length;
    
    if (hiraCount >= kataCount) {
      return convertHiraganaToKatakana(text);
    } else {
      return convertKatakanaToHiragana(text);
    }
  }
  
  return null;
};

// --- Extraction Strategies ---

const extractStructuralKeywords = (input: string): KeywordData[] => {
  const keywords: KeywordData[] = [];
  const bracketRegex = /\[(.*?)\]|\((.*?)\)|\{(.*?)\}/g;
  let match;
  while ((match = bracketRegex.exec(input)) !== null) {
    const content = match[1] || match[2] || match[3];
    if (content && content.trim().length > 1) {
      const cleaned = content.trim();
      keywords.push({
        original: cleaned,
        language: detectLanguage(cleaned),
        confidence: 0.9
      });
    }
  }
  return keywords;
};

const extractLinguisticKeywords = (input: string): KeywordData[] => {
  const keywords: KeywordData[] = [];
  const cleanInput = input.replace(/[\[\]\(\)\{\}_.-]/g, ' ');

  const extractWithLocale = (locale: string, text: string) => {
    try {
      // @ts-ignore
      const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
      const iterator = segmenter.segment(text);
      
      for (const segment of iterator) {
        const s = segment as any;
        if (s.isWordLike) {
          const word = s.segment as string;
          if (word.length < 2 && !isHanzi(word)) continue;
          if (COMMON_STOPWORDS.has(word.toLowerCase())) continue;
          if (!isNaN(Number(word))) continue;

          keywords.push({
            original: word,
            language: detectLanguage(word),
            confidence: 0.7
          });
        }
      }
    } catch (e) {
      console.warn(`Segmenter for ${locale} not supported`);
    }
  };

  extractWithLocale('ja', cleanInput);
  extractWithLocale('ko', cleanInput);
  
  const latins: string[] = (cleanInput.match(/[a-zA-Z0-9]+/g) || []) as string[];
  latins.forEach(w => {
    if (w.length > 2 && !COMMON_STOPWORDS.has(w.toLowerCase()) && isNaN(Number(w))) {
      keywords.push({ original: w, language: 'EN', confidence: 0.6 });
    }
  });

  return keywords;
};

// --- Main Service ---

export const extractKeywordsFromText = async (inputText: string): Promise<KeywordData[]> => {
  await new Promise(resolve => setTimeout(resolve, 500));

  const structural = extractStructuralKeywords(inputText);
  const linguistic = extractLinguisticKeywords(inputText);
  
  const allRaw = [...structural, ...linguistic];
  const uniqueMap = new Map<string, KeywordData>();

  allRaw.forEach(item => {
    const key = item.original.trim();
    if (!key) return;
    
    if (uniqueMap.has(key)) {
      const existing = uniqueMap.get(key)!;
      if (item.confidence > existing.confidence) {
        uniqueMap.set(key, item);
      }
    } else {
      uniqueMap.set(key, item);
    }
  });

  const results = Array.from(uniqueMap.values()).map(item => {
    let romanized: string | undefined = undefined;

    // Use shared logic for consistency
    romanized = generateRomanizationForLang(item.original, item.language);

    return { ...item, romanized };
  });

  return results;
};

