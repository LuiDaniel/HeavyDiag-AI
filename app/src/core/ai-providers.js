'use strict';
/* Proveedores del asistente (fase 05). Reemplazables: cada uno recibe instrucciones + consulta y devuelve texto.
   - anthropic: API oficial de Anthropic (Claude) con su SDK.
   - openai: API oficial de OpenAI (ChatGPT) con su SDK (Responses API).
   - compatible: cualquier servidor con la API de OpenAI (/v1/chat/completions): IA local sin internet (Ollama,
     LM Studio, llama.cpp, Jan…) o servicios en línea (OpenRouter, Mistral, DeepSeek, Groq, Gemini…).
   La red solo se usa aquí y solo cuando el técnico confirma el envío. `fetch` se puede inyectar (pruebas). */

const PROVIDERS = {
  anthropic: { label: 'Anthropic (Claude)', defaultModel: 'claude-opus-5-5', needsKey: true, endpoint: 'https://api.anthropic.com', keyUrl: 'https://platform.claude.com/settings/keys' },
  openai: { label: 'OpenAI (ChatGPT)', defaultModel: 'gpt-6.3-astra', needsKey: true, endpoint: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys' },
  compatible: { label: 'Compatible con OpenAI (local u otra IA)', defaultModel: '', needsKey: false, endpoint: 'http://127.0.0.1:11434/v1' }
};

// Modelos de Anthropic que aceptan el respaldo automático del servidor si el modelo principal rechaza la consulta.
const ANTHROPIC_FALLBACK = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
const MAX_TOKENS = 16000;
const TIMEOUT_MS = 180000;

const isPrivateHost = h => /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)$/i.test(h);

/** Valida la dirección de un servidor compatible. http solo se permite en la propia computadora o la red local. */
function normalizeBaseUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('Escribe la dirección del servidor, por ejemplo http://127.0.0.1:11434/v1'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('La dirección debe empezar con http:// o https://');
  if (u.username || u.password) throw new Error('No escribas usuario ni clave dentro de la dirección: usa el campo Clave.');
  if (u.protocol === 'http:' && !isPrivateHost(u.hostname)) throw new Error('Para un servidor en internet usa https:// (http solo en esta computadora o tu red local).');
  u.hash = ''; u.search = '';
  return u.toString().replace(/\/+$/, '');
}

/** ¿El envío sale a internet? (false = esta computadora o la red local: funciona sin conexión a internet). */
function endpointInfo(provider, baseUrl) {
  const url = provider === 'compatible' ? normalizeBaseUrl(baseUrl || PROVIDERS.compatible.endpoint) : PROVIDERS[provider].endpoint;
  const host = new URL(url).hostname;
  return { url, host, local: isPrivateHost(host) };
}

class ProviderError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

/** Traduce los errores de los SDK a mensajes para el técnico. Nunca incluye la clave. */
function friendly(e, SDK, label) {
  const status = e && e.status;
  if (SDK && e instanceof SDK.APIConnectionTimeoutError) return new ProviderError(`${label} no respondió a tiempo. Inténtalo de nuevo.`, 'timeout');
  if (SDK && e instanceof SDK.APIConnectionError) return new ProviderError(`No hay conexión con ${label}. Revisa la red o que el servidor esté encendido.`, 'red');
  if (SDK && e instanceof SDK.AuthenticationError) return new ProviderError(`${label} rechazó la clave. Revísala en Configuración.`, 'clave');
  if (SDK && e instanceof SDK.PermissionDeniedError) return new ProviderError(`La clave no tiene permiso para usar ese modelo en ${label}.`, 'permiso');
  if (SDK && e instanceof SDK.NotFoundError) return new ProviderError(`${label} no encontró el modelo o la dirección. Revisa el nombre del modelo en Configuración.`, 'modelo');
  if (SDK && e instanceof SDK.RateLimitError) return new ProviderError(`${label} indicó límite de uso o saldo agotado. Espera un momento o revisa tu cuenta.`, 'limite');
  if (SDK && e instanceof SDK.BadRequestError) return new ProviderError(`${label} no aceptó la consulta (${String(e.message || '').slice(0, 200)}).`, 'solicitud');
  if (SDK && e instanceof SDK.APIError) return new ProviderError(`${label} devolvió un error${status ? ' ' + status : ''}. Inténtalo más tarde.`, 'servidor');
  if (e instanceof ProviderError) return e;
  return new ProviderError(`No se pudo completar la consulta con ${label}: ${String((e && e.message) || e).slice(0, 200)}`, 'otro');
}

