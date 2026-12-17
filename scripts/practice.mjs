import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {build} from 'esbuild';
const connected=process.argv.includes('--connected');
const {outputFiles}=await build({entryPoints:[connected?'scripts/connected.tsx':'scripts/standalone.tsx'],bundle:true,write:false,minify:true,define:{'process.env.NODE_ENV':'"production"'}});
const art={};
if(!connected)for(const id of ['lin','su','ye'])for(const m of [0,25,50,75,100]){
 const path='/sprites/'+id+'/'+m+'.svg';
 art[path]='data:image/svg+xml;base64,'+readFileSync('public'+path).toString('base64');
}
// Standalone files cannot list directories at runtime. Capture the playlist at build time.
const music={};
const formats={mp3:'mpeg',wav:'wav',ogg:'ogg'};
const folder='public/sfx';
if(!connected)for(const file of existsSync(folder)?readdirSync(folder,{withFileTypes:true}):[]){
 if(!file.isFile()||!/[.](mp3|wav|ogg)$/i.test(file.name))continue;
 const mime=formats[file.name.split('.').pop().toLowerCase()];
 const url='/sfx/'+encodeURIComponent(file.name);
 music[url]=process.argv.includes('--linked')?'public'+url:
  'data:audio/'+mime+';base64,'+readFileSync(folder+'/'+file.name).toString('base64');
}
const css=readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','');
const notice=['react','react-dom','scheduler','lucide-react'].map(pkg=>readFileSync('node_modules/'+pkg+'/LICENSE','utf8')).join('\n');
const assets=connected?'':'globalThis.xinyuArt='+JSON.stringify(art)+';globalThis.xinyuMusic='+JSON.stringify(music)+';';
const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Xinyu · Mandarin Stories</title><style>'+css+'</style><body><div id="root"></div><script>'+assets+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script><!--'+notice+'--></body></html>';
writeFileSync(connected?'local/index.html':'Xinyu.html',html);
