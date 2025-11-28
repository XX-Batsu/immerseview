import React from 'react';
import { FileNode, SlideShowState } from '../types';
import { Play, ArrowLeft, ArrowRight, Maximize2, Minimize2, X, Tag as TagIcon } from 'lucide-react';

/**
 * Props for SlideshowView.
 */
interface SlideshowViewProps {
  /** Playback state. */
  slideshow: SlideShowState;
  /** Set playback state. */
  setSlideshow: React.Dispatch<React.SetStateAction<SlideShowState>>;
  /** Currently previewed node. */
  previewNode: FileNode | null;
  /** Current preview image URL. */
  previewSrc: string | null;
  /** Tags on the current file. */
  currentTags: string[];
  /** Content of the tag input. */
  tagInput: string;
  /** Set the content of the tag input. */
  setTagInput: React.Dispatch<React.SetStateAction<string>>;
  /** Globally known tags (for autocomplete). */
  knownTags: string[];
  /** Whether fullscreen. */
  isFullscreen: boolean;
  /** Progress percentage. */
  progress: number;
  /** Countdown number (shown for the last few images). */
  countdown: number | null;
  /** Handle mouse-click events. */
  onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void;
  /** Stop playback. */
  onStop: () => void;
  /** Navigate to the previous/next image. */
  onNavigate: (direction: 'next' | 'prev') => void;
  /** Toggle fullscreen. */
  onToggleFullscreen: () => void;
  /** Add a tag. */
  onAddTag: (tag: string) => void;
  /** Remove a tag. */
  onRemoveTag: (tag: string) => void;
}

/**
 * Slideshow-mode view component.
 * Renders the playback UI in fullscreen mode.
 */
export const SlideshowView: React.FC<SlideshowViewProps> = ({
  slideshow,
  setSlideshow,
  previewNode,
  previewSrc,
  currentTags,
  tagInput,
  setTagInput,
  knownTags,
  isFullscreen,
  progress,
  countdown,
  onMouseDown,
  onStop,
  onNavigate,
  onToggleFullscreen,
  onAddTag,
  onRemoveTag
}) => {
  return (
    <div
      className="fixed inset-0 bg-black flex items-center justify-center z-50 overflow-hidden"
      onMouseDown={onMouseDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {}
      {previewSrc && (
        <img 
          src={previewSrc} 
          alt="Slideshow"
          className="transition-transform duration-300 ease-out"
          style={{ 
            maxWidth: '100%', 
            maxHeight: '100%', 
            objectFit: 'contain',
            transform: `scale(${slideshow.zoom})`
          }} 
        />
      )}
      
      {}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-800">
        <div 
          className="h-full bg-white transition-all duration-300"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      
      {}
      {countdown !== null && (
        <div className="absolute bottom-4 right-4 text-white text-6xl font-bold opacity-50 pointer-events-none">
          {countdown}
        </div>
      )}

      {}
      {slideshow.isPaused && (
        <div
          className="absolute inset-x-0 bottom-0 bg-gray-900/90 text-white p-6 backdrop-blur-sm border-t border-gray-700 animate-in slide-in-from-bottom-5"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-4">
            
            {}
            <div className="flex justify-between items-start">
              <div>
                 <h2 className="text-xl font-bold truncate max-w-2xl">{previewNode?.name}</h2>
                 <p className="text-gray-400 text-sm font-mono truncate max-w-3xl">{previewNode?.parentId}</p>
              </div>
              <button onClick={onStop} className="p-2 hover:bg-gray-700 rounded-full text-red-400 transition-colors">
                <X size={24} />
              </button>
            </div>

            {}
            <div className="flex flex-wrap gap-2 items-center">
              <TagIcon size={18} className="text-yellow-500" />
              {currentTags.map(tag => (
                <span key={tag} className="bg-gray-700 px-2 py-1 rounded-md text-sm flex items-center gap-1">
                  {tag}
                  <button onClick={() => onRemoveTag(tag)} className="hover:text-red-400"><X size={12}/></button>
                </span>
              ))}
              
              <div className="relative group">
                <input 
                  type="text" 
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onAddTag(tagInput);
                  }}
                  placeholder="+ Add Tag"
                  className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500 w-32 focus:w-48 transition-all"
                />
                {}
                {tagInput && (
                  <div className="absolute bottom-full left-0 w-full bg-gray-800 border border-gray-600 rounded mb-1 max-h-32 overflow-y-auto hidden group-focus-within:block">
                    {knownTags.filter(t => t.toLowerCase().includes(tagInput.toLowerCase())).map(t => (
                      <div 
                        key={t} 
                        className="px-2 py-1 hover:bg-blue-600 cursor-pointer text-sm"
                        onClick={() => onAddTag(t)}
                      >
                        {t}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {}
            <div className="flex items-center justify-between mt-2">
              <div className="flex items-center gap-4">
                <div className="text-sm text-gray-400">
                  Zoom: {Math.round(slideshow.zoom * 100)}%
                </div>
                <div className="text-sm text-gray-400">
                  Image {slideshow.currentIndex + 1} / {slideshow.playlist.length}
                </div>
              </div>

              <div className="flex items-center gap-6">
                 <button onClick={() => onNavigate('prev')} className="p-2 bg-gray-800 rounded-full hover:bg-gray-700"><ArrowLeft /></button>
                 <button 
                    onClick={() => setSlideshow(prev => ({...prev, isPaused: false}))}
                    className="p-4 bg-blue-600 rounded-full hover:bg-blue-500 shadow-lg shadow-blue-900/50"
                 >
                   <Play fill="white" />
                 </button>
                 <button onClick={() => onNavigate('next')} className="p-2 bg-gray-800 rounded-full hover:bg-gray-700"><ArrowRight /></button>
                 <button 
                   onClick={onToggleFullscreen}
                   className="p-2 bg-gray-800 rounded-full hover:bg-gray-700"
                   title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                 >
                   {isFullscreen ? <Minimize2 /> : <Maximize2 />}
                 </button>
              </div>

              <div className="w-[100px]"></div> {}
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

