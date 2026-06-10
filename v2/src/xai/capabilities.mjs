/**
 * xAI capability integration for search, image, video, and voice APIs.
 *
 * API keys are read from environment variables only. This module never persists
 * keys and never embeds them in generated config or docs.
 */

import fs from 'fs';
import path from 'path';

const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
const DEFAULT_TEXT_MODEL = 'grok-4.3';
const DEFAULT_IMAGE_MODEL = 'grok-imagine-image-quality';
const DEFAULT_VIDEO_MODEL = 'grok-imagine-video';
const DEFAULT_VOICE_MODEL = 'grok-voice-latest';
const DEFAULT_TTS_VOICE = 'eve';
const DEFAULT_TTS_LANGUAGE = 'en';

export const XAI_ACTIONS = [
    'status',
    'webSearch',
    'xSearch',
    'imageGenerate',
    'imageEdit',
    'videoGenerate',
    'imageToVideo',
    'videoEdit',
    'videoExtend',
    'videoStatus',
    'voiceEphemeralToken',
    'tts',
    'stt',
];

export function getXaiConfig(env = process.env) {
    const apiKey = env.XAI_API_KEY || env.GROK_API_KEY || '';
    const baseUrl = trimTrailingSlash(env.XAI_BASE_URL || env.GROK_BASE_URL || DEFAULT_XAI_BASE_URL);
    return {
        apiKey,
        configured: !!apiKey,
        baseUrl,
        textModel: env.XAI_MODEL || env.GROK_MODEL || DEFAULT_TEXT_MODEL,
        imageModel: env.XAI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
        videoModel: env.XAI_VIDEO_MODEL || DEFAULT_VIDEO_MODEL,
        voiceModel: env.XAI_VOICE_MODEL || DEFAULT_VOICE_MODEL,
        ttsVoice: env.XAI_TTS_VOICE || DEFAULT_TTS_VOICE,
        ttsLanguage: env.XAI_TTS_LANGUAGE || DEFAULT_TTS_LANGUAGE,
    };
}

export function getXaiStatus(env = process.env) {
    const config = getXaiConfig(env);
    return {
        configured: config.configured,
        baseUrl: config.baseUrl,
        models: {
            text: config.textModel,
            image: config.imageModel,
            video: config.videoModel,
            voice: config.voiceModel,
            ttsVoice: config.ttsVoice,
            ttsLanguage: config.ttsLanguage,
        },
        tools: {
            webSearch: '/responses + web_search',
            xSearch: '/responses + x_search',
            imageGeneration: '/images/generations',
            imageEditing: '/images/edits',
            videoGeneration: '/videos/generations',
            imageToVideo: '/videos/generations with image',
            videoEditing: '/videos/edits',
            videoExtension: '/videos/extensions',
            voiceEphemeralTokens: '/realtime/client_secrets',
            textToSpeech: '/tts',
            speechToText: '/stt',
        },
        safety: {
            apiKeyStored: false,
            browserVoiceRequiresEphemeralToken: true,
        },
    };
}

export async function executeXaiAction(input = {}, env = process.env) {
    const action = input.action || 'status';
    const config = getXaiConfig(env);

    switch (action) {
        case 'status':
            return ok(getXaiStatus(env));
        case 'webSearch':
            return ok(await searchWithTool(config, input, 'web_search'));
        case 'xSearch':
            return ok(await searchWithTool(config, input, 'x_search'));
        case 'imageGenerate':
            return ok(await imageGenerate(config, input));
        case 'imageEdit':
            return ok(await imageEdit(config, input));
        case 'videoGenerate':
            return ok(await startVideoRequest(config, '/videos/generations', buildVideoPayload(config, input)));
        case 'imageToVideo':
            return ok(await startVideoRequest(config, '/videos/generations', buildImageToVideoPayload(config, input)));
        case 'videoEdit':
            return ok(await startVideoRequest(config, '/videos/edits', buildVideoEditPayload(config, input)));
        case 'videoExtend':
            return ok(await startVideoRequest(config, '/videos/extensions', buildVideoExtendPayload(config, input)));
        case 'videoStatus':
            return ok(await videoStatus(config, input));
        case 'voiceEphemeralToken':
            return ok(await voiceEphemeralToken(config, input));
        case 'tts':
            return ok(await textToSpeech(config, input));
        case 'stt':
            return ok(await speechToText(config, input));
        default:
            throw new Error(`Unknown xAI action: ${action}`);
    }
}

