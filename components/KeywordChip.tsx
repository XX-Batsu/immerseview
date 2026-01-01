import React, { useState, useRef, useEffect } from "react";
import { KeywordData } from "../types";
import { RefreshCcw, RotateCcw, Copy } from "lucide-react";
import {
  attemptRomajiToKana,
  generateRomanizationForLang,
  toggleKanaType,
  hasHiragana,
  hasKatakana,
} from "../services/polyglotService";
import { isHiragana, isKatakana } from "wanakana";

interface KeywordChipProps {
  data: KeywordData;
  onCopy?: (text: string) => void;
  onClick?: (data: KeywordData) => void;
}

const langColors: Record<string, string> = {
  JA: "bg-rose-500/20 text-rose-200 border-rose-500/50",
  KO: "bg-blue-500/20 text-blue-200 border-blue-500/50",
  ZH: "bg-amber-500/20 text-amber-200 border-amber-500/50",
  EN: "bg-emerald-500/20 text-emerald-200 border-emerald-500/50",
  MIXED: "bg-purple-500/20 text-purple-200 border-purple-500/50",
  OTHER: "bg-gray-500/20 text-gray-200 border-gray-500/50",
};

const langLabels: Record<string, string> = {
  JA: "JP",
  KO: "KR",
  ZH: "CN",
  EN: "EN",
  MIXED: "Mix",
  OTHER: "??",
};

const ORDERED_LANGS = ["EN", "JA", "KO", "ZH", "MIXED"];

