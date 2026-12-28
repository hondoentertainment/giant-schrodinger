import { hostCommentary } from './hostVoice';

const AXIS_LABELS = { wit: 'Wit', logic: 'Logic', originality: 'Originality', clarity: 'Clarity' };

const AXIS_TIPS = {
    wit: 'Add a turn: a “but”, an “until”, or a word with two meanings.',
    logic: 'Make one word land on both prompts at once.',
    originality: 'Swap the vaguest word for one you could photograph.',
    clarity: 'Say it out loud once, then cut what you stumbled on.',
};

function lowestAxis(breakdown) {
    if (!breakdown) return null;
    let lowest = null;
    for (const axis of Object.keys(AXIS_LABELS)) {
        const value = Number(breakdown[axis]);
        if (!Number.isFinite(value)) continue;
        if (!lowest || value < lowest.value) lowest = { axis, value };
    }
    return lowest;
}

/**
 * One-line reason, a tip, and (from a live AI only) a sharper version of the line.
 */
export function getScoreCoach({ score, breakdown, submission, leftLabel, rightLabel, rewrite, coaching } = {}) {
    const lowest = lowestAxis(breakdown);
    const sharper = String(rewrite || '').trim();
    let reason;
    if (!lowest) reason = hostCommentary({ submission, leftLabel, rightLabel, score: Number(score) });
    else if (lowest.value >= 8) reason = 'No weak spot in that one.';
    else reason = `${AXIS_LABELS[lowest.axis]} held it back: ${lowest.value}/10.`;

    return {
        reason,
        hint: sharper || coaching || AXIS_TIPS[lowest?.axis] || `Name what ${leftLabel || 'the left prompt'} and ${rightLabel || 'the right prompt'} have in common.`,
        rewrite: sharper,
        weakAxis: lowest?.axis || null,
    };
}
