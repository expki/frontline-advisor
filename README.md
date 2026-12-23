# Frontline Advisor for OpenFront (unofficial)

A Firefox add-on that adds these to openfront.io:

- **Yellow line on the troop bar:** attack when your troops reach it. It follows the target under your pointer and your chosen attack ratio.
- **Red line on the troop bar:** the fewest troops to keep home. With this many, no neighbouring player or nation could take more than a tenth of your land in one attack with three quarters of its army. The yellow line turns orange when attacking there would leave you below the red one.
- **Yellow mark on the ratio slider:** the attack ratio advised against that target. On empty land it is always 10%.
- **AUTO button beside the attack size:** keeps the slider at the advised ratio for whatever you point at. Moving the slider yourself, or with the hotkeys, turns it off.
- **Best targets now:** your neighbours by how much land your current attack size would take from each, with a note when their army is away or they are under attack. Click the title to fold it.
- **Interceptor count under the cursor:** how many enemy missiles can stop the atom or hydrogen bomb you are aiming.

It is a fan-made add-on, not made or endorsed by OpenFront. It only reads the game in your own browser. It sends nothing anywhere. It never attacks or builds for you: AUTO only moves your attack size slider. Section 6.5 of the OpenFront Terms of Service allows browser extensions like this one.

## Build

The game is a submodule in `openfront/`, following the `main` branch of the official repo. The add-on is built from its combat, flight and troop rules. It is about 1.2 GB, mostly maps.

```bash
git clone --recurse-submodules --shallow-submodules <this repo>
npm install
npm run build      # dist/frontline-advisor-<version>.zip and dist/firefox
npm run build:dev  # dist/dev, which also runs on localhost
npm run check      # types, tests and build
```

## Install

- **To try it:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `dist/firefox/manifest.json`. It is gone after a restart.
- **To keep it:** normal Firefox only keeps signed add-ons. Upload the zip at https://addons.mozilla.org/developers/ and pick "On your own" for a private signed file, or "On this site" to list it publicly. Mozilla asks for the source because the script is bundled: give them this repo, with the submodule, and the build command above.

## When the game updates

The add-on draws its own layer and does not replace any of the game's files.

- It finds the running game by what its objects can do, not by where they are stored.
- Troop growth, troop caps, SAM range and reload, and nuke speed come from the running game, so balance changes apply at once.
- The combat formula, SAM missile speed and SAM targeting distance are built in, because the page does not expose them.
- A feature that stops working hides itself and writes one warning to the browser console. The others carry on.

To catch up with a new version of the game:

```bash
npm run update-game  # newest game code, then types, tests and build
```

The tests compare the interceptor count with the game's own simulation, and check that the game still has everything the add-on reads. If they pass, raise the version in `static/manifest.json`, build, and commit the new submodule version. `main` can be ahead of the live site, so a rule may change here a little before it does there.

## License

AGPL-3.0-only, like the game. © OpenFront and Contributors. Anyone you give the add-on to must be able to get its source.
