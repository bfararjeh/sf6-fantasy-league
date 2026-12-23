/** @type {string[]} */
export const BANNER_FLAVOUR = [
	'Improving is unfair to casual players.',
	'Fuudo has it in the goggles.',
	'Probably.',
	'Holy cornball fantasy league.',
	"What's the point of attacking if my opponent can just parry?",
	'Stop block spamming.',
	'You only won because I lost.',
	'My dog ate my ethernet cable.',
	'Is it halal to eat Kimberly can mixups before iftar?',
	'Really enjoying this new street.  fighter6 character.         , sagat',
	"Hi everyone, my name is andre jay and I'm a big fat knob head.",
	'I did what I was supposed to do, why am I not happy...',
	'who wad your opp again',
	'oh mein gott zis season is full of throwenloopen',
	"Take JP and put him in any other fighting game and he'll be top tier.",
	'When u chopped and yo hoe goin and u still buns at the game.',
	'My body is a machine that turns -3 into mash perfect parry.',
	'"It\'s my first game on" son or "I\'ve already played too long today" daughter.',
	'When you provoke the white boy',
	'Why does Guile say "no holding back" during his level 3 despite being a charge character? Is he stupid?',
	'How to Approach a Women Who is Holding Down Back When She has Both a Fireball and an Invincible Flashkick.',
	'Can you teach me the fundamentals.',
	"Good ol' rock, nothing beats that!",
	'Wanna learn to do an infinite?',
	'Fighting game its something so great',
	'Just pick a top tier',
	'GG, well played. You just need to work on your combos, movement, blocking, neutral, aggression, punishes, conversions, air combos, DPs, rever',
	"You don't directly drink the water from the sink because you think it is dirty, then you don't eat the apple until it cleaned, but you will eat the apple after you clean it by the sink water. You understand?",
	"PUNK, WHAT'RE YOU STANDING UP FOR?",
	'LIGHT PUNCH, MEDIUM PUNCH, LIGHT KICK, HEAVY PUNCH, HOLD DIAGONAL WHICHEVER WAY YOU FUCKIN GOING',
	'Dualsense Wireless Controller disconnected',
];

/** @type {Record<'fararjeh' | 'nabil', string>} */
export const CREDITS_BIOS = {
	fararjeh:
		"Me, the dev guy, the guy whose name is plastered probably a little too much all over this app. This app is my love letter to the FGC. 4 months in development, I'm proud of how it's turned out. There's likely to be bugs and glitches, but overall? A pretty polished product if I do say so myself. If the reception is good, I'll continue working on the app and upadting it to be ready for next season. Future plans include JP localisation, a web or perhaps mobile port, and multiple leagues per account. But that's all in the future. If you would like to support me, you can check out the github repository for the project and give it a star. Thank you for downloading this app, I really hope you enjoy!",
	nabil:
		"This app would not exist without Nabil. Chief Creative Officer was sort of a running gag I had with how much advice I'd ask him for. I've given him that title simply because not a single aesthetic change went into this app without his guidance. Constantly giving me ideas and advice, without Nabil this app would look still look like a Windows 10 application. Not to mention helping test, finding little nitpicks, and going out of his way to help me make the app as good as it can be. Thank you Nabil, your help has meant the world to me!",
};

export const HOME_YAP = [
	'Welcome to the first ever Street Fighter 6 Fantasy League! Create leagues with you and up to 5 friends, draft your dream teams of 5 players, and keep an eye out throughout the season to see who comes out on top!',
	'Head on over to the "League" page to create a league or join one using a League ID. Once you\'re in your league, wait for all your friends to join then the league owner can set the draft order and begin the draft. This fantasy league uses a snake draft; with an order like "Alice, Bob, Charlie", the draft will go "Alice, Bob, Charlie, Charlie, Bob, Alice".',
	'Once the draft is over and you and all your leaguemates have created your dream teams, it\'s time to wait! You can check out the list of scoring events on the "Events" page, and after each event the scores will be updated for you and your league! You can check out your own standings in the "League" page, or your league\'s standings in the "Leaderboards" page, where you can also view the global player pool and global stats.',
	"This app is still in early development, and I'm working alone! There may be bugs, but I ask you kindly for your patience. Thank you for downloading, I hope you win!",
];

