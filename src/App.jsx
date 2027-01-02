import React, { useState, useEffect, lazy, Suspense } from 'react'
import { scrollMainToTop } from './lib/scroll'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { ToastProvider } from './context/ToastContext'
import { ToastContainer } from './components/Toast'
import { GameProvider, useGame } from './context/GameContext'
import { AccountProvider } from './context/AccountContext'
import { RoomProvider, useRoom } from './context/RoomContext'
// Core flow - eagerly loaded
import { Lobby } from './features/lobby/Lobby'
import { Round } from './features/round/Round'
import { Reveal } from './features/reveal/Reveal'
import { Gallery } from './features/gallery/Gallery'
import { JudgeRound } from './features/judge/JudgeRound'
// Lazy-loaded features
const Leaderboard = lazy(() => import('./features/leaderboard/Leaderboard').then(m => ({ default: m.Leaderboard })))
const Achievements = lazy(() => import('./features/achievements/Achievements').then(m => ({ default: m.Achievements })))
const ThemeBuilder = lazy(() => import('./features/creator/ThemeBuilder').then(m => ({ default: m.ThemeBuilder })))
const Shop = lazy(() => import('./features/shop/Shop').then(m => ({ default: m.Shop })))
const AISettings = lazy(() => import('./features/ai/AISettings').then(m => ({ default: m.AISettings })))
const AIBattle = lazy(() => import('./features/ai/AIBattle').then(m => ({ default: m.AIBattle })))
const SessionSummary = lazy(() => import('./features/summary/SessionSummary').then(m => ({ default: m.SessionSummary })))
const ChallengeRound = lazy(() => import('./features/challenge/ChallengeRound').then(m => ({ default: m.ChallengeRound })))
const TournamentLobby = lazy(() => import('./features/tournament/TournamentLobby').then(m => ({ default: m.TournamentLobby })))
const AsyncChains = lazy(() => import('./features/challenge/AsyncChains').then(m => ({ default: m.AsyncChains })))
const AnalyticsView = lazy(() => import('./features/analytics/AnalyticsView').then(m => ({ default: m.AnalyticsView })))
const ModerationDashboard = lazy(() => import('./features/analytics/ModerationDashboard').then(m => ({ default: m.ModerationDashboard })))
const RankedPanel = lazy(() => import('./features/ranked/RankedPanel'))
const loadCouchGame = () => import('./features/couch/CouchGame')
const CouchGame = lazy(() => loadCouchGame().then(m => ({ default: m.CouchGame })))
const PrivacyPolicy = lazy(() => import('./features/legal/LegalPages').then(m => ({ default: m.PrivacyPolicy })))
const TermsOfUse = lazy(() => import('./features/legal/LegalPages').then(m => ({ default: m.TermsOfUse })))
import { RoomLobby } from './features/room/RoomLobby'
import { MultiplayerRound } from './features/room/MultiplayerRound'
import { MultiplayerReveal } from './features/room/MultiplayerReveal'
import { parseJudgeShareUrl } from './services/share'
import { parseChallengeUrl, clearChallengeFromUrl } from './services/challenges'
import { parseThemeFromUrl, clearThemeFromUrl, importThemeFromLink, saveSharedTheme } from './services/themeBuilder'
import { initAudio } from './services/sounds'
import { trackEvent, trackRetention, registerAnalyticsProvider, ConsoleAnalyticsProvider, SupabaseAnalyticsProvider, teardownAnalytics } from './services/analytics'
import { initErrorMonitoring } from './services/errorMonitoring'
import { initTelemetry } from './lib/initTelemetry'
import { initMediaHints } from './lib/initMediaHints'
import { processOfflineQueue, getQueueCount } from './services/offlineQueue'
import { scoreSubmission } from './services/gemini'
import { initPWAInstall } from './lib/pwaInstall'
import { keepAppForOffline } from './lib/offlineReady'
import { initNativeShell } from './lib/nativeShell'

function LoadingFallback() {
    return (
        <div className="flex items-center justify-center min-h-[200px]">
            <div className="flex flex-col items-center gap-3">
                <div className="h-8 w-8 rounded-full border-2 border-white/15 border-t-game-accent animate-spin" />
                <p className="text-sm font-medium text-white/50">Loading...</p>
            </div>
        </div>
    );
}

function GameLogoMark() {
    return (
        <div className="game-logo-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 22 22" fill="none">
                <circle cx="8" cy="11" r="6.5" stroke="rgba(255,255,255,0.85)" strokeWidth="1.5" fill="rgba(10,132,255,0.35)" />
                <circle cx="14" cy="11" r="6.5" stroke="rgba(255,255,255,0.85)" strokeWidth="1.5" fill="rgba(191,90,242,0.35)" />
            </svg>
        </div>
    );
}

// Module-level analytics init (safe to run once)
registerAnalyticsProvider(ConsoleAnalyticsProvider);
registerAnalyticsProvider(SupabaseAnalyticsProvider);
initTelemetry();
initMediaHints();
trackRetention();
initPWAInstall();

