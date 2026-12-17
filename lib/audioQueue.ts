export function createShuffledQueue(tracks:string[], excludeFirst?:string):string[] {
 const queue=[...new Set(tracks)];
 for(let i=queue.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [queue[i],queue[j]]=[queue[j],queue[i]];
 }
 if(queue.length>1 && queue[0]===excludeFirst){
  const j=1+Math.floor(Math.random()*(queue.length-1));
  [queue[0],queue[j]]=[queue[j],queue[0]];
 }
 return queue;
}

export function calculateEffectiveVolume(baseVolume:number,isMuted:boolean,isTtsSpeaking:boolean):number {
 if(isMuted || Number.isNaN(baseVolume)) return 0;
 return Math.max(0,Math.min(1,baseVolume))*(isTtsSpeaking?0.25:1);
}
