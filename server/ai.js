'use strict';
// Ligação a modelos de IA, locais ou na nuvem, sem dependências externas.
// Dois tipos de API cobrem quase tudo:
//  - "openai": qualquer serviço compatível com /chat/completions (Ollama, LM Studio, llama.cpp, vLLM,
//    OpenAI, OpenRouter, Groq, Mistral, Gemini pelo endpoint compatível…)
//  - "anthropic": API Messages da Anthropic (Claude)
// Usado para criar e corrigir formatos de importação a partir de um extrato de exemplo.

const PROVIDERS = ['openai', 'anthropic'];
const DEFAULTS = {
  openai: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.1' },
  anthropic: { baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-5' },
};
const TIMEOUT = +(process.env.AI_TIMEOUT_S || 180) * 1000; // modelos locais podem ser lentos

function envConfig() {
  const provider = (process.env.AI_PROVIDER || '').toLowerCase();
  if (!PROVIDERS.includes(provider)) return null;
  return {
    provider,
    baseUrl: process.env.AI_BASE_URL || DEFAULTS[provider].baseUrl,
    model: process.env.AI_MODEL || DEFAULTS[provider].model,
    apiKey: process.env.AI_API_KEY || '',
  };
}

// configuração efetiva: a do utilizador; se não tiver fornecedor escolhido, a do administrador (variáveis de ambiente)
function effective(user) {
  const u = user || {};
  if (u.provider === 'off') return null;
  if (PROVIDERS.includes(u.provider)) {
    return { provider: u.provider, baseUrl: u.baseUrl || DEFAULTS[u.provider].baseUrl, model: u.model || DEFAULTS[u.provider].model, apiKey: u.apiKey || '' };
  }
  return envConfig();
}

function cleanUrl(u) {
  let url;
  try { url = new URL(String(u || '').trim()); } catch (e) { throw Object.assign(new Error('Endereço da API inválido'), { status: 400 }); }
  if (!/^https?:$/.test(url.protocol)) throw Object.assign(new Error('O endereço da API tem de começar por http:// ou https://'), { status: 400 });
  return url.href.replace(/\/+$/, '');
}

async function readError(r) {
  let t = ''; try { t = await r.text(); } catch (_) {}
  try { const j = JSON.parse(t); t = (j.error && (j.error.message || j.error)) || j.message || t; } catch (_) {}
  return `HTTP ${r.status}${t ? ': ' + String(typeof t === 'string' ? t : JSON.stringify(t)).slice(0, 300) : ''}`;
}

// envia uma conversa simples (instruções + pedido) e devolve o texto da resposta
async function chat(cfg, system, prompt, maxTokens = 4000) {
  if (!cfg) throw Object.assign(new Error('A IA não está configurada (Definições › Inteligência artificial)'), { status: 400 });
  const base = cleanUrl(cfg.baseUrl);
  const signal = AbortSignal.timeout(TIMEOUT);
  let r;
  try {
    if (cfg.provider === 'anthropic') {
      if (!cfg.apiKey) throw Object.assign(new Error('Falta a chave da API da Anthropic'), { status: 400 });
      r = await fetch(base + '/v1/messages', {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: cfg.model, max_tokens: Math.max(maxTokens, 16000), system, messages: [{ role: 'user', content: prompt }] }),
      });
      if (!r.ok) throw new Error(await readError(r));
      const j = await r.json();
      if (j.stop_reason === 'refusal') throw new Error('O modelo recusou o pedido');
      return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
    }
    const headers = { 'content-type': 'application/json' };
    if (cfg.apiKey) headers.authorization = 'Bearer ' + cfg.apiKey;
    r = await fetch(base + '/chat/completions', {
      method: 'POST', signal, headers,
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, temperature: 0, stream: false,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }),
    });
    if (!r.ok) throw new Error(await readError(r));
    const j = await r.json();
    const m = j.choices && j.choices[0] && j.choices[0].message;
    return (m && (typeof m.content === 'string' ? m.content : (m.content || []).map(x => x.text || '').join(''))) || '';
  } catch (e) {
    if (e.status) throw e;
    const msg = e.name === 'TimeoutError' ? `o modelo não respondeu em ${TIMEOUT / 1000} s` : (e.cause && e.cause.code) ? `não consegui ligar a ${base} (${e.cause.code})` : e.message;
    throw Object.assign(new Error('IA: ' + msg), { status: 502 });
  }
}

