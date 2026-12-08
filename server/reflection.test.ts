import { describe, expect, it } from 'vitest';
import { applyAnchors, buildPrompt, checkAiStatus, studentAnchors, generateReflection, parseModelAnswer, templateReflection, type ReflectionOptions } from './reflection';
import type { ReflectionFacts } from '../src/shared/api';

const facts: ReflectionFacts = {
  kind: 'student',
  language: 'en',
  totalTurns: 4,
  rounds: [
    {
      round: 1,
      startingWealth: 10_000,
      finalWealth: 32_000,
      classMedianFinal: 25_000,
      classGap: 60_000,
      finishedCount: 12,
      percentile: 70,
      cards: [
        { turn: 1, cardText: 'You get a stable job with benefits.', category: 'career', lens: 'opportunity', change: 15_000 },
        { turn: 2, cardText: 'You have a medical emergency; the bill is $10,000.', category: 'health', lens: 'disruption', change: -10_000 },
      ],
      redraws: [],
      lensTotals: null,
    },
  ],
};

const options = (fetchImpl: typeof fetch): ReflectionOptions => ({
  host: 'http://x',
  model: 'qwen2.5:1.5b',
  timeoutMs: 1000,
  fetchImpl,
});
const reply = (body: unknown, ok = true) =>
  (async () => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as typeof fetch;

/** Three questions that each mention what they were asked about (cards, numbers). */
const aboutMyCards = ['How much of the stable job was luck and how much structure?', 'Why did $32,000 end above the $25,000 median?', 'What would have softened the medical emergency bill?'];
const goodAnswer = { questions: aboutMyCards, assignment: { title: 'T', prompt: 'P', steps: ['a', 'b', 'c'] } };

describe('reflection prompt', () => {
  it('contains the facts the model may use and asks for JSON', () => {
    const prompt = buildPrompt(facts);
    expect(prompt).toContain('You get a stable job with benefits.');
    expect(prompt).toContain('$32,000');
    expect(prompt).toContain('JSON');
    expect(prompt).toContain('Do not invent');
  });

  it('asks for Korean when requested', () => {
    expect(buildPrompt({ ...facts, language: 'ko' })).toContain('Write in Korean');
  });
});

describe('model answer parsing', () => {
  const good = { questions: ['Q1?', 'Q2?', 'Q3?'], assignment: { title: 'T', prompt: 'P', steps: ['a', 'b', 'c'] } };

  it('accepts a valid answer, even with text around the JSON', () => {
    expect(parseModelAnswer(`Sure! ${JSON.stringify(good)}`)?.questions).toHaveLength(3);
  });

  it('cuts extra questions so the count is always the same', () => {
    const many = { questions: ['1?', '2?', '3?', '4?', '5?'], assignment: { title: 'T', prompt: 'P', steps: ['a', 'b', 'c', 'd'] } };
    const parsed = parseModelAnswer(JSON.stringify(many));
    expect(parsed?.questions).toHaveLength(3);
    expect(parsed?.assignment.steps).toHaveLength(3);
  });

  it('rejects answers that are missing pieces', () => {
    expect(parseModelAnswer('not json')).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ questions: ['only one'] }))).toBeNull();
    // too few questions or steps: the answer is rejected so everyone gets the same number
    expect(parseModelAnswer(JSON.stringify({ questions: ['a', 'b'], assignment: { title: 'T', prompt: 'P', steps: ['a', 'b', 'c'] } }))).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ questions: ['a', 'b', 'c'], assignment: { title: 'T', prompt: 'P', steps: ['a'] } }))).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ questions: ['a', 'b'], assignment: { title: '' } }))).toBeNull();
  });
});

