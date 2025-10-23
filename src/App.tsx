import { useState } from 'react';
import { Download, Music, Video, Sparkles } from 'lucide-react';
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
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-purple-950 to-slate-950 relative overflow-hidden">
      <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiNmZmZmZmYiIGZpbGwtb3BhY2l0eT0iMC4wMiI+PHBhdGggZD0iTTM2IDE2djZoLTZ2LTZoNnptMCAxMnY2aC02di02aDZ6bS0xMiAwdjZoLTZ2LTZoNnptMC0xMnY2aC02di02aDZ6Ii8+PC9nPjwvZz48L3N2Zz4=')] opacity-30"></div>

      <div className="absolute top-20 right-10 w-64 h-64 bg-pink-500/10 rounded-full blur-3xl animate-pulse"></div>
      <div className="absolute bottom-20 left-10 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl animate-pulse delay-1000"></div>

      <div className="relative z-10 flex items-center justify-center min-h-screen p-4">
        <div className="w-full max-w-4xl">
          <div className="text-center mb-12">
            <div className="inline-flex items-center space-x-4 mb-6">
              <div className="relative">
                <div className="absolute inset-0 bg-gradient-to-br from-red-500 to-pink-600 rounded-2xl blur-xl opacity-75 animate-pulse"></div>
                <div className="relative bg-gradient-to-br from-red-600 to-pink-600 rounded-2xl p-4 shadow-2xl">
                  <svg className="w-12 h-12 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                  </svg>
                </div>
              </div>
              <div className="text-left">
                <h1 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-red-400 via-pink-400 to-purple-400 tracking-tight">
                  Liu.Tube
                </h1>
                <div className="flex items-center space-x-2 mt-1">
                  <Sparkles className="w-4 h-4 text-pink-400" />
                  <p className="text-slate-300 text-sm font-medium">Descarga con estilo</p>
                </div>
              </div>
            </div>
            <p className="text-slate-400 text-lg max-w-2xl mx-auto">
              Convierte videos de YouTube a MP3 o descarga en MP4 con la mejor calidad
            </p>
          </div>

          <div className="bg-slate-900/60 backdrop-blur-2xl rounded-3xl shadow-2xl border border-slate-700/50 p-8 mb-8">
            <div className="mb-6">
              <div className="flex items-center justify-center space-x-4 mb-6">
                <button
                  onClick={() => setSelectedFormat('mp3')}
                  disabled={loading}
                  className={`flex items-center space-x-2 px-6 py-3 rounded-xl font-semibold transition-all duration-300 ${
                    selectedFormat === 'mp3'
                      ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-lg shadow-pink-500/50 scale-105'
                      : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Music className="w-5 h-5" />
                  <span>Audio MP3</span>
                </button>
                <button
                  onClick={() => setSelectedFormat('mp4')}
                  disabled={loading}
                  className={`flex items-center space-x-2 px-6 py-3 rounded-xl font-semibold transition-all duration-300 ${
                    selectedFormat === 'mp4'
                      ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-lg shadow-cyan-500/50 scale-105'
                      : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Video className="w-5 h-5" />
                  <span>Video MP4</span>
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="url-input" className="block text-sm font-semibold text-slate-300 mb-3">
                    Pega la URL del video de YouTube
                  </label>
                  <input
                    type="url"
                    id="url-input"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={handleKeyPress}
                    placeholder="https://youtube.com/watch?v=..."
                    disabled={loading}
                    className="w-full px-5 py-4 bg-slate-950/80 border-2 border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed text-lg"
                    aria-label="URL del video de YouTube"
                  />
                </div>

                <button
                  onClick={handleDownload}
                  disabled={loading || !url.trim()}
                  className={`w-full font-bold py-5 px-6 rounded-xl shadow-xl transition-all duration-300 flex items-center justify-center space-x-3 disabled:cursor-not-allowed disabled:opacity-50 group text-lg ${
                    selectedFormat === 'mp3'
                      ? 'bg-gradient-to-r from-pink-600 via-purple-600 to-pink-600 hover:from-pink-700 hover:via-purple-700 hover:to-pink-700 text-white shadow-pink-500/50'
                      : 'bg-gradient-to-r from-cyan-600 via-blue-600 to-cyan-600 hover:from-cyan-700 hover:via-blue-700 hover:to-cyan-700 text-white shadow-cyan-500/50'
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
                      <span>Descargar {selectedFormat.toUpperCase()}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {error && <ErrorMessage message={error} />}
            {result && <DownloadCard result={result} />}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <div className="bg-slate-900/40 backdrop-blur-xl rounded-2xl p-6 border border-slate-700/30">
              <div className="w-12 h-12 bg-gradient-to-br from-pink-500 to-purple-500 rounded-xl flex items-center justify-center mb-4">
                <Music className="w-6 h-6 text-white" />
              </div>
              <h3 className="text-white font-bold mb-2">Audio de Alta Calidad</h3>
              <p className="text-slate-400 text-sm">Descarga audio en formato MP3 con excelente calidad de sonido</p>
            </div>

            <div className="bg-slate-900/40 backdrop-blur-xl rounded-2xl p-6 border border-slate-700/30">
              <div className="w-12 h-12 bg-gradient-to-br from-cyan-500 to-blue-500 rounded-xl flex items-center justify-center mb-4">
                <Video className="w-6 h-6 text-white" />
              </div>
              <h3 className="text-white font-bold mb-2">Videos Completos</h3>
              <p className="text-slate-400 text-sm">Guarda tus videos favoritos en formato MP4 para verlos offline</p>
            </div>

            <div className="bg-slate-900/40 backdrop-blur-xl rounded-2xl p-6 border border-slate-700/30">
              <div className="w-12 h-12 bg-gradient-to-br from-green-500 to-emerald-500 rounded-xl flex items-center justify-center mb-4">
                <Sparkles className="w-6 h-6 text-white" />
              </div>
              <h3 className="text-white font-bold mb-2">Rápido y Fácil</h3>
              <p className="text-slate-400 text-sm">Proceso simple y rápido. Solo pega el link y descarga</p>
            </div>
          </div>

          <footer className="text-center">
            <p className="text-slate-500 text-sm">
              Creado con <span className="text-pink-400">♥</span> por <span className="font-bold text-slate-300">LIU-OFC</span>
            </p>
            <p className="text-slate-600 text-xs mt-2">Powered by 劉ī.am/𝕷𝖎̈́𝖚̈́⋆𝕯̈́𝖔̈́𝖓̈́𝖎̈́፨ᵒᶠᶜ刘</p>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default App;
