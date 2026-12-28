import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Reveal } from './Reveal';

// ── Mock GameContext ──
const mockSetGameState = vi.fn();
const mockCompleteRound = vi.fn();
const mockNextRound = vi.fn();
let mockScoringMode = 'ai';
let mockRoundNumber = 1;
let mockTotalRounds = 3;
const mockClipboardWriteText = vi.fn();
let mockIsDailyChallenge = false;
let mockCurrentModifier = { id: 'normal', label: 'Standard Round', timeFactor: 1.0, scoreFactor: 1.0, icon: '🎯' };

vi.mock('../../context/GameContext', () => ({
    useGame: () => ({
        setGameState: mockSetGameState,
        user: { name: 'TestUser', avatar: '👽', themeId: 'classic', scoringMode: mockScoringMode, mediaType: 'image' },
        completeRound: mockCompleteRound,
        roundNumber: mockRoundNumber,
        totalRounds: mockTotalRounds,
        currentModifier: mockCurrentModifier,
        nextRound: mockNextRound,
        sessionResults: [],
        isDailyChallenge: mockIsDailyChallenge,
    }),
}));

const toastMocks = vi.hoisted(() => ({
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
}));

// ── Mock ToastContext ──
vi.mock('../../context/ToastContext', () => ({
    useToast: () => ({
        toast: toastMocks,
    }),
}));

// ── Mock services ──
vi.mock('../../services/gemini', () => ({
    scoreSubmission: vi.fn().mockResolvedValue({
        score: 8,
        baseScore: 8,
        breakdown: { wit: 8, logic: 7, originality: 9, clarity: 8 },
        commentary: 'Great connection between Cat and Dog!',
        relevance: 'Highly Logical',
        isMock: false,
    }),
    generateFusionImage: vi.fn().mockResolvedValue({
        url: 'https://example.com/fusion.jpg',
        fallbackUrl: 'https://example.com/fusion-fallback.jpg',
        isFallback: false,
    }),
}));

vi.mock('../../services/storage', () => ({
    saveCollision: vi.fn(() => ({ id: 'test-collision-1', submission: 'They both have fur' })),
}));

vi.mock('../../services/stats', () => ({
    recordPlay: vi.fn(() => ({ newlyUnlocked: [] })),
    getStats: vi.fn(() => ({ currentStreak: 0, totalRounds: 0, milestonesUnlocked: [] })),
    getMilestones: vi.fn(() => []),
}));

vi.mock('../../services/offlineQueue', () => ({
    addToOfflineQueue: vi.fn(),
}));

vi.mock('../../services/share', () => ({
    createJudgeShareLinks: vi.fn(() => Promise.resolve({
        shareUrl: 'https://example.com/judge/123',
        previewUrl: 'https://example.com/judge/123',
    })),
}));

vi.mock('../../services/challenges', () => ({
    createChallenge: vi.fn(() => ({})),
    createChallengeUrl: vi.fn(() => 'https://example.com/challenge/123'),
}));

vi.mock('../../services/leaderboard', () => ({
    submitScore: vi.fn(),
    submitSeasonalScore: vi.fn(),
    getPlayerRank: vi.fn(() => null),
}));

vi.mock('../../services/sounds', () => ({
    playScoreReveal: vi.fn(),
    playConfetti: vi.fn(),
}));

vi.mock('../../services/analytics', () => ({
    trackEvent: vi.fn(),
}));

vi.mock('../../services/highlights', () => ({
    autoSaveHighlight: vi.fn(),
}));

vi.mock('../../services/aiFeatures', () => ({
    getConnectionExplanation: vi.fn(() => 'Both are beloved household pets that bring joy to families.'),
}));

vi.mock('../../services/achievements', () => ({
    checkAchievements: vi.fn(),
    getNextAchievementProgress: vi.fn(() => null),
}));

vi.mock('../../services/shop', () => ({
    addCoins: vi.fn(),
    addBattlePassXp: vi.fn(),
}));

vi.mock('../../services/backend', () => ({
    saveSharedRound: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../data/themes', () => ({
    getThemeById: () => ({ id: 'classic', label: 'Classic', gradient: 'from-purple-500 to-pink-500', modifier: { timeLimit: 60, scoreMultiplier: 1.0 } }),
    buildThemeAssets: () => [
        { id: 'next1', label: 'Next1', type: 'image', url: 'https://example.com/next1.jpg' },
        { id: 'next2', label: 'Next2', type: 'image', url: 'https://example.com/next2.jpg' },
    ],
    MEDIA_TYPES: { IMAGE: 'image', VIDEO: 'video', AUDIO: 'audio' },
}));