async function searchWithTool(config, input, type) {
    requireXai(config);
    requireField(input, 'prompt');
    const tool = { type };

    if (type === 'web_search') {
        if (input.allowedDomains) tool.filters = { allowed_domains: arrayOf(input.allowedDomains).slice(0, 5) };
        if (input.excludedDomains) tool.filters = { excluded_domains: arrayOf(input.excludedDomains).slice(0, 5) };
        if (input.enableImageUnderstanding !== undefined) tool.enable_image_understanding = !!input.enableImageUnderstanding;
        if (input.enableImageSearch !== undefined) tool.enable_image_search = !!input.enableImageSearch;
    }

    if (type === 'x_search') {
        if (input.allowedXHandles) tool.allowed_x_handles = arrayOf(input.allowedXHandles).slice(0, 20);
        if (input.excludedXHandles) tool.excluded_x_handles = arrayOf(input.excludedXHandles).slice(0, 20);
        if (input.fromDate) tool.from_date = input.fromDate;
        if (input.toDate) tool.to_date = input.toDate;
        if (input.enableImageUnderstanding !== undefined) tool.enable_image_understanding = !!input.enableImageUnderstanding;
        if (input.enableVideoUnderstanding !== undefined) tool.enable_video_understanding = !!input.enableVideoUnderstanding;
    }

    return postJson(config, '/responses', {
        model: input.model || config.textModel,
        input: [{ role: 'user', content: input.prompt }],
        tools: [tool],
    });
}

async function imageGenerate(config, input) {
    requireXai(config);
    requireField(input, 'prompt');
    const body = compactObject({
        model: input.model || config.imageModel,
        prompt: input.prompt,
        n: input.n,
        aspect_ratio: input.aspectRatio || input.aspect_ratio,
        resolution: input.resolution,
        response_format: input.responseFormat || input.response_format,
    });
    return postJson(config, '/images/generations', body);
}

async function imageEdit(config, input) {
    requireXai(config);
    requireField(input, 'prompt');
    const sourceImages = normalizeImages(input.images || input.image || input.imageUrl || input.image_url);
    if (!sourceImages.length) throw new Error('imageUrl, image, or images is required for imageEdit.');
    const body = compactObject({
        model: input.model || config.imageModel,
        prompt: input.prompt,
        image: sourceImages.length === 1 ? sourceImages[0] : undefined,
        images: sourceImages.length > 1 ? sourceImages.slice(0, 3) : undefined,
        aspect_ratio: input.aspectRatio || input.aspect_ratio,
        response_format: input.responseFormat || input.response_format,
    });
    return postJson(config, '/images/edits', body);
}

function buildVideoPayload(config, input) {
    requireField(input, 'prompt');
    return compactObject({
        model: input.model || config.videoModel,
        prompt: input.prompt,
        duration: input.duration,
        aspect_ratio: input.aspectRatio || input.aspect_ratio,
        resolution: input.resolution,
    });
}

function buildImageToVideoPayload(config, input) {
    requireField(input, 'prompt');
    const sourceImages = normalizeImages(input.image || input.imageUrl || input.image_url);
    if (!sourceImages.length) throw new Error('imageUrl or image is required for imageToVideo.');
    return compactObject({
        model: input.model || config.videoModel,
        prompt: input.prompt,
        image: sourceImages[0],
        duration: input.duration,
    });
}

function buildVideoEditPayload(config, input) {
    requireField(input, 'prompt');
    const videoUrl = input.videoUrl || input.video_url;
    if (!videoUrl) throw new Error('videoUrl is required for videoEdit.');
    return compactObject({
        model: input.model || config.videoModel,
        prompt: input.prompt,
        video: { url: videoUrl },
    });
}

function buildVideoExtendPayload(config, input) {
    requireField(input, 'prompt');
    const videoUrl = input.videoUrl || input.video_url;
    if (!videoUrl) throw new Error('videoUrl is required for videoExtend.');
    return compactObject({
        model: input.model || config.videoModel,
        prompt: input.prompt,
        duration: input.duration,
        video: { url: videoUrl },
    });
}

