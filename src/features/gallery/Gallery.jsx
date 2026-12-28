import React, { useEffect, useState, useRef } from 'react';
import { useGame } from '../../context/GameContext';
import { useTranslation } from '../../hooks/useTranslation';
import { getCollisions } from '../../services/storage';
import { getJudgementsByCollisionIds } from '../../services/backend';
import { getJudgementForCollision } from '../../services/judgements';
import { getCollisionMediaMode, getMediaModeLabel } from '../../lib/mediaType';
import { getHighlights } from '../../services/highlights';
import { downloadFusionImage } from '../../services/socialShare';
import { createJudgeShareLinks, getOgShareUrl } from '../../services/share';
import { LINK_COPIED_MESSAGE, shareOrCopy } from '../../lib/shareOrCopy';
import SocialShareButtons from '../../components/SocialShareButtons';
import { buildBlurPlaceholderUrl } from '../../lib/mediaLoad';
import { conceptObjectPosition, reliableImageUrl } from '../../lib/conceptArt';
import { flagContent } from '../../services/moderation';
import { MEDIA_TYPES } from '../../data/themes';
import { getJudgeModeFromCollision } from '../../lib/judgeMode';
import { EmptyState } from '../../components/EmptyState';
import { WeeklyRecapCard } from '../../components/WeeklyRecapCard';
import { trackEvent } from '../../services/analytics';
import { haptic } from '../../lib/haptics';

const SORT_OPTIONS = [
    { id: 'newest', label: 'Newest', fn: (a, b) => new Date(b.timestamp) - new Date(a.timestamp) },
    { id: 'oldest', label: 'Oldest', fn: (a, b) => new Date(a.timestamp) - new Date(b.timestamp) },
    { id: 'score-high', label: 'Highest score', fn: (a, b) => (b.score ?? 0) - (a.score ?? 0) },
    { id: 'score-low', label: 'Lowest score', fn: (a, b) => (a.score ?? 0) - (b.score ?? 0) },
];

function formatCollisionDate(timestamp) {
    const date = timestamp ? new Date(timestamp) : null;
    if (!date || Number.isNaN(date.getTime())) return 'Date unknown';
    return date.toLocaleDateString();
}

function getPromptPairLabel(collision) {
    const left = collision.assets?.left?.label;
    const right = collision.assets?.right?.label;
    if (!left || !right) return null;
    return `${left} x ${right}`;
}

function getJudgeModeLabel(collision) {
    return getJudgeModeFromCollision(collision);
}

function galleryImagePair(collision) {
    const seed = collision?.submission || collision?.id || 'gallery';
    const artOptions = { role: 'fusion', id: collision?.id };
    const imageUrl = reliableImageUrl(collision?.imageUrl, seed, artOptions);
    const fallbackCandidate = reliableImageUrl(collision?.fallbackImageUrl, `${seed}-fallback`, {
        ...artOptions,
        variant: 'fallback',
    });
    return {
        imageUrl,
        fallbackUrl: fallbackCandidate !== imageUrl ? fallbackCandidate : imageUrl,
    };
}

