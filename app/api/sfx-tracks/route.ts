import {existsSync,mkdirSync,readdirSync} from 'node:fs';
import {join} from 'node:path';

export const dynamic='force-dynamic';

export function GET(){
 const folder=join(process.cwd(),'public','sfx');
 if(!existsSync(folder)) mkdirSync(folder,{recursive:true});
 const tracks=readdirSync(folder,{withFileTypes:true})
  .filter(file=>file.isFile() && /\.(mp3|wav|ogg)$/i.test(file.name))
  .map(file=>'/sfx/'+encodeURIComponent(file.name));
 return Response.json({tracks},{headers:{'Cache-Control':'no-store'}});
}