// tira o primeiro objeto JSON de uma resposta (os modelos às vezes juntam texto ou blocos ```json)
function extractJson(text) {
  const s = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : s;
  const a = body.indexOf('{'), b = body.lastIndexOf('}');
  if (a < 0 || b < a) throw Object.assign(new Error('IA: a resposta não trazia JSON'), { status: 502 });
  try { return JSON.parse(body.slice(a, b + 1)); } catch (e) { throw Object.assign(new Error('IA: JSON inválido na resposta'), { status: 502 }); }
}

const FORMAT_SYSTEM = `És um assistente que analisa extratos bancários exportados em CSV ou Excel e descreve o seu formato para um programa de importação.
Respondes APENAS com um objeto JSON, sem texto antes nem depois.`;

const str = (v, n = 120) => (v == null ? '' : String(v)).slice(0, n);
function formatPrompt({ filename, ext, rows, total, previous, error }) {
  const lines = rows.map((r, i) => `${i}: ${JSON.stringify((r || []).map(c => str(c, 60)))}`).join('\n');
  let p = `Ficheiro: ${str(filename, 100)} (${ext === 'xlsx' ? 'Excel' : 'CSV'}, ${total} linhas no total).
Primeiras linhas já separadas em colunas (n.º da linha: [células]). Alguns textos podem estar mascarados com "x" ou "#" por privacidade.
${lines}

Devolve um JSON com estes campos:
{
 "name": nome curto do banco ou do formato (deduz do conteúdo ou do nome do ficheiro),
 "account": nome da conta para mostrar, ex. "Banco X · à ordem" ou "Banco X · cartão",
 "match": texto curto que aparece LITERALMENTE nas primeiras linhas e identifica este formato (nome do banco ou títulos de colunas característicos, ex. "Data Lançamento"); "" se não houver nada distintivo,
 "hasHeader": true se existe uma linha com os títulos das colunas,
 "skip": número da linha (0 = primeira) onde está o cabeçalho; se não há cabeçalho, número de linhas a saltar antes dos movimentos,
 "date": título EXATO da coluna da data do movimento (ou número da coluna, 1 = primeira, se não houver cabeçalho),
 "dateFmt": "DMY" (dia/mês/ano), "YMD" (ano-mês-dia) ou "MDY" (mês/dia/ano),
 "desc": título da coluna da descrição; para juntar várias usa " + ", ex. "Descrição + Referência",
 "amount": título da coluna do valor COM SINAL (negativo = saída); "" se o extrato usa colunas separadas de débito e crédito,
 "debit": título da coluna de débitos/saídas ("" se não existir),
 "credit": título da coluna de créditos/entradas ("" se não existir),
 "decimal": "," se os valores são como 1.234,56; "." se são como 1,234.56,
 "invert": true só se as despesas aparecem com valor positivo numa única coluna de valor (ex. cartões de crédito),
 "balance": título da coluna do saldo ("" se não existir),
 "valueDate": título da coluna da data-valor ("" se não existir),
 "counterparty": título da coluna da contraparte/beneficiário ("" se não existir),
 "memo": título de uma coluna de notas/observações útil ("" se não existir)
}
Usa os títulos das colunas exatamente como aparecem na linha de cabeçalho.`;
  if (previous) p += `\n\nO formato anterior para este banco era:\n${JSON.stringify(previous)}\nO banco pode ter mudado o ficheiro: corrige o que for preciso e mantém o resto.`;
  if (error) p += `\n\nUma tentativa anterior falhou com: ${str(error, 300)}. Corrige.`;
  return p;
}

// só deixa passar os campos que o importador conhece, com valores válidos
function sanitizeFormat(o) {
  o = o && typeof o === 'object' ? o : {};
  const s = (k, n = 80) => str(o[k], n).trim();
  const f = {
    name: s('name', 60), account: s('account', 80), match: s('match', 80),
    hasHeader: o.hasHeader !== false, skip: Number.isInteger(+o.skip) ? Math.max(0, Math.min(500, +o.skip)) : 0,
    date: s('date'), dateFmt: ['DMY', 'YMD', 'MDY'].includes(o.dateFmt) ? o.dateFmt : 'DMY', desc: s('desc', 200),
    amount: s('amount'), debit: s('debit'), credit: s('credit'), decimal: o.decimal === '.' ? '.' : ',', invert: o.invert === true,
    balance: s('balance'), valueDate: s('valueDate'), counterparty: s('counterparty'), memo: s('memo'),
  };
  if (f.amount) { f.debit = ''; f.credit = ''; }
  return f;
}

