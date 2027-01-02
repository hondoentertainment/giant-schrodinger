import React, { useState, useRef, useEffect, useCallback } from 'react';
import { MEDIA_TYPES } from '../../data/themes';
import { getAssetMediaLabel } from '../../services/assetSelection';
import { isGiphyUrl } from '../../services/memeResolve';
import { getYoutubeEmbedUrl, getYoutubeVideoIdFromAsset } from '../../lib/youtube';
import { buildResponsiveSrcSet, getGiphyPreviewUrl, buildBlurPlaceholderUrl } from '../../lib/mediaLoad';
import { buildLocalConceptImage, conceptObjectPosition, isBrittleImageUrl, reliableImageUrl } from '../../lib/conceptArt';
import { MediaLoadingShell } from '../../components/MediaLoadingShell';
import { useTranslation } from '../../hooks/useTranslation';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';

// ── Meme circle (GIFs/images with letterboxing) ──
function VennMeme({ asset }) {
    const [loaded, setLoaded] = useState(false);
    const [useFallback, setUseFallback] = useState(false);
    const [useFullRes, setUseFullRes] = useState(!getGiphyPreviewUrl(asset.url));
    const safeUrl = reliableImageUrl(asset.url, asset.label || asset.id || 'meme', { id: asset.id, categories: asset.categories });
    const safeFallback = reliableImageUrl(asset.fallbackUrl, `${asset.label || asset.id || 'meme'}-fallback`, {
        id: asset.id,
        categories: asset.categories,
        variant: 'fallback',
    });
    const previewUrl = asset.previewUrl || getGiphyPreviewUrl(safeUrl);
    const primaryUrl = useFullRes ? safeUrl : (previewUrl || safeUrl);
    const src = useFallback && safeFallback && safeFallback !== primaryUrl ? safeFallback : primaryUrl;
    const blurUrl = !isBrittleImageUrl(asset.blurUrl) && asset.blurUrl
        ? asset.blurUrl
        : (useFallback ? null : buildBlurPlaceholderUrl(safeFallback));
    const showGiphyAttribution = asset.memeSource === 'giphy' || isGiphyUrl(asset.url);

    const handleLoad = () => {
        setLoaded(true);
        if (!useFullRes && previewUrl && asset.url && previewUrl !== asset.url) {
            setUseFullRes(true);
            setLoaded(false);
        }
    };

    return (
        <div className="relative overflow-hidden w-full h-full bg-black">
            <MediaLoadingShell blurUrl={blurUrl} loaded={loaded} label={asset.label} />
            <img
                src={src}
                alt={asset.label}
                className={`w-full h-full ${showGiphyAttribution ? 'object-contain' : 'object-cover'} transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
                style={showGiphyAttribution ? undefined : { objectPosition: conceptObjectPosition(src) }}
                referrerPolicy="no-referrer"
                onLoad={handleLoad}
                onError={() => {
                    if (!useFallback && safeFallback && src !== safeFallback) {
                        setUseFallback(true);
                        setLoaded(false);
                        return;
                    }
                    setLoaded(true);
                }}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                draggable={false}
            />
            {showGiphyAttribution && (
                <a
                    href="https://giphy.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute bottom-2 right-2 z-20 px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-sm text-[9px] font-medium text-white/70 hover:text-white border border-white/10"
                    aria-label="Meme via Giphy"
                >
                    via Giphy
                </a>
            )}
        </div>
    );
}

// ── Image circle ──
function VennImage({ asset }) {
    const [loaded, setLoaded] = useState(false);
    const [fallbackLevel, setFallbackLevel] = useState(0);
    // 0 = primary, 1 = fallback URL, 2 = gradient card

    const primary = reliableImageUrl(asset.url, asset.label || asset.id || 'concept', {
        id: asset.id,
        categories: asset.categories,
    });
    const fallbackCandidate = reliableImageUrl(asset.fallbackUrl, `${asset.label || asset.id || 'concept'}-fallback`, {
        id: asset.id,
        categories: asset.categories,
        variant: 'fallback',
    });
    const fallback = fallbackCandidate !== primary ? fallbackCandidate : null;
    const src = fallbackLevel === 0 ? primary : fallback;
    const blurSource = !isBrittleImageUrl(asset.blurUrl) ? asset.blurUrl : null;
    const blurUrl = blurSource || buildBlurPlaceholderUrl(src);

    const handleError = () => {
        if (fallbackLevel === 0 && fallback) {
            setFallbackLevel(1);
            setLoaded(false);
        } else {
            setFallbackLevel(2);
        }
    };

    if (fallbackLevel >= 2 || !src) {
        return (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-600 to-indigo-800 text-white text-sm sm:text-xl font-bold px-[24%] text-center">
                {asset.label || 'Mystery Concept'}
            </div>
        );
    }

    return (
        <div className="relative overflow-hidden w-full h-full bg-[#120a24]">
            <MediaLoadingShell blurUrl={blurUrl} loaded={loaded} label={asset.label} />
            <img
                src={src}
                srcSet={buildResponsiveSrcSet(src)}
                sizes="(max-width: 640px) 400px, (max-width: 1024px) 640px, 1080px"
                alt={asset.label}
                className={`w-full h-full object-cover transition-all duration-700 ease-out ${
                    loaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.03]'
                }`}
                style={{ objectPosition: conceptObjectPosition(src) }}
                referrerPolicy="no-referrer"
                onError={handleError}
                onLoad={() => setLoaded(true)}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                draggable={false}
            />
        </div>
    );
}

// ── YouTube embed circle ──
function VennYoutube({ asset, videoId }) {
    const containerRef = useRef(null);
    const iframeRef = useRef(null);
    const [loaded, setLoaded] = useState(false);
    const [shouldLoadIframe, setShouldLoadIframe] = useState(false);
    const [playing, setPlaying] = useState(true);
    const [muted, setMuted] = useState(true);

    const embedUrl = getYoutubeEmbedUrl(videoId, { autoplay: true, mute: true, loop: true });
    const posterUrl = asset.posterUrl || asset.blurUrl;

    useEffect(() => {
        const node = containerRef.current;
        if (!node) return undefined;

        if (typeof IntersectionObserver === 'undefined') {
            setShouldLoadIframe(true);
            return undefined;
        }

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setShouldLoadIframe(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '80px', threshold: 0.01 },
        );
        observer.observe(node);

        // Eager load when already visible (e.g. round screen mounts in view).
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            setShouldLoadIframe(true);
            observer.disconnect();
        }

        return () => observer.disconnect();
    }, []);

    const postPlayerCommand = useCallback((func) => {
        const frame = iframeRef.current?.contentWindow;
        if (!frame) return;
        frame.postMessage(JSON.stringify({ event: 'command', func, args: '' }), '*');
    }, []);

    const togglePlay = useCallback((e) => {
        e.stopPropagation();
        if (playing) {
            postPlayerCommand('pauseVideo');
            setPlaying(false);
        } else {
            postPlayerCommand('playVideo');
            setPlaying(true);
        }
    }, [playing, postPlayerCommand]);

    const toggleMute = useCallback((e) => {
        e.stopPropagation();
        if (muted) {
            postPlayerCommand('unMute');
            setMuted(false);
        } else {
            postPlayerCommand('mute');
            setMuted(true);
        }
    }, [muted, postPlayerCommand]);

    return (
        <div ref={containerRef} className="relative w-full h-full">
            <MediaLoadingShell blurUrl={posterUrl} loaded={loaded} label={asset.label} />
            {shouldLoadIframe && (
                <iframe
                    ref={iframeRef}
                    src={embedUrl}
                    title={asset.label || 'YouTube video'}
                    className={`absolute inset-0 w-full h-full border-0 transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    loading="lazy"
                    onLoad={() => setLoaded(true)}
                />
            )}
            {loaded && (
                <div className="absolute top-3 right-3 flex gap-1.5 z-20">
                    <button
                        onClick={togglePlay}
                        className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-all min-w-[44px] min-h-[44px]"
                        aria-label={playing ? 'Pause video' : 'Play video'}
                        title={playing ? 'Pause' : 'Play'}
                    >
                        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                        onClick={toggleMute}
                        className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-all min-w-[44px] min-h-[44px]"
                        aria-label={muted ? 'Unmute video' : 'Mute video'}
                        title={muted ? 'Unmute' : 'Mute'}
                    >
                        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                </div>
            )}
        </div>
    );
}

