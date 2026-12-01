/**
 * Makes typed text safe inside a PostgREST filter, where commas, brackets and quotes are
 * syntax. Anything but letters, digits and a few safe symbols becomes a wildcard, so
 * "(214) 555" still finds "(214) 555-0194".
 */
export function searchPattern(value: string) {
  return value
    .slice(0, 80)
    .replace(/[^\p{L}\p{N}@.+'-]+/gu, "*")
    .replace(/^\*+|\*+$/g, "");
}