const OFFLINE_COPY_DELAY_MS = 8000;

// Register service worker for PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        const swPath = `${import.meta.env.BASE_URL}sw.js`;
        navigator.serviceWorker.register(swPath).catch((err) => {
            console.error('Service worker registration failed:', err);
        });
        // Same-room play has to open with no signal, so keep its files too.
        // Wait, so these downloads never compete with the first screen.
        setTimeout(() => keepAppForOffline(loadCouchGame).catch(() => {}), OFFLINE_COPY_DELAY_MS);
    });
}

function OfflineQueueHandler() {
    useEffect(() => {
        const handleOnline = async () => {
            const count = getQueueCount();
            if (count > 0) {
                await processOfflineQueue(scoreSubmission);
            }
        };
        window.addEventListener('online', handleOnline);
        return () => window.removeEventListener('online', handleOnline);
    }, []);
    return null;
}

function PhaseTransition({ children, phase, screenKey }) {
    const [currentChildren, setCurrentChildren] = useState(children);
    const [animClass, setAnimClass] = useState('phase-enter-active');

    useEffect(() => {
        // Fade out
        setAnimClass('phase-exit-active');
        scrollMainToTop();
        const timer = setTimeout(() => {
            setCurrentChildren(children);
            setAnimClass('phase-enter');
            scrollMainToTop();
            // Force reflow then fade in
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    setAnimClass('phase-enter-active');
                    scrollMainToTop();
                });
            });
        }, 90);
        return () => clearTimeout(timer);
    }, [phase, screenKey]);

    return (
        <div className={animClass}>
            {currentChildren}
        </div>
    );
}

