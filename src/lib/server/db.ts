import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let client: NeonQueryFunction<false, false> | undefined;

/**
 * The one way server code talks to the database. Use it as a tagged template:
 *
 *     const rows = await sql`select * from matches where map_id = ${map}`;
 *
 * Values in ${} are sent as parameters, never pasted into the SQL text, so
 * input from the browser cannot change the query.
 *
 * Each call is a single HTTPS request to Neon. That suits short-lived
 * serverless functions: there is no connection pool to keep open or exhaust.
 */
export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Run `vercel env pull`.");
    client = neon(url);
  }
  return client(strings, ...values);
}
