import {mkdirSync,writeFileSync} from 'node:fs';
function art(id,n){
 const lin=id==='lin',ye=id==='ye',su=id==='su';
 const [hair,hi,shade]=lin?['#492933','#96534b','#261929']:su?['#762e29','#db6e3f','#351931']:['#282345','#635986','#191329'];
 const cloth=[lin?'#43625b':su?'#af4054':'#432958','#bf6155','#406581','#715278','#24304b'][n];
 const shirt=['#fff5d9','#ffded1','#cfe5ee','#ffe4ef','#fff4cf'][n];
 const iris=lin?'#af5a27':ye?'#8e67bf':'#539485';
 const g=(k,a,b)=>`<linearGradient id="${k}" x2=".25" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
 const rep=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
 const plant=(x,y,sc)=>`<g transform="translate(${x} ${y}) scale(${sc})"><path fill="none" stroke="#3d5346" stroke-width="3" d="M0 0Q30 -120 6 -208"/>${rep(11,i=>`<path transform="translate(${(i*23)%12} ${-i*17}) scale(${i%2?1:-1} 1) rotate(${i*3})" fill="${['#315750','#63805c','#90944d','#416251'][i%4]}" d="M0 0Q-5 -55 55 -67Q56 -21 0 0"/>`)}</g>`;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 520" width="500" height="520">
 <defs>${g('sky',ye?'#342854':su?'#72acbc':'#f6ad80',ye?'#bc6c86':'#fff5c3')}${g('hair',hi,hair)}${g('dark',hair,shade)}${g('skin','#ffba96','#ffe2c2')}${g('iris','#311e2a',iris)}${g('apron',cloth,'#251d36')}${g('blouse',shirt,'#da987e')}
 <radialGradient id="blush"><stop stop-color="#fc786a" stop-opacity=".65"/><stop offset="1" stop-color="#ff8761" stop-opacity="0"/></radialGradient>
 <radialGradient id="halo"><stop stop-color="#ffffcd"/><stop offset="1" stop-color="#ffdc88" stop-opacity="0"/></radialGradient>
 <g id="flower">${rep(5,i=>`<ellipse rx="6" ry="10" cy="-8" fill="#fff1cd" transform="rotate(${72*i})"/>`)}<circle r="5" fill="#f5a43e"/></g>
 <g id="eye"><path fill="#fff8ef" d="M-27 -5Q-4 -21 19 1L22 8Q-5 25 -22 7Z"/><ellipse cx="-2" cy="2" rx="14" ry="17" fill="url(#iris)"/><ellipse cx="-2" cy="0" rx="8" ry="11" fill="#311926"/><path d="M-11 12Q-2 18 7 11Q1 22 -11 12" fill="#ffc37e"/><path fill="#331822" d="M-33 -14Q-27 -10 -22 -12L-26 -19Q-20 -14 -14 -15Q8 -20 23 6Q-2 -20 -22 -4L-17 9Q-28 3 -33 -14"/><path fill="none" stroke="#874337" d="M-22 -19Q-5 -25 13 -12M-17 13Q-10 18 -5 18"/><circle cx="-8" cy="-5" r="4.5" fill="white"/><circle cx="5" cy="9" r="2.3" fill="white"/><path d="M-29 -35Q-14 -50 15 -37Q-12 -43 -29 -35" fill="${hair}"/></g></defs>
 <rect width="500" height="520" fill="url(#sky)"/><circle cx="387" cy="153" r="145" fill="url(#halo)"/><circle cx="387" cy="153" r="55" fill="#fffbd7"/>
 ${rep(11,i=>`<g transform="translate(${i*50-18} ${180+(i*61)%88})" opacity=".54"><path d="M0 200V0h51v200" fill="${ye?'#372b53':'#d28266'}"/><path stroke="#ffe2a5" stroke-width="8" stroke-dasharray="11 8" d="M11 10v115M27 10v115M41 10v115"/></g>`)}
 <path d="M0 0H500V27H0ZM0 95H500V103H0ZM22 0V317H34V0ZM122 0V317H138V0ZM413 0V317H426V0Z" fill="#784442"/><path d="M0 101H500M135 0V305M425 0V300" fill="none" stroke="#ffe4ac" stroke-width="3"/>
 <path d="M0 308H500V520H0Z" fill="#65343a"/><path d="M0 311H500M0 392H500" stroke="#d58157" stroke-width="12"/>
 ${rep(8,i=>`<path d="M${i*70+6} 382l-3 -36 12 -11v-13h14v13l10 11v36Z" fill="${['#9d5434','#284845','#edac67'][i%3]}"/>`)}
 ${plant(17,323,1.05)}${plant(476,318,.9)}
 ${[54,453].map((x,i)=>`<g transform="translate(${x} ${i?77:123}) scale(${i?.7:1})"><circle r="95" fill="url(#halo)"/><path d="M0 0V-140" stroke="#503233" stroke-width="4"/><circle cy="1" r="15" fill="#fffbd1"/><path d="M-46 0L-13 -34H13L46 0Z" fill="#583331"/><ellipse rx="46" ry="5" fill="#ffd989"/></g>`).join('')}
 ${rep(32,i=>`<circle cx="${(i*83+3)%500}" cy="${(i*41+56)%360}" r="${2+i%8}" opacity=".44" fill="#fffbd8"/>`)}
 <g transform="rotate(${su?4:ye?-2:-5} 250 250)">
 ${lin?`<path fill="url(#hair)" stroke="${hair}" stroke-width="3" d="M235 107C167 87 209 16 259 31C284 9 351 40 328 100Z"/><path d="M231 72Q256 12 312 51Q272 35 231 72M270 74Q286 44 318 63Q296 55 270 74" fill="${hair}"/><path d="M207 71Q197 28 251 27M312 82Q361 39 311 36" fill="none" stroke="${hi}" stroke-width="2"/>`:''}
 ${su?`<path d="M310 95Q425 43 414 207T470 341Q326 371 336 237Z" fill="url(#hair)"/>`:''}
 <path d="${ye?'M126 180C119 39 358 19 378 170C390 284 467 331 425 520H59Q139 332 126 180':'M143 278C119 169 141 78 236 74C344 49 387 151 355 284Q353 315 379 324Q351 349 320 332L187 338Q141 352 112 307Q143 322 143 278'}" fill="url(#dark)" stroke="${shade}" stroke-width="3"/>
 <path d="M213 278L213 327Q210 344 144 358L250 460L364 353Q284 344 285 320V269" fill="url(#skin)" stroke="#b86458" stroke-width="2"/>
 <path d="M212 291L218 336L284 311V279Z" fill="#e59077"/>
 <path fill="url(#blouse)" stroke="#a95951" stroke-width="2" d="M64 538L83 414Q86 369 160 352L207 333Q213 363 248 380Q274 365 291 333L347 353Q416 372 418 420L437 539"/>
 <path fill="${shirt}" d="M94 515L99 421L126 482L116 392L144 511M420 500L394 414L385 466L376 406L357 535Z"/>
 ${n===0&&lin?`<path d="M180 344L210 328Q227 369 250 378L205 405ZM290 328L320 346L292 406L250 378Q275 362 290 328" fill="#fff8e7" stroke="#df9c7d" stroke-width="2"/>
 <path fill="url(#apron)" d="M127 534L148 430L138 357L161 347L181 424H318L336 350L359 361L352 428L378 530Z"/><path stroke="#e7b184" stroke-dasharray="4" fill="none" d="M150 439H350"/><circle cx="166" cy="422" r="7" fill="#daae69"/><circle cx="334" cy="422" r="7" fill="#daae69"/><use href="#flower" x="250" y="467"/>`:
 `<path fill="url(#apron)" d="M149 349L196 335Q247 ${n===4?490:433} 301 335L349 351L354 411L377 540H122L150 412Z"/><path d="M204 342Q248 416 294 343" stroke="#ffdf8c" stroke-width="2" fill="none"/><use href="#flower" x="250" y="384"/>`}
 ${[151,349].map(x=>`<ellipse cx="${x}" cy="241" rx="17" ry="25" fill="#f4b393" stroke="#ad6157" stroke-width="2"/><circle cx="${x}" cy="266" r="7" fill="#ffe597"/><ellipse cx="${x}" cy="281" rx="4" ry="9" fill="ivory"/>`).join('')}
 <path d="M154 200Q151 93 257 103Q358 102 345 214L335 255Q327 288 265 317Q250 325 235 317Q165 285 164 251Z" fill="url(#skin)" stroke="#a95148" stroke-width="2"/>
 <path d="M166 222L183 178Q186 205 216 202L203 176Q224 205 281 202L267 179Q292 199 319 192L339 235L351 131L183 111Z" fill="#ed987b" opacity=".48"/>
 <ellipse cx="189" cy="251" rx="39" ry="21" fill="url(#blush)"/><ellipse cx="311" cy="251" rx="39" ry="21" fill="url(#blush)"/>
 <use href="#eye" transform="translate(204 223)"/><use href="#eye" transform="translate(296 223) scale(-1 1)"/>
 <path d="M251 241L245 254L252 256" fill="#e89577"/><path d="M248 248l3 -3" stroke="#fff2d4" stroke-width="3" stroke-linecap="round"/>
 <path d="M229 273Q251 282 271 272Q254 ${su?310:298} 229 273" fill="#a54244"/><path d="M238 281Q249 277 262 281Q252 292 238 281" fill="#ff8d85"/><path d="M244 294h10" stroke="#fff6e3" stroke-width="3" stroke-linecap="round"/>
 <path fill="url(#hair)" d="M145 235C110 121 171 74 239 74C316 55 391 131 348 231Q340 183 313 153Q314 183 330 199Q291 194 268 144Q268 173 288 190Q218 192 206 141Q198 172 218 195Q192 190 184 165Q161 183 145 235"/>
 <path d="M202 121Q185 164 210 191M216 107Q208 173 268 189M269 114Q279 178 323 197M306 116Q351 154 349 218M180 127Q146 161 151 207" fill="none" stroke="${hair}" stroke-width="2"/>
 <path fill="${hair}" d="M171 145Q139 215 178 296Q149 262 148 210Q141 248 161 297C109 230 129 164 171 145M326 153Q366 198 324 307Q355 274 354 216L349 302Q387 216 326 153"/>
 <path d="M150 164Q153 112 221 90M254 85Q335 77 360 161M144 186Q120 279 182 321M362 172Q393 264 327 315" fill="none" stroke="${hi}" stroke-width="3" stroke-linecap="round"/>
 <path d="M167 141Q181 114 198 115L191 125L205 119L203 131ZM215 119L240 109L236 115L259 107L260 119L242 124L247 119L220 128ZM278 111L315 123L324 139L287 125Z" fill="#ffcca8" opacity=".29"/>
 <path d="M181 156C145 221 195 258 163 321M319 154C363 222 306 256 338 323" fill="none" stroke="${hair}" stroke-width="2"/>
 ${su?'<path d="M147 145Q246 41 355 154L348 130Q242 30 152 124Z" fill="#fde7ba"/>':ye?'<path d="M153 162l30 -17M153 177l29 -16" stroke="#ffe59c" stroke-width="5"/>':'<use href="#flower" x="335" y="155"/><use href="#flower" transform="translate(348 173) scale(.6)"/>'}
 </g>
 ${plant(-9,557,1.04)}${plant(494,550,.85)}
 <path d="M52 226q1 15 10 16q-9 1 -10 16q-1 -15 -10 -16q9 -1 10 -16M393 90q1 15 10 16q-9 1 -10 16q-1 -15 -10 -16q9 -1 10 -16" fill="#fff8d9"/>
 </svg>`
}
for(const id of ['lin','su','ye']){
 const dir='public/sprites/'+id;
 mkdirSync(dir,{recursive:true});
 for(let i=0;i<5;i++)writeFileSync(dir+'/'+i*25+'.svg',art(id,i));
}
