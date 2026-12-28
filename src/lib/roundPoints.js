export const DAILY_BONUS = 1.5;
const DOUBLE_OR_NOTHING_THRESHOLD = 7;

/**
 * Session points for a round. The judge's 1-10 score never changes; bonuses
 * only change how many points it is worth.
 */
export function getRoundPoints(score, modifier, isDailyChallenge = false) {
    const base = Number(score) || 0;
    if (modifier?.id === 'doubleOrNothing' && base < (modifier.scoreThreshold || DOUBLE_OR_NOTHING_THRESHOLD)) return 0;
    const factor = (modifier?.scoreFactor || 1) * (isDailyChallenge ? DAILY_BONUS : 1);
    return Math.round(base * factor);
}

/** "Final Showdown 2x · Daily 1.5x", or an empty string for a plain round. */
export function describeBonuses(modifier, isDailyChallenge = false) {
    const bonuses = [];
    if (modifier?.id && modifier.id !== 'normal') bonuses.push(`${modifier.label} ${modifier.scoreFactor || 1}x`);
    if (isDailyChallenge) bonuses.push(`Daily ${DAILY_BONUS}x`);
    return bonuses.join(' · ');
}