/** @type {Record<string, { title: string, lines: string[] }>} */
export const HELP_CONTENT = {
	home: {
		title: 'Home',
		lines: [
			'This is the home page!',
			'The footer below takes you to each of the individual views, where this help button will also change to describe those pages. Some views also have a refresh button, which is necessary to get the latest information. The settings button and logout button are pretty self-explanatory.',
			'Also, you can change your avatar! Keep it clean, I can see them all...',
		],
	},
	league: {
		title: 'Leagues',
		lines: [
			"Welcome to the league view! Here, you can create and join leagues, configure your draft, start the draft, and begin lining up your rosters. This view also let's you check out your league's history as well as a league chat. This page is live! Everything from forfeit updates, to draft notifications, and chat messages will appear in realtime. If details fail to load however, the refresh button in the header will trigger a manual refresh of all information.",
			'The owner of the league has control over certain settings. The owner is the one who assigns the draft order, sets the forfeit for the loser(s?), and begins the draft. The owner cannot kick people out of the league, and cannot leave a league while people are in it. The code in the upper right is your league ID, share it wisely as anyone will be able to join!',
			"Once the draft has started, you can view the next player to pick on the right hand sidebar. When it's your turn to pick you'll be notified via a sound and the view changing. You'll have to name your team first, but after that you can draft players as you please. Your league will use a snake draft. Meaning, if the draft order is A-B-C, then the draft turns will go A-B-C-C-B-A. This balances the order a little, so starting last isn't entirely a bad thing.",
			"Once the draft has been complete, this page will change to reflect your team. You'll be able to view stat breakdowns for all of your players, present and former, aas well as switch back to the league chat as you please.",
			'Good luck, and happy drafting!',
		],
	},
	leaderboards: {
		title: 'Leaderboards',
		lines: [
			"The leaderboards page is where you can find the rankings for your league. You can see who is ahead, who's in the danger zone, and everyone in between. Teams shown are the current lineups, with former players being noted underneath.",
			'From this page you can also access the global stats page and the player pool page.',
		],
	},
	players: {
		title: 'Player Pool',
		lines: [
			"These are all the players available to sign onto your teams! Clicking on any of these players will take you to a stat breakdown showing how they've performed over the season.",
			"The current player pool was decided through a mix of CPT 12 final standings, as well as some friends. As events play out, more players will be added to the pool, so if anyone pops up and starts winning everything, you'll have a chance to claim him!",
			"Want to be part of the app? Let me know! If you're good enough, and have a nice photo, I'll slot you right in!",
		],
	},
	globals: {
		title: 'Global Stats',
		lines: [
			'This is the global stats page. Take a look at the best team globally, as well as other random stats like most/least picked players and points by region.',
		],
	},
	events: {
		title: 'Events',
		lines: [
			'This here is the events view. You can take a look at all events that count towards the fantasy league, including past, live, and future events. You can also check out all the players who have qualified for Capcom Cup 13! The timeline below also highlights the month the current event takes place in, and you can use it to jump to any month with an event taking place',
			'For each event, there\'ll be "All", "Me", and "League" standings. These standings show the overall top 64/32/8 for the event, how many points your team scored, and how many points you and all your leaguemates scored.',
			'There are different tiers of events and different point distributions for each. You can check these out in detail on the FAQs page, found in the settings.',
		],
	},
	qualified: {
		title: 'Qualified Players',
		lines: [
			'These are all the players qualified for Capcom Cup 13.',
			"When're we seeing you here?",
		],
	},
	trades: {
		title: 'Trades',
		lines: [
			"This is the trades page. If no trading window is active, you'll see a countdown to the next one, as well as a list of all the windows throughout the year. Be ready, because the second the countdown hits 0, the trading window is open, and players can trade with each other or the open pool at the leisure! During a trading window, each player gets 2 total trades. These trades can be manager to manager (within your league) or manager to market.",
			"Manager to manager trades are subject to both parties agreeing: you can send as many requests as you want, and accept/reject any incoming request you receive. Be warned, If you send too many requests and 2 get accepted, you'll be out of trades with no going back! So make sure you mean your requests. Manager to pool trades are a little different. They're first come, first served: any player not claimed by any team is free for signing at any point during the trade window. If you're racing for a specific player, let's hope your internet is fast!",
			'Lastly, you can also take a look at the trade history. This shows all trades that have taken place in the league from every window.',
			'Happy trading!',
		],
	},
};
