// Types for the few Deno features the Edge Functions use, so `npx tsc` can check
// them together with the app. On Supabase's servers Deno provides the real ones.
// (Not deployed: only each function's index.ts is.)
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): unknown;
};
