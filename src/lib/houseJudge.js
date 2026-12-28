import {
    CONCEPTS,
    DOUBLE_MEANINGS,
    GENERIC_WORDS,
    STOPWORDS,
    TRAITS,
} from './houseJudgeLexicon';

/**
 * The House Judge scores a line on this device, with no network or API key.
 * It reads the words: which prompt each one lands on, whether the line is
 * specific, whether it turns, and whether it can be said out loud. The same
 * line on the same pair always gets the same score. It cannot understand
 * everything, so when it finds no link it says so rather than calling the
 * line wrong.
 */

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const TURN_WORDS = new Set(['but', 'until', 'except', 'without', 'unless', 'never', 'still', 'only', 'instead', 'almost', 'somehow', 'eventually', 'nobody', 'finally', 'before', 'after', 'again']);
const CLICHES = [
    /^(they |they're |they are |these |these are )?both (are |make |have |can |need |feel )?(you |us |people |me )?(feel )?(very |really |so )?\w+$/,
    /\bthings? (that|you|we|people)\b/,
    /\blife is\b/,
    /\b(are|is) (cool|nice|fun|good|great|awesome|similar|the same)\b/,
    /\bmakes? (you|us|me|people|everyone) (happy|sad|smile|laugh)\b/,
];

function stem(word) {
    let w = word.replace(/[’']s$/, '').replace(/[’']/g, '');
    if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith('ied')) w = `${w.slice(0, -3)}y`;
    else if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
    else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
    else if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (w.length > 3 && /([^aeiouls])\1$/.test(w)) w = w.slice(0, -1);
    if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
    return w;
}