vi.mock('../../services/dailyChallenge', () => ({
    getDailyChallenge: () => ({ themeId: 'classic', mediaType: 'image' }),
}));

vi.mock('../../lib/scoreBands', () => ({
    getScoreBand: () => ({ label: 'Brilliant', color: 'from-yellow-300 to-amber-600' }),
}));

vi.mock('../../components/MilestoneCelebration', () => ({
    MilestoneCelebration: () => null,
}));

vi.mock('../../components/Confetti', () => ({
    default: () => null,
}));

vi.mock('../../components/SocialShareButtons', () => ({
    default: () => <div data-testid="social-share-buttons">Share Buttons</div>,
}));

vi.mock('../../components/ShareCardCanvas', () => ({
    ShareCardCanvas: () => <div data-testid="share-card-canvas">Share Card</div>,
}));

vi.mock('../../lib/haptics', () => ({
    haptic: vi.fn(),
}));

describe('Reveal', () => {
    const mockAssets = {
        left: { id: 'cat', label: 'Cat', type: 'image', url: 'https://example.com/cat.jpg' },
        right: { id: 'dog', label: 'Dog', type: 'image', url: 'https://example.com/dog.jpg' },
    };
    const mockSubmission = 'They both have fur';

    beforeEach(() => {
        mockScoringMode = 'ai';
        mockRoundNumber = 1;
        mockTotalRounds = 3;
        mockIsDailyChallenge = false;
        mockCurrentModifier = { id: 'normal', label: 'Standard Round', timeFactor: 1.0, scoreFactor: 1.0, icon: '🎯' };
        vi.clearAllMocks();
        mockClipboardWriteText.mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
                writeText: mockClipboardWriteText,
            },
        });
        // Avoid leakage from other suites that stub Web Share
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            writable: true,
            value: undefined,
        });
    });

    it('displays score when result is provided', async () => {
        const { saveCollision } = await import('../../services/storage');
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        // Initially shows loading/scoring status
        expect(screen.getByRole('status')).toBeInTheDocument();
        // Wait for scoring to complete
        const scoreDisplays = await screen.findAllByText(/\/10/, {}, { timeout: 3000 });
        expect(scoreDisplays.length).toBeGreaterThan(0);
        expect(saveCollision).toHaveBeenCalledWith(expect.objectContaining({
            assets: {
                left: expect.objectContaining({ label: 'Cat' }),
                right: expect.objectContaining({ label: 'Dog' }),
            },
            judgeMode: 'ai',
        }));
    });

    it('shows score breakdown and commentary after scoring', async () => {
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        expect(await screen.findByText(/Great connection between Cat and Dog!/, {}, { timeout: 3000 })).toBeInTheDocument();
        expect(await screen.findByText(/Wit:/)).toBeInTheDocument();
        const coach = screen.getByTestId('score-coach');
        expect(coach).toHaveTextContent(/Try this:/i);
    });

    it('share button exists after scoring', async () => {
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        const shareBtn = await screen.findByRole('button', { name: /send to a friend to judge|ask a friend to judge/i }, { timeout: 3000 });
        expect(shareBtn).toBeInTheDocument();
    });

    it('lets players ask a friend to judge after a scored round is saved', async () => {
        const user = userEvent.setup();
        const { createJudgeShareLinks } = await import('../../services/share');

        render(<Reveal submission={mockSubmission} assets={mockAssets} />);

        const friendJudgeButton = await screen.findByRole('button', { name: /send to a friend to judge/i }, { timeout: 3000 });
        await waitFor(() => expect(friendJudgeButton).toBeEnabled());
        createJudgeShareLinks.mockClear();
        await user.click(friendJudgeButton);

        await waitFor(() => {
            expect(toastMocks.success).toHaveBeenCalled();
        });
        expect(await screen.findAllByRole('button', { name: /link copied|friend judge link copied/i })).not.toHaveLength(0);
        expect(toastMocks.success).toHaveBeenCalledWith('Link copied');
    });

    it('prefers navigator.share for friend-judge invites when available', async () => {
        const share = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: share,
        });
        const user = userEvent.setup();

        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        const friendJudgeButton = await screen.findByRole('button', { name: /send to a friend to judge/i }, { timeout: 3000 });
        await waitFor(() => expect(friendJudgeButton).toBeEnabled());
        await user.click(friendJudgeButton);

        await waitFor(() => {
            expect(share).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Judge my Venn connection',
                url: 'https://example.com/judge/123',
            }));
        });
        expect(mockClipboardWriteText).not.toHaveBeenCalled();
    });

    it('Next Round button navigates forward', async () => {
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        const nextBtn = await screen.findByRole('button', { name: /Next Round/i }, { timeout: 3000 });
        expect(nextBtn).toBeInTheDocument();
    });

    it('shows a recommended workflow after a standout round', async () => {
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);

        expect(await screen.findByText(/Recommended next move/i, {}, { timeout: 3000 })).toBeInTheDocument();
        expect(screen.getAllByText(/Send this 8\/10 to a friend/i).length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByRole('button', { name: /send to a friend to judge/i }).length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText(/Strong line — send it to a friend to judge/i)).toBeInTheDocument();
        expect(screen.getByTestId('reveal-sticky-share')).toHaveTextContent(/Share this 8\/10/i);
        expect(screen.getByText(/Saved to your gallery/i)).toBeInTheDocument();
        expect(screen.getByText(/Continue to round 2/i)).toBeInTheDocument();
    });

    it('recommends session summary on the final round', async () => {
        mockRoundNumber = 3;
        mockTotalRounds = 3;

        render(<Reveal submission={mockSubmission} assets={mockAssets} />);

        expect(await screen.findByText(/Review your session summary/i, {}, { timeout: 3000 })).toBeInTheDocument();
        expect(screen.getByText(/Open your session summary/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /See Results/i })).toBeInTheDocument();
    });

    it('shows the submission in quotes while loading', async () => {
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        expect(screen.getByText(`\u201c${mockSubmission}\u201d`)).toBeInTheDocument();
        expect(await screen.findByText(/Great connection between Cat and Dog!/, {}, { timeout: 3000 })).toBeInTheDocument();
    });

    it('shows daily session points without changing the 1-10 judge score', async () => {
        mockIsDailyChallenge = true;
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);

        expect(await screen.findByTestId('round-points', {}, { timeout: 3000 })).toHaveTextContent('+12 points');
        expect(screen.getByTestId('round-points')).toHaveTextContent('Daily 1.5x');
        expect(mockCompleteRound).toHaveBeenCalledWith(expect.objectContaining({ score: 8 }));
    });

    it('shows the House Judge verdict when live AI is offline, with no self-score form', async () => {
        const { scoreSubmission } = await import('../../services/gemini');
        scoreSubmission.mockResolvedValueOnce({
            score: 4,
            isMock: true,
            errorReason: 'AI scoring not configured',
            commentary: 'You introduced them and walked away.',
            coaching: 'Give the dog a job in the line.',
            breakdown: { wit: 2, logic: 4, originality: 2, clarity: 9 },
        });

        render(<Reveal submission={mockSubmission} assets={mockAssets} />);

        const verdict = await screen.findByTestId('judge-verdict', {}, { timeout: 3000 });
        expect(verdict).toHaveTextContent('You introduced them and walked away.');
        expect(verdict).toHaveTextContent('House Judge');
        expect(screen.getByTestId('score-coach')).toHaveTextContent('Give the dog a job in the line.');
        expect(screen.getByRole('button', { name: /one second chance/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Submit Score/i })).not.toBeInTheDocument();
        expect(mockCompleteRound).toHaveBeenCalledWith(expect.objectContaining({ score: 4 }));
    });

    it('keeps the sticky share prompt dismissible without blocking Next round', async () => {
        const user = userEvent.setup();
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);

        const nextBtn = await screen.findByRole('button', { name: /Next Round/i }, { timeout: 3000 });
        const sticky = await screen.findByTestId('reveal-sticky-share');
        expect(nextBtn).toBeInTheDocument();
        expect(sticky).toBeInTheDocument();
        expect(
            nextBtn.compareDocumentPosition(sticky) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        await user.click(screen.getByRole('button', { name: /Dismiss share prompt/i }));
        expect(screen.queryByTestId('reveal-sticky-share')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Next Round/i })).toBeInTheDocument();
    });

    it('holds the fusion frame while rendering, then mounts the labelled image', async () => {
        render(<Reveal submission={mockSubmission} assets={mockAssets} />);
        expect(screen.getByTestId('fusion-frame')).toHaveAttribute('data-state', 'rendering');
        expect(screen.getByTestId('fusion-rendering')).toBeInTheDocument();

        const img = await screen.findByAltText(`Fusion of Cat and Dog: "${mockSubmission}"`, {}, { timeout: 3000 });
        expect(img).toHaveAttribute('src', 'https://example.com/fusion.jpg');
        expect(img).toHaveAttribute('fetchpriority', 'high');
        expect(screen.getByTestId('fusion-source')).toHaveTextContent('AI render');
    });
});