function LazyImage({ collision, displayJudgement, isHighlight, onSelect, onCopyShare, onSaveCard }) {
    const [imageStatus, setImageStatus] = useState('loading');
    const [isVisible, setIsVisible] = useState(false);
    const ref = useRef(null);
    const { imageUrl, fallbackUrl } = galleryImagePair(collision);
    const blurUrl = buildBlurPlaceholderUrl(imageUrl) || buildBlurPlaceholderUrl(fallbackUrl);

    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        // display:contents wrappers have no box, so IntersectionObserver never
        // fires on them. The article is the element that actually lays out.
        if (typeof IntersectionObserver === 'undefined') {
            setIsVisible(true);
            return undefined;
        }
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) setIsVisible(true);
            },
            { rootMargin: '200px', threshold: 0.01 }
        );
        observer.observe(el);
        const rect = el.getBoundingClientRect();
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
        const alreadyNear = rect.width > 0 && rect.height > 0
            && rect.bottom > -200 && rect.top < viewportHeight + 200
            && rect.right > -200 && rect.left < viewportWidth + 200;
        if (alreadyNear) setIsVisible(true);
        return () => observer.disconnect();
    }, []);

    const handleError = (event) => {
        const fallback = event.currentTarget.dataset.fallback;
        if (fallback && event.currentTarget.src !== fallback) {
            event.currentTarget.src = fallback;
            event.currentTarget.onerror = () => setImageStatus('error');
        } else {
            setImageStatus('error');
        }
    };

    const fj = displayJudgement;
    const displayDate = formatCollisionDate(collision.timestamp);

    const openDetails = () => onSelect(collision);

    const handleArticleClick = (event) => {
        if (event.target.closest('button')) return;
        openDetails();
    };

    const handleArticleKeyDown = (event) => {
        if (event.target.closest('button')) return;
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openDetails();
        }
    };

    return (
        <div
            role="listitem"
            className="contents"
        >
        <article
            ref={ref}
            className="group relative aspect-square rounded-[22px] overflow-hidden border border-white/10 bg-white/[0.04] backdrop-blur-sm transition-transform hover:scale-[1.02] focus-within:scale-[1.02] focus-within:ring-2 focus-within:ring-game-accent focus-within:outline-none shadow-game-card cursor-pointer"
            tabIndex={0}
            aria-label={`Connection: "${collision.submission}". Score ${collision.score} out of 10. ${displayDate}.${fj ? ` Judged by ${fj.judgeName || fj.judge_name || 'a friend'}: ${fj.score}/10.` : ''} Open details.`}
            onClick={handleArticleClick}
            onKeyDown={handleArticleKeyDown}
        >
            {imageStatus === 'loading' && (
                <div className="absolute inset-0 z-10">
                    {blurUrl && isVisible && (
                        <img
                            src={blurUrl}
                            alt=""
                            aria-hidden="true"
                            className="absolute inset-0 w-full h-full object-cover scale-110 blur-md"
                            referrerPolicy="no-referrer"
                        />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-white/5">
                        <div className="w-12 h-12 rounded-full border-2 border-white/20 border-t-game-accent animate-spin" aria-hidden="true" />
                    </div>
                </div>
            )}
            {imageStatus === 'error' && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/5 z-10">
                    <div className="text-center text-white/50 text-sm px-4">
                        Image unavailable
                    </div>
                </div>
            )}
            {isVisible && (
                <img
                    src={imageUrl}
                    alt={collision.submission}
                    loading={String(imageUrl).startsWith('data:') ? 'eager' : 'lazy'}
                    className={`w-full h-full object-cover transition-opacity duration-300 ${imageStatus === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
                    style={{ objectPosition: conceptObjectPosition(imageUrl) }}
                    referrerPolicy="no-referrer"
                    data-fallback={fallbackUrl}
                    onLoad={() => setImageStatus('loaded')}
                    onError={handleError}
                />
            )}
            {(collision.isDailyChallenge || fj) && (
                <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap gap-1.5 pointer-events-none">
                    {collision.isDailyChallenge && (
                        <span className="rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black">
                            Daily
                        </span>
                    )}
                    {fj && (
                        <span className="rounded-full bg-sky-500/90 px-2 py-0.5 text-[10px] font-bold text-white">
                            Friend {fj.score}/10
                        </span>
                    )}
                </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-6">
                <div className="text-2xl font-bold text-white mb-1">{collision.submission}</div>
                <div className="flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                        <div className="text-white/60 text-sm">{displayDate}</div>
                        <div className="text-yellow-400 font-bold">{collision.score}/10</div>
                    </div>
                    {fj && (
                        <div className="text-white/70 text-sm border-t border-white/20 pt-2 mt-2">
                            Judged by {fj.judgeName || fj.judge_name || 'a friend'}: {fj.score}/10
                            {fj.commentary && <div className="text-white/50 italic mt-1 truncate">&ldquo;{fj.commentary}&rdquo;</div>}
                        </div>
                    )}
                </div>
                <div className="mt-3 flex gap-2">
                    <button
                        type="button"
                        onClick={() => onSelect(collision)}
                        className="wordle-button wordle-primary flex-1 min-h-[44px] py-2 text-sm"
                    >
                        Details
                    </button>
                    {onSaveCard && (
                        <button
                            type="button"
                            onClick={() => onSaveCard(collision)}
                            className="wordle-button flex-1 min-h-[44px] py-2 text-sm"
                        >
                            Save card
                        </button>
                    )}
                </div>
            </div>
            <button
                type="button"
                onClick={() => onCopyShare(collision)}
                className="gallery-card-share"
                aria-label="Share"
            >
                Share
            </button>
            <div className="absolute left-3 right-3 bottom-3 rounded-xl bg-black/70 p-3 text-left opacity-100 group-hover:opacity-0 group-focus-within:opacity-0 transition-opacity md:hidden pointer-events-none">
                <div className="flex items-center justify-between gap-3 pr-16">
                    <span className="text-white font-semibold truncate">{collision.submission}</span>
                    <span className="text-yellow-300 font-bold">{collision.score}/10</span>
                </div>
                <div className="flex flex-wrap gap-2 mt-1">
                    {isHighlight && <span className="text-amber-300 text-xs">Highlight</span>}
                    {collision.isDailyChallenge && <span className="text-amber-200 text-xs">Daily</span>}
                    {fj && (
                        <span className="text-sky-200 text-xs">
                            Friend {fj.score}/10
                        </span>
                    )}
                </div>
            </div>
        </article>
        </div>
    );
}

export function Gallery() {
    const { setGameState } = useGame();
    const { t } = useTranslation();
    const [collisions, setCollisions] = useState([]);
    const [friendJudgements, setFriendJudgements] = useState({});
    const [loadingJudgements, setLoadingJudgements] = useState(true);
    const [sortBy, setSortBy] = useState('score-high');
    const [payoffFilter, setPayoffFilter] = useState('best');
    const [mediaFilter, setMediaFilter] = useState('all');
    const [selectedCollision, setSelectedCollision] = useState(null);
    const [shareCopiedId, setShareCopiedId] = useState(null);
    const [shareCardLoadingId, setShareCardLoadingId] = useState(null);
    const [reportedId, setReportedId] = useState(null);
    const [judgeInviteLoadingId, setJudgeInviteLoadingId] = useState(null);
    const [judgeInviteCopiedId, setJudgeInviteCopiedId] = useState(null);

    useEffect(() => {
        const list = getCollisions();
        setCollisions(list);
        const ids = list.map((c) => c.id);
        if (ids.length === 0) {
            setLoadingJudgements(false);
        } else {
            setLoadingJudgements(true);
            getJudgementsByCollisionIds(ids)
                .then(setFriendJudgements)
                .finally(() => setLoadingJudgements(false));
        }
    }, []);

    const getDisplayJudgement = (collision) =>
        friendJudgements[collision.id] || getJudgementForCollision(collision.id);

    const sortOpt = SORT_OPTIONS.find((o) => o.id === sortBy) ?? SORT_OPTIONS[0];
    const highlightIds = new Set(getHighlights().map((highlight) => highlight.id));
    const judgedCount = collisions.filter((collision) => getDisplayJudgement(collision)).length;
    const highlightCount = collisions.filter((collision) => highlightIds.has(collision.id) || (collision.score || 0) >= 8).length;
    const averageScore = collisions.length
        ? collisions.reduce((sum, collision) => sum + (collision.score || 0), 0) / collisions.length
        : 0;
    const filtered = collisions.filter((collision) => {
        if (payoffFilter === 'judged' && !getDisplayJudgement(collision)) return false;
        if (mediaFilter !== 'all' && getCollisionMediaMode(collision) !== mediaFilter) return false;
        return true;
    });
    const payoffSort = payoffFilter === 'recent'
        ? SORT_OPTIONS.find((option) => option.id === 'newest')
        : payoffFilter === 'best'
        ? SORT_OPTIONS.find((option) => option.id === 'score-high')
        : sortOpt;
    const sorted = [...filtered].sort((payoffSort || sortOpt).fn);

    const handleCopyShare = async (collision) => {
        const judgement = getDisplayJudgement(collision);
        const promptPair = getPromptPairLabel(collision);
        const promptLine = promptPair ? ` Prompt pair: ${promptPair}.` : '';
        const judgeLine = ` ${getJudgeModeLabel(collision)} result.`;
        const dailyLine = collision.isDailyChallenge ? ' Daily Venn.' : '';
        const friendLine = judgement
            ? ` Friend Judge: ${judgement.judgeName || judgement.judge_name || 'A friend'} gave it ${judgement.score}/10${judgement.commentary ? ` — "${judgement.commentary}"` : ''}.`
            : '';
        const highlightLine = (collision.score || 0) >= 8 ? ' Highlight-worthy.' : '';
        const mediaLine = ` ${getMediaModeLabel(getCollisionMediaMode(collision))} round.`;
        const previewUrl = collision.shareToken
            ? getOgShareUrl(collision.shareToken)
            : `${window.location.origin}${window.location.pathname}`;
        const text = `My Venn connection: "${collision.submission}" scored ${collision.score}/10.${promptLine}${mediaLine}${judgeLine}${dailyLine}${friendLine}${highlightLine} Play Venn with Friends:`;
        const result = await shareOrCopy({
            title: 'Venn with Friends',
            text,
            url: previewUrl,
        });
        if (result.method === 'dismissed' || result.method === 'failed') return;
        trackEvent('gallery_share_copy', { hasToken: Boolean(collision.shareToken), method: result.method });
        setShareCopiedId(collision.id);
        setTimeout(() => setShareCopiedId(null), 2000);
    };

    const buildGalleryShareData = (collision) => {
        const judgement = getDisplayJudgement(collision);
        const mediaType = getCollisionMediaMode(collision);
        return {
            submission: collision.submission,
            score: collision.score,
            judgeMode: collision.judgeMode || (judgement ? 'friend' : undefined),
            assets: collision.assets,
            commentary: judgement?.commentary,
            friendScore: judgement?.score,
            friendJudgeName: judgement?.judgeName || judgement?.judge_name,
            isDailyChallenge: collision.isDailyChallenge,
            mediaType,
            mediaLabel: getMediaModeLabel(mediaType),
            promptPair: getPromptPairLabel(collision),
            previewUrl: collision.shareToken ? getOgShareUrl(collision.shareToken) : undefined,
            imageUrl: galleryImagePair(collision).imageUrl,
            surface: 'gallery',
        };
    };

    const handleDownloadShareCard = async (collision) => {
        setShareCardLoadingId(collision.id);
        try {
            const shareData = buildGalleryShareData(collision);
            await downloadFusionImage(shareData.imageUrl, shareData);
            trackEvent('gallery_share_card_download', {
                hasImage: Boolean(shareData.imageUrl),
                judgeMode: shareData.judgeMode,
            });
        } finally {
            setShareCardLoadingId(null);
        }
    };

    const handleReportContent = async (collision) => {
        await flagContent(collision.id, 'inappropriate', {
            contentType: 'collision',
            submission: collision.submission,
            mediaType: getCollisionMediaMode(collision),
        });
        setReportedId(collision.id);
        setTimeout(() => setReportedId(null), 2500);
    };

    const handleAskFriendToJudge = async (collision) => {
        if (!collision?.assets?.left || !collision?.assets?.right || !collision?.submission) return;
        setJudgeInviteLoadingId(collision.id);
        try {
            const links = await createJudgeShareLinks({
                assets: { left: collision.assets.left, right: collision.assets.right },
                submission: collision.submission,
                imageUrl: galleryImagePair(collision).imageUrl,
                shareFrom: 'A friend',
                collisionId: collision.id || null,
                judgeMode: 'friend',
            });
            const url = links?.shareUrl;
            if (!url) return;
            trackEvent('gallery_friend_judge_invite', { collisionId: collision.id });
            const text = 'Score my Venn connection — open the link and give it 1–10.';
            const result = await shareOrCopy({ title: 'Judge my Venn connection', text, url });
            if (result.method === 'dismissed' || result.method === 'failed') return;
            haptic('success');
            setJudgeInviteCopiedId(collision.id);
            setTimeout(() => setJudgeInviteCopiedId(null), 2500);
        } finally {
            setJudgeInviteLoadingId(null);
        }
    };

    return (
        <div className="w-full max-w-6xl animate-spring-in">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
                <div>
                    <div className="game-section-label mb-1">Trophy case</div>
                    <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-white">Your best lines</h2>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                        <label htmlFor="gallery-sort" className="text-white/50 text-sm sr-only">
                            Sort by
                        </label>
                        <select
                            id="gallery-sort"
                            value={sortBy}
                            onChange={(e) => {
                                setSortBy(e.target.value);
                                setPayoffFilter((current) => (current === 'judged' ? current : 'custom'));
                            }}
                            className="game-input py-2.5 text-sm min-h-[44px]"
                            aria-label="Sort gallery"
                        >
                            {SORT_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <button
                        onClick={() => setGameState('LOBBY')}
                        className="wordle-button min-h-[44px]"
                        aria-label="Back to Lobby"
                    >
                        Back to Lobby
                    </button>
                </div>
            </div>

            {collisions.length === 0 ? (
                <EmptyState
                    icon="🖼️"
                    title="Your best lines will land here after round 1"
                    description="Play a round and the keepers show up here like trading cards."
                    action={(
                        <button
                            type="button"
                            onClick={() => setGameState('LOBBY')}
                            className="wordle-button wordle-primary min-h-[44px]"
                        >
                            Play a round
                        </button>
                    )}
                />
            ) : (
                <>
                    <WeeklyRecapCard />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                        <div className="game-stat-tile text-left sm:text-center">
                            <div className="game-section-label">Saved</div>
                            <div className="text-2xl font-bold text-white mt-1">{collisions.length}</div>
                        </div>
                        <div className="game-stat-tile text-left sm:text-center">
                            <div className="game-section-label">Average</div>
                            <div className="text-2xl font-bold text-white mt-1">{averageScore.toFixed(1)}/10</div>
                        </div>
                        <div className="game-stat-tile text-left sm:text-center">
                            <div className="game-section-label">Friend feedback</div>
                            <div className="text-2xl font-bold text-white mt-1">{judgedCount}</div>
                        </div>
                        <div className="game-stat-tile sm:col-span-3 text-left">
                            <div className="game-section-label">Highlights</div>
                            <div className="text-2xl font-bold text-white mt-1">{highlightCount}</div>
                            <div className="text-white/45 text-xs mt-1">Scores 8+ are treated as reshare-worthy highlights.</div>
                        </div>
                    </div>
                    <div className="gallery-payoff-filters" role="group" aria-label="Gallery filters">
                        {[
                            { id: 'best', label: t('gallery.payoffBest') },
                            { id: 'recent', label: t('gallery.payoffRecent') },
                            { id: 'judged', label: t('gallery.payoffJudged') },
                        ].map((option) => (
                            <button
                                key={option.id}
                                type="button"
                                onClick={() => setPayoffFilter(option.id)}
                                aria-pressed={payoffFilter === option.id}
                                className={`game-segment ${payoffFilter === option.id ? 'game-segment-selected' : ''}`}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap gap-2 mb-4">
                        {[
                            { id: 'all', label: 'All media' },
                            { id: MEDIA_TYPES.IMAGE, label: 'Images' },
                            { id: MEDIA_TYPES.MEMES_VIDEOS, label: 'Memes & Videos' },
                            { id: MEDIA_TYPES.VIDEO, label: 'Videos' },
                        ].map((option) => (
                            <button
                                key={option.id}
                                type="button"
                                onClick={() => setMediaFilter(option.id)}
                                aria-pressed={mediaFilter === option.id}
                                className={`game-segment ${
                                    mediaFilter === option.id
                                        ? 'game-segment-selected ring-1 ring-game-accent/40'
                                        : ''
                                }`}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>
                    {loadingJudgements && (
                        <p className="text-[var(--game-text-secondary)] text-sm mb-4" role="status" aria-live="polite">
                            Loading friend feedback...
                        </p>
                    )}
                    {!loadingJudgements && sorted.length === 0 && (
                        <p className="text-[var(--game-text-secondary)] text-sm mb-4" role="status">
                            {payoffFilter === 'judged'
                                ? 'No friend feedback yet. Share a round for judging to fill this view.'
                                : mediaFilter !== 'all'
                                ? `No ${getMediaModeLabel(mediaFilter).toLowerCase()} connections saved yet.`
                                : 'No saved connections match this filter yet.'}
                        </p>
                    )}
                    <div
                        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                        role="list"
                        aria-label="Your connection gallery"
                    >
                        {sorted.map((c) => (
                            <LazyImage
                                key={c.id}
                                collision={c}
                                displayJudgement={getDisplayJudgement(c)}
                                isHighlight={highlightIds.has(c.id) || (c.score || 0) >= 8}
                                onSelect={setSelectedCollision}
                                onCopyShare={handleCopyShare}
                                onSaveCard={handleDownloadShareCard}
                            />
                        ))}
                    </div>
                    {shareCopiedId && (
                        <p className="mt-4 text-center text-emerald-300 text-sm" role="status">
                            {LINK_COPIED_MESSAGE}
                        </p>
                    )}
                    {selectedCollision && (
                        <div className="game-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="gallery-detail-title">
                            <div className="game-modal-panel p-6 sm:p-7">
                                <div className="inline-block px-3 py-1 rounded-full text-xs font-semibold text-white/55 mb-4 border border-white/10 bg-white/[0.06]">
                                    Saved connection
                                </div>
                                <h3 id="gallery-detail-title" className="text-2xl font-display font-bold tracking-tight text-white mb-2">Connection details</h3>
                                <p className="text-white/80 text-xl italic mb-4">&ldquo;{selectedCollision.submission}&rdquo;</p>
                                {getPromptPairLabel(selectedCollision) && (
                                    <div className="mb-4 wordle-tile wordle-tile-filled min-h-[44px] px-3 text-sm justify-start">
                                        {getPromptPairLabel(selectedCollision)}
                                    </div>
                                )}
                                <div className="grid grid-cols-2 gap-3 text-sm mb-4">
                                    <div className="game-stat-tile text-left">
                                        <div className="game-section-label">Score</div>
                                        <div className="text-white font-bold text-lg mt-1">{selectedCollision.score}/10</div>
                                    </div>
                                    <div className="game-stat-tile text-left">
                                        <div className="game-section-label">Judge</div>
                                        <div className="text-white font-bold text-lg mt-1">{getJudgeModeLabel(selectedCollision)}</div>
                                    </div>
                                    <div className="game-stat-tile text-left">
                                        <div className="game-section-label">Saved</div>
                                        <div className="text-white font-bold text-lg mt-1">{formatCollisionDate(selectedCollision.timestamp)}</div>
                                    </div>
                                    <div className="game-stat-tile text-left">
                                        <div className="game-section-label">Mode</div>
                                        <div className="text-white font-bold text-lg mt-1">{selectedCollision.isDailyChallenge ? 'Daily Venn' : 'Session'}</div>
                                    </div>
                                </div>
                                {getDisplayJudgement(selectedCollision) && (
                                    <div className="rounded-[22px] bg-white/[0.05] border border-white/[0.08] p-4 text-sm text-white/70 mb-4">
                                        <div className="text-white font-semibold">Friend judge result</div>
                                        <div className="mt-1">
                                            {getDisplayJudgement(selectedCollision).judgeName || 'A friend'} gave it {getDisplayJudgement(selectedCollision).score}/10.
                                        </div>
                                        {getDisplayJudgement(selectedCollision).commentary && (
                                            <div className="mt-2 text-white/50 italic">
                                                &ldquo;{getDisplayJudgement(selectedCollision).commentary}&rdquo;
                                            </div>
                                        )}
                                    </div>
                                )}
                                <div className="mb-4">
                                    <SocialShareButtons
                                        shareData={buildGalleryShareData(selectedCollision)}
                                        imageUrl={galleryImagePair(selectedCollision).imageUrl}
                                    />
                                </div>
                                <div className="flex flex-col sm:flex-row gap-3">
                                    {!getDisplayJudgement(selectedCollision) && selectedCollision.assets?.left && selectedCollision.assets?.right && (
                                        <button
                                            type="button"
                                            onClick={() => handleAskFriendToJudge(selectedCollision)}
                                            disabled={judgeInviteLoadingId === selectedCollision.id}
                                            className="wordle-button wordle-primary flex-1 min-h-[44px] disabled:opacity-50"
                                        >
                                            {judgeInviteLoadingId === selectedCollision.id
                                                ? 'Creating link…'
                                                : judgeInviteCopiedId === selectedCollision.id
                                                ? 'Judge invite ready!'
                                                : 'Ask a friend to judge'}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => handleCopyShare(selectedCollision)}
                                        className="wordle-button wordle-primary flex-1 min-h-[44px]"
                                    >
                                        {shareCopiedId === selectedCollision.id ? LINK_COPIED_MESSAGE : 'Share'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDownloadShareCard(selectedCollision)}
                                        disabled={shareCardLoadingId === selectedCollision.id}
                                        className="wordle-button flex-1 min-h-[44px] disabled:opacity-50"
                                    >
                                        {shareCardLoadingId === selectedCollision.id ? t('gallery.buildingCard') : t('gallery.downloadShareCard')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleReportContent(selectedCollision)}
                                        className="wordle-button flex-1 min-h-[44px] text-red-200 border border-red-400/30"
                                    >
                                        {reportedId === selectedCollision.id ? t('gallery.reportSubmitted') : t('gallery.reportContent')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedCollision(null)}
                                        className="wordle-button flex-1 min-h-[44px]"
                                    >
                                        Close
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