async function startVideoRequest(config, path, body) {
    requireXai(config);
    const started = await postJson(config, path, body);
    if (!started.request_id) return started;
    return {
        ...started,
        poll: `${config.baseUrl}/videos/${started.request_id}`,
        note: 'Poll with XaiCapabilities action=videoStatus requestId=<request_id>.',
    };
}

async function videoStatus(config, input) {
    requireXai(config);
    const requestId = input.requestId || input.request_id;
    if (!requestId) throw new Error('requestId is required for videoStatus.');
    return getJson(config, `/videos/${encodeURIComponent(requestId)}`);
}

async function voiceEphemeralToken(config, input) {
    requireXai(config);
    const seconds = clampInt(input.seconds, 60, 3600, 300);
    return postJson(config, '/realtime/client_secrets', {
        expires_after: { seconds },
    });
}

async function textToSpeech(config, input) {
    requireXai(config);
    requireField(input, 'text');
    const response = await rawFetch(config, '/tts', {
        method: 'POST',
        headers: jsonHeaders(config),
        body: JSON.stringify(compactObject({
            text: input.text,
            voice_id: input.voiceId || input.voice_id || config.ttsVoice,
            language: input.language || config.ttsLanguage,
            with_timestamps: input.withTimestamps || input.with_timestamps,
        })),
    });

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        return response.json();
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const result = {
        contentType,
        byteLength: bytes.length,
        base64: input.returnBase64 === false ? undefined : bytes.toString('base64'),
    };
    if (input.outputPath) {
        const outputPath = resolveWorkspacePath(input.outputPath);
        fs.writeFileSync(outputPath, bytes);
        result.outputPath = outputPath;
        result.base64 = undefined;
    }
    return result;
}

async function speechToText(config, input) {
    requireXai(config);
    if (!input.url && !input.filePath) throw new Error('url or filePath is required for stt.');
    const form = new FormData();
    if (input.url) form.append('url', input.url);
    if (input.audioFormat || input.audio_format) form.append('audio_format', input.audioFormat || input.audio_format);
    if (input.filePath) {
        const filePath = resolveWorkspacePath(input.filePath);
        const bytes = fs.readFileSync(filePath);
        const blob = new Blob([bytes], { type: input.mimeType || 'application/octet-stream' });
        form.append('file', blob, path.basename(filePath));
    }

    const response = await rawFetch(config, '/stt', {
        method: 'POST',
        headers: authHeaders(config),
        body: form,
    });
    return response.json();
}

function normalizeImages(value) {
    if (!value) return [];
    const values = Array.isArray(value) ? value : [value];
    return values.map((item) => {
        if (typeof item === 'string') return { url: item, type: item.startsWith('data:') ? 'image_url' : 'image_url' };
        if (item?.url) return item;
        return null;
    }).filter(Boolean);
}

async function getJson(config, path) {
    const response = await rawFetch(config, path, { headers: authHeaders(config) });
    return response.json();
}

async function postJson(config, path, body) {
    const response = await rawFetch(config, path, {
        method: 'POST',
        headers: jsonHeaders(config),
        body: JSON.stringify(body),
    });
    return response.json();
}

async function rawFetch(config, path, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
        const response = await fetch(`${config.baseUrl}${path}`, { ...options, signal: controller.signal });
        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`HTTP ${response.status} from ${path}: ${text.slice(0, 500)}`);
        }
        return response;
    } finally {
        clearTimeout(timeout);
    }
}

function requireXai(config) {
    if (!config.configured) throw new Error('XAI_API_KEY or GROK_API_KEY is required.');
}

function requireField(input, field) {
    if (!input?.[field]) throw new Error(`${field} is required`);
}

function jsonHeaders(config) {
    return { ...authHeaders(config), 'Content-Type': 'application/json' };
}

function authHeaders(config) {
    return { Authorization: `Bearer ${config.apiKey}` };
}

function trimTrailingSlash(value) {
    return String(value).replace(/\/+$/, '');
}

function arrayOf(value) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
    return [];
}

function compactObject(obj) {
    return Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined && value !== null));
}

function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function resolveWorkspacePath(filePath) {
    const resolved = path.resolve(process.cwd(), filePath);
    const cwd = path.resolve(process.cwd());
    if (!resolved.startsWith(cwd + path.sep) && resolved !== cwd) {
        throw new Error('outputPath/filePath must stay inside the current workspace.');
    }
    return resolved;
}

function ok(data) {
    return { ok: true, data, meta: { source: 'XaiCapabilities' } };
}
