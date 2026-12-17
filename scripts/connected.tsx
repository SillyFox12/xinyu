import {createRoot} from 'react-dom/client';
import Game from '../app/Game';
createRoot(document.getElementById('root')!).render(<Game practiceMode={false}/>);
