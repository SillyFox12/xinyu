import {test, expect} from '@playwright/test';
import {reply} from './fixture';
import {minimalPack, validatePack} from '../lib/packFormat';

test('[SEC-02] the conversation renders AI text and quoted pack text literally', async ({page}) => {
  const file = 'characters/mei/character.json';
  const character = JSON.parse(minimalPack[file]);
  character.greeting.translation = 'Welcome <em data-source="pack">friend</em>';
  const {pack} = validatePack({...minimalPack, [file]: JSON.stringify(character)});
  expect(pack).toBeTruthy();
  const translation = pack!.characters[0].greeting.translation;
  const hanzi = '你好，<strong data-source="ai">朋友</strong>！';
  await page.route('**/api/chat', route => route.fulfill({json: {
    ...reply, character_reply_hanzi: hanzi, english_translation: translation
  }}));
  await page.goto('/');
  await page.getByRole('button', {name: 'Start chatting'}).click();
  await page.getByRole('textbox', {name: 'Message'}).fill(reply.grammar_correction.user_original);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  const bubble = page.locator('.incoming .bubble').last();
  await expect(bubble.locator('.chunkLine')).toHaveText(hanzi);
  await bubble.getByRole('button', {name: 'Translate'}).click();
  await expect(bubble.locator('p')).toHaveText(translation);
  await expect(page.locator('[data-source="pack"], [data-source="ai"]')).toHaveCount(0);
});
