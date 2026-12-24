// The question box and asking. Results go into app/stores/search.ts; this feature then shows the "results" screen.
// SearchBox: its parent has to be position:relative. SearchState: what the results screen shows until there is a list.
export { SearchBox } from "./SearchBox.tsx";
export { SearchState } from "./SearchState.tsx";
export { ask, dropQuestion, editQuestion, repeat, useAsking, type Asking, type AskOptions } from "./ask.ts";
// for other boxes where you type a station
export { SuggestList } from "./SuggestList.tsx";
export { useSuggestions, type SuggestOptions, type Suggestions } from "./useSuggestions.ts";
