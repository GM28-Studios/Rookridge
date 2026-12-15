# Rookridge Chess

## Open offline

Download `index.html` and open it directly in a modern browser. The file includes the landscape, fonts, rules, and bot. Choose Play a Bot, Chess Variants, or Pass & Play. Board style and the most recent offline match are saved in the current browser when local storage is available. The 36 bot labels use 100-point increments from 100 to 3600 and are approximate difficulty labels.

## Put the game on GitHub Pages

1. Upload `index.html` to the root of your repository's `main` branch.
2. In your repository, open **Settings → Pages**. Set **Source** to **Deploy from a branch**, then select **main** and **/ (root)** and save.
3. Open the Pages URL GitHub shows you.

[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Run the room server

GitHub Pages serves the HTML. Run the included Node server on a host that supports a long-running Node process and persistent files. The server can also serve the game itself, so a separate Pages site is optional.

- Local testing with Node 20 or newer: open this folder in a terminal and run `npm start`, then visit `http://localhost:8787`. No dependency installation is needed.
- For remote friends, give the Node service a public HTTPS URL. On the host, set `ROOKRIDGE_DATA` to an absolute path on a persistent disk, for example `/data/rookridge-data.json`. Run one server instance per data file. The service honors the host's `PORT`.
- If using a separate GitHub Pages frontend, set `ROOKRIDGE_ORIGIN` on the Node host to the exact Pages origin, for example `https://your-user.github.io`. Omit the repository path and trailing slash. Everyone enters the same HTTPS address under **Connection settings** in **Play Online**, or in **Friend Standings**. You can also set `DEFAULT_SERVER` at the top of `app.js` and run `npm run build` to prefill it for everyone.
- Choose a display name and choose White, Black, or Random, and select **Create room**. The server generates a room code like `123-ABC`. Share the code or select **Copy invite link**. The invite opens the join screen with the room code and server already filled in. Your friend chooses a display name and selects **Join match**. Friends who want to watch can select **Spectate** without entering a name. The board updates roughly once per second.
- For standings, create or join a club from **Friend Standings** first. The host enters the club code in **Play Online** to start a rated room. A friend can join the club with its code first, or join through the room invite to enter the club and match together. Completed games adjust club Elo from an initial 1200. Your seat and standings identity use the same browser profile and site address you used to join.
- To reopen a room on the same browser, enter its code again. Its earlier seat is restored. Room records idle for 30 days are pruned when new rooms are created. Club scores persist separately.

## Rules and editing

Classic uses standard piece movement and automatically ends the match at threefold repetition or 50 moves without a pawn move or capture. Diagonal gives pawns a one-square diagonal step and straight-ahead capture, with bishops and knights swapping back-rank starting positions. Circular connects both ends of its sixteen sectors. The armies advance clockwise and counterclockwise, without castling or en passant.

Edit `page.html` for layout, `scene.js` for the landscape, `app.js` for the interface, and `engine.js` for the chess rules and bot. Run `npm run build` to regenerate the single HTML. Font notices are retained in the fonts folder and embedded in the standalone HTML.
