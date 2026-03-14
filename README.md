# KT-Player Preroll Ad Blocker(Firefox)

## AMO Signing Prep

Package the add-on as a zip that contains only the extension files:

```sh
zip -r build/ktplayer-preroll-adblock.zip manifest.json background.js
```

Then upload the zip to AMO for signing and download the signed XPI.

## Local Testing

Load the extension via `about:debugging` -> "This Firefox" -> "Load Temporary Add-on".

## Data Collection

This add-on does not collect or transmit any user data. It uses no analytics or tracking and does not sell or share user data.
