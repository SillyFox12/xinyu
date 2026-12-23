import Game from './Game';
export const dynamic='force-dynamic';
import {gameRegistry} from '../lib/packRegistry';
import {hostedPractice} from '../lib/hostedPractice';

export default async function Page(){
 const registry=await gameRegistry();
 return <Game hosted={hostedPractice} practiceMode={hostedPractice||!process.env.OPENROUTER_API_KEY} {...registry.catalog}/>;
}
