import Game from './Game';
export const dynamic='force-dynamic';
import {gameRegistry} from '../lib/packRegistry';

export default async function Page(){
 const registry=await gameRegistry();
 return <Game practiceMode={!process.env.OPENROUTER_API_KEY} {...registry.catalog}/>;
}
