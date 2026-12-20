import {createRoot} from 'react-dom/client';
import Game from '../app/Game';
const root=createRoot(document.getElementById('root')!);
fetch('/api/packs').then(response=>{
 if(!response.ok)throw Error();
 return response.json();
}).then(({packs,errors})=>root.render(<Game practiceMode={false} packs={packs} errors={errors}/>))
 .catch(()=>root.render(<p role="alert">Could not load content packs. Restart Xinyu and refresh this page.</p>));
