import type {Feature} from './hostedRuntime';
const practiceOnly = process.env.XINYU_HOSTED_PRACTICE === '1';
export const hostedPractice = practiceOnly || process.env.XINYU_HOSTED_AI === '1';

// Deny funded work before parsing a request or starting a provider job.
export function selfHosted(feature:Feature, handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    if (practiceOnly) return new Response(null, {status:403});
    if (!hostedPractice) return handler(request);
    const {hostedRequest}=await import('./hostedRequest');
    return hostedRequest(feature,request);
  };
}
