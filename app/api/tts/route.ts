import {handleSpeech} from '../../../lib/speech';
import {gameRegistry} from '../../../lib/packRegistry';
import {selfHosted} from '../../../lib/hostedPractice';
export const POST=selfHosted(async request=>handleSpeech(request,undefined,await gameRegistry()));