function GameContent() {
    const { gameState, setGameState, user, startSession, beginRound } = useGame();
    const { isMultiplayer, roomPhase } = useRoom();
    const [roundData, setRoundData] = useState(null);
    const [judgePayload, setJudgePayload] = useState(() => parseJudgeShareUrl());
    const [challengePayload, setChallengePayload] = useState(() => parseChallengeUrl());
    const hidePlayFooter = gameState === 'ROUND' || gameState === 'REVEAL' || gameState === 'COUCH'
        || (isMultiplayer && roomPhase && roomPhase !== 'lobby');
    const layoutProps = {
        onPrivacy: () => setGameState('PRIVACY'),
        onTerms: () => setGameState('TERMS'),
        hideFooter: hidePlayFooter,
    };

    const screenKey = [
        gameState,
        isMultiplayer ? `mp:${roomPhase || ''}` : 'solo',
        roundData?.submission || '',
        judgePayload ? 'judge' : '',
        challengePayload ? 'challenge' : '',
        user?.name || 'anon',
    ].join('|');

    // Always land at the top when entering a new screen (main is the scroll container)
    useEffect(() => {
        scrollMainToTop();
    }, [screenKey]);

    // Handle incoming encoded theme links on mount
    useEffect(() => {
        const hash = window.location.hash.slice(1);
        if (hash.startsWith('theme_')) {
            const theme = importThemeFromLink(hash);
            if (theme) {
                saveSharedTheme(theme);
                window.location.hash = '';
            }
        }
    }, []);

    useEffect(() => {
        const onHashChange = () => {
            // Handle encoded theme links
            const hash = window.location.hash.slice(1);
            if (hash.startsWith('theme_')) {
                const theme = importThemeFromLink(hash);
                if (theme) {
                    saveSharedTheme(theme);
                    window.location.hash = '';
                }
                return;
            }

            setJudgePayload(parseJudgeShareUrl());
            setChallengePayload(parseChallengeUrl());
            // Handle shared theme links (code-based)
            const themeCode = parseThemeFromUrl();
            if (themeCode) {
                clearThemeFromUrl();
                setGameState('THEME_BUILDER');
            }
        };
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, []);

    // Initialize audio on first user interaction
    useEffect(() => {
        const handler = () => {
            initAudio();
            trackEvent('game_start');
            document.removeEventListener('click', handler);
        };
        document.addEventListener('click', handler);
        return () => document.removeEventListener('click', handler);
    }, []);

    const handleRoundSubmit = (data) => {
        setRoundData(data);
    };

    const handleJudgeDone = (result) => {
        setJudgePayload(null);
        if (result?.playPair) {
            startSession(1);
            beginRound();
        }
    };

    const handleChallengeDone = () => {
        clearChallengeFromUrl();
        setChallengePayload(null);
    };

    const showBrandHeader = gameState !== 'ROUND' && gameState !== 'REVEAL' && gameState !== 'COUCH'
        && !(isMultiplayer && roomPhase && roomPhase !== 'lobby');
    const headerEl = showBrandHeader ? (
        <div className="wordle-topbar sticky top-0 z-30 mb-1 flex w-full items-center justify-center">
            <h1 className="flex items-center gap-2.5 text-center">
                <GameLogoMark />
                <span className="flex flex-col items-start leading-none">
                    <span className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--game-text)]">Venn</span>
                    <span className="text-[0.65rem] sm:text-[0.7rem] font-medium text-[var(--game-text-secondary)]">with Friends</span>
                </span>
            </h1>
            <div className="wordle-topbar-legal">
                <button
                    type="button"
                    onClick={() => setGameState('PRIVACY')}
                    className="min-h-[44px] px-2 hover:text-[var(--game-text)]"
                >
                    Privacy
                </button>
                <span aria-hidden="true">·</span>
                <button
                    type="button"
                    onClick={() => setGameState('TERMS')}
                    className="min-h-[44px] px-2 hover:text-[var(--game-text)]"
                >
                    Terms
                </button>
            </div>
        </div>
    ) : (
        <h1 className="sr-only">Venn with Friends</h1>
    );

    // Challenge mode (external link)
    if (challengePayload) {
        return (
            <Layout {...layoutProps}>
                {headerEl}
                <Suspense fallback={<LoadingFallback />}>
                    <ChallengeRound payload={challengePayload} onDone={handleChallengeDone} />
                </Suspense>
            </Layout>
        );
    }

    // Judge mode (external link)
    if (judgePayload) {
        return (
            <Layout {...layoutProps}>
                {headerEl}
                <JudgeRound payload={judgePayload} onDone={handleJudgeDone} />
            </Layout>
        );
    }

    // Multiplayer mode
    if (isMultiplayer) {
        return (
            <Layout {...layoutProps}>
                {headerEl}
                {roomPhase === 'lobby' && <RoomLobby />}
                {roomPhase === 'playing' && <MultiplayerRound />}
                {roomPhase === 'revealing' && <MultiplayerReveal />}
                {roomPhase === 'results' && <MultiplayerReveal />}
                {roomPhase === 'finished' && <MultiplayerReveal />}
            </Layout>
        );
    }

    // Solo mode
    return (
        <Layout {...layoutProps}>
            {headerEl}
            <Suspense fallback={<LoadingFallback />}>
            <PhaseTransition phase={gameState} screenKey={screenKey}>
                {gameState === 'LOBBY' && <Lobby />}
                {gameState === 'GALLERY' && <Gallery />}
                {gameState === 'PRIVACY' && <PrivacyPolicy onBack={() => setGameState('LOBBY')} />}
                {gameState === 'TERMS' && <TermsOfUse onBack={() => setGameState('LOBBY')} />}
                {gameState === 'LEADERBOARD' && <Leaderboard onBack={() => setGameState('LOBBY')} />}
                {gameState === 'ACHIEVEMENTS' && <Achievements onBack={() => setGameState('LOBBY')} />}
                {gameState === 'THEME_BUILDER' && <ThemeBuilder onBack={() => setGameState('LOBBY')} />}
                {gameState === 'SHOP' && <Shop onBack={() => setGameState('LOBBY')} />}
                {gameState === 'AI_SETTINGS' && <AISettings onBack={() => setGameState('LOBBY')} />}
                {gameState === 'AI_BATTLE' && <AIBattle onDone={() => setGameState('LOBBY')} />}
                {gameState === 'COUCH' && <CouchGame onBack={() => setGameState('LOBBY')} />}
                {gameState === 'ROUND' && <Round onSubmit={handleRoundSubmit} />}
                {gameState === 'REVEAL' && roundData && (
                    <Reveal submission={roundData.submission} assets={roundData.assets} />
                )}
                {gameState === 'REVEAL' && !roundData && (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                        <p className="text-white/60 mb-4">Session data was lost.</p>
                        <button onClick={() => setGameState('LOBBY')} className="px-6 py-3 rounded-xl bg-purple-600 text-white font-bold">Back to Lobby</button>
                    </div>
                )}
                {gameState === 'TOURNAMENT' && <TournamentLobby onBack={() => setGameState('LOBBY')} />}
                {gameState === 'ASYNC_CHAINS' && <AsyncChains onBack={() => setGameState('LOBBY')} />}
                {gameState === 'ANALYTICS' && <AnalyticsView onBack={() => setGameState('LOBBY')} />}
                {gameState === 'MODERATION' && <ModerationDashboard onBack={() => setGameState('LOBBY')} />}
                {gameState === 'RANKED' && <RankedPanel onBack={() => setGameState('LOBBY')} />}
                {gameState === 'SESSION_SUMMARY' && <SessionSummary />}
            </PhaseTransition>
            </Suspense>
        </Layout>
    );
}

function App() {
    useEffect(() => {
        const cleanup = initErrorMonitoring();
        let unbindNative = () => {};
        initNativeShell().then((teardown) => {
            if (typeof teardown === 'function') unbindNative = teardown;
        });
        return () => {
            if (typeof cleanup === 'function') cleanup();
            unbindNative();
            teardownAnalytics();
        };
    }, []);

    return (
        <ErrorBoundary>
            <ToastProvider>
                <GameProvider>
                    <AccountProvider>
                    <RoomProvider>
                        <GameContent />
                        <OfflineQueueHandler />
                        <ToastContainer />
                    </RoomProvider>
                    </AccountProvider>
                </GameProvider>
            </ToastProvider>
        </ErrorBoundary>
    )
}

export default App
