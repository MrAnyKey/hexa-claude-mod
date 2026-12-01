# Usage and cost

The Usage tab answers "what did this session cost, and where did it go". Its figures come from two sources that can
disagree, and the tab shows both.

```mermaid
flowchart LR
  subgraph claude [Claude's own count]
    cost["$.session.usage().cost<br/>(what /cost shows)"]
  end
  subgraph transcripts [Hexa's count from transcripts]
    main[(session transcript)]
    subs[(&lt;session&gt;/subagents/*.jsonl)]
    kids[(transcripts of the sessions<br/>it started)]
  end
  cost --> tile1[Cost tile: by Claude]
  main & subs --> sum[every reply priced] --> tile2[Cost tile: from transcripts]
  sum --> money[Where the money went]
  sum --> models[By model]
  sum --> chart[Cost per hour]
  main --> tokens[Tokens, Cache hit]
  kids --> kidsCard[Sessions it started]
```

## Why the two counts differ

Claude keeps its count in the engine's memory and saves it (a `cost-state` line in the transcript) when the engine
stops. A new engine process picks the saved total up and counts on. A process that ends without saving drops its part,
so Claude's figure can be lower than what the session really cost. Hexa's count reads every reply back from the
transcripts, so nothing a restart dropped is missing.

## The formula

Each reply in a transcript carries its tokens (`message.usage`) and its model. Hexa prices it the way Claude does; the
result matches a real `cost-state` record to the cent (`usage.test.tsx` holds one):

```
reply $ =  input × in
         + 5-minute cache write × in × 1.25
         + 1-hour cache write  × in × 2
         + cache read × read
         + output × out
         + web searches × $0.01
```

`in`, `out`, `read` are the model's list prices per million tokens (`PRICES` in `usage-sum.ts`; Opus 5.5: $4, $20,
$0.20). Haiku 5.5 prices a prompt over 100K tokens at its second card. A model without a price is left out, never
guessed, and the tab says so.

A reply is written as several transcript lines (one per content block): it counts once, by its message and request
ids.

## Each figure

| Figure | Source | How |
|---|---|---|
| Cost, by Claude | `$.session.usage().cost` | as reported |
| from transcripts | session + subagent transcripts | Σ reply $ |
| $/h | Claude's cost | cost ÷ hours since the session started |
| Cache hit | session transcript | cache read ÷ (fresh + cache written + cache read) |
| Context | `$.session.usage().context` | last reply's input ÷ the window |
| Cost per hour chart | both transcripts | $ of the replies in each 10 minutes × 6, over the 3 h up to now, or, once the session has spent nothing for 20–30 minutes, up to its last ten minutes with spend ("idle since HH:MM", with the day when it was before today) |
| Where the money went | both transcripts | one row per thread: the session and each subagent |
| By model | both transcripts | the same, grouped by model family |
| Sessions it started | each child's transcript and its subagents' | Σ reply $ |

## How it's used

Under the summary, hints on what cost money without need, read from the same transcripts (`shared/advice.ts`). Each
shows only when what it describes cost at least 10% of the session and $0.50, the line `/usage` itself uses; a loop
shows at its count.

| Hint | Read from | Fix it suggests |
|---|---|---|
| Cache rebuilt after breaks | a reply that wrote over half its prompt to the cache again after a gap longer than the cache's lifetime (1 h or 5 min); not the first reply or one after a compaction | `/compact` or `/clear` before a break |
| Model switched mid-task | the same, when the model or effort changed from the reply before | pick model and effort at the start |
| Tool output over 20k tokens | a tool result that big in the main thread, priced as written once and read with every later reply | trim it, or let a subagent read it |
| Old context carried into new tasks | the app's plan starting a `new_task` with the old context still in the prompt, priced as cache reads until a compaction | `/clear` when the next task is unrelated |
| Subagents on a large model, mostly reads | subagents of one type on Opus or Fable whose calls are 80% Read, Grep, Glob, WebFetch, WebSearch | `model: haiku` for that type |
| Spent on turns you did not start | replies in turns a task notification, another session or a loop started | a figure, not a fault |
| Same call N times | the same tool and input 4 times in a row, or 3 failing; waits, polls, screenshots and page reads left out | stop it and give it a check to pass |

Under the hints, the account's own rows from the `/usage` report ("What's contributing to your usage", every session on
this machine), read from the report's text: the last 24 h open, the last 7 days folded.

## Reading the transcripts

Transcripts reach hundreds of MB. After a start or a reload Hexa reads them from the beginning in pieces (64 MiB per
tick for the session's own), keeps its place, and then reads only what is new. Until it reaches the end the tab says
"calculating N%". Each figure's ⓘ shows what it is and its formula on hover.