async function suggestFormat(cfg, body) {
  const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 60).map(r => (Array.isArray(r) ? r : []).slice(0, 30));
  if (!rows.length) throw Object.assign(new Error('Sem linhas para analisar'), { status: 400 });
  const prompt = formatPrompt({ filename: body.filename, ext: body.ext, rows, total: +body.total || rows.length,
    previous: body.previous ? sanitizeFormat(body.previous) : null, error: body.error });
  const text = await chat(cfg, FORMAT_SYSTEM, prompt, 2000);
  return sanitizeFormat(extractJson(text));
}

// ---------- organizar: categorias, subcategorias e regras a partir do pedido do utilizador ----------
// tipos e operadores das condições das regras (iguais aos de public/app.js)
const FIELD_TYPE = { text: 't', desc: 't', cp: 't', account: 'a', amount: 'n', abs: 'n', day: 'n', dir: 'd', date: 'dt' };
const FIELD_OPS = { t: ['contains', 'ncontains', 'is', 'nis', 'starts', 'ends', 'regex'], a: ['is', 'nis'], n: ['gt', 'lt', 'eq', 'between'], d: ['in', 'out'], dt: ['after', 'before', 'between'] };
const RULE_KINDS = ['expense', 'income', 'transfer', 'pass', 'sign'];
const CAT_KINDS = ['expense', 'income', 'other'];

const ORGANIZE_SYSTEM = `És um assistente de finanças pessoais que organiza movimentos bancários (de bancos portugueses) em categorias, subcategorias e regras automáticas para uma app.
Segues o pedido do utilizador, baseias-te nos movimentos reais que ele tem e respondes APENAS com um objeto JSON, sem texto antes nem depois.`;

function organizePrompt(b) {
  const cats = (b.cats || []).slice(0, 80).map(c => `- ${str(c.name, 60)} [${CAT_KINDS.includes(c.kind) ? c.kind : 'expense'}${c.sys ? ', do sistema' : ''}]${(c.subs || []).length ? ': ' + c.subs.slice(0, 40).map(x => str(x, 50)).join(' | ') : ''}`).join('\n');
  const rules = (b.rules || []).slice(0, 120).map(r => '- ' + str(r, 200)).join('\n');
  const groups = (b.groups || []).slice(0, 300).map(g => `${+g.n || 1}× ${g.dir === '+' ? 'entrada' : g.dir === '±' ? 'entrada/saída' : 'saída'}${g.avg != null ? ` ~${Math.round(+g.avg)}€` : ''} «${str(g.t, 90)}» → ${str(g.cat, 70)}`).join('\n');
  return `PEDIDO DO UTILIZADOR (como quer organizar):
${str(b.request, 2000) || '(sem indicações: propõe uma organização clara e útil)'}

CATEGORIAS ATUAIS (nome [tipo]: subcategorias):
${cats || '(nenhuma)'}

REGRAS ATUAIS (a primeira que corresponde vence):
${rules || '(nenhuma)'}

MOVIMENTOS, agrupados por descrição (${+b.totalGroups || 0} grupos, ${+b.totalRows || 0} movimentos${b.onlyUncat ? '; só os que estão sem categoria' : ''}; vês os ${(b.groups || []).length} mais frequentes). Formato: quantidade× sentido ~valor médio «descrição» → categoria atual
${groups || '(nenhum)'}

Devolve um JSON assim:
{
 "notes": "2 a 4 frases a explicar a organização proposta",
 "categories": [ { "name": "Nome", "kind": "expense" | "income" | "other", "subs": ["Sub 1", "Sub 2"] } ],
 "rules": [ { "name": "nome curto", "match": "all" | "any", "conds": [ { "f": "text", "op": "contains", "v": ["PALAVRA1", "PALAVRA2"] } ], "category": "Nome", "sub": "Sub 1" ou "", "kind": "expense" | "income" | "transfer" | "pass" | "sign" } ]
}
Regras para a resposta:
- Em "categories" põe só categorias NOVAS ou categorias existentes às quais acrescentas subcategorias (com o nome exatamente igual ao atual e só as subcategorias novas). Não mudes as categorias do sistema (Transferências, Terceiros, Outros), a não ser para lhes juntar subcategorias se o pedido o justificar.
- Cada regra tem de usar uma categoria e subcategoria que existam (atuais ou em "categories").
- Condições: "f" pode ser text (descrição + contraparte + nota), desc, cp, account, amount (com sinal, negativo = saída), abs (valor absoluto), dir, date, day (dia do mês).
  Operadores: texto → contains, ncontains, is, nis, starts, ends, regex; account → is, nis; amount/abs/day → gt, lt, eq, between (2 valores); dir → in (entrada) ou out (saída), sem valores; date → after, before, between (AAAA-MM-DD).
- Prefere {"f":"text","op":"contains","v":[...]} com várias palavras características TAL COMO APARECEM nas descrições (sem números que mudam de movimento para movimento, como datas, referências ou números de cartão). Um valor basta para corresponder. Usa regex só se for mesmo preciso.
- "kind": expense para despesas, income para rendimentos, transfer só para transferências entre contas do próprio utilizador, pass para dinheiro de terceiros que entra e sai (neutro), sign quando o sentido decide (entrada = rendimento, saída = despesa).
- Junta numa regra os comerciantes da mesma subcategoria. Ordena as regras da mais específica para a mais geral.
- Concentra-te nos movimentos que o pedido pede e nos que estão em «Outros › Sem categoria». Não cries regras que repitam regras atuais, a não ser que o pedido peça para reorganizar.
- Não inventes comerciantes que não aparecem nos movimentos.`;
}