async function callAnthropic({ apiKey, model, system, user, fetch }) {
  const Anthropic = require('@anthropic-ai/sdk').default;
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS, ...(fetch ? { fetch } : {}) });
  const label = PROVIDERS.anthropic.label;
  let r;
  try {
    const params = { model, max_tokens: MAX_TOKENS, system, messages: [{ role: 'user', content: user }] };
    r = ANTHROPIC_FALLBACK.has(model)
      ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await client.messages.create(params);
  } catch (e) { throw friendly(e, Anthropic, label); }
  if (r.stop_reason === 'refusal') throw new ProviderError(`${label} no quiso responder esta consulta${r.stop_details && r.stop_details.category ? ` (${r.stop_details.category})` : ''}. Reformúlala.`, 'rechazo');
  const text = (r.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  if (!text) throw new ProviderError(`${label} devolvió una respuesta vacía.`, 'vacia');
  return { text, model: r.model || model, truncated: r.stop_reason === 'max_tokens', usage: r.usage ? { input: r.usage.input_tokens, output: r.usage.output_tokens } : null };
}

async function callOpenAI({ apiKey, model, system, user, fetch }) {
  const OpenAI = require('openai').default;
  const client = new OpenAI({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS, ...(fetch ? { fetch } : {}) });
  const label = PROVIDERS.openai.label;
  let r;
  try { r = await client.responses.create({ model, instructions: system, input: user, max_output_tokens: MAX_TOKENS }); }
  catch (e) { throw friendly(e, OpenAI, label); }
  const text = String(r.output_text || '').trim();
  if (!text) throw new ProviderError(`${label} devolvió una respuesta vacía.`, 'vacia');
  return { text, model: r.model || model, truncated: r.status === 'incomplete', usage: r.usage ? { input: r.usage.input_tokens, output: r.usage.output_tokens } : null };
}

async function callCompatible({ apiKey, model, system, user, fetch, baseUrl }) {
  const OpenAI = require('openai').default;
  const { url, host } = endpointInfo('compatible', baseUrl);
  // Los servidores locales no piden clave; el SDK exige un valor, que el servidor ignora.
  const client = new OpenAI({ apiKey: apiKey || 'sin-clave', baseURL: url, maxRetries: 1, timeout: TIMEOUT_MS, ...(fetch ? { fetch } : {}) });
  const label = `el servidor ${host}`;
  let r;
  try {
    r = await client.chat.completions.create({ model, max_tokens: MAX_TOKENS, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
  } catch (e) { throw friendly(e, OpenAI, label); }
  const choice = (r.choices || [])[0] || {};
  const text = String((choice.message && choice.message.content) || '').trim();
  if (!text) throw new ProviderError(`${label} devolvió una respuesta vacía.`, 'vacia');
  return { text, model: r.model || model, truncated: choice.finish_reason === 'length', usage: r.usage ? { input: r.usage.prompt_tokens, output: r.usage.completion_tokens } : null };
}

const CALLERS = { anthropic: callAnthropic, openai: callOpenAI, compatible: callCompatible };

/** Envía al proveedor. La clave se borra de cualquier mensaje de error antes de devolverlo. */
async function complete(provider, opts) {
  if (!CALLERS[provider]) throw new Error('Proveedor de IA no válido.');
  try { return await CALLERS[provider](opts); }
  catch (e) {
    const err = e instanceof ProviderError ? e : new ProviderError(String((e && e.message) || e), 'otro');
    if (opts.apiKey && opts.apiKey.length >= 8) err.message = err.message.split(opts.apiKey).join('••••');
    throw err;
  }
}

module.exports = { PROVIDERS, complete, endpointInfo, normalizeBaseUrl, isPrivateHost, ProviderError, MAX_TOKENS };
