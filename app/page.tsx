import Game from './Game';
export const dynamic='force-dynamic';
export default function Page(){return <Game practiceMode={!process.env.OPENROUTER_API_KEY}/>}
