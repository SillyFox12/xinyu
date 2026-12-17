import {test,expect} from '@playwright/test';

// A silent PCM fixture lets Chromium exercise real media events without external services.
function sample(){
 const data=Buffer.alloc(44+8000*30,128);
 data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);
 data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
 data.writeUInt32LE(8000,24);data.writeUInt32LE(8000,28);data.writeUInt16LE(1,32);
 data.writeUInt16LE(8,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);
 return data;
}

test('music starts on interaction, ducks for speech and preserves preferences',async({page})=>{
 const tracks=Array.from({length:7},(_,i)=>'/sfx/Loop%20'+i+'.wav');
 const audio={body:sample(),contentType:'audio/wav'};
 await page.route('**/api/sfx-tracks',route=>route.fulfill({json:{tracks}}));
 await page.route('**/sfx/*.wav',route=>route.fulfill(audio));
 await page.route('**/api/tts',route=>route.fulfill(audio));
 await page.goto('/');
 const controls=page.getByRole('group',{name:'Background music',includeHidden:true});
 const music=controls.locator('audio').first();
 const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
 const volume=()=>music.evaluate((el:HTMLAudioElement)=>el.volume);
 await expect(controls).toBeAttached();
 await expect(music).toHaveJSProperty('paused',true);
 await click('Start chatting');
 await expect(music).toHaveJSProperty('paused',false);
 await expect.poll(volume).toBeCloseTo(.35);
 await expect(controls).toHaveAttribute('title',/^Loop \d$/);
 await click('Play Audio (1.0x)');
 await expect.poll(volume).toBeCloseTo(.0875,4);
 await click('Stop audio');
 await expect.poll(volume).toBeCloseTo(.35);
 await click('Pause music');
 await expect(music).toHaveJSProperty('paused',true);
 await page.getByRole('textbox',{name:'Message'}).click();
 await expect(music).toHaveJSProperty('paused',true);
 await click('Play music');
 const titles=[await controls.getAttribute('title')];
 for(let i=1;i<=7;i++){
  if(i===3)await music.dispatchEvent('ended');
  else await click('Next track');
  await expect(controls).not.toHaveAttribute('title',titles[i-1]!);
  titles.push(await controls.getAttribute('title'));
 }
 expect(new Set(titles.slice(0,7)).size).toBe(7);
 const slider=page.getByRole('slider',{name:'Music volume'});
 await slider.press('End');
 await expect.poll(volume).toBe(1);
 await click('Mute music');
 await expect.poll(volume).toBe(0);
 await page.reload();
 await expect(slider).toHaveValue('100');
 await page.getByRole('textbox',{name:'Message'}).click();
 await expect(music).toHaveJSProperty('paused',true);
 await click('Unmute music');
 await expect(music).toHaveJSProperty('paused',false);
 await expect.poll(volume).toBe(1);
});

test('an empty music folder hides the controls',async({page})=>{
 let loaded=false;
 await page.route('**/api/sfx-tracks',route=>{loaded=true;return route.fulfill({json:{tracks:[]}})});
 await page.goto('/');
 await page.getByRole('button',{name:'Start chatting'}).click();
 await expect.poll(()=>loaded).toBe(true);
 await expect(page.getByRole('group',{name:'Background music'})).toHaveCount(0);
});
