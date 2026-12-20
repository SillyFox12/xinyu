import Game from './Game';
export const dynamic='force-dynamic';
import {gameRegistry} from '../lib/packRegistry';
import {classicId} from '../lib/packFormat';

export default async function Page(){
 const registry=await gameRegistry();
 const id=registry.packIds.includes(classicId)?classicId:registry.packIds[0];
 const packs=id?[{manifest:{id},characters:registry.roster(id)}]:[];
 return <Game practiceMode={!process.env.OPENROUTER_API_KEY} packs={packs}/>;
}
