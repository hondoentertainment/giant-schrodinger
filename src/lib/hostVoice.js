export function hostCommentary({ submission, leftLabel, rightLabel, score } = {}) {
    const line = String(submission || 'that line').trim().replace(/^["“]|["”]$/g, '') || 'that line';
    const left = leftLabel || 'the left prompt';
    const right = rightLabel || 'the right prompt';
    const numeric = Number(score);

    if (Number.isFinite(numeric) && numeric >= 9) {
        return `${line}? That's a toast. ${left} and ${right} just became the same story.`;
    }
    if (Number.isFinite(numeric) && numeric >= 7) {
        return `${line} — the room heard it. Now make ${left} and ${right} collide harder.`;
    }
    if (Number.isFinite(numeric) && numeric >= 4) {
        return `${line} is the first thought. A host would dare you to name both ${left} and ${right}.`;
    }
    return `${line}? Too safe. ${left} and ${right} deserve a line that cannot sit on both sides by accident.`;
}
