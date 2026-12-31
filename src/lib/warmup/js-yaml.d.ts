declare module "js-yaml" {
  export const JSON_SCHEMA: unknown;
  export function load(value:string,options:{schema:unknown;maxDepth:number}):unknown;
}
