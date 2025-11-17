import { ZoomIn, ZoomOut, Maximize2, RotateCcw, Info } from 'lucide-react';
import { useState } from 'react';

interface ControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToScreen: () => void;
  onReset: () => void;
  zoom: number;
}

export default function Controls({
  onZoomIn,
  onZoomOut,
  onFitToScreen,
  onReset,
  zoom,
}: ControlsProps) {
  const [showLegend, setShowLegend] = useState(false);

  return (
    <>
      <div className="absolute top-4 left-4 bg-[#161b22] rounded-lg shadow-lg border border-gray-700 p-2 flex items-center space-x-1 z-10">
        <button
          onClick={onReset}
          className="p-2 hover:bg-gray-800 rounded transition-colors text-gray-300"
          title="Reset View"
        >
          <RotateCcw className="w-5 h-5" />
        </button>
        <button
          onClick={onFitToScreen}
          className="p-2 hover:bg-gray-800 rounded transition-colors text-gray-300"
          title="Fit to Screen"
        >
          <Maximize2 className="w-5 h-5" />
        </button>
        <div className="w-px h-6 bg-gray-700 mx-1"></div>
        <button
          onClick={onZoomOut}
          className="p-2 hover:bg-gray-800 rounded transition-colors text-gray-300"
          title="Zoom Out"
        >
          <ZoomOut className="w-5 h-5" />
        </button>
        <div className="px-2 text-sm font-medium min-w-[60px] text-center text-gray-300">
          {Math.round(zoom * 100)}%
        </div>
        <button
          onClick={onZoomIn}
          className="p-2 hover:bg-gray-800 rounded transition-colors text-gray-300"
          title="Zoom In"
        >
          <ZoomIn className="w-5 h-5" />
        </button>
        <div className="w-px h-6 bg-gray-700 mx-1"></div>
        <button
          onClick={() => setShowLegend(!showLegend)}
          className={`p-2 rounded transition-colors text-gray-300 ${showLegend ? 'bg-gray-800' : 'hover:bg-gray-800'}`}
          title="Legend"
        >
          <Info className="w-5 h-5" />
        </button>
      </div>

      {showLegend && (
        <div className="absolute top-20 left-4 bg-[#161b22] rounded-lg shadow-xl border border-gray-700 p-4 min-w-[200px] z-10">
          <h3 className="text-sm font-semibold text-gray-200 mb-3">Connection Types</h3>
          <div className="space-y-2 text-xs">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-0.5 bg-green-500"></div>
              <span className="text-gray-400">HTTPS</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-0.5 bg-blue-500"></div>
              <span className="text-gray-400">HTTP</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-0.5 bg-purple-500"></div>
              <span className="text-gray-400">SSH</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-0.5 bg-yellow-500"></div>
              <span className="text-gray-400">Database</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-0.5 bg-indigo-500"></div>
              <span className="text-gray-400">TCP</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-0.5 bg-pink-500"></div>
              <span className="text-gray-400">UDP</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

