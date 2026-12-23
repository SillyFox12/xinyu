import {useState} from 'react';
import {backupKey,exportProgress,importProgress,previewImport,restoreProgress} from '../lib/guest';
import {writeVerified} from '../lib/saveGame';
import {download} from './Panels';

const consentKey='xinyu.analytics.v1';
function stored(key:string){
 try{return localStorage.getItem(key)}catch{return null}
}

export function GuestSettings({packs,reload}:{packs:Parameters<typeof previewImport>[2];reload:()=>void}){
 const [consent,setConsent]=useState(()=>stored(consentKey)==='true');
 const [pending,preview]=useState<ReturnType<typeof previewImport>&{file:string}>();
 const [error,report]=useState('');
 function run(action:()=>void){
  report('');
  try{action()}catch{report('Could not complete the action. Check browser storage and try again.')}
 }
 async function inspect(upload:File){
  report('');
  try{
   const file=await upload.text();
   preview({file,...previewImport(localStorage,file,packs)});
  }catch{report('Unable to read this progress file. Choose a valid Xinyu export.')}
 }
 return <>
  <h2>Guest settings</h2>
  <p>Clearing browser data removes your progress and resets your guest identity. Export a copy to keep your conversations and notebook.</p>
  <button className="partner" onClick={()=>run(()=>{
   download(new Blob([exportProgress(localStorage)],{type:'application/json'}),'Xinyu-progress.json');
  })}>Export progress</button>
  <div className="partner">
   {pending?<>
    <b>Replace all local progress?</b>
    <small>Your current save will become the only backup.</small>
    {pending.conflicts.length>0&&<p>Conflicts with {pending.conflicts.join(', ')}</p>}
    {pending.unavailable.length>0&&<p>Kept until available again — {pending.unavailable.join(', ')}</p>}
    <div className="flex">
     <button onClick={()=>{preview(undefined);report('')}}>Cancel</button>
     <button className="primary" onClick={()=>run(()=>{importProgress(localStorage,pending.file,packs,true);reload()})}>Confirm import</button>
    </div>
   </>:<label>Import progress<input type="file" accept=".json,application/json" onChange={e=>{
    const file=e.target.files?.[0];
    e.target.value='';
    if(file)void inspect(file);
   }}/></label>}
  </div>
  {!pending&&stored(backupKey)&&<button className="partner" onClick={()=>run(()=>{restoreProgress(localStorage);reload()})}>
   Restore backup <small>Replaces progress made since your last import.</small>
  </button>}
  <label className="partner flex"><input type="checkbox" role="switch" checked={consent} onChange={()=>run(()=>{
   writeVerified(localStorage,consentKey,String(!consent));
   setConsent(!consent);
  })}/>Allow analytics</label>
  <small>This preference stays on this device. No analytics are sent in this version.</small>
  {error&&<p role="alert">{error}</p>}
 </>;
}
