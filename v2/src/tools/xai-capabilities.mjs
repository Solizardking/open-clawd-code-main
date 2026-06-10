/**
 * XaiCapabilities Tool — xAI search, image, video, and voice API surface.
 */

import { executeXaiAction, XAI_ACTIONS } from '../xai/capabilities.mjs';

export const XaiCapabilitiesTool = {
    name: 'XaiCapabilities',
    description: 'Use xAI Web Search, X Search, image generation/editing, video generation/editing/extension, voice ephemeral tokens, TTS, and STT.',
    inputSchema: {
        type: 'object',
        properties: {
            action: { type: 'string', enum: XAI_ACTIONS, description: 'xAI action to run.' },
            prompt: { type: 'string', description: 'Prompt for search/image/video actions.' },
            model: { type: 'string', description: 'Override xAI model.' },
            allowedDomains: { type: ['array', 'string'], description: 'Web Search allowed domains, max 5.' },
            excludedDomains: { type: ['array', 'string'], description: 'Web Search excluded domains, max 5.' },
            allowedXHandles: { type: ['array', 'string'], description: 'X Search allowed handles, max 20.' },
            excludedXHandles: { type: ['array', 'string'], description: 'X Search excluded handles, max 20.' },
            fromDate: { type: 'string', description: 'X Search start date, ISO8601.' },
            toDate: { type: 'string', description: 'X Search end date, ISO8601.' },
            enableImageUnderstanding: { type: 'boolean', description: 'Let search inspect images it finds.' },
            enableImageSearch: { type: 'boolean', description: 'Let Web Search return image results in model output.' },
            enableVideoUnderstanding: { type: 'boolean', description: 'Let X Search inspect videos it finds.' },
            imageUrl: { type: 'string', description: 'Source image URL or data URI.' },
            image: { type: ['string', 'object'], description: 'Source image URL/data URI/object.' },
            images: { type: 'array', description: 'Up to three source images for image editing.' },
            aspectRatio: { type: 'string', description: 'Image/video aspect ratio.' },
            resolution: { type: 'string', description: 'Image/video resolution.' },
            n: { type: 'number', description: 'Number of images to generate.' },
            responseFormat: { type: 'string', description: 'Image response format, e.g. b64_json.' },
            duration: { type: 'number', description: 'Video duration or extension duration in seconds.' },
            videoUrl: { type: 'string', description: 'Source video URL for edit/extend.' },
            requestId: { type: 'string', description: 'xAI video request id for polling.' },
            seconds: { type: 'number', description: 'Ephemeral voice token lifetime in seconds.' },
            text: { type: 'string', description: 'Text for TTS.' },
            voiceId: { type: 'string', description: 'xAI TTS voice id.' },
            language: { type: 'string', description: 'TTS language.' },
            withTimestamps: { type: 'boolean', description: 'Request TTS timestamps.' },
            returnBase64: { type: 'boolean', description: 'Return TTS audio as base64. Defaults true unless outputPath is set.' },
            outputPath: { type: 'string', description: 'Workspace-relative output path for TTS audio.' },
            url: { type: 'string', description: 'Audio URL for STT.' },
            filePath: { type: 'string', description: 'Workspace-relative audio file path for STT.' },
            audioFormat: { type: 'string', description: 'Raw/headerless audio format hint for STT.' },
            mimeType: { type: 'string', description: 'MIME type for local STT file uploads.' },
        },
    },

    validateInput(input = {}) {
        const errors = [];
        if (input.action && !XAI_ACTIONS.includes(input.action)) {
            errors.push(`action must be one of: ${XAI_ACTIONS.join(', ')}`);
        }
        const action = input.action || 'status';
        if (['webSearch', 'xSearch', 'imageGenerate', 'imageEdit', 'videoGenerate', 'imageToVideo', 'videoEdit', 'videoExtend'].includes(action) && !input.prompt) {
            errors.push('prompt is required for this action');
        }
        if (action === 'imageEdit' && !(input.imageUrl || input.image || input.images)) errors.push('imageUrl, image, or images is required for imageEdit');
        if (action === 'imageToVideo' && !(input.imageUrl || input.image)) errors.push('imageUrl or image is required for imageToVideo');
        if (['videoEdit', 'videoExtend'].includes(action) && !input.videoUrl) errors.push('videoUrl is required for this action');
        if (action === 'videoStatus' && !input.requestId) errors.push('requestId is required for videoStatus');
        if (action === 'tts' && !input.text) errors.push('text is required for tts');
        if (action === 'stt' && !(input.url || input.filePath)) errors.push('url or filePath is required for stt');
        return errors;
    },

    async call(input = {}) {
        try {
            return JSON.stringify(await executeXaiAction(input), null, 2);
        } catch (err) {
            return JSON.stringify({
                ok: false,
                error: {
                    category: 'xai',
                    code: 'XAI_CAPABILITY_ERROR',
                    message: err.message,
                    retryable: /429|timeout|fetch|network/i.test(err.message),
                },
            }, null, 2);
        }
    },
};