// ── Native file video circle ──
const VIDEO_LOAD_TIMEOUT_MS = 5000;

function VennNativeVideo({ asset }) {
    const videoRef = useRef(null);
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState(false);
    const [playing, setPlaying] = useState(true);
    const [muted, setMuted] = useState(true);

    useEffect(() => {
        const v = videoRef.current;
        if (!v) return;
        v.play().catch(() => {});
    }, []);

    const togglePlay = useCallback((e) => {
        e.stopPropagation();
        const v = videoRef.current;
        if (!v) return;
        if (v.paused) {
            v.play().catch(() => {});
            setPlaying(true);
        } else {
            v.pause();
            setPlaying(false);
        }
    }, []);

    const toggleMute = useCallback((e) => {
        e.stopPropagation();
        const v = videoRef.current;
        if (!v) return;
        v.muted = !v.muted;
        setMuted(v.muted);
    }, []);

    const handleError = () => {
        const v = videoRef.current;
        if (v && asset.fallbackUrl && v.src !== asset.fallbackUrl) {
            v.src = asset.fallbackUrl;
            return;
        }
        setFailed(true);
    };

    // A blocked or very slow clip never fires an error, so stop waiting for it.
    useEffect(() => {
        if (loaded || failed) return undefined;
        const timer = setTimeout(() => setFailed(true), VIDEO_LOAD_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [loaded, failed]);

    if (failed && !loaded) {
        const label = asset.label || 'Video prompt';
        return <img src={buildLocalConceptImage(label)} alt={label} className="w-full h-full object-cover" data-testid="video-still" />;
    }

    return (
        <>
            <MediaLoadingShell
                blurUrl={asset.posterUrl || asset.blurUrl}
                loaded={loaded}
                label={asset.label}
            />
            <video
                ref={videoRef}
                src={asset.url}
                poster={asset.posterUrl || ''}
                className={`w-full h-full object-cover transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
                loop
                muted={muted}
                playsInline
                preload="metadata"
                onLoadedData={() => setLoaded(true)}
                onCanPlay={() => setLoaded(true)}
                onError={handleError}
            />
            {loaded && (
                <div className="absolute top-3 right-3 flex gap-1.5 z-20">
                    <button
                        onClick={togglePlay}
                        className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-all min-w-[44px] min-h-[44px]"
                        aria-label={playing ? 'Pause video' : 'Play video'}
                        title={playing ? 'Pause' : 'Play'}
                    >
                        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                        onClick={toggleMute}
                        className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-all min-w-[44px] min-h-[44px]"
                        aria-label={muted ? 'Unmute video' : 'Mute video'}
                        title={muted ? 'Unmute' : 'Mute'}
                    >
                        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                </div>
            )}
        </>
    );
}

function VennVideo({ asset }) {
    const youtubeId = getYoutubeVideoIdFromAsset(asset);
    if (youtubeId) return <VennYoutube asset={asset} videoId={youtubeId} />;
    return <VennNativeVideo asset={asset} />;
}

// ── Audio circle with waveform visualization ──
function VennAudio({ asset }) {
    const audioRef = useRef(null);
    const canvasRef = useRef(null);
    const analyserRef = useRef(null);
    const animFrameRef = useRef(null);
    const [loaded, setLoaded] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [coverLoaded, setCoverLoaded] = useState(false);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;

        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;

        return () => {
            cancelAnimationFrame(animFrameRef.current);
            ctx.close().catch(() => {});
        };
    }, []);

    const drawWaveform = useCallback(() => {
        const canvas = canvasRef.current;
        const analyser = analyserRef.current;
        if (!canvas || !analyser) return;

        const ctx = canvas.getContext('2d');
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const draw = () => {
            animFrameRef.current = requestAnimationFrame(draw);
            analyser.getByteFrequencyData(dataArray);

            const w = canvas.width;
            const h = canvas.height;
            ctx.clearRect(0, 0, w, h);

            const barWidth = (w / bufferLength) * 1.5;
            const centerY = h / 2;

            for (let i = 0; i < bufferLength; i++) {
                const barHeight = (dataArray[i] / 255) * (h * 0.35);
                const x = i * (barWidth + 1);
                const gradient = ctx.createLinearGradient(x, centerY - barHeight, x, centerY + barHeight);
                gradient.addColorStop(0, 'rgba(168, 85, 247, 0.9)');
                gradient.addColorStop(0.5, 'rgba(236, 72, 153, 0.8)');
                gradient.addColorStop(1, 'rgba(168, 85, 247, 0.9)');
                ctx.fillStyle = gradient;
                ctx.fillRect(x, centerY - barHeight, barWidth, barHeight * 2);
            }
        };

        draw();
    }, []);

    const togglePlay = useCallback((e) => {
        e.stopPropagation();
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) {
            audio.play().catch(() => {});
            setPlaying(true);
            drawWaveform();
        } else {
            audio.pause();
            setPlaying(false);
            cancelAnimationFrame(animFrameRef.current);
        }
    }, [drawWaveform]);

    const handleTimeUpdate = () => {
        const audio = audioRef.current;
        if (audio && audio.duration) {
            setProgress((audio.currentTime / audio.duration) * 100);
        }
    };

    const handleCoverError = (event) => {
        const fallback = asset.coverFallbackUrl
            ? reliableImageUrl(asset.coverFallbackUrl, `${asset.label || asset.id || 'cover'}-fallback`, { id: asset.id, variant: 'fallback' })
            : '';
        if (fallback && event.currentTarget.src !== fallback) {
            event.currentTarget.src = fallback;
        }
        event.currentTarget.onerror = null;
    };

    const coverSrc = asset.coverUrl
        ? reliableImageUrl(asset.coverUrl, asset.label || asset.id || 'cover', { id: asset.id })
        : '';
    const coverBlurUrl = coverSrc && !isBrittleImageUrl(asset.coverBlurUrl)
        ? (asset.coverBlurUrl || buildBlurPlaceholderUrl(coverSrc))
        : null;

    return (
        <div className="w-full h-full relative flex flex-col items-center justify-center">
            {coverBlurUrl && !coverLoaded && (
                <img
                    src={coverBlurUrl}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-md brightness-50"
                    referrerPolicy="no-referrer"
                />
            )}
            {coverSrc && (
                <img
                    src={coverSrc}
                    alt={asset.label}
                    className={`absolute inset-0 w-full h-full object-cover object-center brightness-50 transition-opacity duration-500 ${coverLoaded ? 'opacity-100' : 'opacity-0'}`}
                    onLoad={() => setCoverLoaded(true)}
                    onError={handleCoverError}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    draggable={false}
                />
            )}
            {!coverSrc && (
                <div className="absolute inset-0 bg-gradient-to-br from-purple-900/60 to-pink-900/60" />
            )}

            <audio
                ref={audioRef}
                src={asset.url}
                loop
                crossOrigin="anonymous"
                preload="auto"
                onCanPlay={() => setLoaded(true)}
                onTimeUpdate={handleTimeUpdate}
            />

            <canvas
                ref={canvasRef}
                width={300}
                height={200}
                className="relative z-10 w-3/4 h-1/3 pointer-events-none"
            />

            <button
                onClick={togglePlay}
                className="relative z-20 mt-2 w-14 h-14 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-white/30 hover:scale-110 transition-all shadow-lg border border-white/20 min-w-[56px] min-h-[56px]"
                aria-label={playing ? 'Pause audio' : 'Play audio'}
                title={playing ? 'Pause' : 'Play'}
            >
                {playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
            </button>

            {loaded && (
                <div className="relative z-10 w-3/4 mt-3">
                    <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                        <div
                            className="h-full rounded-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-200"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                </div>
            )}

            {!loaded && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/5 animate-pulse z-30">
                    <div className="w-12 h-12 rounded-full border-2 border-white/20 border-t-white/60 animate-spin" />
                </div>
            )}
        </div>
    );
}

// ── Media dispatcher ──
function VennMedia({ asset }) {
    const type = asset?.type || MEDIA_TYPES.IMAGE;
    if (type === MEDIA_TYPES.VIDEO) return <VennVideo asset={asset} />;
    if (type === MEDIA_TYPES.AUDIO) return <VennAudio asset={asset} />;
    if (type === MEDIA_TYPES.MEME) return <VennMeme asset={asset} />;
    return <VennImage asset={asset} />;
}

// ── Concept title caption below each circle ──
function ConceptCaption({ label, align = 'left', accentColor, assetType }) {
    const conceptLabel = getAssetMediaLabel(assetType);
    return (
        <div
            className={`flex flex-col gap-1 min-w-0 rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 backdrop-blur-md ${
                align === 'right' ? 'items-end text-right' : 'items-start text-left'
            }`}
            style={{
                maxWidth: '46%',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderTop: `2px solid ${accentColor ? `${accentColor}99` : 'rgba(255,255,255,0.08)'}`,
            }}
        >
            <span
                className={`inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.12em] ${
                    align === 'right' ? 'flex-row-reverse' : ''
                }`}
                style={{ color: accentColor ? `${accentColor}cc` : 'rgba(255,255,255,0.45)' }}
            >
                <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: accentColor || 'rgba(255,255,255,0.45)' }}
                />
                {conceptLabel}
            </span>
            <h3 className="font-display text-sm sm:text-base md:text-lg font-semibold text-white leading-snug line-clamp-3">
                {label}
            </h3>
        </div>
    );
}

// ── Single Venn circle ──
function VennCircle({ asset, side, colorblindMode, colors }) {
    const assetType = asset?.type || MEDIA_TYPES.IMAGE;
    const isAudio = assetType === MEDIA_TYPES.AUDIO;
    const isLeft = side === 'left';
    const accentColor = isLeft ? colors.left : colors.right;
    const patternId = isLeft ? 'pattern-left' : 'pattern-right';

    const sideTint = assetType === MEDIA_TYPES.IMAGE
        ? (colorblindMode
            ? `linear-gradient(to ${isLeft ? 'right' : 'left'}, ${accentColor}14, transparent 28%)`
            : 'none')
        : colorblindMode
            ? `linear-gradient(to ${isLeft ? 'right' : 'left'}, ${accentColor}20, transparent 55%)`
            : isAudio
                ? `linear-gradient(to ${isLeft ? 'right' : 'left'}, ${isLeft ? 'rgba(168,85,247,0.12)' : 'rgba(236,72,153,0.12)'}, transparent 55%)`
                : 'none';

    return (
        <div
            className={`absolute ${isLeft ? 'left-0' : 'right-0'} w-[60%] sm:w-[54%] aspect-square z-[1] ${
                isLeft ? 'venn-circle-enter-left' : 'venn-circle-enter-right'
            }`}
        >
        <div
            className="relative w-full h-full rounded-full overflow-hidden transition-transform hover:scale-[1.015] duration-500 shadow-2xl group"
            style={{
                border: `2px solid ${colorblindMode ? accentColor : 'rgba(255,255,255,0.18)'}`,
                boxShadow: `0 24px 56px -16px ${accentColor}44, 0 0 0 1px rgba(255,255,255,0.06) inset`,
            }}
        >
            <VennMedia asset={asset} />

            {/* Photos stay uncovered. Memes and audio keep a light edge so letterboxing reads as a circle. */}
            {assetType !== MEDIA_TYPES.IMAGE && (
                <div
                    className={`absolute inset-0 pointer-events-none rounded-full ${
                        isAudio
                            ? isLeft
                                ? 'bg-gradient-to-t from-purple-900/50 via-transparent to-black/10'
                                : 'bg-gradient-to-t from-fuchsia-900/50 via-transparent to-black/10'
                            : 'bg-[radial-gradient(circle_at_center,transparent_78%,rgba(0,0,0,0.22)_100%)]'
                    }`}
                />
            )}

            {sideTint !== 'none' && (
                <div className="absolute inset-0 pointer-events-none rounded-full" style={{ background: sideTint }} />
            )}

            {colorblindMode && (
                <svg className="absolute inset-0 w-full h-full pointer-events-none z-[2]" aria-hidden="true">
                    <rect width="100%" height="100%" fill={`url(#${patternId})`} />
                </svg>
            )}

            {/* Inner ring for polish */}
            <div
                className="absolute inset-[3px] rounded-full pointer-events-none z-[3]"
                style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)' }}
            />

            {assetType !== MEDIA_TYPES.IMAGE && (
                <div className={`absolute top-2.5 ${isLeft ? 'left-2.5' : 'right-2.5'} z-20`}>
                    <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-sm text-[10px] font-bold text-white/80 uppercase tracking-wider border border-white/10">
                        {getAssetMediaLabel(assetType)}
                    </span>
                </div>
            )}
        </div>
        </div>
    );
}

