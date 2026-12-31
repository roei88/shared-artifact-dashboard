# Easter eggs

Small decorations that answer something a person just did. There are no timers, and live data from other people starts nothing. Source: `assets/src/js/20-eggs.js`.

The two dogs below are on when the config does not name `eggs`, and in the example configs. `"eggs": {}` turns them off: the page is then built without the engine and without the pictures, and the switch and the "run" button stay hidden.

## Ready to use

```json
"eggs": { "preset": "dogs" }
```

Two drawn dogs chase each other when a task is done, or after 5 quick clicks on the logo, and stand beside what the tour shows. The build puts their pictures (`assets/eggs/`) into the page, which grows by about 230 KB; nothing to upload. Rules of your own can stand beside the preset in `rules`, and they come first. An actor of your rules can name these pictures too: `{"img": "dog-black.webp"}`, `{"img": "dog-tan.webp"}`.

## Rules of your own

```json
"eggs": {
  "label": "Animations",
  "rules": [
    {"id": "shipped", "on": {"complete": "release"}, "scene": "parade", "actors": ["🚀", "🎉"]}
  ]
}
```

`label` is the text next to the on/off switch. The switch is kept per device. The "run" button plays the first rule of the list.

## Triggers (`on`)

One object, or a list of them (any one is enough).

- `{"change": "status", "to": "closed", "from": "fixed", "col": "items"}`: this person changed that field. `to` and `from` are optional and take a value or a list. `col` is `items` by default.
- `{"complete": "release"}`: this person closed the last open task of a version. When such a rule plays, `change` rules do not run for the same edit.
- `{"create": "items"}`: this person created a task.
- `{"click": "h1", "times": 3, "within": 600}`: clicks on a CSS selector. `times` is 1 by default; `within` is the longest gap between two clicks, in milliseconds.
- `{"type": "party"}`: a word typed outside a text field. Case does not matter; up to 24 characters.

`click` and `type` rules ignore `where`, `every` and `priority`, and every matching rule is tried.

## Keys of a rule

- `id`: name of the rule, unique. Used by "run", `once`, `every` and the diagnostics log.
- `on`: see above.
- `where`: conditions on the task, after the change: `{"sev": 2}` or `{"labels": ["ui", "api"]}`. All fields must match; in a list, one value is enough.
- `scene`: what is drawn, see below. Default `chase`; an unknown name also plays `chase`.
- `actors`: what moves. A string (emoji, image URL, data URL or a 32-hex asset id), or an object `{"img": "..."}`, `{"emoji": "..."}` or `{"text": "..."}` with optional `w` (width in pixels, default 110) and `faces` (`"left"` if the drawing looks left). Without actors: confetti in `burst`, `rain` and `rise`, a party popper in the others.
- `seconds`: how long, default 8. `burst` stops at 6 and `stamp` at 4.
- `size`: scale of the actors and pieces, default 1.
- `phone`: extra scale under 700 pixels of width, default 0.62.
- `count`: number of pieces in `burst`, `rain` and `rise`, default 26, at most 90.
- `colors`: confetti colours; the first one is also the colour of a text stamp.
- `shapes`: confetti shapes, `rect` and `circle`.
- `text`: the words of a `stamp`, instead of an actor.
- `opacity`: of the whole layer, default 1.
- `speed`: default 1. Used by `chase`, `burst`, `rain` and `rise`.
- `lag`: seconds between followers in `chase`, default 0.45.
- `hop`: height of the steps in pixels, default 14 (`chase`, `parade`).
- `tilt`: rocking in degrees, default 4 (`chase`, `parade`, `peek`).
- `path`: of `chase`: `winding` (default), `zigzag` or `lap`.
- `from`: where it enters. `chase`: `left`, `right` or `any` (default). `parade`: `right`, anything else is left. `peek`: `bottom`, `top`, `left`, `right` or `any`.
- `at`: `burst` and `stamp`: `screen` (default, the centre), `card` (the task that changed), `target` (what was clicked) or a CSS selector. `parade`: `top`, `bottom` or the middle.
- `reduced`: for people who asked their system for less motion. `skip` (default) plays nothing, `still` shows a still stamp. Any other value animates anyway: do not use one.
- `minWidth`: narrowest screen in pixels, default 0.
- `chance`: 0 to 1, default 1.
- `every`: play on each Nth matching event, counted on this device. Default 1.
- `cooldown`: seconds before the same rule plays again, default 0.
- `once`: `true` plays one time on this device.
- `priority`: when several rules match, the higher one wins, then the one with more `where` fields, then the earlier one.

## Scenes

- `chase`: the first actor leads, the others follow the same path, all leave by a side edge. `{"scene": "chase", "actors": ["🐕", "🐈"], "path": "lap"}`
- `parade`: all march once across the screen. `{"scene": "parade", "at": "bottom", "actors": ["🚀", "🎉"]}`
- `peek`: one actor looks in from an edge and goes back. `{"scene": "peek", "from": "bottom", "actors": ["👀"], "seconds": 4}`
- `burst`: pieces fly out of one point and fall. `{"scene": "burst", "at": "card", "count": 60}`
- `rain`: pieces fall from the top. `{"scene": "rain", "actors": ["⭐"]}`
- `rise`: pieces float up from the bottom. `{"scene": "rise", "actors": ["🎈"]}`
- `stamp`: lands on the card, stays and fades. `{"scene": "stamp", "text": "DONE", "at": "card"}`

## When nothing plays

One egg at a time, never in a hidden tab. The diagnostics log names the reason: `busy`, `hidden tab`, `turned off on this device`, `reduced motion`, `narrow screen`, `already shown once`, `cooldown` or `chance`.

"run" skips these checks except `busy` and `hidden tab`, so it animates also with the switch off or with less motion asked (`reduced: "still"` still gives the still stamp).
