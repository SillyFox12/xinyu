import {test,expect} from '@playwright/test';
import {reply,correction} from './fixture';
test('a mined word stays locked after switching partners and reloading',async({page})=>{
 await page.route('**/api/chat',route=>route.fulfill({json:reply}));
 await page.goto('/');
 await page.getByRole('button',{name:'Start chatting'}).click();
 const box=page.getByRole('textbox',{name:'Message'});
 await box.fill('我喜欢喝coffee。');
 await page.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.getByText(reply.character_reply_hanzi)).toBeVisible();
 await expect(page.locator('.outgoing').getByText('✓ Natural Mandarin')).toBeVisible();
 await page.getByRole('button',{name:/Notebook/}).click();
 await expect(page.getByRole('dialog').getByText('coffee',{exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Switch character'}).click();
 await page.getByRole('button',{name:/Su Fei/}).click();
 await page.getByRole('button',{name:'Start chatting'}).click();
 await page.reload();
 await box.fill('喝COFFEE');
 await expect(page.getByRole('alert').filter({hasText:/coffee/i})).toContainText('咖啡');
 await expect(page.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
});

test('a coach tip lets the player retry for exactly one persisted point', async ({page}) => {
  let calls = 0;
  await page.route('**/api/chat', route => {
    calls++;
    return route.fulfill({json: {...reply, newly_learned_words: [], grammar_correction: correction}});
  });
  await page.goto('/');
  await page.getByRole('button', {name:'Start chatting'}).click();
  await page.getByRole('textbox', {name:'Message'}).fill(correction.user_original);
  await page.getByRole('button', {name:'Send', exact:true}).click();

  const player = page.locator('.outgoing').filter({hasText:correction.user_original});
  const tip = player.getByRole('button', {name:/1 Grammar Tip/});
  const score = page.locator('.affection strong');
  await expect(tip).toHaveAttribute('aria-expanded', 'false');
  await expect(tip).toContainText(/word order/i);
  await expect(score).toHaveText('9'); // +6 for this turn and +3 for 我喜欢
  await tip.click();
  await expect(player.getByText(/You wrote/)).toBeVisible();
  await expect(player.locator('del')).toHaveText(correction.user_original);
  await expect(player.getByText(/More natural/)).toBeVisible();
  await expect(player.getByText(correction.corrected_hanzi, {exact:true})).toBeVisible();
  const pinyin = player.getByText(correction.corrected_pinyin, {exact:true});
  await expect(pinyin).toBeVisible();
  await player.getByRole('button', {name:'Hide Pinyin'}).click();
  await expect(pinyin).toBeHidden();
  await player.getByRole('button', {name:'Show Pinyin'}).click();
  await expect(pinyin).toBeVisible();
  await expect(player.getByRole('button', {name:/Play Audio/})).toBeVisible();
  await expect(player.getByText(correction.short_explanation)).toBeVisible();

  const practice = player.getByRole('button', {name:'Practice Corrected Sentence'});
  await practice.click();
  const attempt = player.getByRole('textbox', {name:'Corrected sentence'});
  const check = player.getByRole('button', {name:'Check sentence'});
  await attempt.fill('我喜欢喝咖啡');
  await check.click();
  await expect(player.getByRole('alert')).toBeVisible();
  await expect(score).toHaveText('9');
  await attempt.fill('我很喜欢喝咖啡');
  await check.click();
  await expect(player.getByText(/✓ Practiced/)).toBeVisible();
  await expect(player.getByText(/\+1 Bonus Affection/)).toBeVisible();
  await expect(score).toHaveText('10');
  await expect(check).toHaveCount(0);
  await tip.click();
  await expect(tip).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(score).toHaveText('10');
  await tip.click();
  await expect(player.getByText(/✓ Practiced/)).toBeVisible();
  await expect(practice).toHaveCount(0);
  expect(calls).toBe(1);
});

test.describe('Phrase harvesting',()=>{
 test.use({hasTouch:true});
test('select, save and recognize a chunk across replies, mastery and reload',async({page})=>{
 const sentence='说实话，我觉得你很有意思。';
 const pinyin='Shuō shíhuà, wǒ juéde nǐ hěn yǒu yìsi.';
 let requests=0;
 await page.route('**/api/chat',route=>{
  expect(route.request().postDataJSON().locked).not.toContain('honestly');
  return route.fulfill({json:{...reply,newly_learned_words:[],character_reply_hanzi:sentence,character_reply_pinyin:pinyin}});
 });
 await page.route('**/api/define-chunk',route=>{
  requests++;
  expect(route.request().postDataJSON()).toEqual({chunk_hanzi:'说实话',full_sentence_hanzi:sentence});
  return route.fulfill({json:{hanzi:'说实话',pinyin:'shuō shíhuà',english_meaning:'honestly',usage_note:'A candid comment.'}});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Start chatting'}).click();
 const box=page.getByRole('textbox',{name:'Message'});
 const send=page.getByRole('button',{name:'Send',exact:true});
 await box.fill('你好');await send.click();
 const line=page.locator('.incoming .bubble > [lang=zh]').filter({hasText:sentence}).first();
 const select=()=>line.evaluate(el=>{
  const node=document.createTreeWalker(el,NodeFilter.SHOW_TEXT).nextNode()!;
  const range=document.createRange();
  range.setStart(node,0);range.setEnd(node,3);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
 });
 await select();
 const save=page.getByRole('button',{name:'+ Save Chunk',exact:true});
 await expect(save).toBeVisible();await save.click();
 await expect(page.getByText('Saved chunk「说实话」to Notebook!')).toBeVisible();
 const mark=line.locator('mark');
 await expect(mark).toHaveText('说实话');
 await expect(mark).toHaveAttribute('data-status','learning');
 await mark.hover();
 const tooltip=page.getByRole('tooltip');
 await expect(tooltip).toContainText('shuō shíhuà');
 await expect(tooltip).toContainText('honestly');
 await expect(tooltip).toContainText('0/3');
 await page.getByRole('button',{name:/Notebook 1/}).click();
 const drawer=page.getByRole('dialog');
 await expect(drawer.getByText('Chunk',{exact:true})).toBeVisible();
 await expect(drawer.getByText('说实话',{exact:true})).toBeVisible();
 await expect(drawer.locator('article img')).toHaveAttribute('src','/sprites/lin/0.svg');
 await page.keyboard.press('Escape');
 await mark.tap();
 await expect(tooltip).toContainText('honestly');
 await select();
 await expect(page.getByText(/already in your notebook/i)).toBeVisible();
 expect(requests).toBe(1);
 const toggle=page.getByRole('switch',{name:'Highlight Known Chunks'});
 await expect(toggle).toHaveAttribute('aria-checked','true');
 await toggle.click();await expect(mark).toHaveCount(0);
 await toggle.click();
 await box.fill('honestly');await expect(send).toBeEnabled();
 for(let i=0;i<3;i++){
  await box.fill('说实话');await send.click();
  await expect(page.locator('.incoming mark')).toHaveCount(i+2);
 }
 await expect(page.locator('.incoming mark').last()).toHaveAttribute('data-status','mastered');
 await page.reload();
 await expect(mark).toHaveAttribute('data-status','mastered');
});
});