describe('generateReflection', () => {
  it('uses the model answer when it is valid and every question is about the student’s own cards', async () => {
    const result = await generateReflection(facts, options(reply({ response: JSON.stringify(goodAnswer) })));
    expect(result).toMatchObject({ source: 'ai', model: 'qwen2.5:1.5b', questions: aboutMyCards });
  });

  it('replaces only the questions that ignore the student’s cards, and says so', async () => {
    const vague = { ...goodAnswer, questions: [aboutMyCards[0], 'What does luck mean to you?', 'Is life fair?'] };
    const result = await generateReflection(facts, options(reply({ response: JSON.stringify(vague) })));
    expect(result.source).toBe('mixed');
    expect(result.templateSlots).toEqual([1, 2]);
    expect(result.questions[0]).toBe(aboutMyCards[0]);
    expect(result.questions[1]).toContain('$32,000');
    expect(result.questions).toHaveLength(3);
  });

  it('uses the whole template when no question is about the student’s cards', async () => {
    const vague = { ...goodAnswer, questions: ['Is life fair?', 'What is luck?', 'Who decides?'] };
    const result = await generateReflection(facts, options(reply({ response: JSON.stringify(vague) })));
    expect(result.source).toBe('template');
    expect(result.questions[0]).toContain('stable job');
  });

  it('falls back to the template when the model is down, slow, or talks nonsense', async () => {
    const down = (async () => {
      throw new Error('connection refused');
    }) as unknown as typeof fetch;
    for (const fetchImpl of [down, reply({}, false), reply({ response: 'blah' })]) {
      const result = await generateReflection(facts, options(fetchImpl));
      expect(result.source).toBe('template');
      expect(result.questions.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('reports whether the model is installed', async () => {
    expect((await checkAiStatus(options(reply({ models: [{ name: 'qwen2.5:1.5b' }] })))).available).toBe(true);
    expect((await checkAiStatus(options(reply({ models: [] })))).available).toBe(false);
  });
});

describe('template fallback', () => {
  it('always gives a student exactly 3 questions, with or without Round 2', () => {
    const roundTwo = { ...facts.rounds[0], round: 2 as const, startingWealth: 5000, finalWealth: 9000 };
    expect(templateReflection(facts).questions).toHaveLength(3);
    expect(templateReflection({ ...facts, rounds: [facts.rounds[0], roundTwo] }).questions).toHaveLength(3);
    expect(templateReflection({ ...facts, language: 'ko', rounds: [facts.rounds[0], roundTwo] }).questions).toHaveLength(3);
    expect(templateReflection(facts).assignment.steps).toHaveLength(3);
  });

  it('mentions the real best and worst cards', () => {
    const { questions } = templateReflection(facts);
    expect(questions[0]).toContain('stable job');
    expect(questions[0]).toContain('medical emergency');
  });

  it('has a Korean version and a class version', () => {
    expect(templateReflection({ ...facts, language: 'ko' }).questions[0]).toContain('Round 1');
    const classFacts = {
      ...facts,
      kind: 'class' as const,
      rounds: [{ ...facts.rounds[0], lensTotals: { opportunity: 3, disruption: 4, support: 1 } }],
    };
    expect(templateReflection(classFacts).questions[0]).toContain('$60,000');
  });
});

describe('size limits', () => {
  const long = Array.from({ length: 60 }, () => 'word').join(' ');
  it('rejects an answer whose questions, title, prompt or steps are too long', () => {
    const ok = { questions: ['Q1?', 'Q2?', 'Q3?'], assignment: { title: 'T', prompt: 'P', steps: ['a', 'b', 'c'] } };
    expect(parseModelAnswer(JSON.stringify(ok))).not.toBeNull();
    expect(parseModelAnswer(JSON.stringify({ ...ok, questions: [long, 'Q2?', 'Q3?'] }))).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ ...ok, assignment: { ...ok.assignment, prompt: `${long} ${long}` } }))).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ ...ok, assignment: { ...ok.assignment, steps: [long, 'b', 'c'] } }))).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ ...ok, assignment: { ...ok.assignment, title: long } }))).toBeNull();
  });

  it('keeps every template question a similar, readable size', () => {
    const roundTwo = { ...facts.rounds[0], round: 2 as const };
    const roundThree = { ...facts.rounds[0], round: 3 as const, persona: 'Josh', gaveUp: ['Skip college', 'Do not marry'] };
    for (const set of [templateReflection(facts), templateReflection({ ...facts, rounds: [facts.rounds[0], roundTwo, roundThree] })]) {
      set.questions.forEach((question) => expect(question.split(/\s+/).length).toBeLessThanOrEqual(45));
      expect(set.questions).toHaveLength(3);
    }
  });
});

describe('hosted model (OpenAI-compatible API)', () => {
  const hosted = (fetchImpl: typeof fetch): ReflectionOptions => ({ host: 'http://unused', model: 'qwen2.5-7b-instruct', timeoutMs: 1000, fetchImpl, apiUrl: 'https://api.example/v1', apiKey: 'secret' });

  it('sends the key as a bearer token and reads the chat answer', async () => {
    const good = goodAnswer;
    let seen: { url: string; auth: string } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, auth: String((init.headers as Record<string, string>).Authorization) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(good) } }] }) };
    }) as unknown as typeof fetch;
    const result = await generateReflection(facts, hosted(fetchImpl));
    expect(result).toMatchObject({ source: 'ai', model: 'qwen2.5-7b-instruct' });
    expect(seen).toEqual({ url: 'https://api.example/v1/chat/completions', auth: 'Bearer secret' });
  });

  it('falls back to the template when the API fails, and reports its status', async () => {
    expect((await generateReflection(facts, hosted(reply({}, false)))).source).toBe('template');
    expect((await checkAiStatus(hosted(reply({ data: [] })))).available).toBe(true);
    expect((await checkAiStatus(hosted(reply({}, false)))).available).toBe(false);
  });
});
