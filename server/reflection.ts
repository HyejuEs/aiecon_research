import type {
  AiStatus,
  ReflectionFacts,
  ReflectionResult,
  ReflectionRoundFacts,
} from '../src/shared/api';

export interface ReflectionOptions {
  /** Base URL of a local Ollama server. */
  host: string;
  /** Small model that runs on a laptop CPU. See README for the options. */
  model: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  /**
   * Optional hosted model instead of Ollama: any OpenAI-compatible API (`.../v1`). When set, the
   * key stays on the server (environment variable) and is never sent to the browser.
   */
  apiUrl?: string;
  apiKey?: string;
}

const hostedUrl = process.env.AI_API_URL?.replace(/\/+$/, '');
export const DEFAULT_REFLECTION_OPTIONS: ReflectionOptions = {
  host: process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434',
  model: process.env.AI_MODEL ?? process.env.OLLAMA_MODEL ?? (hostedUrl ? 'qwen2.5-7b-instruct' : 'qwen2.5:1.5b'),
  timeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS ?? 120_000),
  apiUrl: hostedUrl,
  apiKey: process.env.AI_API_KEY,
};

/**
 * Size limits so every student gets material of a similar length. The prompt asks for less than
 * this; an answer over the limit is thrown away and the template is used instead.
 */
export const LIMITS = { questionWords: 45, titleWords: 10, promptWords: 70, stepWords: 25 } as const;
const words = (text: string): number => text.trim().split(/\s+/).length;

/**
 * Every student gets the same number of questions (and the class view always gets its own fixed
 * number), so a longer or shorter answer from the model can never make one student's set differ.
 */
export const QUESTION_COUNT = { student: 3, class: 4 } as const;
export const STEP_COUNT = 3;

const money = (value: number | null): string => {
  if (value === null) return 'n/a';
  const rounded = Math.round(value);
  return `${rounded < 0 ? '-' : ''}$${Math.abs(rounded).toLocaleString('en-US')}`;
};

const signed = (value: number): string => `${value >= 0 ? '+' : '-'}$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;

/** Asks the local model whether it is reachable (used by the "AI status" badge). */
export async function checkAiStatus(options: ReflectionOptions = DEFAULT_REFLECTION_OPTIONS): Promise<AiStatus> {
  const doFetch = options.fetchImpl ?? fetch;
  if (options.apiUrl) {
    try {
      const response = await doFetch(`${options.apiUrl}/models`, {
        headers: { Authorization: `Bearer ${options.apiKey ?? ''}` },
        signal: AbortSignal.timeout(8000),
      });
      return { available: response.ok, model: options.model };
    } catch {
      return { available: false, model: options.model };
    }
  }
  try {
    const response = await doFetch(`${options.host}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { available: false, model: options.model };
    const body = (await response.json()) as { models?: { name: string }[] };
    const names = (body.models ?? []).map((model) => model.name);
    const wanted = options.model.includes(':') ? options.model : `${options.model}:latest`;
    return { available: names.includes(wanted), model: options.model };
  } catch {
    return { available: false, model: options.model };
  }
}

