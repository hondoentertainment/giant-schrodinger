import React, { useEffect, useLayoutEffect, useState, useRef } from 'react';
import { useGame } from '../../context/GameContext';
import { useToast } from '../../context/ToastContext';
import { scoreSubmission, generateFusionImage } from '../../services/gemini';
import { saveCollision, updateCollision } from '../../services/storage';
import { getMilestones, getStats, recordPlay } from '../../services/stats';
import { createJudgeShareLinks } from '../../services/share';
import { LINK_COPIED_MESSAGE, shareOrCopy } from '../../lib/shareOrCopy';
import { getThemeById } from '../../data/themes';
import { normalizeMediaType, getCollisionMediaMode, getEffectiveRoundMediaType } from '../../lib/mediaType';
import { getDailyChallenge } from '../../services/dailyChallenge';
import { getScoreBand } from '../../lib/scoreBands';
import { getScoreCoach } from '../../lib/scoreCoach';
import { describeBonuses, getRoundPoints } from '../../lib/roundPoints';
import { consumeJudgeChain, setForcedLine, setForcedPair } from '../../lib/forcedPair';
import { MilestoneCelebration } from '../../components/MilestoneCelebration';
import { AchievementProgress } from '../../components/AchievementProgress';
import { ScoreReveal } from '../../components/ScoreReveal';
import { FusionFrame } from '../../components/FusionFrame';
import SocialShareButtons from '../../components/SocialShareButtons';
import { haptic } from '../../lib/haptics';
import { playScoreReveal } from '../../services/sounds';
import { reportAppError, reportAppEvent } from '../../lib/telemetry';
import { checkAchievements } from '../../services/achievements';
import { scrollMainToTop } from '../../lib/scroll';

