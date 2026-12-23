import {handleChat} from '../../../lib/chat';
import {gameRegistry} from '../../../lib/packRegistry';
import {selfHosted} from '../../../lib/hostedPractice';
export const POST=selfHosted('chat',async request=>handleChat(request,undefined,fetch,await gameRegistry()));
