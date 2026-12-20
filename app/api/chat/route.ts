import {handleChat} from '../../../lib/chat';
import {gameRegistry} from '../../../lib/packRegistry';
export const POST=async(request:Request)=>handleChat(request,undefined,fetch,await gameRegistry());