// Lens (vesica) where the two circles overlap, in the 200x110 viewBox used below.
// Circles: r=54, cy=55, cx=54 (left) and cx=146 (right) -> intersection points at
// x=100, y=55 +/- sqrt(54^2 - 46^2) ~= 28.28.
const LENS_PATH = 'M 100 26.72 A 54 54 0 0 1 100 83.28 A 54 54 0 0 1 100 26.72 Z';

// ── Main Venn Diagram ──
export const VennDiagram = React.memo(function VennDiagram({ leftAsset, rightAsset, mediaLoading = false }) {
    const { t } = useTranslation();
    const colorblindMode = localStorage.getItem('venn_colorblind') === 'true';

    const COLORS = colorblindMode
        ? { left: '#0ea5e9', right: '#f97316', overlap: '#10b981' }
        : { left: '#0A84FF', right: '#BF5AF2', overlap: '#FFD60A' };

    // Re-key the stage per pairing so the collision entrance replays every round.
    const roundKey = `${leftAsset?.id ?? leftAsset?.label ?? 'l'}|${rightAsset?.id ?? rightAsset?.label ?? 'r'}`;

    return (
        <div className="game-stage-card relative w-full game-play-col--wide mx-auto my-2 sm:my-6">
            {mediaLoading && (
                <div
                    className="absolute -top-1 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-black/50 backdrop-blur-sm border border-white/10 text-[10px] font-semibold uppercase tracking-wider text-white/70"
                    role="status"
                    aria-live="polite"
                >
                    {t('round.sharpeningMedia')}
                </div>
            )}
            {colorblindMode && (
                <svg className="absolute w-0 h-0" aria-hidden="true">
                    <defs>
                        <pattern id="pattern-left" patternUnits="userSpaceOnUse" width="8" height="8">
                            <line x1="0" y1="0" x2="8" y2="8" stroke={COLORS.left} strokeWidth="1.5" strokeOpacity="0.3" />
                        </pattern>
                        <pattern id="pattern-right" patternUnits="userSpaceOnUse" width="6" height="6">
                            <circle cx="3" cy="3" r="1.5" fill={COLORS.right} fillOpacity="0.3" />
                        </pattern>
                    </defs>
                </svg>
            )}

            <div className="relative z-10 mb-3 flex w-full items-start justify-between gap-3 px-[6%]">
                <p className="game-stage-label game-stage-label--left line-clamp-2">
                    {leftAsset.label}
                </p>
                <p className="game-stage-label game-stage-label--right text-right line-clamp-2">
                    {rightAsset.label}
                </p>
            </div>

            {/* Circles */}
            <div key={roundKey} className="relative w-full aspect-[2/1.1] flex justify-center items-center">
                <VennCircle
                    asset={leftAsset}
                    side="left"
                    colorblindMode={colorblindMode}
                    colors={COLORS}
                />
                <VennCircle
                    asset={rightAsset}
                    side="right"
                    colorblindMode={colorblindMode}
                    colors={COLORS}
                />

                {/* Glowing lens where the circles overlap */}
                <svg
                    className="absolute inset-0 w-full h-full pointer-events-none z-[5]"
                    viewBox="0 0 200 110"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                >
                    <defs>
                        <radialGradient
                            id="venn-lens-fill"
                            gradientUnits="userSpaceOnUse"
                            cx="100"
                            cy="55"
                            r="34"
                        >
                            <stop offset="0%" stopColor={COLORS.overlap} stopOpacity="0.14" />
                            <stop offset="42%" stopColor={COLORS.overlap} stopOpacity="0.05" />
                            <stop offset="100%" stopColor={COLORS.overlap} stopOpacity="0" />
                        </radialGradient>
                    </defs>
                    <g className="venn-lens-glow">
                        <path d={LENS_PATH} fill="url(#venn-lens-fill)" />
                        <path
                            d={LENS_PATH}
                            fill="none"
                            stroke={COLORS.overlap}
                            strokeOpacity="0.32"
                            strokeWidth="0.9"
                            vectorEffect="non-scaling-stroke"
                        />
                    </g>
                </svg>

                {/* One-shot flash as the circles collide on entry */}
                <div
                    className="venn-collide-flash absolute left-1/2 top-1/2 w-16 h-16 sm:w-24 sm:h-24 rounded-full pointer-events-none z-[6] blur-xl"
                    style={{ backgroundColor: `${COLORS.overlap}24` }}
                    aria-hidden="true"
                />

                {/* Intersection label */}
                <div className="absolute z-10 text-center pointer-events-none flex flex-col items-center">
                    <span className="text-[12px] sm:text-[11px] font-medium lowercase tracking-wide text-[var(--game-warning)] drop-shadow-[0_1px_8px_rgba(0,0,0,0.55)]">
                        the overlap
                    </span>
                </div>
            </div>

            {/* Concept titles below circles — desktop only; mobile uses the labels above */}
            <div className="relative w-full hidden sm:flex justify-between items-start gap-4 mt-3 sm:mt-4 px-1">
                <ConceptCaption label={leftAsset.label} align="left" accentColor={COLORS.left} assetType={leftAsset?.type} />
                <ConceptCaption label={rightAsset.label} align="right" accentColor={COLORS.right} assetType={rightAsset?.type} />
            </div>
        </div>
    );
})
