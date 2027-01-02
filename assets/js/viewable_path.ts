// The absolute path of a file the app's viewer opens, inside other text, as
// regular expression source to match without regard to case. Paths with spaces
// don't match.
export const pathBoundary = "(?<![^\\s\"'`(\\[{<=,│])";
export const pathCharacter = "[^\\s\"'`<>|│()\\[\\]{}]";
export const viewablePath = `/${pathCharacter}*?\\.(?:md|json)(?![\\w/-]|\\.\\w)`;
