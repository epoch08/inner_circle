# Inner Circle

A live party game about how well your friends really know each other.
Everyone opens the site on their phone, types the same **room name**, and plays together. No accounts, no app.

## What's in the game

- **Rooms by name.** Type any room name (like `BOYS TRIP`). The room remembers your crew forever: profiles, scores, history.
- **Fresh cards every game.** Before round one, everyone answers a few brand-new questions on their phones. The room remembers every question it has used and rotates through the whole bank before anything comes back.
- **A big bank.** Over 400 profile questions in 14 decks (pick, slider, ranking, free text), plus 120 "Most Likely To" prompts and 90 "Never Have I Ever" statements. Many are written for India: Desi Life, Filmi and Cricket, Foodie Wars, School and Hostel, Shaadi and Family, Online Life, Work and Money. The Spicy deck is off until the host switches it on, and stays PG-13.
- **9 round types.** Mind Reader, Majority Report, Who Said It, Rank Me, Two Truths One Lie, The Liar, Trait Check, Most Likely To, Never Have I Ever. The order is random every game.
- **Bets and power-ups.** Play it safe, go Bold (x2), or go All in (x3). Use Double, Shield and Peek. Three accurate guesses in a row earns a new power-up.
- **Crew layer.** All-time and monthly leaderboards, badges, a blind-spot map (who reads whom), the self-image gap (how you see yourself vs how the crew sees you), a time capsule of your old answers, and a daily question with streaks.
- **TV mode.** Open `/tv/YOUR ROOM` on a laptop connected to a TV for a big shared scoreboard.
- **Sound, reactions, dark mode.**

## Adding your own questions

Everything lives in `server/bank/`. Each file is a plain list. Open one, copy a line, change the words, save. Profile questions look like `['id', 'deck', 'pick', 'You version', 'Them version with {n}', ['A', 'B', 'C', 'D']]`. Use `slider` with `['low label', 'high label']`, `rank` with four options, or `free` with no options. Give every question a new unique id. "Most Likely To" prompts are in `likely.js` and "Never Have I Ever" statements in `never.js`.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 18 or newer.

```
npm install
npm start
```

Open http://localhost:3000. Friends on the same Wi-Fi can join at `http://YOUR-COMPUTER-IP:3000`.

## Put it online for free (about 10 minutes)

You need three free accounts: GitHub (to hold the code), Render (to run the server) and Upstash (to remember your crew's stats).

### Step 1. Put the code on GitHub

1. Sign in at github.com. Click **+** (top right) then **New repository**.
2. Name it `inner-circle`. Leave it Public or Private, either works. Click **Create repository**.
3. On the new empty repo page, click **uploading an existing file**.
4. Drag in everything from the unzipped project folder: the `server`, `public` and `test` folders, plus `package.json`, `package-lock.json`, `README.md`, `render.yaml` and `.gitignore`. Do not upload `node_modules` or `data` if you see them.
5. Click **Commit changes**.

### Step 2. Make the free database (so the leaderboard survives)

Render's free servers go to sleep after 15 minutes without traffic and lose any files they saved. A tiny free database fixes that.

1. Go to console.upstash.com and sign up (no credit card).
2. Open the **Redis** tab and click **Create Database**. Give it any name, pick the region closest to you, and choose the **Free** plan.
3. Open the new database. Find the **REST API** section and copy two values: the **URL** and the **Token** (they are labelled `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`). Keep this tab open for Step 3.

You can skip Step 2 and add it later. The game works without it, but all-time stats reset whenever the free server sleeps.

### Step 3. Run it on Render

1. Sign in at render.com. In the dashboard click **+ New** (top right) and choose **Web Service**.
2. Connect your GitHub account when asked, pick the `inner-circle` repo and click **Connect**.
3. Fill in the form:
   - **Language:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance type / Compute:** Free
4. Open **Advanced** (or the Environment Variables section) and add two variables, using the values from Step 2:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
5. Click **Deploy**. Wait until the log says your service is live.
6. Your game link is the `onrender.com` address at the top of the service page. Open it, make a room, and send the link to your friends.

### Good to know on the free plan

- After 15 minutes with nobody connected the server sleeps. The next person to open the link waits up to a minute while it wakes up. During a game, everyone's phone keeps it awake.
- If a game is running when the server restarts, that one game is lost. Profiles and stats are kept.
- Each player's browser also keeps a copy of their own profile, so even without the database a profile comes back the next time that person joins.

## How it works

- `server/` is a small Node server using the `ws` library. It runs every game, keeps score, and holds the rooms in memory.
- `public/` is the whole app: plain JavaScript, no build step.
- `server/bank/` holds the questions, one file per deck. `server/questions.js` joins them together.
- `test/sim.js` plays full games with simulated players. `test/ui.js` drives the real interface in Chrome and takes screenshots.

## Safety notes

Rooms are public by name: anyone who guesses the room name can walk in. Use a name your crew would not guess. There are no passwords or accounts. Player names are shown to the room, nothing else is collected.
