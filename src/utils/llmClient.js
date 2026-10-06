/**
 * Shared LLM client — OpenAI only (budget default: gpt-4o-mini).
 * Enforces a soft daily call budget so intermittent traffic cannot
 * spike OpenAI spend past the allotted monthly envelope.
 */
const OpenAI = require('openai');

let client = null;

/** UTC day key → counters */
let budgetDayKey = '';
let callsToday = 0;
let skippedToday = 0;
let promptTokensToday = 0;
let completionTokensToday = 0;

function getClient() {
  const key = String(process.env.OPENAI_API_KEY || '').trim();
  if (!key) {
    throw new Error(
      'OPENAI_API_KEY is not set. Add it to SmartJob .env and restart the API.'
    );
  }
  if (!client) {
    client = new OpenAI({ apiKey: key });
  }
  return client;
}

function getModel() {
  return process.env.OPENAI_MODEL || 'gpt-4o-mini';
}

function readInt(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Soft daily cap on OpenAI chat completions.
 * Default 0 = disabled (unlimited) so interactive ranking / recommendations
 * keep full accuracy. Set e.g. OPENAI_DAILY_CALL_LIMIT=2000 as an optional
 * runaway guard in production — only when you accept heuristic fallback.
 */
function getDailyCallLimit() {
  return readInt(process.env.OPENAI_DAILY_CALL_LIMIT, 0);
}

function rollBudgetDay() {
  const key = new Date().toISOString().slice(0, 10);
  if (key === budgetDayKey) return;
  if (budgetDayKey) {
    console.log(
      `[llm-budget] ${budgetDayKey} calls=${callsToday} skipped=${skippedToday} ` +
        `promptTokens≈${promptTokensToday} completionTokens≈${completionTokensToday}`
    );
  }
  budgetDayKey = key;
  callsToday = 0;
  skippedToday = 0;
  promptTokensToday = 0;
  completionTokensToday = 0;
}

function canCallAI() {
  rollBudgetDay();
  const limit = getDailyCallLimit();
  if (limit <= 0) return true;
  return callsToday < limit;
}

function getBudgetStatus() {
  rollBudgetDay();
  const limit = getDailyCallLimit();
  return {
    day: budgetDayKey,
    callsToday,
    skippedToday,
    limit,
    remaining: limit <= 0 ? null : Math.max(0, limit - callsToday),
    promptTokensToday,
    completionTokensToday
  };
}

/**
 * @param {string} prompt
 * @param {{ json?: boolean, model?: string, temperature?: number, bypassBudget?: boolean }} [options]
 * @returns {Promise<{ text: string, model: string }>}
 */
async function generateText(prompt, options = {}) {
  rollBudgetDay();

  if (!options.bypassBudget && !canCallAI()) {
    skippedToday += 1;
    const err = new Error(
      `OpenAI daily call budget exceeded (${callsToday}/${getDailyCallLimit()}). ` +
        'Heuristic / cached paths will be used where available.'
    );
    err.code = 'AI_BUDGET_EXCEEDED';
    throw err;
  }

  const openai = getClient();
  const model = options.model || getModel();
  const temperature =
    typeof options.temperature === 'number' ? options.temperature : 0.2;

  const messages = [{ role: 'user', content: prompt }];

  const request = {
    model,
    messages,
    temperature
  };

  if (options.json) {
    request.response_format = { type: 'json_object' };
  }

  const completion = await openai.chat.completions.create(request);
  callsToday += 1;

  const usage = completion.usage || {};
  promptTokensToday += usage.prompt_tokens || 0;
  completionTokensToday += usage.completion_tokens || 0;

  const text = completion.choices?.[0]?.message?.content || '';
  if (!text) {
    throw new Error('OpenAI returned an empty response');
  }
  return { text, model, usage };
}

function parseJsonFromModelText(text) {
  const s = String(text).trim();
  const obj = s.match(/\{[\s\S]*\}/);
  const arr = s.match(/\[[\s\S]*\]/);
  if (obj && (!arr || obj.index <= arr.index)) {
    return JSON.parse(obj[0]);
  }
  if (arr) {
    return JSON.parse(arr[0]);
  }
  return JSON.parse(s);
}

module.exports = {
  generateText,
  parseJsonFromModelText,
  getModel,
  canCallAI,
  getBudgetStatus
};
