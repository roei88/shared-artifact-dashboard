# Languages and texts

The board comes in 10 whole languages: English (`en`), Chinese (`zh`), Hindi (`hi`), Spanish (`es`), Arabic (`ar`), French (`fr`), Portuguese (`pt`), Russian (`ru`), German (`de`) and Hebrew (`he`). They were translated and reviewed by a model, not by native speakers; `pt`, `ru` and `de` were reviewed by the same model that translated them. A new board offers all of them; `"languages"` in the config narrows the list, `"lang"` is the board's own.

The page holds English and the board's own language. Another one is the file `lang/<code>.js` beside the page, written by `build_board.py`: it is loaded when a viewer chooses it, and kept in that browser. **Publish the page together with its `lang/` files, in one publish, at every republish.** Where only one page can be published, set `"languages"` to the board's own language and `en`.

## A board's own texts

The config names a folder beside it: `"texts": "texts"`. Everything in it is optional, and an update of the plugin does not touch it. Never edit the plugin's `assets/lang`: an update replaces it.

- A replaced text, `texts/en.json`: `{"form.save": "Keep"}`. The keys are those of `assets/lang/en.json`; `translate.py find "<words>"` finds one.
- A label of the config in another language, `texts/es.json`: `{"default.pkg.web": "Sitio web"}`. The same for `default.source.<key>`, `hint.<name>` and `egg.label`.
- A new text, for a page source of one's own (`--src`) that says `T('own.hello')`: `own.hello` in the file of every offered language.
- A whole new language: `translate.py add ko --name <its own name> --dir ltr --config board.config.json`, then `out` and `in` as below. It writes `texts/languages.json` and `texts/ko.json`.
- Words that are the same as in English on purpose, `texts/same_as_english.json`: `{"fr": ["common.confirm"]}`.

A build stops, and names what is wrong, on: a missing text in an offered language, an `own.` text that one offered language lacks, a `{name}` that was lost or added, an unknown key, a language nobody knows. Labels that the config gives in one language only are shown as written, and the build says so once.

## The tool

`scripts/translate.py` (`python3` on Mac and Linux). With `--config board.config.json` it works on the board's folder, without it on the plugin's files (for developers).

- `check`: how many texts each language has and what is wrong
- `find "<words>"`: the keys whose text holds the words
- `set <code> <key> "<text>" --config ...`: replaces one text and names the other languages that still say the old thing
- `out <code> <file>`: what is missing, a line each: number, key, English; `in <code> <file>`: lines "number, tab, text" go in
- `review <code> <file>`: everything; `in <code> <file> --fixes`: only the lines to change
- `add <code> --name <own name> --dir ltr|rtl`: a new language
- `sync` (plugin only): a place for each key of `en.json` in each language file

## Limits

A log entry and what people write stay in the language they were written in. The pages for an invite and for people on a self-hosted board are in the board's language. Languages written from top to bottom are not supported. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.