function sanitizeOrganize(o) {
  o = o && typeof o === 'object' ? o : {};
  const cats = [], seen = new Map();
  for (const c of (Array.isArray(o.categories) ? o.categories : []).slice(0, 60)) {
    const name = str(c && c.name, 60).trim(); if (!name) continue;
    const key = name.toLowerCase(), subs = [...new Set((Array.isArray(c.subs) ? c.subs : []).map(x => str(x, 60).trim()).filter(Boolean))].slice(0, 40);
    if (seen.has(key)) { const x = seen.get(key); for (const s2 of subs) if (!x.subs.includes(s2)) x.subs.push(s2); continue; }
    const x = { name, kind: CAT_KINDS.includes(c.kind) ? c.kind : 'expense', subs }; seen.set(key, x); cats.push(x);
  }
  const rules = [];
  for (const r of (Array.isArray(o.rules) ? o.rules : []).slice(0, 150)) {
    if (!r || typeof r !== 'object') continue;
    const conds = [];
    for (const c of (Array.isArray(r.conds) ? r.conds : []).slice(0, 8)) {
      const f = FIELD_TYPE[c && c.f] ? c.f : 'text', ty = FIELD_TYPE[f], op = FIELD_OPS[ty].includes(c.op) ? c.op : FIELD_OPS[ty][0];
      const v = (Array.isArray(c.v) ? c.v : c.v != null ? [c.v] : []).map(x => str(x, 200).trim()).filter(Boolean).slice(0, 40);
      if (ty !== 'd' && !v.length) continue;
      if (op === 'regex') { try { new RegExp(v[0], 'i'); } catch (e) { continue; } }
      conds.push({ f, op, v: ty === 'd' ? [] : v });
    }
    const category = str(r.category, 60).trim();
    if (!conds.length || !category) continue;
    rules.push({ name: str(r.name, 80).trim(), match: r.match === 'any' ? 'any' : 'all', conds, category, sub: str(r.sub, 60).trim(), kind: RULE_KINDS.includes(r.kind) ? r.kind : 'expense' });
  }
  return { notes: str(o.notes, 1500).trim(), categories: cats, rules };
}

async function organize(cfg, body) {
  if (!Array.isArray(body.groups) || !body.groups.length) throw Object.assign(new Error('Não há movimentos para analisar'), { status: 400 });
  const text = await chat(cfg, ORGANIZE_SYSTEM, organizePrompt(body), 8000);
  return sanitizeOrganize(extractJson(text));
}

module.exports = { PROVIDERS, DEFAULTS, effective, envConfig, chat, extractJson, sanitizeFormat, suggestFormat, cleanUrl, sanitizeOrganize, organize, organizePrompt };
