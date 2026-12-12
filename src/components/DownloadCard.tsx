import { useEffect } from 'react';
import { Download, FileAudio, Video } from 'lucide-react';
import type { DownloadResult } from '../types';

interface DownloadCardProps {
  result: DownloadResult;
}

export function DownloadCard({ result }: DownloadCardProps) {
  useEffect(() => {
    if (!result.dl_url.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(result.dl_url);
  }, [result.dl_url]);

  const sanitizeFilename = (title: string, format: string): string => {
    const cleanTitle = title.replace(/[^a-z0-9\-_. ]/gi, '_');
    const cleanFormat = format.replace(/[^a-z0-9]/gi, '');
    return `${cleanTitle}.${cleanFormat}`;
  };

  const isVideo = result.format === 'mp4';

  return (
    <div className="mt-6 animate-fadeIn">
      <div className={`bg-gradient-to-br rounded-2xl p-6 border shadow-xl ${
        isVideo
          ? 'from-cyan-900/40 to-blue-900/40 border-cyan-500/30 shadow-cyan-500/20'
          : 'from-pink-900/40 to-purple-900/40 border-pink-500/30 shadow-pink-500/20'
      }`}>
        <div className="flex items-start space-x-4">
          <div className="flex-shrink-0">
            <div className={`w-14 h-14 bg-gradient-to-br rounded-xl flex items-center justify-center shadow-lg ${
              isVideo
                ? 'from-cyan-500 to-blue-500 shadow-cyan-500/40'
                : 'from-pink-500 to-purple-500 shadow-pink-500/40'
            }`}>
              {isVideo ? (
                <Video className="w-7 h-7 text-white" />
              ) : (
                <FileAudio className="w-7 h-7 text-white" />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-bold text-white mb-2 line-clamp-2">
              {result.title}
            </h3>
            <div className="flex items-center space-x-3 mb-4">
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                isVideo
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'bg-pink-500/20 text-pink-300 border border-pink-500/40'
              }`}>
                {result.format.toUpperCase()}
              </span>
              <span className="text-slate-400 text-sm font-medium">Listo para descargar</span>
            </div>

            <a
              href={result.dl_url}
              download={result.filename || sanitizeFilename(result.title, result.format)}
              className={`inline-flex items-center justify-center space-x-2 w-full font-bold py-3.5 px-5 rounded-xl shadow-lg hover:shadow-xl transition-all duration-300 group ${
                isVideo
                  ? 'bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-700 hover:to-blue-700'
                  : 'bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-700 hover:to-purple-700'
              } text-white`}
            >
              <Download className="w-5 h-5 group-hover:translate-y-0.5 transition-transform" />
              <span>Descargar {isVideo ? 'Video' : 'Audio'}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
