import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type Anthropic from '@anthropic-ai/sdk';

import { createAnthropicPlanClient } from '../src/anthropic-client.ts';
import { ImageInputUnsupportedError } from '../src/client.ts';
import type { PlanRequest } from '../src/client.ts';
import { createDeepseekPlanClient } from '../src/deepseek-client.ts';
import { createOpenaiPlanClient } from '../src/openai-client.ts';
import { OUTLINE_OUTPUT } from '../src/plan-output.ts';
import {
  REFERENCE_TAKE_FROM,
  isReferenceTakeFrom,
  referenceImagesSection,
} from '../src/reference-images.ts';
import { supportsImageInput } from '../src/select-client.ts';
import { styleGalleryGuidance } from '../src/style-gallery.ts';
import { STYLE_SEEDS, seedEntry } from '../src/style-seeds.ts';

const SCREENSHOT = { mediaType: 'image/png' as const, data: 'iVBORw0KGgo=' };

function fakeAnthropic(captured: { messages?: unknown }): Anthropic {
  return {
    messages: {
      stream(params: Record<string, unknown>) {
        Object.assign(captured, params);
        return {
          on() {},
          async finalMessage() {
            return {
              content: [{ type: 'text', text: '{"summary":"s","files":[]}' }],
              stop_reason: 'end_turn',
              usage: { input_tokens: 1, output_tokens: 1 },
            };
          },
        };
      },
    },
  } as unknown as Anthropic;
}

/** The outline request a build in editorial-calm with one screenshot makes. */
function editorialCalmOutline(): PlanRequest {
  const seed = STYLE_SEEDS.find((s) => s.id === 'editorial-calm')!;
  const guidance = styleGalleryGuidance('BASELINE RULES', seedEntry(seed));
  return {
    model: 'claude-opus-5-5',
    system: 'SYSTEM',
    prompt: [
      'Compliance software for small businesses',
      guidance,
      referenceImagesSection([{ takeFrom: 'hero layout' }], true),
    ].join('\n\n'),
    images: [SCREENSHOT],
    maxTokens: 1000,
    effort: 'high',
    output: OUTLINE_OUTPUT,
  };
}

describe('reference screenshots to Anthropic (D251)', () => {
  it('sends editorial-calm plus one screenshot as exactly two blocks: the image, then the text', async () => {
    const captured: { messages?: unknown } = {};
    await createAnthropicPlanClient({
      client: fakeAnthropic(captured),
    }).createPlan(editorialCalmOutline());
    const [message] = captured.messages as {
      role: string;
      content: { type: string; source?: unknown; text?: string }[];
    }[];
    assert.equal(message!.content.length, 2);
    assert.deepEqual(message!.content[0], {
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/png',
        data: SCREENSHOT.data,
      },
    });
    assert.equal(message!.content[1]!.type, 'text');
    assert.match(message!.content[1]!.text!, /Editorial calm/);
  });

  it('keeps a plain string when there is nothing to attach', async () => {
    const captured: { messages?: unknown } = {};
    const { images: _images, ...plain } = editorialCalmOutline();
    await createAnthropicPlanClient({
      client: fakeAnthropic(captured),
    }).createPlan(plain);
    const [message] = captured.messages as { content: unknown }[];
    assert.equal(typeof message!.content, 'string');
  });
});

describe('reference screenshots to OpenAI (D251)', () => {
  it('sends each as a data URL ahead of the text', async () => {
    const seen: { input: { role: string; content: unknown }[] }[] = [];
    const client = createOpenaiPlanClient({
      apiKey: 'test-key',
      fetchImpl: (async (_url: string, init: RequestInit) => {
        seen.push(JSON.parse(String(init.body)));
        // The request is what is under test; a failed reply ends the call.
        return new Response('no', { status: 500 });
      }) as unknown as typeof fetch,
    });
    await assert.rejects(client.createPlan(editorialCalmOutline()));
    const user = seen[0]!.input[1]!;
    assert.deepEqual(user.content, [
      {
        type: 'input_image',
        image_url: `data:image/png;base64,${SCREENSHOT.data}`,
      },
      { type: 'input_text', text: editorialCalmOutline().prompt },
    ]);
  });
});

describe('a provider that reads no images (D251)', () => {
  it('is refused before anything is sent', async () => {
    let sent = false;
    const client = createDeepseekPlanClient({
      apiKey: 'test-key',
      fetchImpl: (async () => {
        sent = true;
        return new Response('', { status: 500 });
      }) as unknown as typeof fetch,
    });
    await assert.rejects(
      client.createPlan(editorialCalmOutline()),
      ImageInputUnsupportedError,
    );
    assert.equal(sent, false);
  });

  it('is known by name', () => {
    assert.equal(supportsImageInput('anthropic'), true);
    assert.equal(supportsImageInput('openai'), true);
    assert.equal(supportsImageInput('deepseek'), false);
    assert.equal(supportsImageInput('local'), false);
  });
});

describe('what the build is told about the screenshots', () => {
  it('forbids copying words and brand, and names what to take', () => {
    const text = referenceImagesSection(
      [{ takeFrom: 'pricing layout' }, {}],
      false,
    );
    assert.match(text, /2 reference screenshots are attached/);
    assert.match(text, /Do not copy their text, logos, brand names/);
    assert.match(text, /Reference 1: take the pricing layout\./);
    assert.ok(!text.includes('Reference 2'));
    assert.ok(!text.includes('the style for colors'));
  });

  it('offers only known choices', () => {
    for (const option of REFERENCE_TAKE_FROM) {
      assert.equal(isReferenceTakeFrom(option.value), true);
    }
    assert.equal(isReferenceTakeFrom('everything'), false);
  });
});
