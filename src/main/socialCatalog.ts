// Каталог бейджей, значков сервера и иконок тега. Ассеты лежат в assets/badges.
export type BadgeDef = { id: string; label: string; group: string; asset: string; kind: string };

export const BADGES: BadgeDef[] = [
  {
    "id": "uc_admin",
    "label": "Администратор",
    "group": "uclient",
    "asset": "assets/badges/uclient/admin.svg",
    "kind": "user"
  },
  {
    "id": "uc_developer",
    "label": "Разработчик",
    "group": "uclient",
    "asset": "assets/badges/uclient/developer.svg",
    "kind": "user"
  },
  {
    "id": "uc_youtuber",
    "label": "Ютубер",
    "group": "uclient",
    "asset": "assets/badges/uclient/youtuber.svg",
    "kind": "user"
  },
  {
    "id": "uc_prime",
    "label": "Prime",
    "group": "uclient",
    "asset": "assets/badges/uclient/prime_subscribtion.svg",
    "kind": "user"
  },
  {
    "id": "uc_prime_creators",
    "label": "Prime for Creators",
    "group": "uclient",
    "asset": "assets/badges/uclient/prime_forcreators_subscribtion.svg",
    "kind": "user"
  },
  {
    "id": "uc_undefined_team",
    "label": "Undefined Team",
    "group": "uclient",
    "asset": "assets/badges/uclient/undefined_team.svg",
    "kind": "user"
  },
  {
    "id": "discord_staff",
    "label": "Discord Staff",
    "group": "discord",
    "asset": "assets/badges/discord/discord-staff.svg",
    "kind": "user"
  },
  {
    "id": "discord_partner",
    "label": "Partner",
    "group": "discord",
    "asset": "assets/badges/discord/discord-partner.svg",
    "kind": "user"
  },
  {
    "id": "discord_mod",
    "label": "Moderator Programs Alumni",
    "group": "discord",
    "asset": "assets/badges/discord/discord-mod.svg",
    "kind": "user"
  },
  {
    "id": "discord_mod_old",
    "label": "Discord Mod (legacy)",
    "group": "discord",
    "asset": "assets/badges/discord/old-discord-mod.svg",
    "kind": "user"
  },
  {
    "id": "hypesquad",
    "label": "HypeSquad Events",
    "group": "discord",
    "asset": "assets/badges/discord/hype-squad-events.svg",
    "kind": "user"
  },
  {
    "id": "hypesquad_bravery",
    "label": "HypeSquad Bravery",
    "group": "discord",
    "asset": "assets/badges/discord/hype-squad-bravery.svg",
    "kind": "user"
  },
  {
    "id": "hypesquad_brilliance",
    "label": "HypeSquad Brilliance",
    "group": "discord",
    "asset": "assets/badges/discord/hype-squad-brilliance.svg",
    "kind": "user"
  },
  {
    "id": "hypesquad_balance",
    "label": "HypeSquad Balance",
    "group": "discord",
    "asset": "assets/badges/discord/hype-squad-balance.svg",
    "kind": "user"
  },
  {
    "id": "hypesquad_balance_gold",
    "label": "HypeSquad Balance (gold)",
    "group": "discord",
    "asset": "assets/badges/discord/golden-hype-squad-balance.svg",
    "kind": "user"
  },
  {
    "id": "hypesquad_balance_koth",
    "label": "HypeSquad Balance (KotH)",
    "group": "discord",
    "asset": "assets/badges/discord/koth-hype-squad-balance.svg",
    "kind": "user"
  },
  {
    "id": "bug_hunter",
    "label": "Bug Hunter",
    "group": "discord",
    "asset": "assets/badges/discord/discord-bug-hunter-green.svg",
    "kind": "user"
  },
  {
    "id": "bug_hunter_gold",
    "label": "Golden Bug Hunter",
    "group": "discord",
    "asset": "assets/badges/discord/discord-bug-hunter-gold.svg",
    "kind": "user"
  },
  {
    "id": "early_supporter",
    "label": "Early Supporter",
    "group": "discord",
    "asset": "assets/badges/discord/discord-early-supporter.svg",
    "kind": "user"
  },
  {
    "id": "active_developer",
    "label": "Active Developer",
    "group": "discord",
    "asset": "assets/badges/discord/active-developer.svg",
    "kind": "user"
  },
  {
    "id": "verified_bot_dev",
    "label": "Early Verified Bot Developer",
    "group": "discord",
    "asset": "assets/badges/discord/discord-bot-dev.svg",
    "kind": "user"
  },
  {
    "id": "nitro",
    "label": "Nitro",
    "group": "nitro",
    "asset": "assets/badges/discord/discord-nitro.svg",
    "kind": "user"
  },
  {
    "id": "nitro_basic",
    "label": "Nitro Basic",
    "group": "nitro",
    "asset": "assets/badges/discord/discord-nitro-basic.svg",
    "kind": "user"
  },
  {
    "id": "nitro_old",
    "label": "Nitro (legacy)",
    "group": "nitro",
    "asset": "assets/badges/discord/old-discord-nitro.svg",
    "kind": "user"
  },
  {
    "id": "automod",
    "label": "AutoMod",
    "group": "discord",
    "asset": "assets/badges/discord/automod.svg",
    "kind": "user"
  },
  {
    "id": "supports_commands",
    "label": "Supports Commands",
    "group": "discord",
    "asset": "assets/badges/discord/supports-commands.svg",
    "kind": "user"
  },
  {
    "id": "orb",
    "label": "Orb",
    "group": "discord",
    "asset": "assets/badges/discord/orb.svg",
    "kind": "user"
  },
  {
    "id": "quest",
    "label": "Quest",
    "group": "discord",
    "asset": "assets/badges/discord/quest.png",
    "kind": "user"
  },
  {
    "id": "premium_bot",
    "label": "Premium Bot",
    "group": "discord",
    "asset": "assets/badges/discord/premium-bot.png",
    "kind": "user"
  },
  {
    "id": "last_meadow",
    "label": "Last Meadow",
    "group": "discord",
    "asset": "assets/badges/discord/last-meadow.png",
    "kind": "user"
  },
  {
    "id": "username",
    "label": "Username",
    "group": "discord",
    "asset": "assets/badges/discord/username.png",
    "kind": "user"
  },
  {
    "id": "old_partner",
    "label": "Partner (legacy)",
    "group": "discord",
    "asset": "assets/badges/discord/old-discord-partner.png",
    "kind": "user"
  },
  {
    "id": "boost_1",
    "label": "Server Boost 1",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-1.svg",
    "kind": "user"
  },
  {
    "id": "boost_2",
    "label": "Server Boost 2",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-2.svg",
    "kind": "user"
  },
  {
    "id": "boost_3",
    "label": "Server Boost 3",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-3.svg",
    "kind": "user"
  },
  {
    "id": "boost_4",
    "label": "Server Boost 4",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-4.svg",
    "kind": "user"
  },
  {
    "id": "boost_5",
    "label": "Server Boost 5",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-5.svg",
    "kind": "user"
  },
  {
    "id": "boost_6",
    "label": "Server Boost 6",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-6.svg",
    "kind": "user"
  },
  {
    "id": "boost_7",
    "label": "Server Boost 7",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-7.svg",
    "kind": "user"
  },
  {
    "id": "boost_8",
    "label": "Server Boost 8",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-8.svg",
    "kind": "user"
  },
  {
    "id": "boost_9",
    "label": "Server Boost 9",
    "group": "boosts",
    "asset": "assets/badges/discord/boosts/discord-boost-9.svg",
    "kind": "user"
  },
  {
    "id": "sub_bronze",
    "label": "Bronze",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/bronze.svg",
    "kind": "user"
  },
  {
    "id": "sub_silver",
    "label": "Silver",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/silver.svg",
    "kind": "user"
  },
  {
    "id": "sub_gold",
    "label": "Gold",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/gold.svg",
    "kind": "user"
  },
  {
    "id": "sub_platinum",
    "label": "Platinum",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/platinum.svg",
    "kind": "user"
  },
  {
    "id": "sub_diamond",
    "label": "Diamond",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/diamond.svg",
    "kind": "user"
  },
  {
    "id": "sub_emerald",
    "label": "Emerald",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/emerald.svg",
    "kind": "user"
  },
  {
    "id": "sub_ruby",
    "label": "Ruby",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/ruby.svg",
    "kind": "user"
  },
  {
    "id": "sub_opal",
    "label": "Opal",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/opal.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_bronze",
    "label": "Bronze (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/bronze.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_silver",
    "label": "Silver (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/silver.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_gold",
    "label": "Gold (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/gold.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_platinum",
    "label": "Platinum (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/platinum.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_diamond",
    "label": "Diamond (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/diamond.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_emerald",
    "label": "Emerald (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/emerald.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_ruby",
    "label": "Ruby (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/ruby.svg",
    "kind": "user"
  },
  {
    "id": "sub_legacy_fire",
    "label": "Fire (legacy)",
    "group": "subscriptions",
    "asset": "assets/badges/discord/subscriptions/legacy/fire.svg",
    "kind": "user"
  },
  {
    "id": "age_seed",
    "label": "Seed",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/seed.svg",
    "kind": "user"
  },
  {
    "id": "age_sprout",
    "label": "Sprout",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/sprout.svg",
    "kind": "user"
  },
  {
    "id": "age_bud",
    "label": "Bud",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/bud.svg",
    "kind": "user"
  },
  {
    "id": "age_sapling",
    "label": "Sapling",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/sapling.svg",
    "kind": "user"
  },
  {
    "id": "age_blossom",
    "label": "Blossom",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/blossom.svg",
    "kind": "user"
  },
  {
    "id": "age_redwood",
    "label": "Redwood",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/redwood.svg",
    "kind": "user"
  },
  {
    "id": "age_sequoia",
    "label": "Sequoia",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/sequoia.svg",
    "kind": "user"
  },
  {
    "id": "age_bristlecone",
    "label": "Bristlecone",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/bristlecone.svg",
    "kind": "user"
  },
  {
    "id": "age_stromatolite",
    "label": "Stromatolite",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/stromatolite.svg",
    "kind": "user"
  },
  {
    "id": "age_primordial",
    "label": "Primordial",
    "group": "account-age",
    "asset": "assets/badges/discord/account-age/primordial.svg",
    "kind": "user"
  },
  {
    "id": "time_recreational",
    "label": "Recreational",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/recreational.svg",
    "kind": "user"
  },
  {
    "id": "time_casual",
    "label": "Casual",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/casual.svg",
    "kind": "user"
  },
  {
    "id": "time_committed",
    "label": "Committed",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/committed.svg",
    "kind": "user"
  },
  {
    "id": "time_seasoned",
    "label": "Seasoned",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/seasoned.svg",
    "kind": "user"
  },
  {
    "id": "time_dedicated",
    "label": "Dedicated",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/dedicated.svg",
    "kind": "user"
  },
  {
    "id": "time_serious",
    "label": "Serious",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/serious.svg",
    "kind": "user"
  },
  {
    "id": "time_devoted",
    "label": "Devoted",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/devoted.svg",
    "kind": "user"
  },
  {
    "id": "time_ironclad",
    "label": "Ironclad",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/ironclad.svg",
    "kind": "user"
  },
  {
    "id": "time_unshakeable",
    "label": "Unshakeable",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/unshakeable.svg",
    "kind": "user"
  },
  {
    "id": "time_eternal",
    "label": "Eternal",
    "group": "game-time",
    "asset": "assets/badges/discord/game-time/eternal.svg",
    "kind": "user"
  },
  {
    "id": "var_dabbler",
    "label": "Dabbler",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/dabbler.svg",
    "kind": "user"
  },
  {
    "id": "var_sampler",
    "label": "Sampler",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/sampler.svg",
    "kind": "user"
  },
  {
    "id": "var_explorer",
    "label": "Explorer",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/explorer.svg",
    "kind": "user"
  },
  {
    "id": "var_adventurer",
    "label": "Adventurer",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/adventurer.svg",
    "kind": "user"
  },
  {
    "id": "var_ranger",
    "label": "Ranger",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/ranger.svg",
    "kind": "user"
  },
  {
    "id": "var_voyager",
    "label": "Voyager",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/voyager.svg",
    "kind": "user"
  },
  {
    "id": "var_enthusiast",
    "label": "Enthusiast",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/enthusiast.svg",
    "kind": "user"
  },
  {
    "id": "var_polymath",
    "label": "Polymath",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/polymath.svg",
    "kind": "user"
  },
  {
    "id": "var_universalist",
    "label": "Universalist",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/universalist.svg",
    "kind": "user"
  },
  {
    "id": "var_maverick",
    "label": "Maverick",
    "group": "game-variety",
    "asset": "assets/badges/discord/game-variety/maverick.svg",
    "kind": "user"
  },
  {
    "id": "stream_newcomer",
    "label": "Newcomer",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/newcomer.svg",
    "kind": "user"
  },
  {
    "id": "stream_fledgling",
    "label": "Fledgling",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/fledgling.svg",
    "kind": "user"
  },
  {
    "id": "stream_breakout",
    "label": "Breakout",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/breakout.svg",
    "kind": "user"
  },
  {
    "id": "stream_standout",
    "label": "Standout",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/standout.svg",
    "kind": "user"
  },
  {
    "id": "stream_trendsetter",
    "label": "Trendsetter",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/trendsetter.svg",
    "kind": "user"
  },
  {
    "id": "stream_sensation",
    "label": "Sensation",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/sensation.svg",
    "kind": "user"
  },
  {
    "id": "stream_star",
    "label": "Star",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/star.svg",
    "kind": "user"
  },
  {
    "id": "stream_headliner",
    "label": "Headliner",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/headliner.svg",
    "kind": "user"
  },
  {
    "id": "stream_visionary",
    "label": "Visionary",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/visionary.svg",
    "kind": "user"
  },
  {
    "id": "stream_phenomenon",
    "label": "Phenomenon",
    "group": "streaming",
    "asset": "assets/badges/discord/streaming/phenomenon.svg",
    "kind": "user"
  },
  {
    "id": "gift_patron",
    "label": "Patron",
    "group": "gifting",
    "asset": "assets/badges/discord/gifting/patron.png",
    "kind": "user"
  },
  {
    "id": "gift_champion",
    "label": "Champion",
    "group": "gifting",
    "asset": "assets/badges/discord/gifting/champion.png",
    "kind": "user"
  },
  {
    "id": "gift_hero",
    "label": "Hero",
    "group": "gifting",
    "asset": "assets/badges/discord/gifting/hero.png",
    "kind": "user"
  },
  {
    "id": "gift_icon",
    "label": "Icon",
    "group": "gifting",
    "asset": "assets/badges/discord/gifting/icon.png",
    "kind": "user"
  },
  {
    "id": "gift_luminary",
    "label": "Luminary",
    "group": "gifting",
    "asset": "assets/badges/discord/gifting/luminary.png",
    "kind": "user"
  },
  {
    "id": "gift_legend",
    "label": "Legend",
    "group": "gifting",
    "asset": "assets/badges/discord/gifting/legend.png",
    "kind": "user"
  },
  {
    "id": "fame_wumpus",
    "label": "Wumpus",
    "group": "fame",
    "asset": "assets/badges/discord/fame/wumpus.png",
    "kind": "user"
  },
  {
    "id": "fame_staff",
    "label": "Spongetext Staff",
    "group": "fame",
    "asset": "assets/badges/discord/fame/spongetext-staff.png",
    "kind": "user"
  },
  {
    "id": "fame_mod",
    "label": "Sapphire Mod",
    "group": "fame",
    "asset": "assets/badges/discord/fame/sapphire-mod.png",
    "kind": "user"
  },
  {
    "id": "fame_gear",
    "label": "Gear Mod",
    "group": "fame",
    "asset": "assets/badges/discord/fame/gear-mod.png",
    "kind": "user"
  },
  {
    "id": "fame_hypebot",
    "label": "Hypebot Events",
    "group": "fame",
    "asset": "assets/badges/discord/fame/hypebot-events.png",
    "kind": "user"
  },
  {
    "id": "fame_dbug",
    "label": "DBug Hunter",
    "group": "fame",
    "asset": "assets/badges/discord/fame/dbug-bug-hunter.png",
    "kind": "user"
  },
  {
    "id": "fame_bugbot",
    "label": "Bug Bot Hunter",
    "group": "fame",
    "asset": "assets/badges/discord/fame/bug-bot-bug-hunter.png",
    "kind": "user"
  },
  {
    "id": "special_app",
    "label": "App",
    "group": "special",
    "asset": "assets/badges/discord/special/app.svg",
    "kind": "user"
  },
  {
    "id": "special_beta",
    "label": "Beta",
    "group": "special",
    "asset": "assets/badges/discord/special/beta.svg",
    "kind": "user"
  },
  {
    "id": "special_bot",
    "label": "Bot",
    "group": "special",
    "asset": "assets/badges/discord/special/bot.svg",
    "kind": "user"
  },
  {
    "id": "special_ai_dark",
    "label": "AI (dark)",
    "group": "special",
    "asset": "assets/badges/discord/special/dark-ai.svg",
    "kind": "user"
  },
  {
    "id": "special_ai_light",
    "label": "AI (light)",
    "group": "special",
    "asset": "assets/badges/discord/special/light-ai.svg",
    "kind": "user"
  },
  {
    "id": "special_lootbox",
    "label": "Lootbox",
    "group": "special",
    "asset": "assets/badges/discord/special/discord-lootbox.svg",
    "kind": "user"
  },
  {
    "id": "special_official",
    "label": "Official",
    "group": "special",
    "asset": "assets/badges/discord/special/official.svg",
    "kind": "user"
  },
  {
    "id": "special_op",
    "label": "Original Poster",
    "group": "special",
    "asset": "assets/badges/discord/special/original-poster.svg",
    "kind": "user"
  },
  {
    "id": "special_server",
    "label": "Server",
    "group": "special",
    "asset": "assets/badges/discord/special/server.svg",
    "kind": "user"
  },
  {
    "id": "special_system",
    "label": "System",
    "group": "special",
    "asset": "assets/badges/discord/special/system.svg",
    "kind": "user"
  },
  {
    "id": "special_verified_app",
    "label": "Verified App",
    "group": "special",
    "asset": "assets/badges/discord/special/verified-app.svg",
    "kind": "user"
  },
  {
    "id": "special_verified_bot",
    "label": "Verified Bot",
    "group": "special",
    "asset": "assets/badges/discord/special/verified-bot.svg",
    "kind": "user"
  },
  {
    "id": "server_public",
    "label": "Public Server",
    "group": "server",
    "asset": "assets/badges/server/public.svg",
    "kind": "server"
  },
  {
    "id": "server_community",
    "label": "Community Server",
    "group": "server",
    "asset": "assets/badges/discord/server/community-dark.svg",
    "kind": "server"
  },
  {
    "id": "server_community_light",
    "label": "Community Server (light)",
    "group": "server",
    "asset": "assets/badges/discord/server/community-light.svg",
    "kind": "server"
  },
  {
    "id": "server_community_boosted",
    "label": "Community Boosted",
    "group": "server",
    "asset": "assets/badges/discord/server/community-boosted.svg",
    "kind": "server"
  },
  {
    "id": "server_discoverable",
    "label": "Discoverable",
    "group": "server",
    "asset": "assets/badges/discord/server/discoverable-dark.svg",
    "kind": "server"
  },
  {
    "id": "server_discoverable_light",
    "label": "Discoverable (light)",
    "group": "server",
    "asset": "assets/badges/discord/server/discoverable-light.svg",
    "kind": "server"
  },
  {
    "id": "server_discoverable_boosted",
    "label": "Discoverable Boosted",
    "group": "server",
    "asset": "assets/badges/discord/server/discoverable-boosted.svg",
    "kind": "server"
  },
  {
    "id": "server_partnered",
    "label": "Partnered",
    "group": "server",
    "asset": "assets/badges/discord/server/partnered.svg",
    "kind": "server"
  },
  {
    "id": "server_verified",
    "label": "Verified",
    "group": "server",
    "asset": "assets/badges/discord/server/verified.svg",
    "kind": "server"
  },
  {
    "id": "server_staff",
    "label": "Staff Server",
    "group": "server",
    "asset": "assets/badges/discord/server/staff.svg",
    "kind": "server"
  },
  {
    "id": "server_crown",
    "label": "Owner",
    "group": "server",
    "asset": "assets/badges/discord/server/crown.svg",
    "kind": "server"
  },
  {
    "id": "server_new_here",
    "label": "New Here",
    "group": "server",
    "asset": "assets/badges/discord/server/new-here.svg",
    "kind": "server"
  },
  {
    "id": "server_boost_0",
    "label": "Boost level 0",
    "group": "server",
    "asset": "assets/badges/discord/server/boost-0.svg",
    "kind": "server"
  },
  {
    "id": "server_boost_1",
    "label": "Boost level 1",
    "group": "server",
    "asset": "assets/badges/discord/server/boost-1.svg",
    "kind": "server"
  },
  {
    "id": "server_boost_2",
    "label": "Boost level 2",
    "group": "server",
    "asset": "assets/badges/discord/server/boost-2-dark.svg",
    "kind": "server"
  },
  {
    "id": "server_boost_3",
    "label": "Boost level 3",
    "group": "server",
    "asset": "assets/badges/discord/server/boost-3-dark.svg",
    "kind": "server"
  },
  {
    "id": "tag_1",
    "label": "Tag 1",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/1.svg",
    "kind": "tag"
  },
  {
    "id": "tag_2",
    "label": "Tag 2",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/2.svg",
    "kind": "tag"
  },
  {
    "id": "tag_3",
    "label": "Tag 3",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/3.svg",
    "kind": "tag"
  },
  {
    "id": "tag_4",
    "label": "Tag 4",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/4.svg",
    "kind": "tag"
  },
  {
    "id": "tag_5",
    "label": "Tag 5",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/5.svg",
    "kind": "tag"
  },
  {
    "id": "tag_6",
    "label": "Tag 6",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/6.svg",
    "kind": "tag"
  },
  {
    "id": "tag_7",
    "label": "Tag 7",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/7.svg",
    "kind": "tag"
  },
  {
    "id": "tag_8",
    "label": "Tag 8",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/8.svg",
    "kind": "tag"
  },
  {
    "id": "tag_9",
    "label": "Tag 9",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/9.svg",
    "kind": "tag"
  },
  {
    "id": "tag_10",
    "label": "Tag 10",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/10.svg",
    "kind": "tag"
  },
  {
    "id": "tag_11",
    "label": "Tag 11",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/11.svg",
    "kind": "tag"
  },
  {
    "id": "tag_12",
    "label": "Tag 12",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/12.svg",
    "kind": "tag"
  },
  {
    "id": "tag_13",
    "label": "Tag 13",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/13.svg",
    "kind": "tag"
  },
  {
    "id": "tag_14",
    "label": "Tag 14",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/14.svg",
    "kind": "tag"
  },
  {
    "id": "tag_15",
    "label": "Tag 15",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/15.svg",
    "kind": "tag"
  },
  {
    "id": "tag_16",
    "label": "Tag 16",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/16.svg",
    "kind": "tag"
  },
  {
    "id": "tag_17",
    "label": "Tag 17",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/17.svg",
    "kind": "tag"
  },
  {
    "id": "tag_18",
    "label": "Tag 18",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/18.svg",
    "kind": "tag"
  },
  {
    "id": "tag_19",
    "label": "Tag 19",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/19.svg",
    "kind": "tag"
  },
  {
    "id": "tag_20",
    "label": "Tag 20",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/20.svg",
    "kind": "tag"
  },
  {
    "id": "tag_21",
    "label": "Tag 21",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/21.svg",
    "kind": "tag"
  },
  {
    "id": "tag_22",
    "label": "Tag 22",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/22.svg",
    "kind": "tag"
  },
  {
    "id": "tag_23",
    "label": "Tag 23",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/23.svg",
    "kind": "tag"
  },
  {
    "id": "tag_24",
    "label": "Tag 24",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/24.svg",
    "kind": "tag"
  },
  {
    "id": "tag_25",
    "label": "Tag 25",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/25.svg",
    "kind": "tag"
  },
  {
    "id": "tag_26",
    "label": "Tag 26",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/26.svg",
    "kind": "tag"
  },
  {
    "id": "tag_27",
    "label": "Tag 27",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/27.svg",
    "kind": "tag"
  },
  {
    "id": "tag_28",
    "label": "Tag 28",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/28.svg",
    "kind": "tag"
  },
  {
    "id": "tag_29",
    "label": "Tag 29",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/29.svg",
    "kind": "tag"
  },
  {
    "id": "tag_30",
    "label": "Tag 30",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/30.svg",
    "kind": "tag"
  },
  {
    "id": "tag_31",
    "label": "Tag 31",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/31.svg",
    "kind": "tag"
  },
  {
    "id": "tag_32",
    "label": "Tag 32",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/32.svg",
    "kind": "tag"
  },
  {
    "id": "tag_33",
    "label": "Tag 33",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/33.svg",
    "kind": "tag"
  },
  {
    "id": "tag_34",
    "label": "Tag 34",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/34.svg",
    "kind": "tag"
  },
  {
    "id": "tag_35",
    "label": "Tag 35",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/35.svg",
    "kind": "tag"
  },
  {
    "id": "tag_36",
    "label": "Tag 36",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/36.svg",
    "kind": "tag"
  },
  {
    "id": "tag_37",
    "label": "Tag 37",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/37.svg",
    "kind": "tag"
  },
  {
    "id": "tag_38",
    "label": "Tag 38",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/38.svg",
    "kind": "tag"
  },
  {
    "id": "tag_39",
    "label": "Tag 39",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/39.svg",
    "kind": "tag"
  },
  {
    "id": "tag_40",
    "label": "Tag 40",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/40.svg",
    "kind": "tag"
  },
  {
    "id": "tag_41",
    "label": "Tag 41",
    "group": "guild-tag",
    "asset": "assets/badges/discord/guilds/41.svg",
    "kind": "tag"
  }
];

export function findBadge(id: string): BadgeDef | undefined {
  return BADGES.find((item) => item.id === id);
}
