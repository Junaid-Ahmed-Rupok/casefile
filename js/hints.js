// CASEFILE — adaptive hints. Each case lists ordered investigation steps, each with a completion
// condition and three escalating hint levels. The hint always addresses the first incomplete step.
const COST = [0, 2, 4, 7];

export function cost(level, difficulty) {
  const base = COST[level] || 0;
  return difficulty === 'easy' ? base / 2 : base;
}

export function currentStep(engine) {
  const steps = (engine.data.hints && engine.data.hints.steps) || [];
  return steps.find(s => !engine.check(s.done)) || null;
}

export function state(engine) {
  const run = engine.run;
  const step = currentStep(engine);
  if (!step) {
    return { step: null, level: 0, text: engine.t(engine.data.hints.fallback || 'You have everything you need. Complete the report.'), available: false, remaining: run.hints.remaining, done: true };
  }
  const usedForStep = run.hints.used.filter(u => u.step === step.id).length;
  const level = Math.min(usedForStep + 1, step.levels.length);
  const exhausted = usedForStep >= step.levels.length;
  return {
    step, level,
    text: engine.t(step.levels[level - 1]),
    cost: cost(level, run.difficulty),
    available: run.hints.remaining > 0 && !exhausted,
    exhausted, remaining: run.hints.remaining, done: false,
    usedForStep,
  };
}

export const LEVEL_NAMES = ['', 'Direction', 'Evidence', 'Contradiction'];
