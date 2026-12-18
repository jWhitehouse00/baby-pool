# Baby pool

A betting page for a baby's arrival. The page is static (`docs/`, hosted free on GitHub Pages). Bets live in your Google Sheet, through a small Apps Script (`apps-script/Code.gs`).

## Connect the Google Sheet

1. Create a blank sheet at https://sheets.new.
2. Open **Extensions > Apps Script**, replace everything with `apps-script/Code.gs`, and save.
3. Choose `setup` in the toolbar, press **Run**, and approve access. Google warns that the app is unverified because you wrote it: choose **Advanced**, then continue.
4. **Deploy > New deployment > Web app**. Execute as **Me**, who has access **Anyone**. Copy the URL ending in `/exec`.
5. Paste the URL into `docs/config.js`.

If you change `Code.gs` later, use **Deploy > Manage deployments > Edit > New version** so the URL stays the same.

## Run the pool

- **Settings** tab: nickname, due date, closing date, stakes, questions to hide.
- **Guesses** tab: every bet. Delete a row to remove a bet.
- **Results** tab: fill in when the baby arrives. Entering the date closes betting and shows the leaderboard.

Anyone with the link can see names and bets. Keep the sheet itself private: it holds the keys that let people edit their own bets.

## Develop

`node dev/server.js` previews with made-up bets at http://localhost:4321 (add `--born` for the leaderboard). `node --test dev/test.js` runs the tests. Point values are in `docs/scoring.js`.
