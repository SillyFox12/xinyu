export const hostedPractice = process.env.XINYU_HOSTED_PRACTICE === '1';

// Deny funded work before parsing a request or starting a provider job.
export function selfHosted(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => hostedPractice ? new Response(null, {status: 403}) : handler(request);
}
