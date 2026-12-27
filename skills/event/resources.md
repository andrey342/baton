# The run's resources

Read by the coordinator from `/baton:event`, and by `/baton:run` at the launch, when the state's `resources` is not empty and a part that `uses` one starts, or a worker's call needs one. PLUGIN is the plugin folder that skill names, and its rules hold here.

## Resources

What only one session may use at a time (D11 of 0.3, D-95): `state.resources`, the profile's `resources` as the proposal copied them, each `"exclusive"` (one holder: the Docker stack, computer use, a Playwright profile) or a pool, the list of its items (`["playwright", "builtin"]`: one item per holder, a browser each). A part's `uses` names the ones it needs (its `**Uses:**` line, or the map's). `state.locks` holds who has each, `{ "<name>": [{ holder, item, at, lent }] }`, and only `state.mjs` writes it, from the events below: `set` and `push` may not touch it. A run without resources (`{}`, or a state before 0.5 with none) skips this section.

**Where the sessions compete, and where they do not.** The parts run one at a time, so two parts never hold a resource together. `baton:worker` works while the run waits for its answer, in this turn or until its notice (the check after a long wait uses none), so a part never waits for the worker either. The one case is a pause **inside** a part (`waiting.inside`, the `plan-pause` row): the part's session is stopped there with the resource in hand (a browser and its tabs, the stack it started), and the worker does the pause's work. Waiting for the part's `done` would lock both, the part waiting for the pause and the pause for the worker; so the part lends the worker what it holds, and gets it back before it goes on. Nothing else competes:
- the close's `FIX-<n>` parts: the close waits for them (`close.md`), and they are parts like the others, one at a time;
- a part done in a subagent of this chat: its prompt names what the part holds, as a session's start message does;
- sessions opened ahead (`openAhead`): they do nothing until their start message, which goes out after the previous part's `done`;
- the final review's auditors in parallel (`implementer.md`, «The final review», step 2): subagents of one session, which deals out a pool's items among them itself. No part holds anything then, so the message that starts the final review names each pool's items: "Pools for your auditors: <name>: <items>".

So `waiting.kind: "resource"` is never used, and `state.mjs` refuses it in a state of 0.5: a holder in the way is a release missed, and the script names it.

**A part takes and releases** with its own events. The `launch`, `next` or `reopen` that starts it takes every resource of its `uses`. An exclusive one no one holds is taken outright; for a pool, this chat picks the item, the pool's first one that `state.locks` shows free, and writes it as `items` in that event, `{ "<pool>": "<item>" }`, so the script refuses an item already held. The part's `done` releases them all. STATE prints who holds what (`locks`, e.g. `{ "docker-stack": ["B"], "browser": ["B:playwright"] }`), and the line names a pool item given.

**The part's start message names its items, never the brief**, which is one for the whole plan. Every message or prompt that starts a part (the `start_session` prompt, a start message, a replacement's, a live session's, a FIX's) carries, when the part uses resources, after its sentence on what is out of scope, "Resources for this part: <name> (exclusive)[ · <pool>: <item>]. Use only these; a pool's other items are another session's." A part's `uses` with no pool needs only the names.

**The worker** (`supervisor.md`, "Work at a pause"; "The pause worker's call" in `stops.md`) holds what its work needs, from the run's resources the work's text or commands name, until its answer is decided:
- **at a pause inside part X**, for a resource X holds: in the write before the call, `lock` `{ "lend": "<name>", "from": "<X>", "pause": "<id>" }` (an exclusive resource, or X's own item when the pool has no free one); the script takes it only while X is the part at work and the pause is one of X's `pauses`;
- **any other resource**, at any pause: `lock` `{ "take": "<name>", "by": "worker" }` (with `"item"` for a pool: the first free one, so a pool gives the worker an item other than the part's);
- its prompt names them, "Resources: <name> (lent by part <X>, stopped at <id>)[ · <pool>: <item>]. Use only these.";
- **when it answers**, whatever it says, in the next write: `{ "recover": "<name>", "by": "<X>" }` for each loan and `{ "release": "<name>", "by": "worker" }` for each take. A loan is recovered **before «Go on past» goes to the part** (the person's answer or the delegation's message): the script refuses any event that counts a message (`sent`) while something is lent, and the part's `done` with a loan out. Recovering in the same event as the message is enough.
- a worker's work that needs an exclusive resource a part holds when that part is not stopped at a pause inside it waits for that part's `done`, and the line says so; it is never sent with the resource in someone else's hands.