/** Loads the model into memory ahead of time so the first real request is not the slow one. */
export async function warmUpModel(options: ReflectionOptions = DEFAULT_REFLECTION_OPTIONS): Promise<void> {
  if (options.apiUrl) return; // a hosted model needs no warm-up
  const doFetch = options.fetchImpl ?? fetch;
  try {
    await doFetch(`${options.host}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(options.timeoutMs),
      body: JSON.stringify({ model: options.model, prompt: 'Hi', stream: false, keep_alive: '30m', options: { num_predict: 1 } }),
    });
  } catch {
    // Not running yet: the first request will fall back to templates or load it then.
  }
}

/**
 * Writes discussion questions and a reflection assignment.
 * The numbers come from the app; the model only phrases them. If the model is missing, too slow,
 * or returns something unusable, the built-in templates answer instead, so the screen never breaks.
 */
export async function generateReflection(
  facts: ReflectionFacts,
  options: ReflectionOptions = DEFAULT_REFLECTION_OPTIONS,
): Promise<ReflectionResult> {
  try {
    const text = await askModel(buildPrompt(facts), options, 500);
    const parsed = parseModelAnswer(text, {
      questions: QUESTION_COUNT[facts.kind],
      steps: STEP_COUNT,
    });
    if (parsed && facts.kind === 'student') {
      const { questions, templateSlots } = applyAnchors(parsed.questions, studentAnchors(facts));
      const source = templateSlots.length === 0 ? 'ai' : templateSlots.length === questions.length ? 'template' : 'mixed';
      if (source === 'template') return { ...templateReflection(facts), source, model: null };
      return { questions, assignment: parsed.assignment, source, templateSlots, model: options.model };
    }
    if (parsed) return { ...parsed, source: 'ai', model: options.model };
  } catch {
    // fall through to the template
  }
  return { ...templateReflection(facts), source: 'template', model: null };
}

/** One call to the model (Ollama or a hosted OpenAI-compatible API). Returns the raw text, or throws. */
async function askModel(prompt: string, options: ReflectionOptions, maxTokens: number): Promise<string> {
  const doFetch = options.fetchImpl ?? fetch;
  if (options.apiUrl) {
    const response = await doFetch(`${options.apiUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${options.apiKey ?? ''}` },
      signal: AbortSignal.timeout(options.timeoutMs),
      body: JSON.stringify({
        model: options.model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.6,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      }),
    });
    if (!response.ok) throw new Error(`Model API answered ${response.status}`);
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return body.choices?.[0]?.message?.content ?? '';
  }
  const response = await doFetch(`${options.host}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(options.timeoutMs),
    body: JSON.stringify({
      model: options.model,
      prompt,
      stream: false,
      format: 'json',
      keep_alive: '30m',
      options: { temperature: 0.6, num_predict: maxTokens, num_ctx: 3072 },
    }),
  });
  if (!response.ok) throw new Error(`Ollama answered ${response.status}`);
  const body = (await response.json()) as { response?: string };
  return body.response ?? '';
}

// ----- Prompt -----

function describeRound(round: ReflectionRoundFacts, kind: ReflectionFacts['kind']): string {
  const label =
    round.round === 1
      ? 'everyone starts with the same money'
      : round.round === 2
        ? 'unequal starting money'
        : `the student played the persona ${round.persona ?? 'a character'} and chose to give up: ${(round.gaveUp ?? []).join(', ') || 'nothing'}`;
  const lines = [`Round ${round.round} (${label})`];
  if (kind === 'student') {
    lines.push(`- Started with ${money(round.startingWealth)}, finished with ${money(round.finalWealth)}.`);
    lines.push(
      `- Class median at the end: ${money(round.classMedianFinal)}. About ${round.percentile ?? 0}% of classmates finished with less money.`,
    );
    round.cards.forEach((card) =>
      lines.push(`- Turn ${card.turn}: "${card.cardText}" [${card.category}, ${card.lens}] ${signed(card.change)}`),
    );
    if (round.redraws.length > 0) {
      lines.push(`- Redrew ${round.redraws.length} card(s), discarded: ${round.redraws.map((r) => `"${r.cardText}"`).join('; ')}`);
    }
  } else {
    lines.push(`- ${round.finishedCount} students finished. Class median ${money(round.classMedianFinal)}.`);
    lines.push(`- Gap between top 25% and bottom 25%: ${money(round.classGap)}.`);
    if (round.lensTotals) {
      lines.push(
        `- Cards drawn: ${round.lensTotals.opportunity} opportunity, ${round.lensTotals.disruption} disruption, ${round.lensTotals.support} support.`,
      );
    }
  }
  return lines.join('\n');
}

export function buildPrompt(facts: ReflectionFacts): string {
  const language = facts.language === 'ko' ? 'Korean' : 'English';
  const audience =
    facts.kind === 'student'
      ? 'a college student who just played a wealth-mobility card game about luck, structure and unequal starting points'
      : 'an instructor leading a class debrief after a wealth-mobility card game about luck, structure and unequal starting points';
  return [
    `You write short, kind, specific classroom material for ${audience}.`,
    'Use ONLY the facts below. Do not invent numbers, people or events. Do not judge the student; talk about luck, structure and choices.',
    '',
    facts.rounds.map((round) => describeRound(round, facts.kind)).join('\n\n'),
    '',
    `Write in ${language}. Reply with JSON only, in exactly this shape:`,
    '{"questions":["...","...","..."],"assignment":{"title":"...","prompt":"...","steps":["...","...","..."]}}',
    facts.kind === 'student'
      ? `- "questions": exactly 3 questions, in this order. Each is ONE sentence of 15 to 30 words and must name the card or number it is about:\n${studentAnchors(facts)
          .map((anchor, index) => `  ${index + 1}. ${anchor.instruction}`)
          .join('\n')}`
      : `- "questions": exactly ${QUESTION_COUNT[facts.kind]} open discussion questions. Each is ONE sentence of 15 to 30 words and names a specific number from the facts above.`,
    `- "assignment": one reflection assignment (the student will write about 300 words) with a title of at most 6 words, a prompt of at most 50 words, and exactly ${STEP_COUNT} steps of at most 18 words each.`,
    facts.kind === 'student'
      ? '- The cards were drawn at random. Never suggest the student should have chosen differently or blame them.'
      : '- Address the whole class, not one student.',
    facts.rounds.length > 1
      ? '- Ask about how the different starting points changed the outcome, not only the cards.'
      : '- Ask what the cards showed about luck versus things a player can control.',
  ].join('\n');
}

/** Accepts the model's JSON only when it has the shape we need. */
export function parseModelAnswer(
  text: string,
  counts: { questions: number; steps: number } = { questions: QUESTION_COUNT.student, steps: STEP_COUNT },
): Pick<ReflectionResult, 'questions' | 'assignment'> | null {
  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) return null;
    const data = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const questions = Array.isArray(data.questions) ? data.questions.filter(isText).map((q) => q.trim()) : [];
    const assignment = data.assignment as Record<string, unknown> | undefined;
    if (questions.length < counts.questions || !assignment || !isText(assignment.title) || !isText(assignment.prompt)) return null;
    const steps = Array.isArray(assignment.steps) ? assignment.steps.filter(isText).map((s) => s.trim()) : [];
    if (steps.length < counts.steps) return null;
    const kept = { questions: questions.slice(0, counts.questions), steps: steps.slice(0, counts.steps) };
    if (
      kept.questions.some((question) => words(question) > LIMITS.questionWords) ||
      kept.steps.some((step) => words(step) > LIMITS.stepWords) ||
      words(assignment.title) > LIMITS.titleWords ||
      words(assignment.prompt) > LIMITS.promptWords
    ) {
      return null; // too long: everyone should get material of a similar size, so use the template
    }
    return {
      questions: questions.slice(0, counts.questions),
      assignment: { title: assignment.title.trim(), prompt: assignment.prompt.trim(), steps: steps.slice(0, counts.steps) },
    };
  } catch {
    return null;
  }
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

