import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Lobby } from './Lobby';

// ── Mock context providers ──
const mockLogin = vi.fn();
const mockSetGameState = vi.fn();
const mockStartSession = vi.fn();
const mockBeginRound = vi.fn();
const mockAdvanceRound = vi.fn();
const mockEndSession = vi.fn();
const mockJoinRoomByCode = vi.fn().mockResolvedValue({ code: 'ABCD' });
const mockHostRoom = vi.fn();

let mockUser = null;
let mockSessionId = null;

vi.mock('../../context/GameContext', () => ({
    useGame: () => ({
        user: mockUser,
        login: mockLogin,
        logout: vi.fn(),
        setGameState: mockSetGameState,
        sessionId: mockSessionId,
        roundNumber: 1,
        totalRounds: 3,
        sessionScore: 0,
        roundComplete: false,
        sessionResults: [],
        isDailyChallenge: false,
        startSession: mockStartSession,
        beginRound: mockBeginRound,
        advanceRound: mockAdvanceRound,
        endSession: mockEndSession,
    }),
}));

vi.mock('../../context/RoomContext', () => ({
    useRoom: () => ({
        hostRoom: mockHostRoom,
        joinRoomByCode: mockJoinRoomByCode,
    }),
}));

// ── Mock services ──
vi.mock('../../data/themes', () => ({
    THEMES: [
        { id: 'classic', label: 'Classic', gradient: 'from-purple-500 to-pink-500', modifier: { timeLimit: 60, scoreMultiplier: 1.0 } },
    ],
    getAvailableThemes: () => [
        { id: 'classic', label: 'Classic', gradient: 'from-purple-500 to-pink-500', modifier: { timeLimit: 60, scoreMultiplier: 1.0 } },
    ],
    getThemeById: () => ({ id: 'classic', label: 'Classic', gradient: 'from-purple-500 to-pink-500', modifier: { timeLimit: 60, scoreMultiplier: 1.0 } }),
    MEDIA_TYPES: { IMAGE: 'image', VIDEO: 'video', AUDIO: 'audio' },
}));

// Attach to globalThis so linter does not prune the variable
globalThis.__testStreakValue = 0;
vi.mock('../../services/stats', () => ({
    getStats: () => ({ totalRounds: 20, currentStreak: globalThis.__testStreakValue, maxStreak: 3, milestonesUnlocked: [], scores: [8, 9], themesPlayed: ['neon'] }),
    getMilestones: () => [],
    isAvatarUnlocked: () => true,
    isThemeUnlocked: () => true,
    getProfileSummary: () => ({
        bestScore: 9,
        favoriteThemeId: 'neon',
        currentStreak: globalThis.__testStreakValue || 0,
        totalRounds: 20,
        nextMilestone: { label: 'Test milestone', remaining: 2, threshold: 25, type: 'rounds' },
        averageScore: 8.5,
        friendJudgedCount: 1,
        highlightCount: 2,
        savedCount: 2,
        streakAtRisk: false,
        streakStatus: 'active_today',
    }),
}));

vi.mock('../../services/storage', () => ({
    getCollisions: () => [],
}));

vi.mock('../../services/dailyChallenge', () => ({
    formatDailySocialLabel: (_date, vibe) => vibe ? `Aug 30 · ${vibe}` : 'Aug 30',
    getDailyChallenge: () => ({ prompt: 'Test daily prompt', weekTitle: 'Week of leftover sparklers', pair: { left: 'Morning coffee', right: 'A robot hitting snooze', vibe: 'chaotic' } }),
    getDailyStampWeek: () => [
        { date: '2026-08-23', played: true, isToday: false, label: 'S' },
        { date: '2026-08-29', played: false, isToday: true, label: 'S' },
    ],
    getYesterdayChallenge: () => ({ date: '2026-08-28', pair: { left: 'A lighthouse', right: 'An inbox' } }),
    getDailyChallengeSummary: () => ({
        completions: 2,
        bestScore: 9,
        latestScore: 7,
        averageScore: 8,
        shareLine: 'Daily Venn complete: 7/10 today, best 9/10 across 2 days.',
        weeklyBest: 9,
        weeklyCompletions: 2,
    }),
    hasDailyChallengeBeenPlayed: () => false,
}));

vi.mock('../../services/countdown', () => ({
    getTimeUntilNextChallenge: () => 3600000,
    formatCountdown: () => '1h 0m',
}));

vi.mock('../../services/leaderboard', () => ({
    getPlayerRank: () => null,
    getDailyLeaderboard: () => [],
    getCurrentSeason: () => ({ id: '2026-3', name: 'March 2026', startDate: new Date() }),
}));

vi.mock('../../services/challenges', () => ({
    getStreakBonus: () => 1,
}));