export function Reveal({ submission, assets }) {
    const { user, completeRound, roundNumber, totalRounds, currentModifier, nextRound, replayCurrentRound, isDailyChallenge, sessionResults, setGameState, secondChanceUsed } = useGame();
    const { toast } = useToast();
    const [result, setResult] = useState(null);
    const [fusionImage, setFusionImage] = useState(null);
    const [status, setStatus] = useState('Preparing...');
    const [humanScore, setHumanScore] = useState('');
    const [humanRelevance, setHumanRelevance] = useState('Highly Logical');
    const [humanCommentary, setHumanCommentary] = useState('');
    const [savedCollision, setSavedCollision] = useState(null);
    const [shareCopied, setShareCopied] = useState(false);
    const [shareLinks, setShareLinks] = useState(null);
    const [newlyUnlocked, setNewlyUnlocked] = useState([]);
    const [processError, setProcessError] = useState(null);
    const [retryTrigger, setRetryTrigger] = useState(0);
    const [stickyShareDismissed, setStickyShareDismissed] = useState(false);
    const savedRef = useRef(false);
    const friendSharedRef = useRef(false);
    const scoringMode = user?.scoringMode || 'human';
    const theme = getThemeById(user?.themeId);
    const scoreMultiplier = theme?.modifier?.scoreMultiplier || 1;
    const mediaType = normalizeMediaType(user?.mediaType);
    const mod = currentModifier;
    // Friend Judge can open as soon as fusion + prompts exist (draft collision on share)
    const canShareForJudging = Boolean(fusionImage?.url && assets?.left && assets?.right);

    // Lobby → Round → Reveal: always open this screen at the top
    useLayoutEffect(() => {
        scrollMainToTop();
    }, [submission, assets?.left?.id, assets?.right?.id]);

    useEffect(() => {
        if (result || fusionImage) scrollMainToTop();
    }, [result, fusionImage]);

    const previousScore = (sessionResults || [])
        .filter((entry) => entry.roundNumber < roundNumber)
        .reduce((latest, entry) => (Number.isFinite(entry.score) ? entry.score : latest), undefined);

    const announceAchievements = (achievements) => {
        if (!achievements.length) return;
        const names = achievements.map((achievement) => achievement.name).join(', ');
        toast.success(achievements.length === 1
            ? `Achievement unlocked: ${names}`
            : `${achievements.length} achievements unlocked: ${names}`);
    };

    const savedMediaType = getCollisionMediaMode({
        mediaType: getEffectiveRoundMediaType({
            userMediaType: mediaType,
            isDailyChallenge,
            dailyChallenge: isDailyChallenge ? getDailyChallenge() : null,
        }),
        assets: {
            left: assets?.left,
            right: assets?.right,
        },
    });
    const savedAssetPair = {
        left: {
            id: assets?.left?.id,
            label: assets?.left?.label || assets?.left?.title || assets?.left?.name || 'Left prompt',
            type: assets?.left?.type,
        },
        right: {
            id: assets?.right?.id,
            label: assets?.right?.label || assets?.right?.title || assets?.right?.name || 'Right prompt',
            type: assets?.right?.type,
        },
    };

    useEffect(() => {
        let mounted = true;
        setProcessError(null);

        async function processRound() {
            if (savedRef.current) return;

            try {
                if (scoringMode === 'ai') {
                    // 1. Score
                    setStatus("Reading your line...");
                    const scoreResult = await scoreSubmission(submission, assets.left, assets.right, mediaType);
                    if (!mounted) return;
                    if (scoreResult.isMock) {
                        reportAppEvent('ai_mock_score_fallback', {
                            reason: scoreResult.errorReason || 'AI scoring unavailable',
                            mediaType,
                            themeId: theme?.id || null,
                        });
                    }
                    const finalScore = Math.min(10, Math.max(1, Math.round(scoreResult.score * scoreMultiplier)));
                    const resultPayload = {
                        ...scoreResult,
                        finalScore,
                        scoreMultiplier,
                    };
                    setResult(resultPayload);

                    // 2. Generate Image
                    setStatus("Dreaming up the fusion...");
                    const image = await generateFusionImage(theme, submission, assets.left, assets.right);
                    if (!mounted) return;
                    if (image.isFallback && image.errorReason) {
                        reportAppEvent('fusion_image_fallback', {
                            reason: image.errorReason,
                            themeId: theme?.id || null,
                        });
                        toast.info(image.errorReason);
                    }
                    setFusionImage(image);
                    setStatus("Complete");

                    // 3. Save
                    let collision = savedCollision;
                    if (!savedRef.current) {
                        collision = saveCollision({
                            submission,
                            imageUrl: image.url,
                            fallbackImageUrl: image.fallbackUrl,
                            score: finalScore,
                            baseScore: scoreResult.score,
                            breakdown: scoreResult.breakdown,
                            isMock: Boolean(scoreResult.isMock),
                            commentary: scoreResult.commentary,
                            assets: savedAssetPair,
                            judgeMode: scoringMode,
                            isDailyChallenge,
                            themeId: theme?.id,
                            scoringMode,
                            roundNumber,
                            totalRounds,
                            scoreMultiplier,
                            mediaType: savedMediaType,
                        });
                        setSavedCollision(collision);
                        const { stats: updatedStats = getStats(), newlyUnlocked: unlocked } = recordPlay(finalScore, {
                            isDailyChallenge,
                            themeId: theme?.id,
                        });
                        if (unlocked?.length) setNewlyUnlocked(unlocked);
                        const achievements = checkAchievements({
                            score: finalScore,
                            isSpeedRound: mod?.id === 'speed',
                            isDoubleOrNothing: mod?.id === 'doubleOrNothing',
                            previousScore,
                            stats: updatedStats,
                            sessionRoundCount: roundNumber,
                        }) || [];
                        announceAchievements(achievements);
                        savedRef.current = true;
                        createJudgeShareLinks({
                            assets: { left: assets.left, right: assets.right },
                            submission,
                            imageUrl: image.url,
                            shareFrom: user?.name || 'A friend',
                            collisionId: collision?.id || null,
                            judgeMode: 'friend',
                        }).then((links) => {
                            if (mounted && links) setShareLinks(links);
                        }).catch(() => {});
                    }
                    completeRound({
                        score: finalScore,
                        baseScore: scoreResult.score,
                        breakdown: scoreResult.breakdown,
                        collisionId: collision?.id,
                        judgeMode: scoringMode,
                        submission,
                        assets: savedAssetPair,
                    });
                } else {
                    // Human scoring path
                    setStatus("Dreaming up the fusion...");
                    const image = await generateFusionImage(theme, submission, assets.left, assets.right);
                    if (!mounted) return;
                    if (image.isFallback && image.errorReason) {
                        reportAppEvent('fusion_image_fallback', {
                            reason: image.errorReason,
                            themeId: theme?.id || null,
                        });
                        toast.info(image.errorReason);
                    }
                    setFusionImage(image);
                    setStatus("Awaiting score");
                }
            } catch (err) {
                if (mounted) {
                    console.error('Reveal processRound failed:', err);
                    reportAppError('reveal_process_round', err, {
                        scoringMode,
                        mediaType,
                        themeId: theme?.id || null,
                    });
                    setProcessError(err?.message || 'Something went wrong');
                }
            }
        }

        processRound();
        return () => { mounted = false; };
    }, [submission, assets, scoringMode, theme?.id, scoreMultiplier, retryTrigger]);

    const handleNext = () => {
        if (!friendSharedRef.current) {
            reportAppEvent('friend_judge_skipped', {
                scoringMode,
                roundNumber,
                score: result?.finalScore ?? result?.score ?? null,
            });
        }
        haptic('light');
        nextRound();
    };

    useEffect(() => {
        if (!result) return;
        const score = result.finalScore ?? result.score;
        if (Number.isFinite(score)) {
            playScoreReveal(score);
            haptic('success');
        }
        if (Number.isFinite(score) && score >= 8) {
            reportAppEvent('high_score_share_prompt_shown', {
                score,
                roundNumber,
                scoringMode,
            });
        }
    }, [result, roundNumber, scoringMode]);

    // Keyboard shortcut: S to share for judging
    useEffect(() => {
        if (!result || !savedCollision) return;
        const onKey = (e) => {
            if (e.key === 's' || e.key === 'S') {
                const target = e.target;
                if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
                e.preventDefault();
                handleShareForJudging();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [result, savedCollision]); // handleShareForJudging is stable enough for this use

    const ensureDraftCollision = () => {
        if (savedCollision?.id) return savedCollision;
        if (!fusionImage?.url || !assets?.left || !assets?.right) return null;
        const draft = saveCollision({
            submission,
            imageUrl: fusionImage.url,
            fallbackImageUrl: fusionImage.fallbackUrl,
            score: null,
            pendingFriendJudge: true,
            commentary: '',
            themeId: theme?.id,
            scoringMode,
            assets: savedAssetPair,
            judgeMode: 'friend',
            isDailyChallenge,
            roundNumber,
            totalRounds,
            scoreMultiplier,
            mediaType: savedMediaType,
        });
        setSavedCollision(draft);
        return draft;
    };

    const handleShareForJudging = async () => {
        if (!canShareForJudging) return;
        reportAppEvent('friend_judge_share_attempted', {
            scoringMode,
            roundNumber,
        });
        const draft = ensureDraftCollision();
        let links = shareLinks;
        if (!links?.shareUrl) {
            const roundPayload = {
                assets: { left: assets.left, right: assets.right },
                submission,
                imageUrl: fusionImage?.url,
                shareFrom: user?.name || 'A friend',
                collisionId: draft?.id || savedCollision?.id || null,
                judgeMode: 'friend',
            };
            links = await createJudgeShareLinks(roundPayload);
            if (links) setShareLinks(links);
        }
        const url = links?.shareUrl;
        reportAppEvent('friend_judge_share_created', {
            hasSavedCollision: Boolean(draft?.id || savedCollision?.id),
            scoringMode,
            roundNumber,
            hasOgPreview: Boolean(links?.previewUrl && links.previewUrl !== url),
        });
        if (url?.includes('#judge_')) {
            toast.warn('Backend unavailable — sharing via link encoding');
        }
        if (!url) {
            toast.error('Could not create share link — try again');
            return;
        }

        const highlightScore = result?.finalScore ?? result?.score;
        const shareText = Number.isFinite(highlightScore)
            ? `Score my ${highlightScore}/10 Venn — open the link and give it 1–10.`
            : 'Score my Venn connection — open the link and give it 1–10.';
        const shareResult = await shareOrCopy({
            title: 'Judge my Venn connection',
            text: shareText,
            url,
        });
        if (shareResult.method === 'dismissed') {
            reportAppEvent('friend_judge_share_dismissed', { method: 'share_sheet' });
            return;
        }
        if (shareResult.method === 'failed') {
            toast.error('Could not copy link — try again');
            return;
        }
        friendSharedRef.current = true;
        reportAppEvent('friend_judge_share_completed', { method: shareResult.method });
        haptic('success');
        setShareCopied(true);
        toast.success(shareResult.copied ? LINK_COPIED_MESSAGE : 'Share sheet opened — send it to a friend!');
        setTimeout(() => setShareCopied(false), 2500);
    };

    const handleHumanScore = (e) => {
        e.preventDefault();
        const scoreValue = Number(humanScore);
        if (!Number.isFinite(scoreValue) || scoreValue < 1 || scoreValue > 10) return;
        const finalScore = Math.min(10, Math.max(1, Math.round(scoreValue * scoreMultiplier)));
        const scoreResult = {
            score: finalScore,
            baseScore: scoreValue,
            relevance: humanRelevance,
            commentary: humanCommentary.trim() || 'No comment provided.',
            scoreMultiplier,
        };
        setResult(scoreResult);
        setStatus("Complete");

        let collision = savedCollision;
        if (fusionImage?.url && !savedRef.current) {
            const scoredPayload = {
                submission,
                imageUrl: fusionImage.url,
                fallbackImageUrl: fusionImage.fallbackUrl,
                score: finalScore,
                baseScore: scoreValue,
                commentary: scoreResult.commentary,
                themeId: theme?.id,
                scoringMode,
                assets: savedAssetPair,
                judgeMode: scoringMode,
                pendingFriendJudge: false,
                isDailyChallenge,
                roundNumber,
                totalRounds,
                scoreMultiplier,
                mediaType: savedMediaType,
            };
            if (savedCollision?.id) {
                collision = updateCollision(savedCollision.id, scoredPayload) || {
                    ...savedCollision,
                    ...scoredPayload,
                };
            } else {
                collision = saveCollision(scoredPayload);
            }
            setSavedCollision(collision);
            const { stats: updatedStats = getStats(), newlyUnlocked: unlocked } = recordPlay(finalScore, {
                isDailyChallenge,
                themeId: theme?.id,
            });
            if (unlocked?.length) setNewlyUnlocked(unlocked);
            const achievements = checkAchievements({
                score: finalScore,
                isSpeedRound: mod?.id === 'speed',
                isDoubleOrNothing: mod?.id === 'doubleOrNothing',
                previousScore,
                stats: updatedStats,
                sessionRoundCount: roundNumber,
            }) || [];
            announceAchievements(achievements);
            savedRef.current = true;
            createJudgeShareLinks({
                assets: { left: assets.left, right: assets.right },
                submission,
                imageUrl: fusionImage.url,
                shareFrom: user?.name || 'A friend',
                collisionId: collision?.id || null,
                judgeMode: 'friend',
            }).then((links) => {
                if (links) setShareLinks(links);
            }).catch(() => {});
        }
        completeRound({
            score: finalScore,
            baseScore: scoreValue,
            collisionId: collision?.id,
            judgeMode: scoringMode,
            submission,
            assets: savedAssetPair,
        });
    };

    if (processError) {
        return (
            <div className="flex flex-col items-center justify-center h-[60vh] text-center animate-in fade-in duration-500">
                <div className="text-6xl mb-4" role="img" aria-hidden="true">⚠️</div>
                <h2 className="text-2xl font-display font-bold text-white mb-2">Something went wrong</h2>
                <p className="text-white/60 text-sm mb-6 max-w-sm">{processError}</p>
                <button
                    onClick={() => {
                        setProcessError(null);
                        savedRef.current = false;
                        setRetryTrigger((t) => t + 1);
                    }}
                    className="wordle-button wordle-primary"
                >
                    Try Again
                </button>
            </div>
        );
    }

    if (!fusionImage) {
        return (
            <div className="w-full flex flex-col items-center justify-center min-h-[60vh] text-center animate-in fade-in duration-500 px-4">
                <FusionFrame
                    image={null}
                    submission={submission}
                    leftLabel={savedAssetPair.left.label}
                    rightLabel={savedAssetPair.right.label}
                    className="mb-8"
                />
                <h2 id="reveal-status" className="text-2xl sm:text-3xl font-display font-bold text-white mb-2 animate-pulse" role="status" aria-live="polite">
                    {status}
                </h2>
                <p className="text-[var(--game-text-secondary)] italic">&ldquo;{submission}&rdquo;</p>
            </div>
        );
    }

    if (scoringMode === 'human' && !result) {
        return (
            <div className="w-full max-w-4xl flex flex-col items-center animate-spring-in">
                <div className="wordle-card p-6 sm:p-8 text-center max-w-2xl w-full">
                        <div className="inline-block px-3 py-1 rounded-full text-xs font-semibold text-white/55 mb-6 border border-white/10 bg-white/[0.06]">
                            Human judge
                        </div>
                        <p className="text-white/60 text-sm mb-6">
                            Score it yourself now, or copy a link and let a friend be the judge.
                        </p>
                        <FusionFrame
                            image={fusionImage}
                            submission={submission}
                            leftLabel={savedAssetPair.left.label}
                            rightLabel={savedAssetPair.right.label}
                            radiusClass="rounded-2xl"
                            className="mb-8"
                        />

                        <form onSubmit={handleHumanScore} className="space-y-4 text-left">
                            <div>
                                <label className="block text-sm font-medium text-white/60 mb-2">Score (1-10)</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="10"
                                    value={humanScore}
                                    onChange={(e) => setHumanScore(e.target.value)}
                                    className="game-input"
                                    placeholder="10"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-white/60 mb-2">Relevance</label>
                                <select
                                    value={humanRelevance}
                                    onChange={(e) => setHumanRelevance(e.target.value)}
                                    className="game-input"
                                >
                                    <option value="Highly Logical">Highly Logical</option>
                                    <option value="Absurdly Creative">Absurdly Creative</option>
                                    <option value="Wild Card">Wild Card</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-white/60 mb-2">Commentary</label>
                                <textarea
                                    value={humanCommentary}
                                    onChange={(e) => setHumanCommentary(e.target.value)}
                                    rows="3"
                                    className="game-input"
                                    placeholder="Share your verdict..."
                                />
                            </div>
                            <button
                                type="submit"
                                className="wordle-button wordle-primary w-full text-lg"
                            >
                                Submit Score
                            </button>
                        </form>
                        <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.05] p-4 text-left">
                            <p className="text-white font-semibold">Or skip self-score</p>
                            <p className="text-white/50 text-sm mt-1">
                                Send a Friend Judge link now — they score asynchronously while you keep playing.
                            </p>
                            <button
                                type="button"
                                onClick={handleShareForJudging}
                                disabled={!canShareForJudging}
                                className="wordle-button w-full mt-3 disabled:opacity-50"
                            >
                                {shareCopied ? 'Friend judge link copied!' : 'Send to a friend to judge'}
                            </button>
                        </div>
                </div>
            </div>
        );
    }

    const displayScore = result?.finalScore || result?.score || 0;
    const isFinalRound = roundNumber >= totalRounds;
    const scoreBand = result && getScoreBand(displayScore);
    const scoreCoach = result && getScoreCoach({
        score: displayScore,
        breakdown: result.breakdown,
        isMock: result.isMock,
        submission,
        leftLabel: assets?.left?.label,
        rightLabel: assets?.right?.label,
        rewrite: result.rewrite,
        coaching: result.coaching,
    });
    const roundPoints = getRoundPoints(displayScore, mod, isDailyChallenge);
    const bonusLabel = describeBonuses(mod, isDailyChallenge);
    const statsSnapshot = getStats();
    const nextMilestone = getMilestones()
        .filter((milestone) => !statsSnapshot.milestonesUnlocked.includes(milestone.id))
        .map((milestone) => {
            const value = milestone.type === 'rounds' ? statsSnapshot.totalRounds : statsSnapshot.currentStreak;
            return {
                ...milestone,
                value,
                remaining: Math.max(0, milestone.threshold - value),
            };
        })
        .sort((a, b) => a.remaining - b.remaining)[0];
    const priorBest = (sessionResults || [])
        .filter((entry) => entry.roundNumber !== roundNumber)
        .reduce((best, entry) => Math.max(best, Number(entry.score) || 0), 0);
    const isSessionBest = displayScore > 0 && displayScore >= priorBest;
    const showFriendJudgePrompt = displayScore >= 8 || (isSessionBest && displayScore >= 7 && priorBest > 0);
    const recommendedNextAction = isFinalRound
        ? {
            label: 'Review your session summary',
            detail: 'Compare every round, then jump into the gallery or start a new run.',
        }
        : showFriendJudgePrompt
        ? {
            label: `Send this ${displayScore}/10 to a friend`,
            detail: 'A Friend Judge scores it in about 10 seconds while you keep playing.',
        }
        : {
            label: 'Keep momentum with the next round',
            detail: `Round ${roundNumber + 1} is ready. Build on this idea while it is fresh.`,
        };

    return (
        <div className="w-full max-w-4xl flex flex-col items-center animate-spring-in">
            {newlyUnlocked.length > 0 && (
                <MilestoneCelebration
                    newlyUnlocked={newlyUnlocked}
                    onDismiss={() => setNewlyUnlocked([])}
                />
            )}
            <div className="game-play-col game-reveal-stack flex flex-col gap-4 animate-spring-in">
                <div className="text-center w-full">
                    <div className="game-score-card">
                        <p className="game-score-overline">
                            {displayScore >= 8 ? 'Nice hit' : scoreBand?.label || 'Puzzle result'}
                        </p>
                        <ScoreReveal
                            score={displayScore}
                            className="game-score-hero mt-1"
                        />
                        {result.breakdown && (
                            <div className="game-metric-row" aria-hidden="true">
                                {[
                                    ['Wit', result.breakdown.wit],
                                    ['Logic', result.breakdown.logic],
                                    ['Originality', result.breakdown.originality],
                                    ['Clarity', result.breakdown.clarity],
                                ].map(([label, value]) => (
                                    <div key={label} className="game-metric-chip">
                                        <strong>{value}</strong>
                                        <span>{label}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        {(bonusLabel || isDailyChallenge) && (
                            <p className="mt-3 text-sm text-amber-100/90" data-testid="round-points">
                                <span className="font-semibold tabular-nums">+{roundPoints} points</span>
                                {bonusLabel ? <span className="text-[var(--game-text-secondary)]"> · {bonusLabel}</span> : null}
                            </p>
                        )}
                        <p className="sr-only">
                            {result.breakdown
                                ? `Wit: ${result.breakdown.wit}  ·  Logic: ${result.breakdown.logic}  ·  Originality: ${result.breakdown.originality}  ·  Clarity: ${result.breakdown.clarity}`
                                : 'Wit:  ·  Logic:  ·  Originality:  ·  Clarity:'}
                        </p>
                    </div>
                    <div className="glass-panel mt-4 mb-1 px-5 py-[18px] text-center">
                        <p className="text-[17px] font-semibold leading-snug text-white">
                            {submission ? <>&ldquo;{submission}&rdquo;</> : 'No line this round'}
                        </p>
                        <p className="mt-2 text-[13px] text-white/55">
                            {savedAssetPair.left.label} ∩ {savedAssetPair.right.label}
                        </p>
                        {scoringMode === 'ai' && result.commentary && (
                            <p className="mt-3 border-t border-white/10 pt-3 text-[15px] leading-snug text-white/80" data-testid="judge-verdict">
                                {result.commentary}
                                <span className="mt-1 block text-xs text-[var(--game-text-secondary)]">
                                    {result.isMock ? 'House Judge' : 'Gemini AI Host'}
                                </span>
                            </p>
                        )}
                    </div>
                    {showFriendJudgePrompt && (
                        <p className="mb-4 text-sm text-amber-100/90">
                            Strong line — send it to a friend to judge.
                        </p>
                    )}
                </div>

                <div className="game-reveal-actions flex flex-col gap-3 justify-center items-stretch w-full mb-6">
                    <button
                        onClick={handleNext}
                        className="wordle-button wordle-primary w-full min-h-[49px] text-base"
                    >
                        {isFinalRound ? 'See Results' : shareCopied ? 'Keep playing →' : 'Next round'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            consumeJudgeChain();
                            handleShareForJudging();
                        }}
                        disabled={!canShareForJudging}
                        className="wordle-button w-full min-h-[49px] text-base disabled:opacity-50"
                        aria-label={shareCopied ? 'Friend judge link copied!' : 'Send to a friend to judge'}
                    >
                        {shareCopied ? "They're scoring it — keep playing" : 'Share with a friend'}
                    </button>
                    <div className="flex justify-center gap-5 text-sm">
                        <button
                            type="button"
                            onClick={() => setGameState('GALLERY')}
                            className="min-h-[44px] text-[var(--game-text-secondary)] hover:text-white underline"
                            aria-label="View connection gallery"
                        >
                            Gallery
                        </button>
                        <button
                            type="button"
                            onClick={() => setGameState('LOBBY')}
                            className="min-h-[44px] text-[var(--game-text-secondary)] hover:text-white underline"
                        >
                            Lobby
                        </button>
                    </div>
                </div>

                <div className="game-reveal-extra text-center w-full">
                    <FusionFrame
                        image={fusionImage}
                        submission={submission}
                        leftLabel={savedAssetPair.left.label}
                        rightLabel={savedAssetPair.right.label}
                        className="mb-8 shadow-game-card"
                    />

                    {result.relevance && displayScore >= 5 && (
                        <div className="wordle-tile wordle-tile-filled min-h-[56px] p-3 mb-6">
                            <div className="text-lg font-bold text-white/90">
                                {result.relevance}
                            </div>
                        </div>
                    )}
                    {scoreMultiplier !== 1 && (
                        <div className="mb-6 text-sm text-white/50">
                            Base {(result.baseScore ?? result.score)?.toFixed(1)} × {scoreMultiplier.toFixed(2)} = <span className="text-white">{displayScore}/10</span>
                        </div>
                    )}

                    {scoringMode === 'human' && <blockquote className="text-xl italic text-white/80 font-serif mb-4 border-l-4 border-game-accent pl-4 py-2 bg-white/[0.04] rounded-r-2xl">
                        &ldquo;{result.commentary}&rdquo;
                        <footer className="text-xs text-white/40 not-italic mt-2">
                            — Human Judge
                        </footer>
                    </blockquote>}
                    {scoreCoach && (
                        <div className="mb-8 rounded-[22px] border border-white/10 bg-white/[0.04] p-4 text-left" data-testid="score-coach">
                            <p className="text-white font-semibold">{scoreCoach.reason}</p>
                            <p className="text-white/55 text-sm mt-1">Try this: {scoreCoach.hint}</p>
                            {!secondChanceUsed && (
                                <button
                                    type="button"
                                    className="wordle-button w-full mt-4 min-h-[44px] text-sm"
                                    onClick={() => {
                                        setForcedPair(assets);
                                        setForcedLine(scoreCoach.rewrite || submission);
                                        replayCurrentRound?.();
                                    }}
                                >
                                    {scoreCoach.rewrite ? 'Say it like that — your turn' : 'Rewrite it — one second chance'}
                                </button>
                            )}
                        </div>
                    )}

                    {/* Social sharing */}
                    {savedCollision && (
                        <div className="mb-6">
                            <SocialShareButtons
                                shareData={{
                                    submission,
                                    score: displayScore,
                                    scoreBand: scoreBand?.label,
                                    commentary: result.commentary,
                                    assets,
                                    judgeMode: scoringMode,
                                    isDailyChallenge,
                                    previewUrl: shareLinks?.previewUrl,
                                    surface: 'reveal',
                                }}
                                imageUrl={fusionImage?.url}
                                onToast={(type, msg) => toast[type]?.(msg)}
                            />
                        </div>
                    )}

                    {/* Round modifier result */}
                    {mod && mod.id === 'doubleOrNothing' && (
                        <div className={`mb-6 p-4 rounded-2xl border text-center animate-in zoom-in-95 duration-500 ${
                            (result.finalScore || result.score) >= (mod.scoreThreshold || 7)
                                ? 'bg-emerald-500/10 border-emerald-500/30'
                                : 'bg-red-500/10 border-red-500/30'
                        }`}>
                            <div className="text-2xl mb-1">
                                {(result.finalScore || result.score) >= (mod.scoreThreshold || 7) ? '🎲 DOUBLED!' : '🎲 BUST!'}
                            </div>
                            <div className="text-white/60 text-sm">
                                {(result.finalScore || result.score) >= (mod.scoreThreshold || 7)
                                    ? `Scored ${result.finalScore || result.score}+ — your points are doubled!`
                                    : `Needed ${mod.scoreThreshold || 7}+ to keep your points.`}
                            </div>
                        </div>
                    )}

                    {mod && mod.id === 'showdown' && (
                        <div className="mb-6 p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-center animate-in zoom-in-95 duration-500">
                            <div className="text-2xl mb-1">🏆 Final Showdown Complete!</div>
                            <div className="text-white/60 text-sm">2x points applied to your final round.</div>
                        </div>
                    )}

                    <div
                        className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-4 text-left"
                        aria-labelledby="reveal-workflow-title"
                    >
                        <div id="reveal-workflow-title" className="game-section-label mb-3">
                            What&apos;s next
                        </div>
                        <div className="mb-4 rounded-[22px] border border-amber-400/20 bg-amber-400/10 p-3">
                            <div className="game-section-label text-amber-200/70 mb-1 normal-case tracking-normal text-[10px]">
                                Recommended next move
                            </div>
                            <div className="text-white font-semibold">{recommendedNextAction.label}</div>
                            <div className="text-white/55 text-sm mt-1">{recommendedNextAction.detail}</div>
                        </div>
                        <ol className="space-y-2 text-sm text-white/70">
                            <li className="flex gap-3">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-xs font-bold text-emerald-200">1</span>
                                <span>{savedCollision ? 'Saved to your gallery for later sharing and review.' : 'Generated and ready to save after scoring completes.'}</span>
                            </li>
                            {displayScore < 8 && (
                                <li className="flex gap-3">
                                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white/70">2</span>
                                    <span>Optional: copy a friend judge link if you want an outside score.</span>
                                </li>
                            )}
                            <li className="flex gap-3">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white/70">{displayScore >= 8 ? '2' : '3'}</span>
                                <span>{isFinalRound ? 'Open your session summary to choose the next run.' : `Continue to round ${roundNumber + 1} when you are ready.`}</span>
                            </li>
                        </ol>
                        <div className="space-y-2 text-sm text-white/70 mt-4">
                            <p>
                                {isFinalRound
                                    ? 'Review your session results, then share your best connection or start a fresh run.'
                                    : `Round ${roundNumber + 1} is ready when you are.`}
                            </p>
                            {nextMilestone && (
                                <p>
                                    {nextMilestone.remaining === 0
                                        ? `${nextMilestone.label} is ready to unlock.`
                                        : `${nextMilestone.remaining} more ${nextMilestone.type === 'rounds' ? 'rounds' : 'streak days'} to unlock ${nextMilestone.label}.`}
                                </p>
                            )}
                            {statsSnapshot.currentStreak > 0 && (
                                <p>Day {statsSnapshot.currentStreak} streak: come back tomorrow to keep it alive.</p>
                            )}
                        </div>
                    </div>

                    <div className="mb-6 flex justify-center">
                        <AchievementProgress score={displayScore} stats={statsSnapshot} />
                    </div>
                </div>

                {showFriendJudgePrompt && !stickyShareDismissed && (
                    <div
                        className="reveal-share-sticky"
                        data-testid="reveal-sticky-share"
                        role="status"
                    >
                        <p className="min-w-0 flex-1 text-sm font-semibold text-amber-50">
                            Share this {displayScore}/10
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                consumeJudgeChain();
                                handleShareForJudging();
                            }}
                            disabled={!canShareForJudging}
                            className="wordle-button wordle-primary min-h-[40px] px-4 text-sm disabled:opacity-50"
                        >
                            {shareCopied ? LINK_COPIED_MESSAGE : 'Share'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setStickyShareDismissed(true)}
                            className="min-h-[40px] min-w-[40px] text-white/55 hover:text-white"
                            aria-label="Dismiss share prompt"
                        >
                            ×
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}