// ----- What each personal question must be about -----

/** One of the three personal questions: what it is about, the words that prove it is, and the fallback text. */
interface Anchor {
  instruction: string;
  keys: string[];
  template: string;
}

const STOP_WORDS = new Set(['their', 'about', 'which', 'would', 'could', 'these', 'those', 'after', 'before', 'while', 'where', 'money', 'every', 'other']);

/** Words and numbers that show a question really refers to this card. */
function cardKeys(cardText: string, change: number): string[] {
  const words = cardText.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((word) => word.length >= 5 && !STOP_WORDS.has(word));
  const number = Math.abs(Math.round(change)).toLocaleString('en-US');
  return [...new Set([...words, number])];
}

const amountKey = (value: number | null): string[] => (value === null ? [] : [Math.abs(Math.round(value)).toLocaleString('en-US')]);

/**
 * The three personal questions are fixed in what they are ABOUT (decided here from the student's own
 * numbers), so every student gets questions about their own cards. The model only phrases them; an answer
 * that does not mention the card or number it was asked about is replaced by the template for that slot.
 */
export function studentAnchors(facts: ReflectionFacts): Anchor[] {
  const ko = facts.language === 'ko';
  const first = facts.rounds[0];
  const second = facts.rounds[1];
  const third = facts.rounds[2];
  const cards = first?.cards ?? [];
  const best = [...cards].sort((a, b) => b.change - a.change)[0];
  const worst = [...cards].sort((a, b) => a.change - b.change)[0];
  const swing =
    [...cards].filter((card) => card !== best && card !== worst).sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0] ?? worst;
  const bestText = best ? `"${best.cardText}" (${signed(best.change)})` : '';
  const worstText = worst ? `"${worst.cardText}" (${signed(worst.change)})` : '';
  const swingText = swing ? `"${swing.cardText}" (${signed(swing.change)})` : '';
  const final = money(first?.finalWealth ?? null);
  const median = money(first?.classMedianFinal ?? null);

  const one: Anchor = {
    instruction: `Round 1: the card that helped most was ${bestText} and the card that hurt most was ${worstText}. Ask how much of each was luck and how much was structure.`,
    keys: [...(best ? cardKeys(best.cardText, best.change) : []), ...(worst ? cardKeys(worst.cardText, worst.change) : [])],
    template: ko
      ? `Round 1에서 ${bestText} 카드가 가장 큰 도움이 되었고 ${worstText} 카드가 가장 큰 타격이었습니다. 이 둘은 얼마나 운이었고 얼마나 구조적이었다고 생각하나요?`
      : `In Round 1, ${bestText} helped you most and ${worstText} hurt you most. How much of each was luck, and how much was structure?`,
  };

  const two: Anchor = second
    ? {
        instruction: `Round 2: the student started with ${money(second.startingWealth)} and ended with ${money(second.finalWealth)}. Ask whether the same kinds of cards felt different from a different starting point.`,
        keys: ['round 2', ...amountKey(second.startingWealth), ...amountKey(second.finalWealth)],
        template: ko
          ? `Round 2는 ${money(second.startingWealth)}로 시작해 ${money(second.finalWealth)}로 끝났습니다. 시작점이 달랐을 때 같은 종류의 카드가 다르게 느껴졌나요?`
          : `In Round 2 you started with ${money(second.startingWealth)} and ended with ${money(second.finalWealth)}. Did the same kinds of cards feel different from a different starting point?`,
      }
    : {
        instruction: `The student finished Round 1 with ${final} and the class median was ${median}. Ask what might explain the difference.`,
        keys: [...amountKey(first?.finalWealth ?? null), ...amountKey(first?.classMedianFinal ?? null), 'median'],
        template: ko
          ? `최종 자산 ${final}은 학급 중앙값 ${median}과 비교해 어땠나요? 이 차이를 만든 요인은 무엇일까요?`
          : `How did your final wealth of ${final} compare with the class median of ${median}? What do you think explains the difference?`,
      };

  const gave = (third?.gaveUp ?? []).join(', ') || 'nothing';
  const three: Anchor = third
    ? {
        instruction: `Round 3: the student played the persona ${third.persona ?? 'a character'} and gave up: ${gave}. Ask what that choice protected them from and what it cost.`,
        keys: [(third.persona ?? 'round 3').toLowerCase(), 'round 3', ...(third.gaveUp ?? []).flatMap((title) => title.toLowerCase().split(/\s+/).filter((word) => word.length >= 5 && !STOP_WORDS.has(word)))],
        template: ko
          ? `Round 3에서 ${third.persona ?? '페르소나'}로 ${gave}을(를) 포기했습니다. 그 선택은 무엇을 지켜 주었고 무엇을 앗아 갔나요?`
          : `In Round 3 you played ${third.persona ?? 'your persona'} and gave up: ${gave}. What did that choice protect you from, and what did it cost?`,
      }
    : {
        instruction: `The card ${swingText} moved the student's wealth a lot. Ask what savings, insurance or help from others could have changed its effect, and who has those in real life.`,
        keys: swing ? cardKeys(swing.cardText, swing.change) : [],
        template: ko
          ? `${swingText} 카드는 자산을 크게 움직였습니다. 어떤 저축, 보험, 도움이 있었다면 그 영향이 달라졌을까요? 현실에서는 누가 그것을 가질 수 있나요?`
          : `The card ${swingText} moved your wealth a lot. What savings, insurance or help from others could have changed its effect, and who has those in real life?`,
      };
  return [one, two, three];
}

