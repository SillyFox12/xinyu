import {characters,milestones} from '../data/characters';
import type {Word} from './gameEngine';
export const selectWords=(words:Word[],onlyNew:boolean)=>words.filter(w=>!onlyNew||!w.exported_to_anki);
export function markExported(words:Word[],selection:Word[]){
 const ids=new Set(selection.map(w=>w.id));
 return words.map(w=>ids.has(w.id)?{...w,exported_to_anki:true}:w);
}
const safe=(text:string)=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\[/g,'&#91;').replace(/[\t\r\n]+/g,' ');

// Resolve only bundled artwork. Never read a client-supplied file path or remote URL.
export function sceneMedia(w:Word) {
 if(!w.image_url || w.image_url.startsWith('/api/pack-asset?')) return undefined;
 const c=characters.find(x=>w.characterId ? x.id===w.characterId && x.packId===w.packId : x.name===w.character_name);
 if(c) for(const m of [0,...milestones]){
  const url='/sprites/'+c.id+'/'+m+'.svg';
  if(w.image_url===url) return {url,file:'xinyu-'+c.id+'-'+m+'.svg'};
 }
 throw Error('Invalid scene');
}

export function formatCard(w:Word,media=true){
 const chunk=w.entry_type==='harvested_chunk';
 const key=chunk?'chunk-'+Array.from(w.hanzi,ch=>ch.codePointAt(0)!.toString(16)).join('-'):w.english;
 const file='xinyu-'+key+'.mp3';
 const image=media&&chunk?sceneMedia(w):undefined;
 const front='<b>'+safe(w.hanzi)+'</b><br>'+safe(w.source_sentence_hanzi)+(media?'<br>[sound:'+file+']':'');
 const fields=[w.pinyin,w.english,w.context_note,w.source_sentence_pinyin].map(safe);
 if(image) fields.push('<img src="'+image.file+'" width="210" alt="'+safe(w.character_name)+'">');
 return {file,front,back:fields.join('<br>'),image};
}
export function tsv(words:Word[]){
 return ['#separator:tab','#html:true',...words.map(w=>{const c=formatCard(w,false);return c.front+'\t'+c.back})].join('\n');
}
