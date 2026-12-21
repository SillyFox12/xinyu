import {handleSpeech} from '../../../lib/speech';
import {gameRegistry} from '../../../lib/packRegistry';
export const POST=async(request:Request)=>handleSpeech(request,undefined,await gameRegistry());
