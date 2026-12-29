# FAQs

## **What is this app?**

This application is a Street Fighter 6 Fantasy League creator. You and up to 4 friends can all set up a fantasy league amongst yourselves, create a team of your favourite players, and watch your team score throughout the season as events come and go. For those who don't know, a "Fantasy League" is a fictional league that takes place over the course of a real season. In this "league" different players can make different "fantasy" teams that consist of their favourite pros - or the pros they think will win the most. Then, after each real event in the season, that event's results are used to determine how well your fantasy team did! If you've ever bet on players to win certain matches, just imagine that: but over the entire season.

Furthermore, you and your friends can decide on a forfeit for the loser: or come up with your own rules outside of the system. This app simply serves as an easy way for you and all your friends to keep track of your teams as opposed to complicated spreadsheets (which is how this all started).

The app is solely developed by me: it won't be perfect, small bugs always show through the cracks, but I'll keep pushing new releases to incrementally make the user experience better, and hopefully by the end of the season, the entire SF6 community will have their own fantasy team!

## **So how does it work?**

Before anything, you'll need a username, email, and password to sign up, which can all be done on the signup page. Passwords aren't stored, and you can request a password reset whenever should you lose access.

To start, head on over to the league page where you can either create a league or join an existing one via a code your friends can share with you. You can join as many leagues as you like: leagues have a maximum capacity of 5 people, and whoever creates the league will be the league owner. The owner is the one responsible for setting the draft order, writing down the forfeit, and calling for the draft to begin. Once you and all your friends are in a league, you can set up a draft order however you please (FT1 random select perhaps?) and begin the draft. Once the draft has started, no players may leave or join, and once a draft is over, the league is locked entirely. Should someone join your league you'd like to remove, or you've messed up the draft order, you can both kick players before the draft starts, and reset drafts before the draft finishes.

During the draft, users will pick players in a snake draft order, that is:

- A -> B -> C -> C -> B -> A -> A -> B -> ...

Player picks are exclusive, and the draft format has been selected with this in mind. Even if you go last, you'll get two picks in a row. Once each team has 5 players, the draft is complete and the league begins! From the moment of your draft completion, every scoring event will add points to the players within your league, and by the end of the season, whichever team has the most points wins! Keep in mind that to begin updating scores your league must all fill out their teams. Should you keep teams empty, it'll effectively act as if you haven't started the league at all. If you start a league after a couple of events, nothing will be missed. The only caveat being that those past events will not be counted towards you or any of your leaguemates scores.

Scores will be updated until the season ends with Capcom Cup. At that point, the app will transition into a post-season mode, where only scores can be viewed with no new leagues able to be created. The post season will last until the next season starts, reopening league creation and starting the cycle anew.

## **How does scoring work?**

After any event displayed in the events tab, points are awarded to the top 64/32/8 players of that event based on whether it was a tier 1/2/3 event. The event list will grow throughout the season as tournaments are announced, but they fit into three main categories: CPT tournaments, Big majors, and World Warrior Finals. Tier 1 events are the big ones: almost exclusively CPT circuit tournaments with the exception of some big ones (think 1000+ entrants). Tier 2 events aren't CPT, but will still boast solid competition, think your city's annual major. Tier 3 events comprise mainly of World Warrior Regional Finals, and maybe other minor events.

Points are awarded to a different top cut of players per the tier: some tier 3 events don't even have 64 players, and placing 48th in a tier 2 event with 100 players won't give you any points. These were all intentional balance decisions, as well as the exclusion of all WW qualifier events. The inclusion of 5 WW qualifiers and then a regional final would likely promote a strategy where you pick players who dominate their region: not fun for anyone!

You can take a look at the distribution tables below:

| Position  | Tier 1 | Tier 2 | Tier 3 |
| --------- | ------ | ------ | ------ |
| 1         | 125    | 75     | 25     |
| 2         | 80     | 40     | 20     |
| 3         | 70     | 35     | 15     |
| 4         | 60     | 30     | 10     |
| 5 (tied)  | 50     | 25     | 5      |
| 7 (tied)  | 40     | 20     | 3      |
| 9 (tied)  | 30     | 15     |        |
| 13 (tied) | 20     | 10     |        |
| 17 (tied) | 10     | 5      |        |
| 25 (tied) | 6      | 1      |        |
| 33 (tied) | 4      |        |        |
| 49 (tied) | 1      |        |        |

Once event standings are live and updated, all players in your team will score based on how they placed. If your lineup ends up all in the top 8 of Evo for example, you'll be raking in the big bucks. Often, lesser known players make these top cuts. These players will be visible but not draftable, for simplicity's sake. So if you want to see your face in the app, you better get to winning!

Capcom Cup is the only non standard event. It scores as a tier 1 event does, with an additional 50 points awarded to every player that qualified.

## **How does trading work?**

At pre-determined points throughout the season, trade windows will open at midnight UTC. You can keep an eye on the trade window schedule via the app, as well as note when the next one is live. These will last two days, starting and ending at midnight, and allow you to trade players within your team. You may trade up to 2 players during each trade window, and you can trade them with your leaguemates or with the open player pool. If two people want the same player and they're in the open market, then it's simply first come, first serve!

In regards to scoring:

- Trading a player will not get rid of the points they scored previously
- Receiving a player will not grant you the points they scored previously

Let's say two players, `MenaRD` and `Blaz`, score `51` and `43` points respectively from the season start, then a trade window opens. If `MenaRD` is already on your team and you swap him out for `Blaz`, you'll keep those points `MenaRD` scored, but you won't gain those points `Blaz` scored while he was not playing for you. This is of course designed this way in the interest of fairness and to allow strategy. If `Leshar` wins the first CPT event and qualifies for the cup, do you really wanna keep him around?

## **I messed up, and want to change my league!**

You may reset a draft at any given point before completion, and you may also kick players before the draft begins. Unfortunately, once the draft is over, your league will be locked, and you'll be unable to modify it. 

## **The scores are incorrect.**

If you happen to catch scores incorrect: fear not. All event standings are managed via the server. That means, regardless what you might see on your app, full control of the season lies within my hands, and so mistakes can be amended without issue.

## **The app is free, right?**

This app is free and always will be!

## **What data do you store/collect?**

Email addresses and usernames are stored, obviously, to allow logins. Profile pictures will also be visible to me and everyone on the app via the global leaderboards - so keep it clean (or just draft a bad team). Other than that, no user data is stored/saved.

## **I found a bug, or want to request a feature!**

If you believe to have found a bug or would simply like to request a feature, head on over to `https://github.com/bfararjeh/sf6-fantasy-league/issues` and open a request. I'm only one man, but I'll get on it as soon as possible!