/** Keeps each model question that mentions what it was asked about; the other slots use the template text. */
export function applyAnchors(questions: string[], anchors: Anchor[]): { questions: string[]; templateSlots: number[] } {
  const templateSlots: number[] = [];
  const result = anchors.map((anchor, index) => {
    const question = questions[index] ?? '';
    const text = question.toLowerCase();
    if (anchor.keys.length === 0 || anchor.keys.some((key) => text.includes(key.toLowerCase()))) return question;
    templateSlots.push(index);
    return anchor.template;
  });
  return { questions: result, templateSlots };
}

// ----- Template fallback (no model needed) -----

/** Built from the same facts, so it is always accurate even though it is less personal. */
export function templateReflection(facts: ReflectionFacts): Pick<ReflectionResult, 'questions' | 'assignment'> {
  const ko = facts.language === 'ko';
  const first = facts.rounds[0];
  const second = facts.rounds[1];

  if (facts.kind === 'class') {
    const gap = first ? money(first.classGap) : 'n/a';
    const median = first ? money(first.classMedianFinal) : 'n/a';
    return ko
      ? {
          questions: [
            `Round 1에서 모두 같은 금액으로 시작했는데도 상위 25%와 하위 25%의 격차가 ${gap}가 되었습니다. 이 격차는 무엇 때문에 생겼을까요?`,
            `기회, 어려움, 지원 카드의 분포를 보면 누가 어떤 카드를 받았나요? 운과 구조는 어떻게 구분할 수 있을까요?`,
            second
              ? 'Round 2에서 시작 금액이 달라지자 결과는 어떻게 바뀌었나요? 같은 카드가 나와도 결과가 달랐던 이유는 무엇일까요?'
              : '시작 금액이 서로 다르다면 같은 카드가 같은 의미를 가질까요?',
            `학급 중앙값(${median})을 기준으로, 어떤 지원이나 제도가 하위 학생을 도울 수 있을까요?`,
          ],
          assignment: {
            title: '운, 구조, 선택: 게임에서 현실로',
            prompt: '게임에서 관찰한 격차를 실제 사회의 한 사례(교육, 주거, 건강 등)와 연결해 300단어로 설명하세요.',
            steps: ['게임에서 가장 인상적이었던 카드 한 장을 고른다.', '그 카드와 닮은 현실의 사례를 찾는다.', '운과 구조가 각각 어떻게 작용했는지 설명한다.'],
          },
        }
      : {
          questions: [
            `Everyone started Round 1 with the same money, yet the gap between the top and bottom 25% reached ${gap}. What produced that gap?`,
            'Look at how opportunity, disruption and support cards were spread. Who received which cards, and how can we tell luck from structure?',
            second
              ? 'When starting money differed in Round 2, how did outcomes change? Why could the same card mean different things for different students?'
              : 'If students started with different amounts, would the same card mean the same thing?',
            `With a class median of ${median}, what kinds of support or policy could help the students who ended lowest?`,
          ],
          assignment: {
            title: 'Luck, structure and choice: from the game to real life',
            prompt: 'Connect the gap you saw in the game to one real-world example (education, housing, health, ...) in about 300 words.',
            steps: ['Pick the card that stood out most to you.', 'Find a real situation that looks like it.', 'Explain what part was luck and what part was structure.'],
          },
        };
  }

  // Student version
  const percentile = first?.percentile ?? 0;
  const questions = studentAnchors(facts).map((anchor) => anchor.template);
  return {
    questions,
    assignment: ko
      ? {
          title: `나의 궤적 (${percentile}% 학생보다 높은 위치)`,
          prompt: '게임 속 나의 자산 변화를 한 편의 짧은 이야기로 쓰고, 그 이야기에서 운과 구조가 어디에 작용했는지 분석하세요. (약 300단어)',
          steps: ['턴별로 일어난 일과 자산 변화를 정리한다.', '가장 큰 전환점을 고르고 이유를 설명한다.', '현실에서 비슷한 사람이 도움을 받을 수 있는 제도나 지원을 제안한다.'],
        }
      : {
          title: `My trajectory (ahead of ${percentile}% of the class)`,
          prompt: 'Write a short story of how your wealth changed in the game, then analyze where luck and structure shaped it. (About 300 words)',
          steps: ['List what happened each turn and how your wealth changed.', 'Choose the biggest turning point and explain why.', 'Suggest a real-world support or policy that could help someone in a similar position.'],
        },
  };
}