vi.mock('../../services/referrals', () => ({
    parseReferralFromUrl: () => null,
    trackReferral: vi.fn(),
    hasReferralBonus: () => false,
    claimReferralBonus: vi.fn(),
    generateReferralCode: () => 'ABC123',
}));

vi.mock('../../services/analytics', () => ({
    trackEvent: vi.fn(),
}));

vi.mock('../../services/sounds', () => ({
    toggleMute: vi.fn(() => false),
    isMuted: () => false,
    playClick: vi.fn(),
}));

vi.mock('../../services/weeklyEvents', () => ({
    getCurrentWeeklyEvent: () => null,
    getTimeUntilNextWeek: () => 0,
    formatWeeklyCountdown: () => '7d',
}));

vi.mock('../../lib/validation', () => ({
    validatePlayerName: (name) => ({ valid: !!name?.trim(), value: name?.trim() }),
}));

vi.mock('../analytics/ScoreHistoryChart', () => ({
    ScoreHistoryChart: () => null,
}));

vi.mock('../social/FriendProfile', () => ({
    FriendProfile: () => null,
}));

let mockBackendEnabled = false;
vi.mock('../../lib/supabase', () => ({
    isBackendEnabled: () => mockBackendEnabled,
}));

vi.mock('../../lib/runtimeConfig', () => ({
    getRuntimeStatus: () => ({
        backendEnabled: mockBackendEnabled,
        geminiEnabled: false,
        aiScoringMode: 'mock',
        fusionImageMode: 'curated',
        multiplayerMode: mockBackendEnabled ? 'live' : 'disabled',
        friendJudgingMode: mockBackendEnabled ? 'persisted' : 'local-only',
    }),
}));

vi.mock('../../lib/haptics', () => ({
    haptic: vi.fn(),
}));

vi.mock('../../components/OnboardingModal', () => ({
    OnboardingModal: () => <div data-testid="onboarding-modal">Onboarding</div>,
}));

vi.mock('../../components/OnboardingTour', () => ({
    OnboardingTour: ({ onComplete }) => <div data-testid="onboarding-tour"><button onClick={onComplete}>Complete Tour</button></div>,
}));

vi.mock('../../components/NotificationBanner', () => ({
    NotificationBanner: () => <div data-testid="notification-banner">Notify</div>,
}));

vi.mock('../../components/UnlockModal', () => ({
    UnlockModal: () => <div data-testid="unlock-modal">Unlock Modal</div>,
}));

vi.mock('../../components/CustomImagesManager', () => ({
    CustomImagesManager: () => <div data-testid="custom-images-manager">Custom Images</div>,
}));

vi.mock('../../services/customImages', () => ({
    getCustomImages: () => [],
}));

vi.mock('../../services/promptPacks', () => ({
    getBuiltInPacks: () => [],
    getCustomPacks: () => [],
}));

// i18n mock - return English translations so tests match visible text
const enStrings = {
    'lobby.createProfile': 'Create Profile',
    'lobby.customizeExperience': 'Customize your experience and unlock rewards by playing',
    'lobby.enterName': 'Enter your name...',
    'lobby.username': 'Username',
    'lobby.startStreak': 'Play today to start a streak!',
    'lobby.dayStreak': 'Day Streak',
    'lobby.offlineMode': 'Offline mode — leaderboards, multiplayer & challenges require backend',
    'lobby.dailyChallenge': 'Daily Challenge',
    'lobby.play': 'Play',
};
vi.mock('../../hooks/useTranslation', () => ({
    useTranslation: () => ({
        t: (key, params) => {
            let val = enStrings[key] || key;
            if (params) Object.entries(params).forEach(([k, v]) => { val = val.replace(`{{${k}}}`, v); });
            return val;
        },
        locale: 'en',
        setLocale: vi.fn(),
    }),
}));

vi.mock('../../components/LanguageSelector', () => ({
    LanguageSelector: () => null,
}));

vi.mock('../../components/OnboardingTour', () => ({
    OnboardingTour: () => null,
}));

const loggedInUser = { name: 'TestUser', avatar: '👽', themeId: 'classic', scoringMode: 'human', mediaType: 'image', useCustomImages: false };