const STOP = new Set(STOPWORDS);
const GENERIC = new Set(GENERIC_WORDS.map(stem));
const DOUBLES = new Set(DOUBLE_MEANINGS.map(stem));
const CONCEPT_TRAITS = new Map(Object.entries(CONCEPTS).map(([name, traits]) => [stem(name), traits]));
const TRAIT_WORDS = Object.fromEntries(
    Object.entries(TRAITS).map(([id, { words }]) => [id, {
        phrases: [...words.matchAll(/"([^"]+)"/g)].map((match) => match[1]),
        stems: new Set(words.replace(/"[^"]+"/g, ' ').split(/\s+/).filter(Boolean).map(stem)),
    }])
);

function normalize(text) {
    return String(text || '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}

function tokenize(text) {
    return normalize(text).match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) || [];
}

function contentWords(words) {
    return words.filter((word) => !STOP.has(word));
}

function isMash(word) {
    if (!/^[a-z]{3,}$/.test(word)) return false;
    if (/(.)\1{3,}/.test(word)) return true;
    if (word.length >= 4 && KEY_ROWS.some((row) => row.includes(word) || [...row].reverse().join('').includes(word))) return true;
    if (/[bcdfghjklmnpqrstvwxz]{6,}/.test(word)) return true;
    return word.length >= 4 && !/[aeiouy]/.test(word) && !/^(hmm+|shh+|brb|tldr|html|pdfs?|psst|pfft|nths?)$/.test(word);
}

function isGibberish(words) {
    const latin = words.filter((word) => /^[a-z']+$/.test(word));
    if (!latin.length) return !words.some((word) => /[^\d]/.test(word));
    return latin.filter(isMash).length / latin.length >= 0.5;
}

function readSide(label) {
    const words = contentWords(tokenize(label)).map(stem);
    const traits = new Set(words.flatMap((word) => CONCEPT_TRAITS.get(word) || []));
    return { label, words: new Set(words), traits };
}

function traitsInLine(text, words) {
    const hits = [];
    for (const [id, { phrases, stems }] of Object.entries(TRAIT_WORDS)) {
        const phrase = phrases.find((entry) => text.includes(entry));
        const word = words.find((entry) => stems.has(stem(entry)));
        if (phrase || word) hits.push({ id, word: phrase || word });
    }
    return hits;
}

/** "A helium balloon" -> "a helium balloon". Titles and names keep their capitals. */
function lowerFirst(label) {
    const [first = '', second = ''] = String(label).split(' ');
    const isPlainPhrase = /^(a|an|the)$/i.test(first) || (/^[a-z]/.test(second) && !/['’]s$/.test(first));
    return isPlainPhrase ? String(label).charAt(0).toLowerCase() + String(label).slice(1) : String(label);
}

/** "A helium balloon" -> "the helium balloon", so labels sit inside a sentence. */
function inSentence(label) {
    return lowerFirst(label).replace(/^(a|an)\s+/, 'the ');
}

function sounds(words) {
    const content = contentWords(words).filter((word) => word.length > 2);
    const alliterates = content.some((word, i) => i > 0 && word[0] === content[i - 1][0] && word !== content[i - 1]);
    const last = words[words.length - 1] || '';
    const rhymes = last.length > 3 && content.some((word) => word !== last && word.length > 3 && word.slice(-3) === last.slice(-3));
    return alliterates || rhymes;
}

function clamp(value) {
    return Math.min(10, Math.max(1, Math.round(value)));
}

/** Four or more words with nothing joining them is a list, not a line. */
function isWordList(line, words, content) {
    return words.length >= 4 && content.length === words.length && !/[,;:—–-]\s/.test(line);
}

function clarityFor(line, words, content) {
    const count = words.length;
    let clarity = 9;
    if (count === 1) clarity = 5;
    else if (count === 2) clarity = 7;
    else if (count > 25) clarity = 3;
    else if (count > 18) clarity = 5;
    else if (count > 13) clarity = 7;
    return isWordList(line, words, content) ? clarity - 4 : clarity;
}

function sharedAngle(left, right) {
    const shared = [...left.traits].find((id) => right.traits.has(id));
    return shared ? TRAITS[shared].angle : null;
}

function result({ breakdown, relevance, commentary, coaching, cap = 10 }) {
    const average = (breakdown.wit + breakdown.logic + breakdown.originality + breakdown.clarity) / 4;
    const score = Math.min(cap, clamp(average));
    return { score, baseScore: score, breakdown, relevance, commentary, coaching };
}

export function judgeLine(submission, leftLabel, rightLabel) {
    const line = String(submission || '').trim().replace(/^["“]|["”]$/g, '');
    const text = normalize(line);
    const words = tokenize(line);
    const left = readSide(leftLabel);
    const right = readSide(rightLabel);
    const leftName = inSentence(leftLabel);
    const rightName = inSentence(rightLabel);
    const angle = sharedAngle(left, right);
    const startHere = angle
        ? `Both have something to do with ${angle}. Start there.`
        : `Pick one thing ${leftName} does, then ask how ${rightName} does it too.`;

    if (!words.length) {
        return result({
            breakdown: { wit: 1, logic: 1, originality: 1, clarity: 1 },
            relevance: 'Wild Card',
            commentary: `No line, no overlap. ${leftLabel} and ${lowerFirst(rightLabel)} are still strangers.`,
            coaching: startHere,
        });
    }
    if (isGibberish(words)) {
        return result({
            breakdown: { wit: 1, logic: 1, originality: 1, clarity: 1 },
            relevance: 'Wild Card',
            commentary: `“${line}” is a keyboard, not a connection. ${leftLabel} and ${lowerFirst(rightLabel)} deserve actual words.`,
            coaching: startHere,
        });
    }

    const content = contentWords(words);
    const isEcho = (word) => left.words.has(stem(word)) || right.words.has(stem(word));
    const ownWords = content.filter((word) => !isEcho(word));
    const specific = ownWords.filter((word) => !GENERIC.has(stem(word)));
    const cliche = CLICHES.some((pattern) => pattern.test(text)) && specific.length < 3;

    const lineTraits = traitsInLine(text, words.filter((word) => !isEcho(word)));
    const leftTrait = lineTraits.find(({ id }) => left.traits.has(id));
    const rightTrait = lineTraits.find(({ id }) => right.traits.has(id));
    const bridge = lineTraits.find(({ id }) => left.traits.has(id) && right.traits.has(id));
    const leftEcho = content.find((word) => left.words.has(stem(word)));
    const rightEcho = content.find((word) => right.words.has(stem(word)));
    const leftHit = leftTrait?.word || leftEcho;
    const rightHit = rightTrait?.word || rightEcho;
    const onlyNamesThem = !specific.length && Boolean(leftEcho || rightEcho);
    const knowsBoth = left.traits.size > 0 && right.traits.size > 0;

    let logic = knowsBoth ? 5 : 6;
    if (bridge) logic = 9;
    else if (leftHit && rightHit) logic = 8;
    else if (leftHit || rightHit) logic = 6;
    if (onlyNamesThem) logic = Math.min(logic, 4);
    if (cliche) logic = Math.min(logic, 4);

    const pun = content.find((word) => DOUBLES.has(stem(word)));
    const turns = words.some((word) => TURN_WORDS.has(word)) || /\bthe (more|less|further|longer)\b.*\bthe\b/.test(text);
    let wit = 5;
    if (pun) wit += 2;
    if (turns) wit += 1;
    if (sounds(words)) wit += 1;
    if (/\b(like|than|my|your|you)\b|\d/.test(text)) wit += 1;
    if (words.length === 1 && !pun) wit -= 1;
    if (cliche || onlyNamesThem) wit = Math.min(wit, 2);

    let originality = 4 + Math.min(4, new Set(specific.map(stem)).size) + (specific.some((word) => word.length >= 8) ? 1 : 0);
    if (content.length && ownWords.length < content.length / 2) originality -= 2;
    if (isWordList(line, words, content)) {
        wit = Math.min(wit, 4);
        originality = Math.min(originality, 4);
    }
    if (cliche || !specific.length) originality = Math.min(originality, 2);

    const breakdown = {
        wit: clamp(wit),
        logic: clamp(logic),
        originality: clamp(originality),
        clarity: clamp(clarityFor(line, words, content)),
    };

    let commentary;
    if (onlyNamesThem) {
        commentary = `You introduced ${leftName} to ${rightName} and walked away. What do they have in common?`;
    } else if (cliche) {
        commentary = `“${line}” would also fit a puppy and a payday. Say something only ${leftName} and ${rightName} could claim.`;
    } else if (bridge) {
        commentary = `“${bridge.word}” does double duty: it lands on ${leftName} and on ${rightName}. That is an overlap.`;
    } else if (leftHit && rightHit) {
        commentary = `“${leftHit}” has ${leftName}, “${rightHit}” has ${rightName}. Both sides are in the room.`;
    } else if (leftHit || rightHit) {
        const [hit, landed, waiting] = leftHit ? [leftHit, leftName, rightName] : [rightHit, rightName, leftName];
        commentary = `“${hit}” lands on ${landed}. I am still looking for ${waiting}.`;
    } else {
        commentary = `I could not trace that back to ${leftName} or ${rightName}. If it is a deep cut, let a friend judge it.`;
    }

    // However well it reads, a line that misses a prompt is not a full overlap.
    let cap = 10;
    if (!leftHit || !rightHit) cap = knowsBoth ? 7 : 8;

    const weakest = Object.entries(breakdown).sort((a, b) => a[1] - b[1])[0];
    let coaching;
    if (cliche || onlyNamesThem || (!leftHit && !rightHit)) coaching = startHere;
    else if (!leftHit || !rightHit) {
        const missing = leftHit ? right : left;
        const missingAngle = [...missing.traits][0];
        coaching = missingAngle
            ? `Give ${inSentence(missing.label)} a job in the line. Think ${TRAITS[missingAngle].angle}.`
            : `Give ${inSentence(missing.label)} a job in the line.`;
    } else if (weakest[1] >= 8) coaching = 'Nothing to fix. Try to beat it with half the words.';
    else if (weakest[0] === 'clarity') coaching = words.length > 13 ? 'Cut it to one breath, about ten words.' : 'Give it a few more words so a stranger gets it.';
    else if (weakest[0] === 'originality') coaching = 'Swap the vaguest word for one you could photograph.';
    else coaching = 'Add a turn: a “but”, an “until”, or a word with two meanings.';

    return result({
        breakdown,
        relevance: breakdown.logic >= breakdown.originality ? 'Highly Logical' : 'Absurdly Creative',
        commentary,
        coaching,
        cap,
    });
}
