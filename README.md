# Purrgrammer

> vscode-pets doesn't care about you. she does.

a pixel cat who lives in your bottom panel and reacts to your actual work. she is not decorative. she is watching.

my code has zero bugs. i ate them.

## what it is

a cat in a panel. that part is normal. the abnormal part:

- **your errors become bugs.** real pixel bugs, in her panel, one per error in your problems tab. warnings hatch smaller, slower ones. she hunts them. she pounces. the pouncing does nothing — only you fixing the actual error kills the bug. she is aware of this arrangement and has decided not to discuss it.
- **fixed an error?** the red dead bug remains for collection and a bright yellow trophy falls from above. she carries both to the front of the panel, one absurd delivery at a time. the pile grows all session. the pile is for you. you're welcome.
- **committed?** a treat falls from the sky. sometimes this triggers zoomies. science cannot say when.
- **saved a file with no problems in it?** one slow blink, directly at you. this is the highest honor she gives. it is not negotiable and it cannot be earned twice in a row on purpose.
- **stopped typing for a while?** she naps. a tiny sleeping cat appears in your gutter, on the line where you gave up. when you come back she wakes up annoyed, moves somewhere else, and pretends it never happened.
- **ci red on your default branch?** claws out. back arched at the edge of the panel until you fix the pipeline. she does not accept explanations about flaky runners.

## install

1. install from the marketplace, or `npm install && npm run build` and hit F5 if you're the hands-on type
2. open the **Purrgrammer** panel (bottom, next to your terminal — she chose the neighborhood, not me)
3. that's it. the grey cat is poppy. she came with the software. she thinks the software came with her.

## adopting

poppy is the default: grey british shorthair, purple collar, permanently unimpressed. if you would rather answer to a different cat:

run **`Purrgrammer: adopt a cat`** from the command palette. you will be asked for:

- **a name** — choose carefully, she will outlive your side projects
- **a coat** — grey, orange, tabby, tuxedo, calico, void, or white
- **a personality** — dramatic, aloof, anxious, or feral. this changes how fast she reacts to events and how the status bar phrases her mood. aloof cats react one beat late, on principle. dramatic cats were already reacting before the thing happened.

the status bar shows `{name}: {mood}` at all times. host-derived moods are: purring, hissing, hairball, nap mode, and claws out. zoomies remain a transient panel animation after a commit. clicking the status bar summons her panel, which she permits.

## how it works

honestly, and only with official vs code apis:

- **diagnostics** (`languages.onDidChangeDiagnostics`) become bugs. she never reads your code. she reads your consequences.
- **saves** (`workspace.onDidSaveTextDocument`) checked against that file's diagnostics for the slow blink
- **typing** (`workspace.onDidChangeTextDocument`) is only used as a "someone is alive" signal for idle detection. no content is read, stored, or sent anywhere. no keylogging. she does not care what you type, only that you are typing
- **commits** via the built-in git extension's read-only api. she watches HEAD change. she touches nothing
- **ci** is off by default. if you give her a github token (`Purrgrammer: set github token`), she polls the github actions api for your default branch about once a minute. that is the only network call in the entire extension, and it does not exist until you opt in

she is read-only. she observes and judges. she does not help. she will never modify your files, your git state, or your settings. no telemetry, ever. what happens in the panel stays in the panel.

## configuration

| setting | default | what it does |
| --- | --- | --- |
| `purrgrammer.idleMinutes` | `10` | minutes of silence before she naps |
| `purrgrammer.ci.pollSeconds` | `60` | how often she checks github actions (only after you set a token) |

commands:

| command | what it does |
| --- | --- |
| `Purrgrammer: adopt a cat` | the adoption paperwork |
| `Purrgrammer: look at the cat` | focuses her panel |
| `Purrgrammer: set github token (ci watching)` | opts in to ci watching. token goes to vs code secret storage |
| `Purrgrammer: forget github token` | opts back out. she stops watching the pipeline immediately |

## about the developer

purrgrammer is part of the meowOS platform. poppy is a junior developer at meowOS. she is doing her best. do not ask her about promotion timelines.
