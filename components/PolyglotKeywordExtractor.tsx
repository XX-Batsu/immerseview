import React, { useState, useCallback } from 'react';
import { extractKeywordsFromText } from '../services/polyglotService';
import { KeywordData, ProcessStatus } from '../types';
import { KeywordChip } from './KeywordChip';
import { Sparkles, ArrowRight, Copy, RefreshCw, FileText, Cpu, WifiOff, Keyboard } from 'lucide-react';

export const PolyglotKeywordExtractor: React.FC = () => {
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<ProcessStatus>(ProcessStatus.IDLE);
  const [keywords, setKeywords] = useState<KeywordData[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleExtract = useCallback(async () => {
    if (!input.trim()) return;

    setStatus(ProcessStatus.PROCESSING);
    setError(null);
    setKeywords([]);

    try {
      const results = await extractKeywordsFromText(input);
      setKeywords(results);
      setStatus(ProcessStatus.SUCCESS);
    } catch (err: any) {
      setError(err.message || "Failed to extract keywords");
      setStatus(ProcessStatus.ERROR);
    }
  }, [input]);

  const handleCopyJson = () => {
    const jsonStr = JSON.stringify(keywords, null, 2);
    navigator.clipboard.writeText(jsonStr);
  };

  const handleCopyList = () => {
    const listStr = keywords.map(k => k.original).join(', ');
    navigator.clipboard.writeText(listStr);
  };

  return (
    <div className="h-full bg-gray-950 text-gray-100 flex flex-col md:flex-row font-sans selection:bg-blue-500/30">
      
      {/* Sidebar / Left Panel - Input */}
      <div className="w-full md:w-1/3 lg:w-1/4 bg-gray-900 border-r border-gray-800 flex flex-col h-full sticky top-0 z-10">
        <div className="p-6 border-b border-gray-800 flex items-center space-x-3">
          <div className="bg-blue-600 p-2 rounded-lg">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Polyglot</h1>
            <p className="text-xs text-gray-400">Local Keyword Engine</p>
          </div>
        </div>

        <div className="flex-1 p-6 flex flex-col overflow-y-auto">
          <div className="flex-1 flex flex-col">
            <label className="block text-sm font-medium text-gray-300 mb-2 flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-blue-400" />
              Input Text
            </label>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste text or filenames here..."
              className="w-full flex-1 min-h-[160px] bg-gray-950 border border-gray-700 rounded-xl p-4 text-gray-200 placeholder-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none transition-all text-sm leading-relaxed mb-4"
            />

            <button
              onClick={handleExtract}
              disabled={status === ProcessStatus.PROCESSING || !input.trim()}
              className={`w-full py-4 rounded-xl font-semibold text-white flex items-center justify-center space-x-2 transition-all shadow-lg mt-auto
                ${status === ProcessStatus.PROCESSING 
                  ? 'bg-gray-700 cursor-not-allowed' 
                  : 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 hover:shadow-blue-500/20 active:scale-[0.98]'
                }`}
            >
              {status === ProcessStatus.PROCESSING ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5" />
                  <span>Extract Keywords</span>
                </>
              )}
            </button>
          </div>
          
          <div className="pt-6 mt-4 border-t border-gray-800 text-xs text-gray-500 leading-relaxed">
            <p className="mb-2 font-semibold text-gray-400">Features:</p>
            <ul className="space-y-2">
              <li className="flex items-center space-x-2">
                 <WifiOff className="w-3 h-3" /> <span>Offline Processing</span>
              </li>
              <li className="flex items-center space-x-2">
                 <Cpu className="w-3 h-3" /> <span>Multi-Pass Algorithm</span>
              </li>
              <li className="flex items-center space-x-2">
                 <span className="w-3 h-3 flex items-center justify-center font-bold text-[9px] border border-gray-600 rounded">JP</span> <span>Kana Romanization</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Main Content / Right Panel - Output */}
      <div className="flex-1 bg-gray-950 flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="h-16 border-b border-gray-800 flex items-center justify-between px-8 bg-gray-950/50 backdrop-blur-sm sticky top-0 z-20">
          <div className="flex items-center space-x-2">
            <span className={`w-2 h-2 rounded-full ${status === ProcessStatus.SUCCESS ? 'bg-emerald-500 animate-pulse' : 'bg-gray-700'}`}></span>
            <span className="text-sm font-medium text-gray-300">
               {status === ProcessStatus.SUCCESS ? 'Local Extraction Complete' : 'Ready'}
            </span>
          </div>
          
          {keywords.length > 0 && (
            <div className="flex space-x-2">
              <button 
                onClick={handleCopyList}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-medium transition-colors border border-gray-700"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Copy List</span>
              </button>
              <button 
                onClick={handleCopyJson}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-medium transition-colors border border-gray-700"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy JSON</span>
              </button>
            </div>
          )}
        </div>

        {/* Results Area */}
        <div className="flex-1 overflow-y-auto p-8">
          
          {status === ProcessStatus.ERROR && (
             <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/50 text-red-200 text-center">
                {error}
             </div>
          )}

          {status === ProcessStatus.IDLE && keywords.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
              <ArrowRight className="w-16 h-16 mb-4 animate-pulse" />
              <p className="text-lg">Enter text to begin local extraction</p>
            </div>
          )}

          {status === ProcessStatus.PROCESSING && keywords.length === 0 && (
             <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 animate-pulse">
                {[...Array(8)].map((_, i) => (
                  <div key={i} className="h-24 bg-gray-800/50 rounded-lg border border-gray-800"></div>
                ))}
             </div>
          )}

          {keywords.length > 0 && (
            <div className="space-y-8">
              {/* Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                 <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-800">
                    <div className="text-gray-400 text-xs uppercase font-bold mb-1">Total Keywords</div>
                    <div className="text-2xl font-bold text-white">{keywords.length}</div>
                 </div>
                 <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-800">
                    <div className="text-gray-400 text-xs uppercase font-bold mb-1">Languages</div>
                    <div className="text-2xl font-bold text-white">
                      {new Set(keywords.map(k => k.language)).size}
                    </div>
                 </div>
                 <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-800">
                    <div className="text-gray-400 text-xs uppercase font-bold mb-1">Romanized</div>
                    <div className="text-2xl font-bold text-blue-400">
                      {keywords.filter(k => k.romanized).length}
                    </div>
                 </div>
              </div>

              {/* Grid */}
              <div>
                <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4">Extracted Entities</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {keywords.map((keyword, index) => (
                    <KeywordChip key={`${keyword.original}-${index}`} data={keyword} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

