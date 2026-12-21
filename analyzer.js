(function (global) {
  "use strict";

  const WORD_RE = /[A-Za-z][A-Za-z'\-]*/g;
  const SENTENCE_RE = /[^.!?]+[.!?]*/g;
  const NUMBER_RE = /\b\d{1,4}(?::\d{2})?\s?(?:a\.?m\.?|p\.?m\.?)?\b/gi;

  const STOPWORDS = new Set([
    "a", "an", "the", "and", "or", "but", "if", "then", "so", "because", "as",
    "of", "at", "by", "for", "with", "about", "against", "between", "into",
    "through", "during", "before", "after", "above", "below", "to", "from",
    "up", "down", "in", "out", "on", "off", "over", "under", "again",
    "further", "once", "here", "there", "when", "where", "why", "how", "all",
    "any", "both", "each", "few", "more", "most", "other", "some", "such",
    "no", "nor", "not", "only", "own", "same", "than", "too", "very", "can",
    "will", "just", "should", "now", "i", "me", "my", "myself", "we", "our",
    "ours", "ourselves", "you", "your", "yours", "yourself", "yourselves",
    "he", "him", "his", "himself", "she", "her", "hers", "herself", "it",
    "its", "itself", "they", "them", "their", "theirs", "themselves", "what",
    "which", "who", "whom", "this", "that", "these", "those", "am", "is",
    "are", "was", "were", "be", "been", "being", "have", "has", "had",
    "having", "do", "does", "did", "doing", "would", "could", "ought", "i'm",
    "it's", "don't", "didn't", "wasn't", "weren't", "isn't", "aren't"
  ]);

  const CUE_FAMILIES = {
    hedging: {
      label: "Hedging", rate: 2.6, cap: 12, direction: "risk",
      blurb: "Qualifiers and approximations that soften a claim.",
      phrases: [
        "maybe", "perhaps", "possibly", "probably", "i think", "i guess",
        "i suppose", "sort of", "kind of", "more or less", "not sure",
        "i'm not sure", "if i recall", "if i remember", "i believe",
        "apparently", "somewhat", "roughly", "approximately", "or something",
        "or whatever", "as far as i know", "i could be wrong",
        "i don't remember", "can't remember", "i don't recall"
      ]
    },
    distancing: {
      label: "Distancing", rate: 3.2, cap: 12, direction: "risk",
      blurb: "Language that pushes the speaker away from the event.",
      phrases: [
        "that person", "the person", "the individual", "that man",
        "that woman", "the subject", "someone else", "somebody else",
        "those people", "the situation", "the incident", "what happened",
        "was made", "was done", "was taken", "was given", "was told"
      ]
    },
    overclaim: {
      label: "Credibility appeals", rate: 4, cap: 15, direction: "risk",
      blurb: "Unprompted assurances of honesty or sincerity.",
      phrases: [
        "honestly", "to be honest", "truthfully", "i swear", "swear to god",
        "trust me", "believe me", "i promise", "i'm telling you",
        "let me be clear", "frankly", "candidly", "no lie",
        "hand on my heart", "would never lie"
      ]
    },
    absolutes: {
      label: "Absolutes", rate: 1.9, cap: 9, direction: "risk",
      blurb: "All-or-nothing wording that leaves no room for nuance.",
      phrases: [
        "always", "never", "every", "everyone", "everybody", "everything",
        "nobody", "nothing", "none", "totally", "completely", "absolutely",
        "definitely", "certainly", "100%", "without a doubt", "guaranteed",
        "impossible", "at all"
      ]
    },
    denial: {
      label: "Negation", rate: 1.2, cap: 8, direction: "risk",
      blurb: "Dense negative framing, often built around what did not happen.",
      phrases: [
        "not", "no", "none", "nothing", "nobody", "didn't",
        "don't", "doesn't", "wasn't", "weren't", "isn't", "aren't",
        "hadn't", "haven't", "hasn't", "wouldn't", "couldn't", "can't",
        "won't", "cannot", "anything", "anyone", "anybody"
      ]
    },
    filler: {
      label: "Filler", rate: 1.8, cap: 6, direction: "risk",
      blurb: "Conversational padding and vague connectors.",
      phrases: [
        "um", "uh", "er", "you know", "i mean", "anyway",
        "so yeah", "right", "whatever", "and stuff", "and things"
      ]
    },
    self_correction: {
      label: "Memory repair", rate: -1.5, cap: -6, direction: "truth",
      blurb: "Mid-sentence corrections that suggest genuine recall.",
      phrases: [
        "actually", "wait", "sorry", "i mean", "let me rephrase",
        "correction", "scratch that", "what i meant", "no wait"
      ]
    },
    sensory: {
      label: "Sensory detail", rate: -1.8, cap: -10, direction: "truth",
      blurb: "Perceptual verbs tied to first-hand experience.",
      phrases: [
        "saw", "see", "seen", "heard", "hear", "smelled", "smell",
        "tasted", "taste", "felt", "feel", "touched", "touch", "looked",
        "watched", "noticed", "glanced", "observed", "recognized"
      ]
    },
    temporal: {
      label: "Time anchors", rate: -1.2, cap: -7, direction: "truth",
      blurb: "Specific times, days, and sequences.",
      phrases: [
        "monday", "tuesday", "wednesday", "thursday", "friday",
        "saturday", "sunday", "morning", "afternoon", "evening", "night",
        "noon", "midnight", "o'clock", "minutes", "seconds", "hours",
        "yesterday", "today", "last week", "last night", "later",
        "earlier", "meanwhile", "afterwards", "at around", "at about"
      ]
    },
    detail: {
      label: "Concrete detail", rate: -1.6, cap: -7, direction: "truth",
      blurb: "Numbers, measurements, and named specifics.",
      phrases: []
    }
  };

  const CATEGORY_COLORS = {
    hedging: "amber",
    distancing: "violet",
    overclaim: "rose",
    absolutes: "orange",
    denial: "blue",
    filler: "slate",
    self_correction: "green",
    sensory: "teal",
    temporal: "cyan",
    detail: "lime",
    self_reference: "indigo",
    sentence_length: "pink",
    lexical_diversity: "mint",
    passive: "violet"
  };

  const ENTITY_STARTERS = new Set([
    "the", "this", "that", "these", "those", "then", "there", "they", "we",
    "he", "she", "it", "but", "and", "on", "in", "at", "after", "before",
    "when", "while", "my", "our", "his", "her", "their", "please", "i",
    "trust", "thank", "yes", "no", "so", "if", "as", "to", "for", "with"
  ]);

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function phrasePattern(phrase) {
    const body = phrase.trim().split(/\s+/).map(escapeRegExp).join("\\s+");
    return new RegExp(`(?<!\\w)${body}(?!\\w)`, "gi");
  }

  const PATTERNS = Object.fromEntries(
    Object.entries(CUE_FAMILIES).map(([key, family]) => [key, family.phrases.map(phrasePattern)])
  );

  function normalize(text) {
    return (text || "").replace(/\u2019/g, "'").replace(/\u2018/g, "'").replace(/\u00a0/g, " ");
  }

  function words(text) {
    return text.match(WORD_RE) || [];
  }

  function sentences(text) {
    return (text.match(SENTENCE_RE) || [])
      .map((sentence) => sentence.trim())
      .filter((sentence) => words(sentence).length);
  }

  function findHits(text) {
    const hits = [];
    Object.entries(PATTERNS).forEach(([category, patterns]) => {
      patterns.forEach((pattern) => {
        for (const match of text.matchAll(pattern)) {
          hits.push({ category, phrase: match[0], start: match.index, end: match.index + match[0].length });
        }
      });
    });
    return hits;
  }

  function pyRound(value) {
    const floor = Math.floor(value);
    const diff = value - floor;
    if (diff > 0.5) return floor + 1;
    if (diff < 0.5) return floor;
    return floor % 2 === 0 ? floor : floor + 1;
  }

  function round1(value) {
    return pyRound(value * 10) / 10;
  }

  function roundTo(value, places) {
    const factor = 10 ** places;
    return pyRound(value * factor) / factor;
  }

  function structuralCues(text, wordList, sentenceList) {
    const cues = [];
    const total = Math.max(wordList.length, 1);
    const firstPerson = (text.match(/(?<!\w)(?:i|me|my|mine|myself)(?!\w)/gi) || []).length;
    const fpRate = (firstPerson / total) * 100;
    let fpDelta = 0;
    if (firstPerson === 0) fpDelta = 0;
    else if (fpRate < 1.5) fpDelta = 5;
    else if (fpRate < 3) fpDelta = 2;
    else if (fpRate > 7) fpDelta = -4;

    cues.push({
      key: "self_reference",
      label: "Self-reference",
      direction: fpDelta >= 0 ? "risk" : "truth",
      blurb: "How often the speaker places themselves in the account. Sparse self-reference can signal distance.",
      count: firstPerson,
      contribution: fpDelta,
      examples: [`${fpRate.toFixed(1)} per 100 words`],
      count_label: `${firstPerson} pronouns`
    });

    const avgLen = total / Math.max(sentenceList.length, 1);
    let lengthDelta = 0;
    if (avgLen > 32) lengthDelta = 5;
    else if (avgLen > 25) lengthDelta = 2.5;
    else if (avgLen < 7 && total > 30) lengthDelta = -2;

    cues.push({
      key: "sentence_length",
      label: "Sentence length",
      direction: lengthDelta >= 0 ? "risk" : "truth",
      blurb: "Average clause load. Long, winding sentences can indicate a rehearsed account.",
      count: sentenceList.length,
      contribution: lengthDelta,
      examples: [`${avgLen.toFixed(1)} words per sentence`],
      count_label: `${sentenceList.length} sentences`
    });

    const content = wordList.map((word) => word.toLowerCase()).filter((word) => !STOPWORDS.has(word));
    const uniqueRatio = new Set(content).size / Math.max(content.length, 1);
    let diversityDelta = 0;
    if (content.length > 25 && uniqueRatio < 0.55) diversityDelta = 4;
    else if (content.length > 25 && uniqueRatio > 0.78) diversityDelta = -2.5;

    cues.push({
      key: "lexical_diversity",
      label: "Lexical range",
      direction: diversityDelta >= 0 ? "risk" : "truth",
      blurb: "Vocabulary spread. Repetition can point to a thin narrative; range suggests specificity.",
      count: new Set(content).size,
      contribution: diversityDelta,
      examples: [`${uniqueRatio.toFixed(2)} unique ratio`],
      count_label: `${new Set(content).size} unique`
    });

    const passive = (text.match(/\b(?:was|were|been|is|are)\s+\w+(?:ed|en)\b/gi) || []).length;
    const passiveDelta = Math.min(passive * 1.4, 5);
    cues.push({
      key: "passive",
      label: "Passive framing",
      direction: passiveDelta ? "risk" : "neutral",
      blurb: "Agentless constructions that omit who did what.",
      count: passive,
      contribution: passiveDelta,
      examples: [],
      count_label: `${passive} passive`
    });

    return { cues, delta: fpDelta + lengthDelta + diversityDelta + passiveDelta };
  }

  function confidence(wordCount) {
    if (wordCount < 12) return 22;
    if (wordCount < 30) return 35;
    if (wordCount < 60) return 52;
    if (wordCount < 120) return 68;
    if (wordCount < 250) return 80;
    return 86;
  }

  function band(score) {
    if (score < 40) return ["Low signal", "Few deception-linked cues. The account reads grounded and specific.", "low"];
    if (score < 58) return ["Mixed signal", "Some hedging or distance, but within normal conversational range.", "mid"];
    if (score < 74) return ["Elevated signal", "Several cue families cluster together. Worth a closer, contextual read.", "high"];
    return ["High signal", "Multiple strong cue families overlap. Treat this as a prompt for scrutiny, not proof.", "max"];
  }

  function highlightSpans(hits) {
    const priority = Object.fromEntries(Object.keys(CUE_FAMILIES).map((key, index) => [key, index]));
    const chosen = [];
    const occupied = [];
    [...hits]
      .sort((a, b) => (priority[a.category] ?? 99) - (priority[b.category] ?? 99) || (b.end - b.start) - (a.end - a.start))
      .forEach((hit) => {
        if (occupied.some(([start, end]) => hit.start < end && hit.end > start)) return;
        occupied.push([hit.start, hit.end]);
        chosen.push(hit);
      });
    chosen.sort((a, b) => a.start - b.start);
    return chosen.map((hit) => ({
      start: hit.start,
      end: hit.end,
      text: hit.phrase,
      category: hit.category,
      color: CATEGORY_COLORS[hit.category] || "slate"
    }));
  }

  function analyze(rawText) {
    const text = normalize((rawText || "").trim());
    const wordList = words(text);
    const sentenceList = sentences(text);
    const total = Math.max(wordList.length, 1);

    const hits = findHits(text);
    const byCategory = {};
    hits.forEach((hit) => {
      (byCategory[hit.category] = byCategory[hit.category] || []).push(hit);
    });

    const cues = [];
    let contributions = 0;

    Object.entries(CUE_FAMILIES).forEach(([key, family]) => {
      const familyHits = byCategory[key] || [];
      let count;
      let examples;
      if (key === "detail") {
        const matches = text.match(NUMBER_RE) || [];
        count = matches.length;
        examples = matches.slice(0, 4);
      } else {
        count = familyHits.length;
        examples = [];
        const seen = new Set();
        familyHits.forEach((hit) => {
          const low = hit.phrase.toLowerCase();
          if (!seen.has(low)) {
            seen.add(low);
            examples.push(hit.phrase);
          }
        });
      }
      if (count === 0) return;

      const density = (count / total) * 100;
      const raw = density * family.rate;
      const contribution = family.rate < 0 ? Math.max(family.cap, raw) : Math.min(family.cap, raw);
      contributions += contribution;
      cues.push({
        key,
        label: family.label,
        direction: family.direction,
        blurb: family.blurb,
        count,
        contribution: round1(contribution),
        examples: examples.slice(0, 4),
        count_label: ""
      });
    });

    const structural = structuralCues(text, wordList, sentenceList);
    contributions += structural.delta;
    structural.cues.forEach((cue) => {
      if (Math.abs(cue.contribution) >= 0.5) cues.push(cue);
    });

    const score = Math.round(Math.max(5, Math.min(95, 45 + contributions)));
    const [verdict, summary, level] = band(score);
    const confidenceValue = confidence(wordList.length);

    cues.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

    const content = wordList.map((word) => word.toLowerCase()).filter((word) => !STOPWORDS.has(word));
    const metrics = {
      words: wordList.length,
      sentences: sentenceList.length,
      avgSentence: roundTo(wordList.length / Math.max(sentenceList.length, 1), 1),
      uniqueRatio: roundTo(new Set(content).size / Math.max(content.length, 1), 2),
      firstPerson: (text.match(/(?<!\w)(?:i|me|my|mine|myself)(?!\w)/gi) || []).length,
      numbers: (text.match(NUMBER_RE) || []).length
    };

    return {
      score,
      confidence: confidenceValue,
      verdict,
      summary,
      level,
      cues,
      highlights: highlightSpans(hits),
      metrics,
      engine: "astra-heuristic-v1",
      disclaimer:
        "Astra maps linguistic patterns associated with deception in research literature. " +
        "It cannot determine whether a person is lying. Treat results as exploration, not judgment."
    };
  }

  function contentTokens(text) {
    return words(text)
      .map((word) => word.toLowerCase())
      .filter((word) => !STOPWORDS.has(word) && word.length > 2);
  }

  function entities(text) {
    const seen = [];
    for (const match of text.matchAll(/\b[A-Z][a-z]{2,}\b/g)) {
      const item = match[0];
      if (ENTITY_STARTERS.has(item.toLowerCase()) || seen.includes(item)) continue;
      seen.push(item);
    }
    return seen;
  }

  function compare(rawA, rawB) {
    const textA = normalize((rawA || "").trim());
    const textB = normalize((rawB || "").trim());
    const tokensA = contentTokens(textA);
    const tokensB = contentTokens(textB);
    const setA = new Set(tokensA);
    const setB = new Set(tokensB);
    const union = new Set([...setA, ...setB]);
    const shared = new Set([...setA].filter((token) => setB.has(token)));
    const jaccard = shared.size / Math.max(union.size, 1);

    const byFrequency = (tokens, set) => {
      const counts = new Map();
      tokens.forEach((token) => counts.set(token, (counts.get(token) || 0) + 1));
      return [...set]
        .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || (a < b ? -1 : a > b ? 1 : 0))
        .slice(0, 12);
    };

    const exclusiveA = byFrequency(tokensA, new Set([...setA].filter((token) => !setB.has(token))));
    const exclusiveB = byFrequency(tokensB, new Set([...setB].filter((token) => !setA.has(token))));

    const numbersA = [...new Set(textA.match(NUMBER_RE) || [])].sort();
    const numbersB = [...new Set(textB.match(NUMBER_RE) || [])].sort();
    const onlyA = numbersA.filter((number) => !numbersB.includes(number));
    const onlyB = numbersB.filter((number) => !numbersA.includes(number));

    const entitiesA = entities(textA).filter((entity) => !STOPWORDS.has(entity.toLowerCase())).slice(0, 10);
    const entitiesB = entities(textB).filter((entity) => !STOPWORDS.has(entity.toLowerCase())).slice(0, 10);

    const divergence = Math.round(Math.max(0, Math.min(100, (1 - jaccard) * 100)));

    return {
      divergence,
      jaccard: roundTo(jaccard, 3),
      shared: [...shared].sort().slice(0, 16),
      sharedCount: shared.size,
      exclusiveA,
      exclusiveB,
      exclusiveCountA: [...setA].filter((token) => !setB.has(token)).length,
      exclusiveCountB: [...setB].filter((token) => !setA.has(token)).length,
      numbersOnlyA: onlyA.slice(0, 8),
      numbersOnlyB: onlyB.slice(0, 8),
      entitiesA,
      entitiesB,
      wordsA: words(textA).length,
      wordsB: words(textB).length,
      disclaimer:
        "Divergence measures vocabulary overlap, not truthfulness. " +
        "Two honest accounts of the same event often differ."
    };
  }

  function health() {
    return { ok: true, engine: "astra-heuristic-v1", cueFamilies: Object.keys(CUE_FAMILIES).length };
  }

  const api = { analyze, compare, health };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AstraAnalyzer = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
