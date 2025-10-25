import { useState } from 'react';
import { Download, Music, Video } from 'lucide-react';
import { downloadYouTubeContent } from './services/api';
import { DownloadCard } from './components/DownloadCard';
import { ErrorMessage } from './components/ErrorMessage';
import { LoadingSpinner } from './components/LoadingSpinner';
import type { DownloadResult, DownloadFormat } from './types';

function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DownloadResult | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<DownloadFormat>('mp3');

  const handleDownload = async () => {
    const trimmedUrl = url.trim();

    if (!trimmedUrl) {
      setError('Por favor, ingresa una URL válida');
      return;
    }

    setError('');
    setResult(null);
    setLoading(true);

    try {
      const data = await downloadYouTubeContent(trimmedUrl, selectedFormat);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar la solicitud');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !loading) {
      handleDownload();
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden bg-cover bg-center bg-fixed" style={{ backgroundImage: 'url(/background.jpg)' }}>
      <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-blue-950/90 to-slate-950/95 backdrop-blur-sm"></div>

      <div className="anime-symbol symbol-1">✦</div>
      <div className="anime-symbol symbol-2">★</div>
      <div className="anime-symbol symbol-3">♪</div>
      <div className="anime-symbol symbol-4">✧</div>
      <div className="anime-symbol symbol-5">☆</div>
      <div className="anime-symbol symbol-6">𖦹</div>
      <div className="anime-symbol symbol-7">⋆</div>

      <div className="absolute bottom-0 right-0 w-80 h-96 pointer-events-none z-20 hidden lg:block">
        <img
          src="/anime-character.png"
          alt=""
          className="w-full h-full object-contain drop-shadow-2xl animate-float"
          style={{ filter: 'drop-shadow(0 0 30px rgba(59, 130, 246, 0.5))' }}
        />
      </div>

      <div className="relative z-10 flex items-center justify-center min-h-screen p-4 lg:pr-80">
        <div className="w-full max-w-3xl">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center space-x-4 mb-6">
              <div className="relative group">
                <div className="absolute inset-0 bg-gradient-to-br from-red-500 to-pink-600 rounded-2xl blur-2xl opacity-60 group-hover:opacity-80 transition-opacity"></div>
                <div className="relative bg-gradient-to-br from-red-600 to-pink-600 rounded-2xl p-3 shadow-2xl transform group-hover:scale-110 transition-transform">
                  <svg className="w-10 h-10 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                  </svg>
                </div>
              </div>
              <div className="text-left">
                <h1 className="text-5xl md:text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-red-400 via-pink-400 to-blue-400 tracking-tight animate-gradient">
                  Liu.Tube
                </h1>
                <p className="text-blue-300 text-sm font-bold mt-1 tracking-wider">劉 • DOWNLOAD • 刘</p>
              </div>
            </div>
            <p className="text-slate-300 text-lg max-w-xl mx-auto font-medium">
              Descarga videos y audio de YouTube con la mejor calidad
            </p>
          </div>

          <div className="bg-slate-900/70 backdrop-blur-xl rounded-3xl shadow-2xl border-2 border-blue-500/30 p-6 md:p-8 mb-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-pink-500/20 to-blue-500/20 rounded-full blur-3xl"></div>

            <div className="relative">
              <div className="flex items-center justify-center space-x-3 mb-6">
                <button
                  onClick={() => setSelectedFormat('mp3')}
                  disabled={loading}
                  className={`flex items-center space-x-2 px-5 py-3 rounded-xl font-bold transition-all duration-300 ${
                    selectedFormat === 'mp3'
                      ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-lg shadow-pink-500/50 scale-105 border-2 border-pink-400'
                      : 'bg-slate-800/70 text-slate-300 hover:bg-slate-700 border-2 border-slate-600'
                  }`}
                >
                  <Music className="w-5 h-5" />
                  <span>MP3</span>
                </button>
                <button
                  onClick={() => setSelectedFormat('mp4')}
                  disabled={loading}
                  className={`flex items-center space-x-2 px-5 py-3 rounded-xl font-bold transition-all duration-300 ${
                    selectedFormat === 'mp4'
                      ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-lg shadow-cyan-500/50 scale-105 border-2 border-cyan-400'
                      : 'bg-slate-800/70 text-slate-300 hover:bg-slate-700 border-2 border-slate-600'
                  }`}
                >
                  <Video className="w-5 h-5" />
                  <span>MP4</span>
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="url-input" className="block text-sm font-bold text-blue-300 mb-2">
                    URL del Video
                  </label>
                  <input
                    type="url"
                    id="url-input"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={handleKeyPress}
                    placeholder="https://youtube.com/watch?v=..."
                    disabled={loading}
                    className="w-full px-5 py-4 bg-slate-950/90 border-2 border-blue-500/50 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-pink-500 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed text-base"
                    aria-label="URL del video de YouTube"
                  />
                </div>

                <button
                  onClick={handleDownload}
                  disabled={loading || !url.trim()}
                  className={`w-full font-black py-5 px-6 rounded-xl shadow-2xl transition-all duration-300 flex items-center justify-center space-x-3 disabled:cursor-not-allowed disabled:opacity-50 group text-lg border-2 ${
                    selectedFormat === 'mp3'
                      ? 'bg-gradient-to-r from-pink-600 via-purple-600 to-pink-600 hover:from-pink-700 hover:via-purple-700 hover:to-pink-700 text-white shadow-pink-500/50 border-pink-400'
                      : 'bg-gradient-to-r from-cyan-600 via-blue-600 to-cyan-600 hover:from-cyan-700 hover:via-blue-700 hover:to-cyan-700 text-white shadow-cyan-500/50 border-cyan-400'
                  }`}
                >
                  {loading ? (
                    <>
                      <LoadingSpinner />
                      <span>Procesando...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-6 h-6 group-hover:scale-110 transition-transform" />
                      <span>DESCARGAR {selectedFormat.toUpperCase()}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {error && <ErrorMessage message={error} />}
            {result && <DownloadCard result={result} />}
          </div>

          <footer className="text-center bg-slate-900/50 backdrop-blur-lg rounded-2xl p-4 border border-blue-500/20">
            <p className="text-slate-400 text-sm">
              Creado por <span className="font-black text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-blue-400">LIU-OFC</span>
            </p>
            <p className="text-slate-600 text-xs mt-1">Powered by 𝕷𝖎̈́𝖚̈́⋆𝕯̈́𝖔̈́𝖓̈́𝖎̈́</p>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default App;