describe('Lobby', () => {
    beforeEach(() => {
        mockUser = null;
        mockSessionId = null;
        mockBackendEnabled = false;
        globalThis.__testStreakValue = 0;
        window.history.pushState({}, '', '/');
        vi.clearAllMocks();
        mockJoinRoomByCode.mockResolvedValue({ code: 'ABCD' });
        sessionStorage.clear();
    });

    it('renders the Create Profile heading when not logged in', () => {
        render(<Lobby />);
        expect(screen.getByText('Create Profile')).toBeInTheDocument();
    });

    it('does not show a streak badge when streak is 0', () => {
        mockUser = loggedInUser;
        render(<Lobby />);
        expect(screen.queryByText(/day streak/i)).not.toBeInTheDocument();
    });

    it('shows streak counter when streak > 0', () => {
        mockUser = loggedInUser;
        globalThis.__testStreakValue = 3;
        render(<Lobby />);
        expect(screen.getByText(/Hey TestUser/)).toBeInTheDocument();
        expect(screen.getByText(/Streak 3/)).toBeInTheDocument();
    });

    it('shows daily challenge ritual context in the lobby', () => {
        mockUser = loggedInUser;
        render(<Lobby />);
        expect(screen.getByText(/Week of leftover sparklers/i)).toBeInTheDocument();
        expect(screen.getByText(/Test daily prompt/i)).toBeInTheDocument();
        expect(screen.getByText(/2 daily completions/i)).toBeInTheDocument();
        expect(screen.getByText(/Best daily: 9\/10/i)).toBeInTheDocument();
    });

    it('shows runtime status card when backend is not enabled', () => {
        mockUser = loggedInUser;
        mockBackendEnabled = false;
        render(<Lobby />);
        expect(screen.getByText(/Runtime Status/i)).toBeInTheDocument();
        expect(screen.getByText(/Supabase missing/i)).toBeInTheDocument();
    });

    it('does not show backend-disabled messaging when backend is enabled', () => {
        mockUser = loggedInUser;
        mockBackendEnabled = true;
        render(<Lobby />);
        expect(screen.queryByText(/Supabase missing/i)).not.toBeInTheDocument();
    });

    it('play button exists and is clickable', async () => {
        const user = userEvent.setup();
        mockUser = loggedInUser;
        render(<Lobby />);
        const playBtn = screen.getByRole('button', { name: /Start solo session/i });
        expect(playBtn).toBeInTheDocument();
        await user.click(playBtn);
        // startSession or beginRound should be called (depending on session state)
        expect(mockStartSession).toHaveBeenCalled();
    });

    it('daily challenge section renders', async () => {
        const user = userEvent.setup();
        mockUser = loggedInUser;
        render(<Lobby />);
        expect(screen.getByText('Daily Challenge')).toBeInTheDocument();
        expect(screen.getByText('Test daily prompt')).toBeInTheDocument();
        expect(screen.getByText(/Daily pair/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Play today's pair/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Join friends room/i })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /More lobby actions/i }));
        expect(screen.getByRole('button', { name: /View connection gallery/i })).toBeInTheDocument();
    });

    it('shows profile form when user is not logged in', () => {
        render(<Lobby />);
        expect(screen.getByPlaceholderText('Enter your name...')).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Username' })).toBeInTheDocument();
        expect(screen.getByText(/Week of leftover sparklers/i)).toBeInTheDocument();
        expect(screen.getByText(/Morning coffee × A robot hitting snooze/i)).toBeInTheDocument();
        expect(screen.queryByText('Media Type')).not.toBeInTheDocument();
        expect(screen.getByText('0/12')).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: /Select avatar/i })).toHaveLength(6);
    });

    it('keeps more options out of the first paint until opened', async () => {
        const user = userEvent.setup();
        render(<Lobby />);
        expect(screen.queryByText(/Who scores solo rounds/i)).not.toBeInTheDocument();
        await user.click(screen.getByText('More options'));
        expect(await screen.findByText('Media Type')).toBeInTheDocument();
    });

    it('starts today\'s pair from the profile form', async () => {
        const user = userEvent.setup();
        sessionStorage.clear();
        render(<Lobby />);
        await user.type(screen.getByPlaceholderText('Enter your name...'), 'Kyle');
        await user.click(screen.getByRole('button', { name: /Play today's pair/i }));
        expect(mockLogin).toHaveBeenCalled();
        expect(sessionStorage.getItem('vwf_autostart_daily')).toBe('1');
    });

    it('starts today\'s pair from #daily when a profile already exists', async () => {
        mockUser = loggedInUser;
        window.history.pushState({}, '', '/#daily');
        render(<Lobby />);
        await waitFor(() => {
            expect(mockStartSession).toHaveBeenCalledWith(3, true);
            expect(mockBeginRound).toHaveBeenCalled();
        });
    });

    it('does not autostart today\'s pair from #daily on the profile screen', async () => {
        const user = userEvent.setup();
        window.history.pushState({}, '', '/#daily');
        render(<Lobby />);
        expect(mockStartSession).not.toHaveBeenCalled();
        await user.type(screen.getByPlaceholderText('Enter your name...'), 'Kyle');
        await user.click(screen.getByRole('button', { name: /Playing with friends/i }));
        expect(mockLogin).toHaveBeenCalled();
        expect(sessionStorage.getItem('vwf_autostart_daily')).toBeNull();
        expect(mockStartSession).not.toHaveBeenCalled();
    });

    it('opens the room UI from #friends', () => {
        mockUser = loggedInUser;
        window.history.pushState({}, '', '/#friends');
        render(<Lobby />);
        expect(screen.getByPlaceholderText(/Room code/i)).toBeInTheDocument();
        expect(screen.getByText(/I have a code/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Create room/i })).toBeInTheDocument();
    });

    it('keeps Playing with friends as a lobby-only path', async () => {
        const user = userEvent.setup();
        sessionStorage.clear();
        render(<Lobby />);
        expect(screen.getByRole('button', { name: /Playing with friends\? — Join Lobby/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Join Lobby$/i })).not.toBeInTheDocument();
        await user.type(screen.getByPlaceholderText('Enter your name...'), 'Kyle');
        await user.click(screen.getByRole('button', { name: /Playing with friends/i }));
        expect(mockLogin).toHaveBeenCalled();
        expect(sessionStorage.getItem('vwf_autostart_daily')).toBeNull();
    });

    it('prefills multiplayer join code from ?join= query param', async () => {
        mockUser = loggedInUser;
        mockBackendEnabled = true;
        window.history.pushState({}, '', '/?join=ABCD');
        render(<Lobby />);
        expect(await screen.findByDisplayValue('ABCD')).toBeInTheDocument();
        await vi.waitFor(() => {
            expect(window.location.search).not.toContain('join=');
            expect(mockJoinRoomByCode).toHaveBeenCalledWith('ABCD', 'TestUser', '👽', { spectator: false });
        });
    });

    it('auto-watches a room from ?join=&watch=1', async () => {
        mockUser = loggedInUser;
        mockBackendEnabled = true;
        window.history.pushState({}, '', '/?join=WATCH1&watch=1');
        render(<Lobby />);
        await vi.waitFor(() => {
            expect(mockJoinRoomByCode).toHaveBeenCalledWith('WATCH1', 'TestUser', '👽', { spectator: true });
        });
    });

    it('extracts a room code from a typed invite URL', async () => {
        const user = userEvent.setup();
        mockUser = loggedInUser;
        mockBackendEnabled = true;
        render(<Lobby />);
        await user.click(screen.getByRole('button', { name: /Play with Friends/i }));
        const input = screen.getByLabelText(/Room code/i);
        await user.type(input, 'https://giant-schrodinger.vercel.app/?join=ABCD');
        expect(input).toHaveValue('ABCD');
    });

    it('offers Watch the Game after a room code is entered', async () => {
        const user = userEvent.setup();
        mockUser = loggedInUser;
        mockBackendEnabled = true;
        render(<Lobby />);
        await user.click(screen.getByRole('button', { name: /Play with Friends/i }));
        await user.type(screen.getByPlaceholderText(/Room code/i), 'ABCD12');
        expect(screen.getByRole('button', { name: /Watch the Game/i })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Watch the Game/i }));
        expect(mockJoinRoomByCode).toHaveBeenCalledWith('ABCD12', 'TestUser', '👽', { spectator: true });
    });

    it('mounts the notification banner once the player has enough rounds', () => {
        mockUser = loggedInUser;
        render(<Lobby />);
        expect(screen.getByTestId('notification-banner')).toBeInTheDocument();
    });

    it('keeps How to in the overflow menu only', async () => {
        const user = userEvent.setup();
        mockUser = loggedInUser;
        render(<Lobby />);
        expect(screen.getAllByRole('button', { name: /How it works/i })).toHaveLength(1);
        await user.click(screen.getByText('Progress & settings'));
        expect(screen.getAllByRole('button', { name: /How it works/i })).toHaveLength(1);
    });

    it('keeps theme, sound, and scoring in settings and buries Labs', async () => {
        const user = userEvent.setup();
        mockUser = loggedInUser;
        render(<Lobby />);
        expect(screen.getByRole('button', { name: /Sound on|Sound muted/i })).toBeInTheDocument();
        await user.click(screen.getByText('Progress & settings'));
        expect(screen.getByRole('group', { name: /Theme/i })).toBeInTheDocument();
        expect(screen.getByText(/speaker icon next to Edit profile/i)).toBeInTheDocument();
        expect(screen.getByText(/Who scores solo rounds/i)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Labs$/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Ranked/i })).not.toBeInTheDocument();
        await user.click(screen.getByText('Experimental Labs'));
        expect(screen.getByRole('button', { name: /Show Labs/i })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Show Labs/i }));
        expect(screen.getByRole('button', { name: /^Ranked/i })).toBeInTheDocument();
    });
});