export const KeywordChip: React.FC<KeywordChipProps> = ({
  data: initialData,
  onCopy,
  onClick,
}) => {
  const [data, setData] = useState<KeywordData>(initialData);
  const [isError, setIsError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>("Invalid Romaji");

  // save the original Japanese text (mixed hiragana/katakana state)
  const originalJapaneseTextRef = useRef<string | null>(null);

  // if the initial data is Japanese and contains mixed hiragana/katakana, save the original text
  useEffect(() => {
    if (
      initialData.language === "JA" &&
      hasHiragana(initialData.original) &&
      hasKatakana(initialData.original)
    ) {
      originalJapaneseTextRef.current = initialData.original;
    }
  }, []); // run only once at component init

  const colorClass = langColors[data.language] || langColors.OTHER;
  const label = langLabels[data.language] || data.language;

  const handleCycleLanguage = (e: React.MouseEvent) => {
    e.stopPropagation();
    const currentIndex = ORDERED_LANGS.indexOf(data.language);
    const nextIndex = (currentIndex + 1) % ORDERED_LANGS.length;
    const nextLang = ORDERED_LANGS[nextIndex] as KeywordData["language"];

    // When language changes, try to re-romanize
    // Note: If switching FROM Romaji, we don't automatically convert back unless we stored it.
    // Here we just re-run the service logic for the new language.
    const newRomanized = generateRomanizationForLang(data.original, nextLang);

    setData((prev) => ({
      ...prev,
      language: nextLang,
      romanized: newRomanized,
    }));
  };

  const handleConvertToKana = (e: React.MouseEvent) => {
    e.stopPropagation();

    // Attempt conversion
    const kana = attemptRomajiToKana(data.original);

    if (kana) {
      // Success
      // use the converted text; if the original mixed state was saved previously, the revert button will appear automatically
      setData((prev) => ({
        original: kana, // Main text becomes Kana
        romanized: prev.original, // Romanized becomes the old English/Romaji
        language: "JA",
        confidence: 1,
      }));
      setIsError(false);
      setErrorMessage("Invalid Romaji"); // reset to defaults
    } else {
      // Failure
      setErrorMessage("Invalid Romaji");
      setIsError(true);
      setTimeout(() => {
        setIsError(false);
        setErrorMessage("Invalid Romaji");
      }, 500); // Reset after animation
    }
  };

  const handleUndoConversion = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Simple heuristic undo: if we have romanized text, swap it back
    if (data.romanized && data.language === "JA") {
      setData({
        original: data.romanized,
        language: "EN",
        romanized: undefined,
        confidence: 1,
      });
    }
  };

  const handleToggleKana = (e: React.MouseEvent) => {
    e.stopPropagation();

    // try switching between hiragana and katakana
    const converted = toggleKanaType(data.original);

    if (converted) {
      setData((prev) => ({
        ...prev,
        original: converted,
        confidence: 1,
      }));
      setIsError(false);
      setErrorMessage("Invalid Romaji"); // reset to defaults
    } else {
      // if conversion isn't possible, play the error animation
      setErrorMessage("無法轉換假名");
      setIsError(true);
      setTimeout(() => {
        setIsError(false);
        setErrorMessage("Invalid Romaji"); // reset to defaults
      }, 500);
    }
  };

  // restore the original mixed hiragana/katakana state
  const handleRestoreOriginal = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (originalJapaneseTextRef.current) {
      setData((prev) => ({
        ...prev,
        original: originalJapaneseTextRef.current!,
        language: "JA",
        confidence: 1,
      }));
      setIsError(false);
      setErrorMessage("Invalid Romaji");
    }
  };

  // decide whether to show the hiragana/katakana switch button
  const shouldShowKanaToggle =
    data.language === "JA" &&
    (hasHiragana(data.original) || hasKatakana(data.original));

  // decide whether to show the revert-to-original button
  // shown when the language is Japanese, the original text is saved, and the current text differs from it
  const shouldShowRestoreButton =
    data.language === "JA" &&
    originalJapaneseTextRef.current !== null &&
    data.original !== originalJapaneseTextRef.current;

  // decide whether the current text is hiragana or katakana (used to pick the button icon)
  // count hiragana and katakana characters to decide the primary type
  const hiraCount = Array.from(data.original).filter((char) =>
    isHiragana(char)
  ).length;
  const kataCount = Array.from(data.original).filter((char) =>
    isKatakana(char)
  ).length;

  // decide the dominant character type:
  // - if only hiragana, show "カ" (clickable to switch to katakana)
  // - if only katakana, or katakana count >= hiragana count, show "か" (clickable to switch to hiragana)
  const isCurrentlyHiragana = hiraCount > 0 && kataCount === 0;
  const isCurrentlyKatakana =
    kataCount > 0 && (hiraCount === 0 || kataCount >= hiraCount);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onCopy) {
      onCopy(data.original);
    } else {
      navigator.clipboard.writeText(data.original);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    // only handle single clicks; ignore double-clicks and other events
    if (e.detail === 1 && onClick) {
      onClick(data);
    }
  };

  return (
    <div
      className={`relative group flex flex-col items-start p-3 rounded-lg border transition-all duration-200
        ${colorClass} 
        ${
          isError
            ? "animate-shake border-red-500 bg-red-500/20"
            : "hover:scale-105 hover:shadow-lg"
        }
        ${onClick ? "cursor-pointer" : ""}
      `}
      onClick={handleClick}
    >
      <div className="flex items-center justify-between w-full mb-1">
        {/* Language Badge - Clickable */}
        <button
          onClick={handleCycleLanguage}
          className="flex items-center space-x-1 text-xs font-bold opacity-60 tracking-wider border border-white/10 px-1.5 py-0.5 rounded hover:bg-white/10 hover:opacity-100 transition-all cursor-pointer select-none"
          title="Click to cycle language"
        >
          <span>{label}</span>
          <RefreshCcw className="w-2.5 h-2.5 opacity-50" />
        </button>

        <div className="flex items-center space-x-1">
          {/* Feature: EN -> JA (Romaji to Kana) */}
          {data.language === "EN" && (
            <button
              onClick={handleConvertToKana}
              className="p-1 rounded bg-white/5 hover:bg-white/20 text-white/50 hover:text-white transition-colors"
              title="Treat as Romaji & Convert to Hiragana"
            >
              <span className="text-[10px] font-serif font-bold">あ</span>
            </button>
          )}

          {/* Feature: JA -> EN (Switch back to EN if it was converted from Romaji) */}
          {data.language === "JA" && data.romanized && (
            <button
              onClick={handleUndoConversion}
              className="p-1 rounded bg-white/5 hover:bg-white/20 text-white/50 hover:text-white transition-colors"
              title="Revert to English/Romaji"
            >
              <span className="text-[10px] font-serif font-bold">Aa</span>
            </button>
          )}

          {/* Feature: Toggle between Hiragana and Katakana */}
          {shouldShowKanaToggle && (
            <button
              onClick={handleToggleKana}
              className="p-1 rounded bg-white/5 hover:bg-white/20 text-white/50 hover:text-white transition-colors"
              title={
                isCurrentlyHiragana
                  ? "Convert to Katakana (片假名)"
                  : isCurrentlyKatakana
                  ? "Convert to Hiragana (平假名)"
                  : "Toggle between Hiragana and Katakana"
              }
            >
              <span className="text-[10px] font-serif font-bold">
                {isCurrentlyHiragana ? "カ" : isCurrentlyKatakana ? "か" : "カ"}
              </span>
            </button>
          )}

          {/* Feature: Restore original mixed Hiragana/Katakana state */}
          {shouldShowRestoreButton && (
            <button
              onClick={handleRestoreOriginal}
              className="p-1 rounded bg-white/5 hover:bg-white/20 text-white/50 hover:text-white transition-colors"
              title="Restore original mixed Hiragana/Katakana (恢復原始混合狀態)"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          {/* Feature: Copy text */}
          <button
            onClick={handleCopy}
            className="p-1 rounded bg-white/5 hover:bg-white/20 text-white/50 hover:text-white transition-colors"
            title="複製文本"
          >
            <Copy className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="font-semibold text-lg leading-tight break-all select-all">
        {data.original}
      </div>

      {data.romanized && (
        <div className="text-sm opacity-80 mt-1 font-mono text-white/70 break-all">
          {data.romanized}
        </div>
      )}

      {/* Manual hint for error */}
      {isError && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[1px] rounded-lg">
          <span className="text-red-200 text-xs font-bold bg-red-900/80 px-2 py-1 rounded">
            {errorMessage}
          </span>
        </div>
      )}
    </div>
  );
};

// Add shake animation to tailwind config via style injection for simplicity without full config access
if (typeof document !== "undefined") {
  const style = document.createElement("style");
  style.textContent = `
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      25% { transform: translateX(-4px); }
      75% { transform: translateX(4px); }
    }
    .animate-shake {
      animation: shake 0.3s cubic-bezier(.36,.07,.19,.97) both;
    }
  `;
  if (!document.head.querySelector("style[data-keyword-chip]")) {
    style.setAttribute("data-keyword-chip", "true");
    document.head.appendChild(style);
  }
}
