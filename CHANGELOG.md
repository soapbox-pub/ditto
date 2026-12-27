# Changelog

## [2.46.17] - 2026-12-27

Uploads got a lot friendlier. HEIC photos from your phone now work in any browser, every file you attach shows what's happening to it, and your post waits until they're all in. If an upload fails, Ditto tells you why, and signer apps like Amber are asked once per file instead of once per server. Links open in the Ditto window you already have open, and you can add your very first emoji pack again.

### Added
- HEIC photos upload from any browser, for posts, avatars, banners and backgrounds
- "Copy nevent" and "Copy naddr" in a post's menu, with hints that help other apps find the post

### Changed
- Each file you attach shows its thumbnail and progress, and Post waits until everything is uploaded
- Failed uploads say what went wrong and how to fix it, including when your signer app is the one refusing
- Signer apps ask for approval once per file, instead of once for every server
- The installed web app opens links in the window you already have open instead of stacking up new ones
- Site cards show their whole banner instead of a cropped strip

### Fixed
- Uploading to and deleting from Primal's media server no longer fails at random
- Adding an emoji pack works when you don't have any yet
- Declining a request in Amber no longer shows a confusing error

## [2.46.16] - 2026-12-26

Ditto no longer crashes on Android when the signer app you log in with is gone. The newest emojis have arrived, including phoenix, orca, trombone and treasure chest, and the Symbols section is back for everyone. Long treasures and found logs get a "Read more" in feeds, hashtags and mentions work in highlight comments, and a profile's custom font stays on that profile.

### Added
- The newest emojis in the picker and `:shortcode:` autocomplete, on devices that can show them: phoenix, lime, fingerprint, harp, orca, trombone, treasure chest and more
- "Read more" on long treasures and found logs in feeds and search

### Changed
- Hashtags, people and links in a highlight's comment are clickable, highlights show up in the feeds of the hashtags you use, and people you mention get notified

### Fixed
- Ditto no longer crashes at launch on Android when your signer app was uninstalled or disabled, and tells you what's wrong instead
- The emoji picker's Symbols section is back for people with custom emojis
- A profile theme's font no longer takes over text in the rest of the app, or swaps one emoji for another
- Apps you open in Ditto no longer trigger a wallet warning when they read your Armada community list

## [2.46.15] - 2026-12-22

A security update. Zaps only count when they're real: Bitcoin zaps show up only when the sender actually paid from their own wallet, and zaps Ditto can't check are labelled and left out of totals. Apps you open in Ditto have to ask every time before touching your wallet, mini apps only run if they match what was posted, and risky downloads are saved safely.

### Changed
- On-chain Bitcoin zaps only appear, and only count, when the transaction was paid from the sender's own wallet; zaps naming someone else's payment no longer show up at all
- Zaps that can't be checked are marked "Unverified" and left out of zap totals
- Apps you open in Ditto ask every time before reading or changing your wallet, or sending a wallet payment request, and never offer to remember it
- Asking to delete your wallet backup or settings now comes with a clear warning about what would be lost

### Fixed
- Security: a Bitcoin zap's amount is shown only after its transaction checks out, so nobody can claim a zap they didn't send
- Security: each Bitcoin payment counts once, however many posts it's named on
- Security: backdated or forged zaps no longer show up or count as real
- Security: mini apps only run if their file matches the one that was posted
- Security: downloaded web pages, scripts and app installers are saved as plain text on iPhone and Android
- Security: the app's browsing data is no longer included in Android backups

## [2.46.14] - 2026-12-20

Ditto now only shows check marks, badges, zaps and stream hosts that are genuine, and always shows who you're paying before you send.

### Changed
- Zapping and sending bitcoin show who will receive it, with their verified address or key
- Livestreams show the account that published them, and list co-hosts only when they've confirmed it
- Apps you open in Ditto always ask before deleting things or signing you in somewhere, and show what they're asking for
- Remembering a permission for an app now says exactly what it allows, like reading all your encrypted messages

### Fixed
- Security: check marks only appear beside addresses that really belong to the account
- Security: badges only appear when their creator really awarded them
- Security: fake zaps no longer show up in threads, embedded posts, feeds or notifications
- Security: Ditto refuses to post or pay when your signer is on a different account, and tells you to switch
- Making a new key backup with a different password asks for your current password first

## [2.46.13] - 2026-12-20

A security update. Apps you open from Ditto now only run the exact files their author published, and apps can no longer trick Ditto into revealing your wallet's recovery words.

### Fixed
- Security: apps you open in Ditto only run files that match what their author published, so a file server can't swap in its own code
- Security: an app you've allowed to read your messages now has to ask, with a warning, before it can see anything that looks like a wallet's recovery words

## [2.46.12] - 2026-12-19

An important security update for the iPhone and Android apps, so please update. Posts you report now disappear from your feed, and you can choose to blur posts your follows have reported. Highlights show just the passage around them, the compose preview shows greentext and strikethrough, and going back after the app relocks puts you where you were in the feed.

### Added
- Posts you report disappear from your feed on every device, and a new setting blurs posts people you follow have reported, in posts and media alike

### Changed
- Highlights show the paragraph around them, with a toggle for the rest, instead of a whole article
- The compose preview now shows greentext and strikethrough before you post
- A treasure's detail page shows its whole description, line breaks and all

### Fixed
- Security: web pages and mini apps shown inside the iPhone and Android apps can no longer reach the app itself
- Going back from a post after the app relocks returns you to your place in the feed
- "View post details" works from inside the media viewer
- A profile's verified address shows up again soon after its owner moves to a new key
- Link previews for some paywalled posts show the right post

## [2.46.11] - 2026-12-11

Share a picture itself straight from the image viewer, no download detour. Every wallet on a profile now gets its coin's logo, a QR code and one-tap copy, and you can send Bitcoin or Monero to someone right from theirs. Link-dropping strangers get folded out of your threads and notifications, quoted treasure finds show off the treasure, and pages no longer slide under the clock on your phone.

### Added
- Share a picture straight from the image viewer, handing over the picture itself instead of a link
- Wallet addresses on profiles show their coin's logo, with copy, a QR code, a block explorer link and a button to open them in a wallet app, for Ethereum, Solana, Monero and more as well as Bitcoin
- Send Bitcoin or Monero from your Ditto wallet right from someone's profile
- Nano and Zcash in the profile editor's wallet list
- Choose which kinds of posts get proof of work under Settings → Network

### Changed
- Replies and mentions with links from people outside your network are folded behind one row, and don't light the notification dot
- Quoted treasure finds show the treasure's name and photo, a Verified mark and what the finder wrote
- The profile editor warns you when a wallet address doesn't look right, and picks the matching coin when you paste one
- Proof of work skips reactions, reposts and behind-the-scenes updates unless you turn them on, so a like no longer waits as long as a post

### Fixed
- Pages no longer scroll under the clock and battery on phones once the top bar slides away
- Color moments no longer squash the author's name into the timestamp on phones

## [2.46.10] - 2026-11-30

Zaps that ride along on reactions and reposts now show up as one proper card: who zapped whom, how much, what they said and the post they zapped. Ocarina songs play right from a quote, and sharing a song no longer cuts off mid-tune. Plus a sturdier app that keeps standing when a profile, relay, Mastodon post or another app's saved settings send something strange.

### Added
- Play ocarina songs straight from a quote, with the staff following along as it plays

### Changed
- A reacted-to or reposted zap shows as one card reading who zapped whom, with the amount, the comment and the zapped post inside it

### Fixed
- Sharing an ocarina song no longer restarts the song and cuts off the prompt to tell everyone about it
- Turning off highlight and quiz notifications is remembered
- Signing in no longer resets all your synced settings when another app saved one setting Ditto can't read
- A profile, app or relay with oddly shaped details no longer crashes the page, or on desktop the whole app
- Mastodon post previews, letter preferences, article drafts and mute lists saved by other apps no longer crash what shows them

## [2.46.9] - 2026-11-29

Play any post as an ocarina song: Ditto composes a tune from its words, names it, and lets you share it with credit to the author. The post menu is regrouped with round quick actions up top and the techy tools tucked away, and the profile and account menus match it. Plus strikethrough text, a notification dot that ignores spam and muted stuff, exact bitcoin and monero payment amounts, and wallets that get checked before they're saved.

### Added
- Play any post as a short ocarina song composed from its words, named after them, and share it as a quote crediting the author; songs show up in feeds, search, quotes, the Ditto feed and their own Ocarina page
- Strike through ~~text~~ in notes
- Armada in the sidebar's Social section, one tap from your feed to your messages
- Apps opened inside Ditto can remember access to their own private data until you close them, while your wallet backup and settings still ask every time

### Changed
- The post menu is regrouped: round quick actions up top, labelled groups for your feed, the author and your own posts, and the raw data and bug tools folded under Advanced
- Closing a dialog opened from the post menu brings you back to the menu
- The profile menu opens with the person's banner and avatar, with round buttons to copy, share, write a letter or message them
- Account, repost, zap and other menus get rounded row highlights and softer dividers, and dialogs and the people list page swap full-width lines for inset ones
- Onboarding only suggests people from the Discover network
- Ditto's own kinds of posts aren't crowded out of the Ditto feed
- Notifications from blank, unconnected accounts are folded away
- Spam replies hiding behind lure hashtags, or nested under real replies, are folded away
- Logging in with the Din and Tenna extensions follows their updated connection, and logging out hands the account back to them
- Wallets are checked before they're saved, and if a saved wallet goes quiet during a zap you get the invoice to pay another way

### Fixed
- The notification dot no longer lights up for spam or for anything your mutes hide
- Paying a bitcoin request sends exactly the amount asked, including when amounts are shown in dollars
- Paying a monero request sends the exact amount instead of rounding it
- A tall lone image in a quoted post no longer stretches the quote
- Profile banners no longer push the page into a sideways scroll on phones
- The Follow All button's arrow sits centred in its half of the button

## [2.46.8] - 2026-11-25

Curate the curators: choose the people and lists behind your Ditto feed under Settings → Home Feed. Themes with a background image get a slider for how see-through the panels over it are. Plus notifications that respect your whole mute list on every device, smarter spam folding that catches look-alike letters and leaves real replies alone, reactions that tell you when they didn't send, and account switching that keeps each account's settings its own.

### Added
- Choose the curators behind the Ditto feed and Discover under Settings → Home Feed, mixing any people and lists you like
- Themes with a background image can set how see-through the panels over it are
- Browser extensions that hold several accounts sign as the right account for each login, and can log you in without the extra confirmation step

### Changed
- The Ditto feed reaches further, with posts from the people your curators pick and the people those people follow
- The feed you see before logging in draws from more people, shows each person once, and skips money talk and politics
- The theme strip on the welcome page drifts along on its own, using the same cards as the Themes page
- The theme editors share one tidier layout, with a background preview that shows the panel opacity
- Spam replies disguised with look-alike letters are folded away
- Logging out only pauses for a key backup on accounts you created on this device

### Fixed
- Notifications respect your whole mute list on every device, including muted words and threads
- Zaps from people you muted stay hidden, along with reactions, reposts, and zaps anywhere in a muted thread
- Ordinary replies in busy conversations are no longer folded away as spam
- Switching accounts no longer hands one account's device settings, such as the sidebar order, to the other
- A reaction that fails to send says why instead of quietly disappearing
- New accounts always get to meet some people during signup, and logging in to an existing account no longer shows that step

## [2.46.7] - 2026-11-23

Lock up your key: protect it with a password and Ditto keeps only the locked copy, asking for it when you open the app. New here? Meet real people by what they make (artists, cooks, musicians, game makers and more), each previewed with their own work, then swipe through themes to pick your look. Plus articles that follow your Text size setting, a home feed that isn't empty when you follow nobody, and no more error reporting to third parties.

### Added
- Protect your key with a password: log in with a password-protected key, or create one in profile settings → Your Key, and have Ditto ask for it when you open the app
- The login dialog suggests a signer app or browser extension for your device, unless you already use one
- New accounts get a reminder to back up their key, and logging out offers one last copy of it
- Onboarding introduces people by what they make, previewed with their own work, so you follow people you actually like
- A help answer on protecting your key with a password

### Changed
- Onboarding themes appear as a swipeable carousel of theme cards
- If you follow nobody yet, the home page opens on the Ditto feed and other feed pages open on Discover
- Wikipedia is no longer one of the default sidebar widgets
- The privacy policy names the relays we run and says where a pasted key is kept

### Fixed
- Articles and other long-form text follow the Text size setting, along with the rest of the app's text
- Ditto refuses a remote signer's signature when it doesn't match the post it was asked to sign

### Removed
- Error reporting to Sentry, along with its settings

## [2.46.6] - 2026-11-23

Pick your flavor of Discover: tap the Discover tab to sort by Hot, Rising, or Latest on the home feed, Photos, Videos, and more. Spotted something broken? Report a bug right from a post's menu or the footer, screenshots and all. Plus message anyone on Armada from their profile, a mobile menu that stays above the keyboard, fewer giveaway scam replies, and smoother account switching with remote signers.

### Added
- Sort Discover by Hot, Rising, or Latest by tapping the selected Discover tab on the home feed, Photos, Videos, and other feeds
- Report a bug from a post's menu or the footer, with the post quoted, screenshots, and device info attached
- Message anyone on Armada from their profile menu
- Help answers for sending direct messages and reporting bugs

### Changed
- Feed tabs show their icon only while selected
- Giveaway and airdrop scam replies are folded away as spam

### Fixed
- The mobile menu's More list and its search stay above the keyboard
- Switching between remote signer accounts no longer slows the app down over time

## [2.46.5] - 2026-11-20

Tinker deeper: power users can now edit their own profile, follow list, relay list, and other editable posts as raw data, with a preview of exactly what changes. The Themes page's + button starts a brand-new theme, your own themes get a pencil for quick edits, and a sample post shows your text size as you slide it. Plus share files straight into the installed web app, sturdier remote signer logins, and a feed that won't time-travel back a year.

### Added
- Edit your own profile, lists, and other editable posts as raw data from the post menu or Settings → Advanced, with a preview of what changes
- Optional proof of work on everything you publish, set under Settings → Network
- A sample post under the Text size slider shows the size you pick at feed size
- Share photos and files into Ditto when it's installed as a web app
- A pencil on each of your own themes on the Themes page for quick edits

### Changed
- The + button on the Themes page starts a fresh theme instead of reopening the one you're wearing
- Themes page cards look like the theme cards in the feed, with the title on a bar in the theme's own colors
- Remote signers are more reliable: requests retry after dropped connections and when you come back to the app
- The swipe back gesture stays off pages opened from the bottom bar or the menu, and settles faster
- The Nostr Clients chart shows each count as it arrives instead of waiting for all of them
- Highlights show their source even when it's a book or other non-web reference
- Uploads go to each media server only once, and pages like profiles and Discover load faster

### Fixed
- A slow-to-update server can no longer push the feed's first page back by months
- Profile tabs no longer jump while the profile header loads

## [2.46.4] - 2026-11-18

Greentext has arrived: lines that start with > now glow green like the imageboards of old. Your own follow packs get a My Packs tab, you can add people to a list by pasting their key or address, and the Text size setting reaches every word, posts included. Plus steadier scrolling, touch-friendly mention suggestions, and reply counts that tell quotes apart from replies.

### Added
- Lines that start with > show as greentext
- A My Packs tab in People Lists for finding and editing your own follow packs
- Add people to a list by pasting their public key or address

### Fixed
- The Text size setting scales all text, including the text of posts
- The page no longer shifts sideways when it grows long enough to scroll
- The scrollbar keeps its rounded style in Chrome and other Chromium browsers
- Mention and emoji suggestions in the compose dialog scroll on touch instead of picking whoever is under your finger
- Quotes no longer count as replies on a post
- Replies to a comment show up on the comment's page

## [2.46.3] - 2026-11-14

Ditto moves with you now. Profiles shrink and blur as you scroll and stretch when you pull to refresh, the bars glide away under your thumb, counts roll as they change, and menus slide up as sheets you can swipe away. Magazines land in your feed as pulp issues you can flip open, text size is adjustable, Bitcoin and Lightning addresses become payment links, and a round of security hardening keeps your account safer.

### Added
- Profiles react to your scroll: the avatar shrinks, the banner blurs, and the name rises into the top bar
- Pull down on a profile to stretch its banner and refresh, then land on its posts
- Magazines show up in the feed as a pulp magazine you can swing open to read, with their own feed toggle
- A Text size slider in Settings → Personalize
- Bitcoin and Lightning addresses in posts are tappable payment links
- Publish raw events from Settings → Advanced, with a preview and starter templates
- The new posts pill shows who posted
- A grabbable scrollbar for mouse and stylus users

### Changed
- The top bar, tabs, and bottom bar slide away with your scroll and settle when you stop
- Pull to refresh stretches, ticks when it's ready, and springs back
- Reply, repost, like, and zap counts roll to their new values, and likes count the moment you tap
- The tab underline slides to the tab you pick, and the bottom bar icons pop when you land on them
- Tapping Notifications or Profile again scrolls back to the top
- Action buttons press in under your finger, repost arrows spin, and taps on reply and zap give a light tick
- New posts grow in at the top of your feed after a refresh
- On phones, post and profile menus, followers, interactions, add to list, and report open as sheets you swipe down to close
- Android's back gesture closes open menus, sheets, and search before leaving the page
- Avatars, banners, and images fade in as they load instead of popping
- Stickers are grouped one section per pack
- Highlights, image zoom, and loading placeholders hold still when your device asks for less motion

### Fixed
- Switching tabs on a profile no longer jumps back to the top of the page
- Fullscreen video controls stay clear of Android's gesture bar, back leaves fullscreen, and the page no longer jumps to the top
- Long names on follow updates no longer widen the feed
- A profile's Posts & replies tab no longer fills up with their reactions
- Hiding media from strangers now covers magazines, more post types, and quoted posts
- Custom emojis the picker can't show no longer clutter its search and recent row
- Security hardening: sites using your account must ask before wiping data, Android backups leave your keys out, and the analytics script is gone

## [2.46.2] - 2026-11-11

Going back now lands you exactly where you were, on the same tab and at the same spot. Taps feel right on your phone, with a quick pressed look under your finger and no buttons stuck lit afterward. Multiple-choice polls take more than one pick, names show the way people chose them, and you can restore old versions of your profile, follows, theme, mutes, and badges from Import & Export.

### Added
- Restore old versions of your profile, follows, theme, mutes, and badges from the Import & Export page

### Changed
- Rows and buttons show a pressed look under your finger on touch screens
- Profiles show their display name first
- The restore version dialogs get a fresh look, and identical saved versions show up only once

### Fixed
- Going back to a page no longer drifts the scroll position or tucks its tabs under the top bar
- Going back to Trends, Music, Notifications, and other tabbed pages returns to the tab you left on
- Multiple-choice polls let you pick more than one option
- Buttons no longer stay lit after you tap them on touch screens
- Names that are just a long key are skipped, and long names stay on one line in the post menu

## [2.46.1] - 2026-11-10

Swiping back is smooth now. The page you return to shows up right away in its own colors, with no flicker or gap, and search results are waiting where you left them. Opening a reply keeps the post it answers in view, and posts opened from search stay open.

### Fixed
- Posts opened from search no longer jump back to the search a moment later
- Opening a reply keeps the post it answers in view instead of scrolling it off the top
- Swiping back no longer flickers or briefly shows a blank or loading page, and search results stay put
- Swiping back from a themed profile shows the page underneath in its own theme
- No more gap onto the background while a swipe back settles

## [2.46.0] - 2026-11-10

Ditto feels native on your phone. Your feed opens instantly from where you left off, pages slide in and swipe away, and photos grow out of the post you tapped. Polls can show images, good night posts get a moonrise in tonight's phase, and muted words now reach profiles and reactions too. Scrolling is lighter on your battery, deleting a post can delete its media, and lots of safety fixes keep fake badges, zaps, and deletions out.

### Added
- The home feed opens instantly with the posts already on your device and puts you back on the post you were reading
- Pages slide in like a native app, and you can swipe right anywhere to go back
- Photos grow out of the thumbnail you tapped when they open full screen
- Polls can have images in their options, shown as a grid of tiles
- Good night posts get a moonrise celebration, with the moon drawn in its phase from when you posted
- Deleting a post with uploaded media can also delete those files from your media servers
- An option to hide posts from people whose profile contains one of your muted words
- Polls show up in the curated Ditto feed
- Tables show up properly in articles, classified listings, and code issues

### Changed
- Muted words also hide matching profiles from search and new-account suggestions, and hide matching emoji reactions
- The browser and app bar color follows your theme
- Avatars load as small copies instead of full-size photos, and scrolling uses much less battery
- Poll cards, comments, and the Blobbi companion do far less work in the background
- Taps no longer leave buttons and cards tinted, and long-pressing links and images no longer drags them
- Profiles show only badges that were really awarded by their issuer
- The zaps list only counts zaps actually paid to the post's author
- Relays on your local network ask before connecting
- Quoted articles and other posts load from the relays they point to
- Read notifications are cleared from your notification tray
- Android's background notification is quieter
- Badges you create show up in more apps, and editing one keeps its image

### Fixed
- Loading spinners spin again
- Article drafts no longer pile up while you edit
- Saving your profile keeps your custom emoji and other extras
- Profiles with a domain-only verified address are recognized and keep it when saved
- A post with a malformed quote can no longer break the page
- Links to posts inside quotes keep the spaces around them
- Unconfirmed deletion requests no longer make a post look deleted
- Android notifications reconnect properly after the phone sleeps
- Image and link addresses from posts, themes, and Mastodon are checked before they're loaded

## [2.45.1] - 2026-10-23

Ditto gets rounder. Corners soften across the app, your profile banner curves into a planet horizon, and status bubbles become speech pills. Poll results play out as a 3D court of voters running to their answers. Letters get wax seals, garland frames, and seasonal stationery. Videos you attach are compressed and get proper posters, the article editor writes cleaner posts, and sidebar widgets stay on screen.

### Added
- Poll results show as a 3D court of voters running to their answer
- Letters can carry a wax seal, with some stamps unlocked by playing Treasures, Espy, Surveil, or Nostrdamus
- Five seasonal stationery presets for letters, plus emoji stickers you can drag onto the page
- Attached videos are compressed before upload and get a poster and blurred preview from the video itself, with progress shown while it works
- Pasting an image link in the article editor turns it into an image
- Blobbi joins the default sidebar widgets

### Changed
- Corners are rounder across the whole app, and the profile banner curves into a planet horizon
- Profile tabs spread across the bar and their underline follows the curve
- The profile status bubble is a pill with a speech tail, and the birthday button moves to the top left of the banner
- Quotes, link previews, and cards share one soft, tinted look, and quoted code repositories and 3D objects get proper cards
- Quoted videos fill the whole quote, and expanding a quote no longer cuts off the post around it
- Feed dividers and column edges are softer
- Letter frames draw bigger emoji along the frame's outline, Halloween replaces sparkle, and winter becomes Christmas
- The letter inbox is friends-only by default, hides muted senders, and shows three letters to a row on wide screens
- The Media tab shows file previews and video posters instead of broken tiles, and 3D models open in a viewer
- Articles written in Ditto look right in other apps, and images get their own line without a big gap below
- Sidebar widgets scroll inside themselves so Add widget and the footer stay on screen, and their controls show on hover

### Fixed
- The feed no longer jumps when you react on newer iOS versions
- The followers list closes when you go to a different profile
- Videos embedded in articles no longer have a black bar above them
- Images without a caption no longer vanish when you reopen an article
- A broken letter can no longer break the whole inbox, and a relay with no letters can no longer empty it

## [2.45.0] - 2026-10-14

Say goodbye to the spam. Global is gone, and in its place is Discover: posts from the people your follows follow, ranked by how connected they are to your corner of the network. Every feed that had a Global tab, from photos and videos to themes, books, music, and emoji packs, now has Discover instead. On iOS, the feed also stays put when you react, repost, or zap.

### Changed
- Global feeds are replaced by Discover, which shows posts from the people your follows follow, ranked by how many of your connections follow them
- Discover leaves out you and the people you already follow, so it doesn't repeat your Follows tab
- Logged out, or before you follow anyone, Discover shows a hand-picked network of people instead

### Fixed
- The feed no longer jumps when you react, repost, or zap on iOS

## [2.44.3] - 2026-10-12

Ditto speaks your language. The whole app now works in German and Japanese, including tarot readings, dates, money, and push notifications. Profiles get an Articles tab, articles load without jumping and can hold videos, and animated GIFs stay animated when you crop them. Getting lost now takes you to a night over Saturn. Android notifications are steadier and easier on your battery, and the keyboard no longer leaves a big blank gap on older Android phones.

### Added
- The whole app is translated into German and Japanese, including tarot readings, dates, money, and push notifications
- Profiles have an Articles tab between Media and Likes
- Animated GIFs keep their animation when you crop them
- Videos embedded in articles play right in the article
- Pages that don't exist now open onto a night sky over Saturn

### Changed
- Article images reserve their space and show a blurred preview while they load, so the page doesn't jump
- Images you upload in the article editor carry their size and blurred preview with the article
- Search results keep loading further back without skipping posts, and the new-posts pill only shows posts that match your search
- Hot-sorted Global feeds no longer show a new-posts pill
- Notifications you read on another device clear without a refresh
- Turning off replies also hides them in saved feeds, hashtag, and location tabs
- Page headers and spacing look the same across feed pages
- Shared profile links show search engines the profile's latest posts
- Android notifications run in the background without slowing the app, reconnect more gently on shaky networks, use less battery, and stop missing posts from some relays
- Monero wallet sync saves its progress as it goes and pauses while the app is in the background

### Fixed
- The keyboard no longer leaves a keyboard-sized blank gap on Android 11 through 14
- Android notifications show the sender's name and picture again from relays that had been dropping them
- The followers list on a profile no longer loses its place while you scroll it
- Archive.org embeds play instead of showing "Page not found"

## [2.44.2] - 2026-10-10

Instant gratification. Everything you post, repost, react to, or delete shows up across the whole app right away, and counts move the moment you tap. Threads load a reply's earlier posts without yanking the page around, hashtag feeds scroll forever, and your drafts and articles get their own tab. The image viewer stays open when you tap or zoom, and feeds no longer stop short in the middle of a scroll.

### Added
- Cmd/Ctrl+click a post to open it in a new tab
- A My Articles tab on the Articles page holds your drafts and published articles

### Changed
- Your posts, reposts, reactions, edits, and deletions show up everywhere in the app immediately, and reaction, repost, and reply counts update as you act
- A slow relay can no longer undo something you just published
- Earlier posts in a thread appear as they load without the page jumping, and the reply you opened stays put
- Hashtag and location feeds keep loading as you scroll
- Saved profile pictures and banners include image details so they load with a blurred placeholder elsewhere
- Nostrich appears in the Trends clients breakdown

### Fixed
- Tapping or zooming an image no longer closes the viewer or kicks you back to the feed, and zoomed images fill the whole screen
- Feeds no longer end partway through a scroll
- Quick reaction slots open the emoji picker on tap on touch screens

## [2.44.1] - 2026-10-07

A tune-up for the little things. Notifications and your saved lists load more reliably from the places you've told Ditto to look, so nothing goes missing or gets overwritten by an old copy. Zapping with a browser wallet works again, every profile gets a drawn link preview card, and photos, videos, and live streams stay clear of the notch and home bar on phones.

### Changed
- Every profile's shared link gets a drawn preview card, on the default colors and a round picture when it has no theme or avatar shape

### Fixed
- Notifications load from your own inbox relays and wait for slow relays, so they no longer go missing
- Your lists, bookmarks, and media server settings are read from your own relays and no longer get overwritten by stale copies
- Zapping with a browser wallet extension no longer fails with "sendPayment is not a function"
- Photo galleries and fullscreen live stream controls stay clear of the notch and home bar on phones

## [2.44.0] - 2026-10-06

Home sweet 3D home. Blobbi rooms pop up as cozy 3D dioramas you can decorate piece by piece, snapping furniture to the floor and walls, switching on lamps, and dropping snacks and toys for your Blobbi to find. 3D objects show up right in your feed, and any of them can move into your room. Pin your favorite quick reactions, keep video controls in fullscreen, and share links that preview beautifully everywhere.

### Added
- Blobbi rooms are rebuilt as 3D dioramas with snap-to-grid decorating, wallpaper and flooring, tappable lamps and furniture, and room for your other Blobbis to visit
- 3D objects appear in feeds as interactive models, with their own feed toggle, an Objects page, and an "Add to Blobbi room" button
- Pin your own quick reactions in the new Personalize section of Settings
- Shared Ditto links show rich previews on other sites, naming who did what with the post's own words and picture
- Profile pictures and banners load with a blurred placeholder, and encrypted ones are decrypted for you

### Changed
- Software releases are laid out like a GitHub release, with collapsible notes and a plain list of downloads
- Addressable videos play in the Videos feed and everywhere else regular videos do
- Posts tagged NSFW or containing blocked terms are hidden from public feeds, hashtags, and search
- Zaps to lightning addresses with nonstandard invoices go through, with a notice naming the provider
- Profiles with a broken lightning URL fall back to their lightning address for zaps
- Feeds, notifications, Blobbi animations, and profiles do less work in the background, saving battery on phones

### Fixed
- Fullscreen videos keep their controls, and Back exits fullscreen on Android
- The quick-react menu opens on the first tap in the Android app
- Wallet payments that are slow or interrupted are no longer sent twice
- Saving your birthday no longer wipes other profile details

## [2.43.1] - 2026-10-03

Try before you vibe. Any theme can now be previewed before you commit to it, and the themes you adopt credit the person who made them. Dragging to reorder your sidebar, profile fields, and emoji packs feels smoother and scrolls along with you. Hiding media from strangers now covers quotes, link previews, and custom emoji, and Android stops crashing after long days of notifications.

### Added
- Try any theme with a preview before using it; nothing is saved until you choose "Use this theme"
- Themes you adopt credit their creator, and you can keep your own copy of the theme's background

### Changed
- Reordering the sidebar, profile fields, badges, and emoji packs is smoother, auto-scrolls at the edges, and emoji packs get a drag handle per emoji
- "Hide media from people you don't follow" also covers quoted posts, video detail views, link previews, embeds, and custom emoji
- Ditto no longer shares which page you came from with other sites, and never loads media from your local network

### Fixed
- Android no longer crash-loops the notification service after a long day of use
- Embedded YouTube videos and apps no longer trigger a motion-sensor permission prompt
- The crop dialog's Apply button stays on screen on short screens
- Dragging a profile field up several rows lands it where you dropped it
- 3D models can no longer load files from outside sites or your local network

## [2.43.0] - 2026-10-03

Post anything. The composer now takes files of every kind, and 3D models get their own viewer: spin them, flick them, and zoom right in, with a preview on the card before anyone taps. Other files show up as a tidy card with a download button. Profiles show their website with its icon, the Love List toggle moves into the profile menu, and push notifications name the people mentioned instead of showing a code.

### Added
- Attach any kind of file to a post; files Ditto can't show inline appear as a card with the name, type, size, and a download button
- 3D models open in an interactive viewer where you can turn, flick, and zoom them, and their cards show a rendered preview
- View Event JSON from a profile's menu

### Changed
- Profiles show their website next to their other links, with the site's icon
- The Love List toggle lives in the profile menu
- Adult artists whose bios say "Minors DNI" or "18+ only" are no longer hidden as unsafe

### Fixed
- Push notifications show mentioned users by name instead of a long code
- Links to profiles in Android notifications are no longer mangled

## [2.42.4] - 2026-10-02

A safety-focused update. Ditto now keeps child sexual abuse material out of sight: profiles that advertise it are hidden entirely, searches and hashtags for it are blocked, and posts tagged with it never appear. Posts tagged with adult hashtags are blurred automatically, even in quotes. On the web, Ditto can also open bitcoin and Nostr links for you.

### Added
- Ditto on the web can open bitcoin and Nostr links clicked elsewhere

### Changed
- Profiles that advertise child sexual abuse material are hidden everywhere, and their posts never show up
- Searches and hashtags for child sexual abuse material are blocked, and posts tagged with them are hidden
- Media in posts tagged with adult hashtags is blurred behind a content warning, including in quoted posts

## [2.42.3] - 2026-09-28

Torrents have landed: browse them in your feed or on their own page, check out the file list, and grab a magnet link with one tap. Audio players now show a track's title, artist, and cover art, and you can drag files straight into the composer. Ditto is also lighter on your battery, going quiet in the background and scrolling more smoothly over themed backgrounds, and it's smarter about which relays it talks to.

### Added
- Torrents in feeds and on a new Torrents page, with file lists, sizes, links to movie and anime databases, and magnet links
- Audio players show the track's own title, artist, album, and cover art
- Drag files into the composer to attach them
- Event Details shows which of your and the author's relays have a post, and Broadcast only sends it to the ones missing it
- Relay settings point out read relays that aren't responding, with a button to retry

### Changed
- Ditto goes quiet in hidden browser tabs and in the background on iOS and Android, saving battery and data
- Live stream chat and webxdc games update instantly instead of re-downloading everything every few seconds
- Smoother scrolling on themes with background images, and video thumbnails no longer reload as you scroll
- Audio players only animate while playing and on screen
- Posting streaks ask you to sign much less often, and never interrupt you while browsing
- Relays you list as read relays are always used, relays that keep failing are skipped for a while, and blocking a relay blocks its whole site
- Links and images from posts can no longer reach devices on your local network

### Fixed
- Follows and Loved feeds no longer skip posts from slow relays
- Switching accounts no longer sends your posts to the previous account's relays
- Logging out turns off push notifications for that account and forgets its mute list on the device
- Muted users can no longer make your phone buzz with a generic "New notification"
- Custom emoji packs no longer replace built-in emojis like ❤️ or 🔥 in the picker
- A posting streak is never signed by the wrong account after switching accounts

## [2.42.2] - 2026-09-27

Profiles now show off the accounts people have linked on other sites, like GitHub, Mastodon, Bluesky, Twitter, Telegram, and Discord, as little icon badges in their profile header. When someone updates their linked accounts it shows up in your feed, with links to the proof posts so you can check the claims yourself.

### Added
- Profiles show the accounts someone has linked on GitHub, Mastodon, Bluesky, Twitter, Telegram, and Discord
- Linked account updates appear in feeds, with a page listing each account and a link to its proof post
- A "Linked Accounts" feed setting to hide those updates

## [2.42.1] - 2026-09-27

Muted means muted: people you've muted can no longer reach you through browser push notifications. Ditto also stops asking your signer to unlock your mute list every time you open the app, so fewer prompts and a faster start when you log in with an extension or remote signer.

### Changed
- Ditto remembers your mute list between visits instead of asking your signer to unlock it on every load

### Fixed
- Browser push notifications no longer show activity from people you've muted

## [2.42.0] - 2026-09-26

Light the fire: posting streaks are here. Post every day and a 🔥 with your day count shows on your profile, with a heads-up before it breaks and a little celebration when a new one starts. Push notifications got smarter too: tap one to jump straight to the post, reply or mark it read from the notification, and see on-chain zaps, voice messages, quiz results, and highlights described properly. Your posts also reach your own relays even when you browse with Ditto's.

### Added
- Posting streaks: post every day to grow a 🔥 streak shown on your profile and hover card, with a warning when it's about to break and a celebration when you start a new one
- Reply and Mark read buttons on browser push notifications
- Browser push notifications for on-chain zaps and voice messages

### Changed
- Tapping a browser push notification opens the post it's about instead of your notifications list
- Push notifications on the phone apps say what on-chain zaps, quiz results, and highlights are instead of a generic "mentioned you"
- Push notifications stay in sync with your notification settings, relays, and follows without having to reopen the settings page
- Push notifications say who liked or disliked your post, and skip your own activity
- Push notifications ignore forged posts, so a bad relay can't put words in someone else's mouth

### Fixed
- Your posts reach the relays on your relay list even when you've switched to Ditto's relays, so other apps can find them
- Tall vertical videos in quoted posts no longer push the post menu off screen

## [2.41.3] - 2026-09-26

Custom emojis get some love: tap one in a post to see which pack it's from and add it in one tap, browse each of your packs in its own section of the picker, and your most-used emojis follow you across devices. A lone emoji now shows up extra big. Feeds scroll smoother and lighter, the Back button stays inside Ditto on shared links, and unusual video formats show as a downloadable file instead of a player that never starts.

### Added
- Tap a custom emoji in a post to see a bigger preview, the pack it came from, and a one-tap button to add it
- Each emoji pack gets its own labelled section in the emoji picker
- Your most-used emojis are shared between the picker and the quick-react row, and sync across your devices

### Changed
- A post that's just one emoji shows even larger than a post with several
- Your custom emojis are ready the moment you open the picker, react, or type a shortcode
- Emoji shortcode suggestions pop up right after another emoji, like 👍:smile
- Weird or junk reactions show as ❓ instead of a long line of text, and custom emojis never load from local-network addresses
- AVI, FLV, and other video formats browsers can't play show as a file card you can open
- Feeds, profiles, and pack pages scroll smoother and use less memory and battery on long scrolls
- The Android app no longer asks for fingerprint or biometric permissions it never used

### Fixed
- Back on a page you opened from a shared link takes you to Ditto's home instead of leaving the app
- Adding or removing an emoji pack can no longer wipe your emoji list when a relay responds slowly
- Uploading files like AVI or FLAC no longer sends them without a file type
- Picking a shortcode suggestion by tapping it on mobile no longer leaves stray text behind

## [2.41.2] - 2026-09-24

Feeds scroll faster and stay responsive, even on hashtags buried in spam. Long posts load only what's on screen until you tap Read more, link previews stop piling up, videos without a thumbnail no longer stutter the page, and profile cards and reaction menus appear only when you reach for them. Tapping a heart you already liked now just removes your like.

### Changed
- Feeds scroll faster and use less battery: long posts render only their visible part until you tap Read more, video thumbnails are made without freezing the page, and profile cards and reaction and repost menus are built only when you open them
- A note shows at most five link previews; any further links appear as plain links

### Fixed
- Hashtag feeds flooded with spam posts no longer freeze or crash the app
- Tapping a heart you already liked removes your like without also popping open the reaction menu
- Ditto no longer burns CPU re-checking saved profiles over and over in the background

## [2.41.1] - 2026-09-24

Pin any follow set or follow pack as its own tab on your home feed, and it keeps up as the list changes. Scrolling feels lighter, with far fewer requests to your relays and less work going on in the background. Your follows feed stops skipping posts that only one relay had, your theme and feed settings stop reverting to old versions, and buttons and search fields now have the same rounded look as the rest of Ditto.

### Added
- Pin a follow set or follow pack as a home feed tab, either from the list itself or from the Lists page. The tab reads the list's current members each time, so it keeps up with edits.

### Changed
- Feeds scroll more smoothly and use less battery. Ditto sends far fewer requests to your relays while you scroll, and it stops animating things you can't see.
- Buttons and search fields are rounded everywhere in the app
- Pressing Enter in an empty search box opens the search page

### Fixed
- The follows feed no longer skips posts that only one of your relays had
- Your theme, feed settings, and sidebar layout no longer revert to an old version when a relay has an outdated copy of them
- Saved feeds for specific people now include their bridged posts, and a list with no members shows nothing instead of everyone's posts

## [2.41.0] - 2026-09-24

This release puts you in charge of your relays. A new Relay Privacy section lets you decide when Ditto signs in to a relay — never, only your own, ask each time, or anywhere — and block the ones you'd rather never touch. Zap notifications now hide forgeries and count only real payments, mute lists keep the privacy you set them with, your likes travel to the right places, and the mobile composer finally stays put above the keyboard.

### Added
- Relay Privacy in Network settings: choose when Ditto signs in to a relay — never, only your own relays, ask each time, or any relay — and block relays you never want to connect to. A relay's own page can offer to sign you in.

### Changed
- Your likes and unlikes now travel to the note author's own relays, so reactions add up across every client instead of stranding on yours
- Mute lists keep the privacy they were made with — a public list stays public, a private one stays private — and a relay that misses your list can no longer wipe your mutes
- The curated Ditto feed no longer skips weeks of posts, over-surfaces a freshly petted pet, or lets one account flood a whole page, and it now includes tarot readings and bird detections
- On Android, saving your key backup opens a Save-as dialog so you pick where it lands instead of dropping into a shared folder
- Ditto guards your secrets more carefully — error reports scrub keys and wallet links, logging out clears that account's wallet and site permissions, and importing events warns you first about anything that would replace or delete what you already have

### Fixed
- The mobile compose sheet stays pinned above the keyboard on iOS instead of leaving a blank gap
- Scrolling the mention or emoji suggestion list on a touchscreen no longer picks one by accident
- Fake zap notifications are hidden — only real, verified payments show up and count toward your unread dot
- The feed no longer prints a raw lightning invoice as a wall of text

## [2.40.0] - 2026-09-22

The Top 8 is back. Pick your eight favorite people, drag them into the order you mean it, and the ranking sits on your profile for everyone to see — number one at the top. Rearranging it shows up in your followers' feeds, because that was always the best part. Find it under Top 8 in the sidebar, stage your changes, and publish when you're happy with them.

### Added
- A Top 8 — rank your eight favorite people, drag to reorder, and show the ranking off on your profile. Edits stay local until you hit Save, so nobody watches you agonize.
- Anyone's Top 8 appears on their profile, and rearranging yours lands in your followers' feeds as a card they can read and tap through

## [2.39.3] - 2026-09-22

Failed posts now explain themselves. Instead of one flat "Failed to publish note," Ditto names what actually went wrong — a cancelled signature, a signer that never answered, a rate limit, a relay asking you to log in — and what to do about it. A post with nowhere to go no longer reports itself as sent. And when your login can't sign a Bitcoin transaction, Ditto points you to a signer that can instead of suggesting you paste your secret key.

### Changed
- A post that fails now says why — the signature was cancelled, your signer went quiet, your relays rate-limited you, a relay wants you to log in first — with the next step named, instead of a single "Failed to publish note."
- When your login can't sign a Bitcoin transaction, Ditto now points you to a signer that supports it instead of suggesting you paste your secret key

### Fixed
- Posting with no relay set to write now tells you so, instead of cheerfully reporting a post that never left your browser as sent
- A successful post no longer reports failure when the feed refresh behind it hiccups

## [2.39.2] - 2026-09-20

A bug-fix release for wallets, zaps, and notifications. Zaps that carry a comment now pay instead of getting cancelled, sending Monero from the send dialog works again, and restoring a wallet that's already there quietly loads it instead of dead-ending on an error. Push notifications also arrive for longer posts that used to slip through.

### Fixed
- Zaps with a comment no longer fail to pay
- Sending Monero from the send dialog works again — the send button is no longer stuck disabled with a recipient and amount set
- Restoring a wallet that already exists now loads it instead of dead-ending on a contradictory error
- Push notifications now arrive for longer posts that previously came through silent or not at all

## [2.39.1] - 2026-09-19

A maintenance release with no changes to the app itself. It re-runs the release pipeline so everything in 2.39.0 — the Monero wallet, follow-list activity cards, and hiding a content type from your feed — reaches every app store.

## [2.39.0] - 2026-09-19

Monero comes to Ditto. Create or restore a wallet in the app, keep the seed encrypted under your own key, and scan the chain on your own device — no server ever sees your view key. Your address goes on your profile so anyone can pay you, and you can send Monero from the zap dialog. Feeds get more social too: follow lists arrive as activity cards showing who someone just started following, with a Follow button on every row. Any content type can also be hidden from your feed from a post's menu.

### Added
- A Monero wallet: create or restore one in the app, watch it scan the chain on your own device, see your balance and history, and send XMR — with your seed encrypted under your own key and never handed to a server
- Send Monero from the zap dialog when you have a wallet, in whichever denomination you prefer, instead of only a QR handoff
- Your Monero address is published on your profile when you finish setup, so people can pay you without copying it anywhere
- Your Monero wallet keeps syncing in the background on every page, so your balance is ready when you open the wallet instead of scanning from where you left off a week ago
- Follow lists arrive in your feed as an activity card — who just started following whom, with a Follow button next to each person, and a single "nuked their follow list" line when someone clears the whole thing
- "Hide from feed" in a post's menu, to drop that entire content type out of your feed in one tap
- Content types Ditto doesn't list yet can be added to your home feed and profile tabs by typing their number straight into the picker
- Invite links shared from vectorapp.io show Vector's own colors and an "Open in Vector" button, with Ditto's Armada handoff still a tap away
- Notifications can be delivered by the app hosting Ditto where one offers it, with no notification server in between

### Fixed
- Highlight and quiz push notifications can be turned off — their switches previously did nothing
- The notification badge no longer renders as a solid white blob in the status bar, and Android themed icons get a proper monochrome Ditto glyph instead of the full-color tile

## [2.38.1] - 2026-09-06

Broken images, healed. Profile pictures, banners, badges, custom emoji, and app icons now fall back to another media server when the one hosting them goes dark — the same recovery your photos and videos already had. And uploads are finally copied to your backup servers for real, so nothing you post rides on a single machine staying online.

### Changed
- Profile pictures, banners, badges, custom emoji, emoji pack icons, community images, and app icons fall back to another media server when the one hosting them is unreachable

### Fixed
- Files you upload are now actually copied to your backup media servers, so a post's images survive any one server disappearing

### Removed
- The copy link and open in browser buttons in the nsite preview bar

## [2.38.0] - 2026-09-05

The cards are calling. Draw your daily three-card tarot spread — past, present, and future — flip them one by one, and seal your fate for the day. Feeling patient? A weekly reading goes deeper. Share your spread to your feed and let your followers read the stars with you, where every reading unfolds as its own little starlit scene.

### Added
- Tarot readings: draw a daily or weekly three-card spread, reveal the cards one at a time, and share your fortune to your feed

## [2.37.3] - 2026-09-04

Back means back. Tap a post, hit back, and the feed puts you right where you left off — on the card you tapped. Post timestamps are real links now, so middle-click and "open in new tab" work the way they do everywhere else on the web. Live streams quoted inside a post show their thumbnail, status, and viewer count instead of a bare line of text. Long usernames stop spilling out of notifications and menus, and Ditto now runs in fully free browsers like GNU IceCat and Abrowser.

### Added
- Ditto runs in fully free browsers that block unlabelled JavaScript, such as GNU IceCat and Abrowser, and lists its licenses at /jslicense.html

### Changed
- A live stream quoted inside a post shows its thumbnail, live or ended badge, and viewer count, matching how streams look in the feed
- A post's timestamp is a real link, so middle-click, right-click "Open in new tab", and Ctrl/Cmd-click open the post in a new tab — and it works with scripted popups blocked

### Fixed
- Going back from a post returns you to your place in the feed, anchored to the card you tapped
- Long usernames no longer spill out of notification headers, the post actions menu, or embedded post cards

## [2.37.2] - 2026-09-03

Pay and zap in your own denomination. Every payment and zap screen now honors your sats-or-dollars preference — the amount you type, the presets, fees, balances, and the confirmation, not just the totals in your feed. Spam folding gets sharper too, collapsing word-salad flood campaigns that slip a different random message past every filter, and the shovel now drags properly on touch screens.

### Changed
- Payment and zap dialogs show every amount in your preferred currency — the amount you enter, presets, fees, balances, and confirmation screens all follow your sats-or-dollars setting instead of always showing dollars
- Spam folding now catches word-salad campaigns: bursts of throwaway accounts each posting a different random jumble drawn from the same word pool collapse into one expandable line

### Fixed
- The shovel now drags correctly on touch devices

## [2.37.1] - 2026-09-03

Spam folding follows you to your phone. The same collapse-the-junk treatment your notifications page already gives reply floods and mention swarms now runs on native and push notifications, so a burst of throwaway accounts can't light up your lock screen. Search results fold spam runs in place too, and a broken link in a thread now leaves a marker you can tap to retry instead of vanishing.

### Added
- Press "n" anywhere to start a new post

### Changed
- Spam floods now fold out of your phone's notifications the way they already do on the notifications page — bursts of junk replies and mention swarms collapse instead of blowing up your lock screen
- Search results fold runs of likely-spam posts into a single expandable line, right where they sit in the feed

### Fixed
- A reply whose parent post can't be loaded now shows a tappable marker to retry on another relay, instead of the thread silently cutting off

## [2.37.0] - 2026-09-02

Spam folds itself out of your way. Runs of junk replies under a post, and floods of junk mentions in your notifications, collapse into a single line you can expand — including the swarms that blast a slightly different message at everyone on a victim list. Nothing is deleted, people you follow are never folded, and a mistake costs one tap. There's also a new setting to keep media from strangers behind a tap to reveal, and moderation reports now show up as real cards instead of blank ones.

### Added
- Spam replies under a post collapse into one expandable line, so a flood can't bury the real conversation
- Notifications fold runs of likely-spam mentions and replies the same way, including swarms that hit a whole list of accounts with a differently-worded message each time
- New setting under Settings → Content keeps images, video, and audio from accounts you don't follow behind a tap-to-reveal overlay — text still shows
- Moderation reports render as their own cards in the feed and on the detail page, with the reported post held behind a "Show reported post" button, plus a Reports toggle in Other Stuff to browse them

### Changed
- The Media filter on profile tabs uses independent Images and Videos toggles, so a tab can show any media instead of only one kind at a time
- Site snapshots appear in feeds by default, with a toggle in Content Settings for anyone who finds them noisy
- The new-post box asks "What's on your mind?"

### Fixed
- Some fonts were silently blocked and fell back to a substitute — they now render as intended
- Saving your profile no longer republishes your profile or your payment addresses when nothing about them changed

## [2.36.0] - 2026-08-23

Take your account with you. A new Import & Export screen in Settings pulls everything you've ever posted off your relays into a file that's yours to keep, then pushes your history back to any relay that's missing it — one relay at a time, with progress for each, picking up where it left off. Replies got reworked too: every reply now records the post and the thread it belongs to, so reply labels and notifications land right. And muting a conversation finally silences the whole thing.

### Added
- Import & Export in Settings: download everything you've posted as a file you can keep, and push your history back to relays that don't have it, with per-relay progress and transfers that resume where they left off

### Changed
- Replies are published in the newer comment format, which names the post and thread they belong to — so "Replying to @user" and reply notifications show up on every reply, whichever app it came from
- Apps that only understand the older reply format won't show replies posted from Ditto

### Fixed
- Muting a conversation now hides every reply in it, instead of only the ones sitting directly under the post you muted

## [2.35.3] - 2026-08-23

Classified listings join the party. Items for sale now land in your feed as rich cards — price, photos, and details — with a toggle to browse just the listings, and they render inline when quoted too. Also patched: a booby-trapped profile theme can no longer break out of its styling to deface the page or sneak out hidden network requests.

### Added
- Classified listings appear in the feed as rich cards with price and photos, complete with a toggle to browse just the listings and inline previews when they're quoted

### Fixed
- A maliciously crafted profile theme can no longer escape its styling to deface a page you're viewing or trigger hidden outbound requests

## [2.35.2] - 2026-08-23

This release smooths out the rough edges. Opening a post from your feed is snappy again — no more freeze before it loads. Animated avatars and banners keep their motion when you crop them instead of getting flattened. Your themes and settings stay put when you switch or add accounts, the theme you pick during signup lands on the right account, and custom profile tabs can now filter down to just their media.

### Added
- Custom profile tabs can filter to show only media

### Fixed
- Opening a post from the feed is instant again, instead of freezing for a beat before it loads
- Animated avatars and banners keep their animation when you crop them, instead of being flattened to a still image
- Your theme and settings no longer get overwritten with another account's when you switch accounts or log out
- Returning users are no longer shown the setup questionnaire again after logging in
- The theme you choose while signing up now applies to the new account instead of the one you were already using

## [2.35.1] - 2026-08-19

A security release for the mobile apps. Notification taps and content shared into Ditto from another app now arrive as plain data instead of being assembled into code, so a hostile app on your phone can't use them to steer Ditto somewhere you never tapped. Links that try to bounce you off ditto.pub to another site are turned away too. Nothing else about the app changes.

### Fixed
- Notification taps and shares from other apps are handled as data, closing off a path a malicious app on your device could have used to take Ditto somewhere you didn't ask for
- Links dressed up to look like ditto.pub addresses but pointing at another site are now rejected instead of followed

## [2.35.0] - 2026-08-19

Links now shed their tracking junk. The utm tags, share ids, and click ids that follow you around get stripped from the links you post and the links you read, with a switch in Settings if you'd rather keep them. Search puts the people you follow first and turns up sites and apps, not just articles. Profile glow-ups and relay lists land in your feed as real cards, videos play right inside quotes, and profiles load from their author's own relays. Plus security fixes for zaps and Bitcoin sends.

### Added
- Clean up links: tracking parameters are stripped from links you post and links you view, with a toggle under Settings → Content
- Profile updates appear in the feed as cards, so you see it when someone changes their banner or bio
- Relay lists render as cards — a stack of relay icons in the feed, and a full list with read/write markers on the detail page
- Search now finds sites and apps alongside articles, lists, emoji packs, and follow packs
- Site snapshots render as their own cards, capturing a site at a point in time

### Changed
- Search results are ranked follow-first, and each result shows who published it
- Videos and vines now play inline when quoted, instead of falling back to a text card
- Profiles load posts, likes, and metadata from the author's own relays, so nothing goes missing when it doesn't live on yours
- Opening an event your relays don't have now falls back to the author's relays and hints mined from other posts
- Root sites can be pinned to the sidebar, navigated, and auto-played like named ones
- The share-a-QR dialog now links to the profile instead of a follow link

### Fixed
- A key buried inside a file path or command no longer turns into a mention and mangles the text
- Zaps now verify the invoice charges exactly the amount you approved before paying it
- On-chain sends now derive silent payments from every input, so recipients actually receive them
- A broken or hostile fee endpoint can no longer turn your entire wallet balance into a miner fee
- Reposts are verified before they're trusted, so one can't wear another person's name and avatar
- Notification taps and universal links now validate the path before navigating
- Signing in with a remote signer now requires the signer to prove it holds the connection secret
- Hatching a Blobbi no longer risks overwriting your existing Blobbonaut profile

### Removed
- The one-tap follow link, which published a follow just from visiting the URL, with no confirmation

## [2.34.9] - 2026-08-14

Web bookmarks and photo posts now strut into your feed as full cards. Encrypted files and audio decrypt right before your eyes. Unknown events show up as mystery encounters — poke one and see what happens. Plus: per-account settings, snappier relays, and copy-link buttons on nsite previews.

### Added
- Web bookmarks render as rich link-preview cards in feeds, detail pages, and quote embeds
- Picture posts display Instagram-style with edge-to-edge photo carousels and swipeable galleries
- Encrypted files and audio now decrypt and display inline, with a size guard for large attachments
- Unknown event kinds appear as a mystery encounter with an expandable raw-event viewer

### Changed
- App config is now scoped per account so switching logins can't clobber your theme and feed settings
- nsite preview dialog gains copy-link and open-in-browser buttons
- Relay messages are no longer re-verified and re-wrapped on every receipt, improving feed performance
- Wikimedia images now request only thumbnail widths instead of decoding full-resolution originals

### Fixed
- Editing advanced settings fields no longer overwrites the rest of your config

## [2.34.8] - 2026-08-08

A quiet maintenance release. We updated the plumbing under the hood and patched a security advisory in one of Ditto's dependencies. Nothing to see here — everything works exactly like it did yesterday, just on fresher parts.

## [2.34.7] - 2026-08-07

This release squashes a bug that could hatch a duplicate Blobbi behind your back, makes sure your own mute list never hides your own posts, and speeds up swiping through photo galleries. We also stripped Google's proprietary bits out of the Android build, so your pocket doesn't have to answer to Mountain View.

### Changed
- Lightbox galleries now preload nearby images so swiping through a photo set feels instant instead of stalling
- Android app no longer bundles Google Play Services, so any password manager — including FOSS options on de-Googled phones — works with autofill

### Fixed
- A Blobbi could occasionally hatch a duplicate egg on page load, including when one was already adopted from Blobbi Island
- Muted words and hashtags no longer hide your own posts
- Stopped fetching the Bitcoin price on pages that never actually show a dollar amount

## [2.34.6] - 2026-08-01

Sidebar got a makeover with clearer sections and easier access. Add comments to your zaps, manage your emoji packs, and enjoy better login flows. UI polish across search fields and feeds with full internationalization support.

### Added
- Optional comment field for Lightning and on-chain zaps
- Emoji pack origin tracking and management

### Changed
- Sidebar reorganized: Pages section split into "Yours" and "App", Emojis and Themes moved out of Tools, "More..." menu grouped into sections
- Search fields now have rounded corners across the app
- Login and account-switcher UI now fully internationalized
- Automatically log in after uploading a key file instead of requiring manual navigation
- Articles, Highlights, and Polls tabs now hot-sort by latest activity

## [2.34.5] - 2026-07-31

Customize your profile tabs with any name you want — even "Posts" if that's your vibe. Image lightbox now plays nice with the back gesture. Android scrollbars got tamed. Polish everywhere.

### Added
- Custom profile tabs can now be named anything you want

### Changed
- Image lightbox now closes when you tap the back gesture

### Fixed
- Cleaned up Android WebView scrollbars for a smoother appearance

## [2.34.4] - 2026-07-30

Post-login setup is now guided with clear steps instead of silent prompts. Your audio player now handles mpga files.

### Added
- Support for mpga audio format

### Changed
- Post-login setup now uses a guided flow instead of silent prompts for notifications and battery optimization

## [2.34.3] - 2026-07-30

Profile tabs are now shareable — link directly to someone's photos, articles, or any other tab. Media downloads now save to your device instead of opening in a new browser tab. Also includes fixes for the Lightning Wallet button on web and the compose textarea scrolling issue.

### Added
- Share and link directly to specific profile tabs via the URL

### Changed
- Images and media now save to your device when downloaded, instead of opening in a new tab

### Fixed
- Open in Lightning Wallet button not working on web
- Full-screen compose textarea jumping to the top when typing at the bottom

## [2.34.2] - 2026-07-29

User statuses now appear as cards in feeds and embeds, with custom emoji, expiration, and optional links. Zaps with comments show up as replies under posts. Wikipedia searches appear in your preferred language, and external links open in your phone's browser. Several fixes smooth out homepage navigation, live-stream search, and emoji loading.

### Added
- User status cards in feeds, detail pages, and quote embeds, with custom emoji, expiration support, and link previews
- Zaps with comments now appear as replies under posts
- Emoji pack creation improvements

### Changed
- Wikipedia results now appear in your preferred language

### Fixed
- External links now open in the phone's browser instead of the share sheet
- Homepage setting no longer silently falls back to the Feed tab for certain page types
- Search page no longer lags during live streams
- Broken-image icons no longer appear when a custom emoji fails to load

## [2.34.1] - 2026-07-26

Profiles can be planets now. If someone has published their own website to Nostr, a little globe button appears on their profile — tap it and the whole site opens right inside Ditto, no browser tab required. Go wander around someone's corner of the internet without ever leaving the feed.

### Added
- A globe button on profiles that opens the person's published website inside Ditto

## [2.34.0] - 2026-07-24

Ditto speaks your language. Settings, profile editing, navigation, and sidebar widgets are now translated into German and Japanese, with a language picker under Settings → Advanced — or leave it on System default and Ditto follows your device. Replies got quicker too: post one and it shows up in the thread right away, and it stays there after a refresh instead of disappearing until the network catches up.

### Added
- German and Japanese translations across settings, profile editing, navigation, and sidebar widgets
- A language picker in Settings → Advanced, including a System default option that follows your device language

### Fixed
- Replies appear in the thread the moment you post them, including replies to replies and voice replies
- Your own replies stay visible after a refresh instead of vanishing until the network catches up

## [2.33.0] - 2026-07-24

Memory cards are here. Ditto now speaks PlayStation 1: upload a memory card image and it goes up block by block, animated save icons and all. Browse cards from people you follow or from the whole network, watch the icons spin, copy a save onto your own card, or download the whole thing as a file you can drop straight into an emulator. This release also unfreezes the Add custom tab dialog on your profile and fixes Android sign-in with Amber on relays that ask you to authenticate.

### Added
- PlayStation 1 memory cards: a new Memory Cards page with Mine, Follows, and Global tabs, plus save titles, regions, and animated icons decoded straight from the raw save data
- Upload a memory card image to publish or update your own card, download any card as a file for your emulator, copy a single save, or clone an entire card

### Fixed
- Opening the Add custom tab dialog on your profile no longer leaves the page frozen and unclickable
- The content type picker inside the custom tab dialog now spans the full field instead of hanging off-center
- Signing in on Android with Amber or another external signer app now works on relays that require authentication

## [2.32.0] - 2026-07-21

Shorts are here — short videos have a new name and live at /shorts. Android users can now sign in with Amber and other native signing apps for a more secure experience. This release also brings live chat to livestreams, renders meeting spaces and rooms, and updates Bitcoin payment preset amounts.

### Added
- Android native signer login — sign in on Android with Amber or other external signer apps
- Live chat messages inside livestreams
- Meeting spaces and rooms

### Changed
- Renamed Vines to Shorts; now available at /shorts
- Updated Bitcoin payment preset amounts to $1/$5/$20/$50/$100
- Updated zap-all preset total amounts to $5/$10/$20/$50/$100

### Fixed
- Custom emoji now render in reply and comment thread author names
- Repost indicator now shows correctly above reposted deletion-request posts
- Individual post cards no longer crash the entire feed when they encounter an error
- Reply threads no longer crash on malformed author IDs

## [2.31.1] - 2026-07-16

Community invite links now come to life in your feed. When someone shares an invite to a private community, Ditto unlocks it and shows a rich preview — the community's name, icon, and channel count — right inline, so you know exactly what you're joining before you tap through. You can open the invite in a compatible app or copy the link to share it along.

### Added
- Community invite links now show a live preview with the community's name, icon, and channel count, with options to open or copy the invite

## [2.31.0] - 2026-07-14

Quizzes come to Ditto! Build your own quizzes — personality tests, "which character are you," trivia, and more — with cover art and a custom picture for every possible outcome. Take a friend's quiz right in the app, see your result, and choose to share it to your feed. Browse the new Quizzes feed to discover what everyone's making, and get a heads-up when someone takes yours.

### Added
- Create, take, and share quizzes: design personality tests, typologies, and trivia with cover images and a picture for each outcome
- A new Quizzes feed and builder for discovering and making quizzes, with results that show your followers first
- Get notified when someone takes your quiz

## [2.30.1] - 2026-07-14

Fixes a frustrating snag when tidying up your follow packs: editing a pack's details or members no longer leaves the page frozen and unclickable once you're done.

### Fixed
- Editing a follow pack's details or members no longer leaves the page unresponsive after the dialog closes

## [2.30.0] - 2026-07-14

Take charge of your follow packs and lists. Owners can now edit the title, description, and cover image of their follow packs and lists right from the detail page, and manage members — adding or removing people — all from one place. Under the hood, Ditto is lighter on your battery and memory too: your Blobbi companion sips power while idle, and long scrolling feeds stay smooth without bogging down your phone.

### Added
- Owners can edit their follow packs and lists — title, description, cover image, and members — directly from the detail page

### Changed
- Long feeds use less memory while scrolling, keeping the app smooth over long sessions
- Your Blobbi companion now uses far less power while idle

### Fixed
- Zap dialogs can now scroll on short screens, so the on-chain payment details are always reachable
- Games and apps can now capture your mouse pointer when they need to

## [2.29.0] - 2026-07-09

Ditto now reads like a newsstand: magazines, magazine issues, and ebooks show up in your feed with their covers and details, and you can flip through them right inside the app. Tap to open a publication and read the PDF page by page in a clean, distraction-free viewer — no downloads or extra apps required.

### Added
- Magazines, magazine issues, and ebooks now appear in your feed with cover art and details, and you can read their PDFs inline in a full-screen viewer

## [2.28.2] - 2026-07-07

A speed and stability tune-up. Ditto now launches lighter and scrolls smoother, feeds render more efficiently, and profiles load reliably even on slower phones. GIF search moves to a new provider, mentions in profile bios now link to the person, and a handful of annoyances are gone — a battery-draining background loop, an untappable search box on mobile, and a notification dot that wouldn't clear.

### Added
- Mentions in profile bios now link straight to the person's profile

### Changed
- GIF search now runs on a new provider for better results
- The app launches lighter and feels snappier — faster startup, smoother scrolling, and less stutter while your feed loads

### Fixed
- Fixed a background loop that could quietly drain your battery
- Profiles now load reliably on slower phones instead of getting stuck
- The search box in the mobile "More" menu is tappable again
- The notification dot now clears properly instead of lingering
- Reposts, reactions, and zaps of replies no longer show up when replies are hidden, and replies are now consistently treated as replies in your feed

## [2.28.1] - 2026-07-04

A small patch to keep the party going: birthday celebrations now linger six hours past midnight, so night owls and friends in earlier timezones don't miss the balloons. Also fixes Blobbi hatching so your freshly hatched Blobbi gets its evolution missions right away, hatching counts toward your care streak, and naming your new friend no longer wipes its missions.

### Changed
- Birthday celebrations now last six hours past midnight, so the party doesn't cut off abruptly for night owls and well-wishers in earlier timezones

### Fixed
- Hatching a Blobbi now starts its evolution missions immediately and counts toward your care streak, and naming your new Blobbi no longer wipes those missions

## [2.28.0] - 2026-07-03

Android notifications get a major upgrade: they now arrive instantly, show the sender's picture, and stack neatly into a single conversation as they pile up — and Ditto helps you keep them flowing with a one-tap battery setting. Profiles now show the interests you have in common with whoever you're visiting. Plus clearer notification text that says exactly who did what, and a prettier birthday celebration with big balloons that float up the page.

### Added
- See the interests you have in common with someone right on their profile
- Android notifications now arrive instantly and show the sender's picture, stacking into a single conversation-style notification as they pile up
- Ditto now asks to enable notifications right after you log in, with a one-tap option to keep them arriving reliably in the background

### Changed
- Notification text now tells you exactly who did what — like "Alice reacted to your post" — instead of generic exclamations
- Birthday celebrations got a makeover: a festive script heading styled like a calendar page, and a handful of big balloons that float up the profile

### Fixed
- Repost notifications no longer show raw technical data as the message body

## [2.27.2] - 2026-07-03

Feeds now feel instant: voice notes, polls, photos, and mini-app posts show up the moment you share them, and new posts no longer flicker and vanish before the feed catches up. There's a new one-tap button to wish someone a happy birthday when you land on their profile, plus an opt-in content type for signed truthfulness claims. Also fixed the GIF and sticker search collapsing in the composer and the birthday dropdowns in the profile editor.

### Added
- A one-tap button on birthday profiles to send someone a happy-birthday post
- Optional support for signed truthfulness claims — turn it on in content settings to see them in your feed

### Changed
- Voice notes, polls, photos, and mini-app posts now appear in your feed instantly when you share them, instead of waiting for a refresh

### Fixed
- New posts no longer briefly appear and then vanish from the feed after sharing
- The GIF and sticker search in the post composer no longer collapses when you tap the search box on desktop
- The month and day dropdowns in the profile editor now show your saved birthday instead of staying blank

## [2.27.1] - 2026-07-03

Birthday polish: the celebration tune now starts on its own when you open someone's birthday profile instead of waiting for a tap, saved birthdays stick around after a refresh, and party hats now show up everywhere they should — on the composer as you write and on the post you're viewing in a thread.

### Fixed
- Birthday music now plays automatically on mobile instead of only starting after your first tap
- Your saved birthday no longer disappears from the profile editor after a refresh
- Party hats now appear on your avatar in the composer and on the author's avatar in the post you're viewing

## [2.27.0] - 2026-07-03

Birthdays are here! Add yours in the profile editor and, when your big day rolls around, Ditto throws a party — confetti and balloons rain across your profile, a little party hat perches on your avatar, and a cheery tune plays to celebrate. You'll spot party hats on other people's birthdays too. Also fixed the avatar-shape picker so it no longer freezes the page, tidied up the GM sunrise animation, and Ditto now starts up noticeably faster.

### Added
- Set your birthday in the profile editor and celebrate it with confetti, balloons, a party hat on your avatar, and a festive jingle — party hats also appear on other people's birthdays in profiles and posts

### Changed
- Ditto now loads faster on first open

### Fixed
- Choosing an avatar shape no longer freezes the page or opens an empty picker
- The GM sunrise now animates above post media instead of hiding behind images

## [2.26.1] - 2026-07-03

A quick fix for logging in: pasting your secret key into the login field no longer sets off the clipboard safety warning meant to stop you from posting it publicly.

### Fixed
- Pasting a secret key into the login field no longer triggers the accidental-paste warning

## [2.26.0] - 2026-07-03

Composing on mobile is a whole new experience — a full-screen editor with a slick animated emoji, GIF, and sticker tray. The Development feed now shows the full life of open-source projects: issues, pull requests, and status updates. Posts tagged #nsfw are tucked behind content warnings, and you can exempt people you follow from your muted words. Plus smarter search, a better mention autocomplete, and a proper eulogy for deleted posts.

### Added
- The Development feed now shows the full life of open-source projects — issues, pull requests, and status updates — with quick links to NostrHub and Gitworkshop and a feed toggle for each activity type
- Posts tagged with sensitive hashtags like #nsfw are now hidden behind a content warning
- A new synced setting to exempt people you follow from your muted words and hashtags
- When a post no longer exists, Ditto now tells you it was deleted by its author (and why, if they said) instead of offering futile retries — with a fitting word from Sartre
- Geocache found logs and comments now show the treasure they belong to at the top of the thread

### Changed
- Composing on mobile is now a full-screen, keyboard-aware experience
- The emoji, GIF, and sticker pickers open in a smoothly animated tray, and search results expand to fill the composer
- The home feed and content settings pages are cleaner and load instantly

### Fixed
- Search results now show recent posts first instead of old ones
- The mention autocomplete no longer closes while scrolling it, and picking a suggestion works reliably on touch screens
- Mentioning someone via a profile link now properly notifies them
- The sidebar's More menu no longer hides under the status bar on mobile

## [2.25.2] - 2026-07-02

A small fix so that "GM" notes wrapped in quotation marks now correctly trigger the sunrise celebration.

### Fixed
- GM sunrise animation now fires when note content is wrapped in quotes (e.g. "GM")

## [2.25.1] - 2026-07-02

A fresh login screen with a playful animated key that unlocks the Ditto planet, a one-tap login for browser extension users, and fixes for profile media galleries not showing Blossom-hosted content and a lag on Android taps.

### Added
- The login screen now greets you with an animated key unlocking Ditto
- If you have a Nostr browser extension installed, logging in is now a single tap — your account is detected and confirmed automatically

### Fixed
- Profile media galleries and the Photos feed now correctly display Blossom-hosted images and videos
- Tapping items on Android no longer feels sluggish due to an overly heavy haptic sequence

## [2.25.0] - 2026-07-02

Ditto feels instant now. Your posts pop into the feed the moment you hit publish, and bookmarking, pinning, muting, liking, and following all land right away instead of waiting on the network. Love a profile and hearts rain down over their header, with the love letter card getting its own gentle drift of floating hearts. Plus you can now unmute a conversation straight from the note menu, and a batch of little fixes and polish.

### Added
- Your new posts appear in the feed instantly when you publish, no waiting for the network
- Bookmarks, pins, mutes, likes, follows, and more now update the moment you tap, with a graceful undo if a publish fails
- Loving a profile now showers hearts across their header
- The love letter card comes alive with hearts that gently drift and float upward
- Unmute a conversation right from the note menu

### Changed
- Opening a note always plays its celebration now, even after a busy morning feed has used up the session's animations

### Fixed
- Selection haptics now work on Android
- Bookmarking a post now confirms with a toast and tells you if it failed

## [2.24.0] - 2026-07-01

Something wonderful happens on the feed now. Notifications are instant on every platform. Sharing into Ditto works when installed as a web app. Android users on persistent notifications can fix battery issues with one tap.

### Added
- Feed cards come alive with particle effects — confetti, balloons, sunrises, and more
- Reacting to a post sends a satisfying burst of particles from the heart
- Notifications are now instant on web and Android, powered by a live relay connection instead of polling
- Sharing from other apps now works when Ditto is installed as a web app
- iOS visitors to the web app see a native App Store banner
- Android: the persistent notification service now survives reboots
- Android: a one-tap button in notification settings to fix battery optimization issues

## [2.23.5] - 2026-07-01

Your feed now keeps up with the conversation in real time — a tappable pill appears when new posts arrive, so you never have to guess when to refresh. Search gains a "Ditto users only" filter, articles show a reading-time estimate and render as tidy preview cards in the feed, and editing your published articles is smoother than ever. Posts can now embed content-addressed images, video, and audio that stay reachable even if a server goes down. Plus a big speed-up to app startup and a batch of fixes.

### Added
- A live "new posts" pill appears on your feed when fresh posts arrive — tap it to refresh and jump to the top
- A "Ditto users only" filter in search scopes results to people posting from Ditto
- Articles show a "min read" estimate on feed cards and the article page
- Posts can embed content-addressed images, videos, and audio that fall back across servers if one is unavailable

### Changed
- Feed articles now appear as compact preview cards with cover image, summary, and a reading-time footer
- Editing your published articles now opens a dedicated page with the slug locked, fixing stale content and spurious errors when switching between articles
- The article editor's publish action is now a normal button next to Save Draft instead of a floating corner button
- Articles render with proper typographic quotes, dashes, and ellipses
- Highlights now scroll their quoted excerpt into view so you see the point of the highlight right away
- The app starts up faster by loading its Bitcoin signing tools only when you actually send an on-chain payment
- The suggested follow packs during onboarding are now a selectable grid — pick several and follow them all at once

### Fixed
- The follow button now updates instantly instead of reverting until you reload the page
- Search no longer stops loading more results prematurely
- Vivid, saturated theme colors now get readable text instead of unreadable dark text
- Your original companion no longer gets replaced by an egg after a profile hiccup

## [2.23.4] - 2026-06-18

A performance tune-up that makes profiles and feeds load faster by trimming away redundant background network requests. Tabs, dialogs, and zap buttons now only fetch what they need, when you need it.

### Changed
- Profiles and feeds load faster with fewer wasteful network requests

## [2.23.3] - 2026-06-18

A polish-focused update for how content shows up in your feed. Quoted posts now display their photos and videos inline, articles get rich preview cards, and short or media-heavy posts stop getting cut off early. Links to outside articles gain a one-tap "Open" button, Reddit embeds show at full height, and your home-screen widgets now stay in sync across all your devices. Plus assorted fixes to video previews, search, and embed spacing.

### Added
- Your sidebar widgets now sync across all your devices

### Changed
- Quoted posts now show their photos and videos inline, and articles render as rich preview cards
- Articles linked from outside Ditto show an "Open" button and a source chip with the site's name and icon
- Short posts, multi-image galleries, and video and audio posts are no longer cut off early in the feed
- Reddit embeds now render at their full height
- The profile "Posts" tab is now labeled "Feed"
- External link discussions now appear inline on comment pages
- The "Event not found" screen now has a "Try again" button
- Old-format companion (Blobbi) items from other apps are now hidden instead of showing up broken

### Fixed
- Video previews now play correctly in the mobile app
- Searching again while already on the search page now works

## [2.23.2] - 2026-06-14

Ditto feels faster. Posts and profiles you've already seen now load instantly from your device, your own posts show up the moment you publish them, and the app holds up better when your connection is spotty. App pages also gained an Active Users graph so you can see how busy an app is at a glance, and the music section has a fresh set of curated artists to discover.

### Added
- App pages now show an Active Users graph

### Changed
- The app now stores content on your device for instant loads, immediate display of your own posts, and smoother browsing on flaky connections
- Refreshed the curated artists and follows powering the music Discover section

## [2.23.1] - 2026-06-12

Profiles get more expressive. Your profile now shows how many people love you, linking straight to the list, and visitors can see at a glance when you follow them back or have them on your Love List. The Loved tab is tidier too, showing only original posts from the people you love. On Android, the back gesture on the home screen now minimizes the app like you'd expect, and a few rough edges in articles and feeds have been smoothed out.

### Added
- Profiles show a "Loves you" pill when that person has you on their Love List
- Profiles show a "Follows you" pill when that person follows you

### Changed
- Profiles now show how many people love you, linking to the full list, in place of the old streak
- The Loved tab shows only original posts, hiding reposts and reactions
- Removed the reaction button from profile actions
- On Android, the back gesture on the home screen now minimizes the app instead of doing nothing

### Fixed
- Feeds no longer briefly collapse to an empty state while refreshing
- Article text spacing around links and list items now renders correctly

## [2.23.0] - 2026-06-11

Ditto now has a Love List — a tier above following, for the people you truly love. Add them from any profile and a dedicated Loved tab at the front of your feed shows only their posts. Updates to your Love List go out as a beautiful handwritten love letter card. You can also set up multiple ways for people to support you: configure Lightning, on-chain Bitcoin, or any other payment method in your profile settings, and your fans can pick whichever works best for them.

### Added
- Love List: mark the people you love from their profile, and a dedicated Loved tab on your home feed shows only their posts
- Love List updates are posted as handwritten love letter cards with hearts and a wax seal
- A heart badge appears next to loved authors' names in your feed
- Set up multiple payment methods in profile settings so supporters can choose how they send you money
- The send-money dialog now shows all of your payment methods with a switcher

### Fixed
- Live stream video no longer scrolls off-screen when scrolling through the chat

## [2.22.1] - 2026-06-11

A quick fix for Android: the app could fail to open on the latest version, getting stuck before it ever loaded. It now starts up reliably again.

### Fixed
- The Android app no longer fails to load on startup

## [2.22.0] - 2026-06-10

Make your Blobbi's room your own: a new room editor lets you decorate the walls and floors with patterns, colors, and angles, then fill the space with furniture you've collected. You can also highlight your favorite lines now -- just select any text in a post or article and tap Highlight to share the passage. Search is sharper too, with a new sort:top option for surfacing the best results.

### Added
- Decorate your Blobbi's room with custom wall and floor patterns, colors, and angles, then arrange the furniture you've collected
- Highlight a passage from any post or article by selecting the text and tapping Highlight to share it
- Add sort:top to a search to surface the most popular results first

### Changed
- Search results are quicker and steadier, without the old flicker while loading

### Fixed
- Profile and post links shared as web addresses no longer 404 on Android

## [2.21.0] - 2026-06-07

Share into Ditto from anywhere on Android: hit Share in any app and you can post the text straight to your feed, or jump into the conversation around a link. A new Nostr Clients widget in the sidebar lets you hop between the apps people are posting from, and every client page now shows how many people are active on it with a 30-day usage chart. The Trends page gains a Unique Users by Client chart so you can see which apps the community is posting from at a glance.

### Added
- Share text or links into Ditto from any Android app -- post it to your feed or join the comments on a shared link
- New Nostr Clients widget in the sidebar for jumping between the apps people post from
- Client pages now show active-user counts and a 30-day usage chart
- New Unique Users by Client chart on the Trends page

### Changed
- Client feeds now open on the Global tab by default and hide reposts and reactions, so you see original posts made through that app

## [2.20.0] - 2026-06-06

Every Nostr app now has its own page in Ditto -- see what it looks like, browse a live feed of everything posted through it, and join the conversation in a comments tab. Search got smarter too: the search box now turns up articles, lists, follow packs, and emoji packs alongside people. You can copy anyone's npub straight from their profile, and fullscreen videos finally fill the screen without getting cropped.

### Added
- App pages: every Nostr app now has its own showcase page with a live feed of posts made through it and a comments tab
- Search now finds articles, lists, follow packs, and emoji packs -- not just people
- Copy any user's npub directly from their profile with one tap

### Fixed
- Fullscreen videos now fit the whole screen instead of being cropped

## [2.19.0] - 2026-06-05

Ditto now works offline. Your profile, who you follow, and your feed are saved on your device, so they pop up instantly the next time you open the app -- and stick around even when the network can't be reached. Feeds no longer flash empty while refreshing, and when there's genuinely nothing to show you get a clearer message with a Try again button. Following and unfollowing people is more dependable too.

### Added
- Ditto saves content on your device, so profiles, your follow list, and your feed load instantly and remain available offline
- Empty feeds now explain why -- whether you're offline, following no one yet, or just waiting for posts -- with a Try again button to retry

### Changed
- Feeds stay on screen while refreshing instead of briefly flashing an empty state
- When sending bitcoin, typing a single clear recipient now creates the chip immediately instead of showing a one-item list, and the on-chain address option appears above the silent-payment option

### Fixed
- Following or unfollowing someone no longer occasionally wipes your follow list when the network hiccups
- Your profile and the profiles of others no longer briefly disappear when a relay returns nothing

## [2.18.4] - 2026-05-31

A maintenance release that makes loading your feed and other content more reliable.

### Changed
- Content now loads more reliably thanks to improvements in how Ditto fetches data from the network

## [2.18.3] - 2026-05-30

Tap a Nostr link anywhere on your phone and Ditto now opens straight to the right profile, post, or page. The wallet's Send dialog gains a Custom fee option so you can always set your own rate -- and fees that used to fail to load on mobile data now load reliably. People without a name now simply show as "Anonymous" instead of a random made-up handle.

### Added
- Tapping a `nostr:` link on iOS or Android opens it directly in Ditto, jumping to the matching profile, post, or page
- The wallet's Send dialog now has a "Custom" fee tier with an inline rate input, so you can always pick your own fee -- even when the network estimate is unavailable

### Changed
- People with no name set now appear as "Anonymous" instead of a randomly generated handle
- The Send dialog's fee picker now shows a clear loading or error state (with a Retry) instead of displaying a misleading "0 sat/vB", and blocks sending until a valid fee rate is available

### Fixed
- Wallet fees now load reliably on mobile data. They previously failed to appear on some cellular connections, leaving the Send dialog with no fee rates

## [2.18.2] - 2026-05-28

A small fix for tapping `bitcoin:` links. When a link offers both a private silent-payment address and a regular on-chain one, the Send dialog now lets you choose between privacy and compatibility instead of silently picking for you -- matching what pasting or scanning the same code already did.

### Fixed
- Tapping a `bitcoin:` link that carries both a silent-payment and an on-chain address now opens the recipient chooser so you can pick privacy vs. compatibility, instead of always defaulting to the silent-payment address

## [2.18.1] - 2026-05-28

Tap a `bitcoin:` link anywhere on your phone and Ditto opens its Send dialog with the payment pre-filled. The Send dialog also accepts BIP-21 URIs pasted into the recipient field, offers a chooser when a code carries both a silent-payment and on-chain address, and leads with the amount first. Quote-embedded polls, short videos, voice messages, and a dozen other content types now show proper preview cards instead of "not supported." Adding a second account also actually switches to it now.

### Added
- Tap a `bitcoin:` link on iOS or Android and Ditto opens its Send dialog with the address, silent-payment code, and amount pre-filled, ready to confirm

### Changed
- The Send dialog now accepts BIP-21 URIs (`bitcoin:bc1...?sp=sp1...`) pasted into the recipient field, matching what its QR scanner already understood. When the URI carries both a silent-payment address and an on-chain fallback, you get a chooser instead of being silently routed one way
- Send dialog reordered to lead with the amount, then the recipient -- matching how you actually think about a payment. The recipient input's icon switched from a camera to a QR-code mark, and the recipient dropdown now reopens on re-tap and floats above the dialog instead of getting clipped
- Profile-search suggestions no longer flash under the recipient field when you've pasted a raw Bitcoin address or BIP-21 URI, and the privacy notice for raw on-chain sends now reads as a friendly warning rather than a scolding
- Quote-embedded polls, poll votes, short videos, voice messages, color moments, found logs, reactions, reposts, nsites, Zapstore assets, and other known content types now render as compact kind-labeled cards instead of falling back to "This event kind is not supported"

### Fixed
- Logging into a second account from "Add another account" now actually switches to that account. Previously the new account silently landed at the back of the queue while the prior account stayed current, which on the signup flow caused the new account's profile and follow list to overwrite the previous user's

## [2.18.0] - 2026-05-23

Agora Fundraisers now show up across Ditto -- in your feed, on profile pages, as quote embeds, and in comment threads. Open one to see the campaign story, a live "raised of goal" bar pulled straight from Bitcoin, and a Donate button that hands you a QR plus an "Open in Wallet" link, or lets you zap from Ditto's built-in wallet in one tap. The Send dialog's QR scanner also learned BIP-21's `sp=` parameter, so scanning a payment code that offers a silent-payment address will use it automatically.

### Added
- Agora Fundraisers in your feed and on profiles -- self-authored Bitcoin fundraising campaigns now render wherever Ditto shows Nostr content, including home and profile feeds, quote embeds, and comment threads. The campaign detail page shows the full markdown story, a "raised of goal" progress bar pulled live from the campaign's on-chain address (so donations count even when the donor doesn't publish a receipt), and a Donate button that opens a dialog with a QR code, an "Open in Wallet" link, and a "Zap" option that pays the campaign instantly from your Ditto wallet

### Changed
- The wallet's QR scanner now honors BIP-21's `sp=` silent-payment parameter -- scanning a `bitcoin:` URI that advertises a silent-payment address uses it automatically, giving you the private, reusable recipient instead of the raw on-chain address

## [2.17.0] - 2026-05-23

Tip a whole follow list in one Bitcoin transaction with "Zap all members" -- one signature, one fee, every member paid. Send Bitcoin to silent-payment (sp1...) addresses for a private, reusable recipient. Scan a QR code from the Send dialog to grab a Bitcoin address or Nostr identifier instantly. Highlights now flow into your home feed alongside posts and articles. And the wallet stays alive when mempool.space rate-limits you -- automatic failover across endpoints, configurable in settings.

### Added
- "Zap all members" on people-list events -- the lightning button on follow lists, follow sets, and follow packs now opens a small menu with "Zap author" and "Zap all members". The all-members option pays every member in a single Bitcoin transaction with one fee and one signature, splits the USD total evenly per recipient, and shows up in each recipient's notifications as their per-recipient share ("$X and N others") instead of the full batch total
- Send Bitcoin to silent-payment (BIP-352) addresses -- a reusable single-string `sp1...` recipient that derives a fresh on-chain output for every payment, so your wallet activity isn't trivially linkable on-chain. Works alongside the existing recipient picker for raw addresses and Nostr identities
- QR scan button in the wallet's Send dialog -- tap the camera icon next to the recipient field to scan an on-chain address, a `bitcoin:` payment URI, or a Nostr identifier (npub, nprofile, nip05, or hex). Bitcoin addresses fill in directly; Nostr identifiers route through the recipient picker for one-tap confirmation
- Bitcoin APIs editor in Wallet settings -- view, reorder, add, and remove the Esplora endpoints your wallet uses, with a "Restore defaults" button. Removal is blocked when only one endpoint is left
- "View" action on the post success toast -- after publishing, tap "View" in the toast to jump straight to your new post

### Changed
- Highlights from highlighting apps now appear in your home feed (Follows, Global, and Communities) and on profile feeds by default, alongside posts and articles. The toggle is still in Feed Settings if you'd rather hide them. Highlights render with a rich link preview of the source URL, a typographic quote icon, and replies to a highlight now read "Commenting on @author's highlight" with a hover preview
- The wallet automatically fails over between Esplora endpoints (mempool.space → mempool.emzy.de → blockstream.info by default), so a rate-limited or unreachable host no longer freezes balance, fee, address, or zap-verification calls. Failed endpoints cool down with exponential backoff and rejoin rotation as soon as they recover
- The wallet's Send dialog now shows a privacy warning whenever the recipient is a raw `bc1...` address with no Nostr identity attached -- Bitcoin's public ledger means an on-chain send is traceable forever. Tick "I understand" and tap Send twice to confirm

### Fixed
- Visiting another user's profile by their raw hex pubkey URL now shows the profile correctly instead of "Please log in to view your profile"

## [2.16.0] - 2026-05-16

Send Bitcoin straight to anyone on Nostr from a redesigned wallet Send dialog -- start typing a name, pick from the suggestions, set the amount in dollars, and go. Tipping a person now shows up in feeds and notifications as a first-class zap with their avatar and name, the same shape as a note zap. After you send, "View transaction" opens the in-app Bitcoin page instead of bouncing out to mempool.space, so the on-chain zap, the sender, and any comments all stay one tap away.

### Added
- Tip anyone on Nostr from the wallet -- the Send dialog now has a profile-autocomplete recipient picker that searches your follows and the wider network as you type, plus paste support for npub, nprofile, nip05, and hex pubkeys. Raw bitcoin addresses still work as before
- Profile zaps render as first-class activity -- when someone tips a person rather than a specific note, the zap appears in feeds and notifications with the recipient's avatar, display name, and the standard action bar, instead of being silently dropped

### Changed
- Wallet Send dialog redesigned to match the on-chain zap UI -- single screen with a big editable USD amount, preset chips, a fee-speed picker, and a two-tap confirm for large sends, replacing the previous three-step BTC-denominated wizard
- After sending Bitcoin, "View transaction" now opens the in-app Bitcoin page so you can see the on-chain zap attestation, the sender's Nostr identity, and any comments -- not just the raw mempool view
- Comment threads rooted on a zap now read e.g. "Commenting on $100 zap by @Alex" with links to the zap and the sender, instead of dumping the raw zap description

### Fixed
- On-chain zaps in the feed and in thread ancestors now show the sender's name and the correct sats amount, instead of "Anonymous zapped" and a value one thousandth of the real tip
- Zaps no longer disappear from your feed when the post they targeted is missing from the current relay page -- they fall back to a profile-zap card so the activity still surfaces

## [2.15.2] - 2026-05-15

Reactions and zaps from people you follow now show up in your home feed by default -- catch up on the moments your friends loved without flipping a switch. A malformed post can no longer take down your feed or a thread: broken events are replaced with a small tombstone and everything around them keeps working. Comment notifications get their own speech-bubble icon, distinct from replies.

### Changed
- Reactions and zaps from people you follow now appear in your home feed by default, the same way reposts do. Both toggles still live in Content Settings if you'd rather turn them off
- Comment notifications now use a speech-bubble icon, visually distinct from thread replies

### Fixed
- A single broken post can no longer blank out your feed, a thread, or an entire page. Malformed events render as a small "This post could not be displayed" tombstone, the rest of the feed stays interactive, and the sidebar and navigation remain usable even if a route handler crashes
- Profiles with malformed badge sets, people lists with malformed entries, and posts referencing malformed event ids no longer crash the surrounding card

## [2.15.1] - 2026-05-14

Badge sets with lots of badges -- like RetroAchievements game sets with 100+ icons -- now load every tile instead of falling back to a wall of anonymous trophies.

### Fixed
- Large badge sets (e.g. RetroAchievements game collections with 100+ badges) now render every tile with its real artwork and name instead of falling back to a grid of generic trophy icons

## [2.15.0] - 2026-05-14

Reactions and zaps from people you follow can now show up in your feed as a header above the post they targeted -- two new toggles, off by default. Zap amounts now appear in dollars by default with a single bolt icon for Lightning and on-chain alike, switchable in Advanced Settings. Every Follow All button gains a Mute All sibling, so any people list can become a mute source. Badge sets render as poster-style cards, and zap notifications finally show the amount.

### Added
- Reaction and zap overlays in your feed -- two new toggles in Content Settings (off by default) let reactions and zaps from people you follow surface as a header above the post they targeted, the same way reposts already do. The reaction overlay renders the actual emoji (including custom ones), the zap overlay shows the amount, and tapping the verb jumps to the underlying reaction or zap. Works in the home feed, profile feeds, custom tabs, follow-page feeds, people-list feeds, and search results
- Mute All next to every Follow All -- people lists, follow packs, follow sets, badges, and the Team Soapbox page now have a caret next to Follow All with a Mute All option that adds every pubkey in the list to your mute list at once. Feeds you're following are filtered by your mute list at query time too, so muting someone you already followed actually quiets them
- Currency preference -- a new Currency section in Advanced Settings switches zap amounts between USD (the new default) and sats, and the preference rides along on encrypted settings sync so it follows you across devices

### Changed
- Zap amounts now display as dollars by default everywhere -- feed overlays, notifications, embedded zap cards, the Zaps tab of the interactions modal, music and podcast totals, and the bolt counter on every post. On-chain zaps share the same bolt icon and "Zap" label as Lightning zaps in feeds, since the social meaning is identical -- the Bitcoin icon stays on the zap dialog's tab strip and on profile BTC address rows where the rail actually matters
- Zap notifications now show the amount in the header instead of a bare "X zapped you", reading zaps whose amount is only encoded in the bolt11 invoice. The verbs in "reacted to", "reposted", and "zapped" notifications are now links to the underlying event
- Badge sets render as a poster-style card with the artwork as a full-bleed banner and the title and description overlaid, distinct from the legacy profile-badge layout. The feed action header reads e.g. "Alice updated Super Mario Bros. badges" with the set title interpolated in
- The block explorer URL is now configurable in Advanced Settings, so self-hosted Esplora deployments (or Blockstream's) work without code changes. Bitcoin price data also comes from mempool.space now, consolidating wallet network calls onto a single host

### Fixed
- The "What's new" toast after an update now truncates long release summaries on a word boundary instead of rendering the entire paragraph

## [2.14.4] - 2026-05-11

The Wikipedia featured-article card on your home feed now shows article titles cleanly without the underscores, and tapping it opens the article right inside Ditto instead of bouncing you out to a new browser tab.

### Fixed
- The Wikipedia featured-article widget now shows the article's normalized title (e.g. "Japan Cup" instead of "Japan_Cup") and opens in the in-app article view instead of an external browser tab

## [2.14.3] - 2026-05-11

A behind-the-scenes maintenance release with no user-facing changes.

### Changed
- Behind-the-scenes maintenance release. No user-facing changes.

## [2.14.2] - 2026-05-11

Your Blobbi gets some attention this release. Switch between Blobbis without leaving the home widget, find new energy items and a "Needs Now" summary in the shop, and visit friends knowing your help only lands where it's actually needed. Also fixes a missed reaction animation when you care for a friend's Blobbi.

### Added
- Switch Blobbis straight from the home widget -- a new arrow button below the companion icon opens a popover of all your Blobbis with horizontal scroll, a close button, and accessible labels, so you can flip between them without leaving your feed
- Two new energy items in the Blobbi shop -- an Energy Drink and a Power Nap Pillow -- plus a "Needs Now" summary in the activity tab that surfaces what your Blobbi is asking for right now, with priority badges

### Changed
- Visiting friends can only help a Blobbi with stats that are actually in visual distress, so social care goes where it's needed instead of stacking on a Blobbi that's already thriving

### Fixed
- Caring for a friend's Blobbi reliably triggers the companion's reaction layer again -- the action context is now wired through the Blobbi page so feedback animations land where you tap

## [2.14.1] - 2026-05-10

On-chain zaps now appear in your notifications next to Lightning zaps, stacked avatars across follow lists are tappable so you can jump straight to a profile, follow lists always show their latest version, and the "X reposted" header shows up properly when reactions, zaps, reposts, or poll votes are reposted.

### Added
- On-chain zaps now show up in your notifications alongside Lightning zaps, with the same header, sats label, and bolt icon -- and the Zaps notification toggle controls both at once

### Changed
- Stacked avatars in follow lists, follow sets, and follow packs are now clickable -- tap any face to jump straight to that person's profile, with a visible focus ring for keyboard navigation
- Follow list links now point to the live, stable list instead of a frozen revision, so you always see the latest version when you open one from a feed

### Fixed
- When someone reposts a reaction, zap, repost, or poll vote, the "X reposted" attribution now shows above the activity card instead of being silently dropped

## [2.14.0] - 2026-05-09

### Added
- Restore previous versions -- the post 3-dots menu now has a "Restore previous version" option for replaceable content you own, opening a dialog that lets you browse every past snapshot of a profile, list, article, or any other replaceable event and republish the one you want
- On-chain zaps now render as zaps everywhere -- detail pages, quote embeds, the reply composer's parent preview, and the Zaps tab of the interactions modal -- with the same amber bolt, sender, amount, and comment as Lightning zaps, plus a "verifying..." hint while the transaction is checked against the blockchain
- A grand success screen after a zap with an animated check, the amount, and the recipient -- and for on-chain zaps a "View transaction" link to the block explorer

### Changed
- The bolt button on the post action bar now fills in after you zap a post (matching how the repost and reaction buttons already work), and reflects both Lightning and on-chain zaps

### Fixed
- Deleting a draft article now reliably removes it from relays that key off event-id rather than the addressable coordinate

## [2.13.1] - 2026-05-05

### Fixed
- Remote signer login now falls back to the full default relay list when you don't have any write relays configured, giving your signer more chances to connect during the handshake

## [2.13.0] - 2026-05-05

### Added
- Drag-to-feed Kitchen -- drag a food item straight to your Blobbi's mouth to feed it, with a chewing animation, crumb particles, a happy reaction, and a soft feeding sound
- Blobbi social interactions -- feed, play, clean, and medicate other people's Blobbis, with facial reactions, sparkles, floating hearts, and an Activity tab showing who cared for your Blobbi. Owners can toggle whether their Blobbi is open to visitors
- Highlight events -- pull-quote excerpts from articles and notes now render as attributed blockquotes in feeds, post details, quote embeds, and notifications, with their own toggleable feed and notification category
- Commenting on any identifier -- every `/i/` page (books, Bitcoin transactions, geohashes, ISBNs, and more) now has a full comment thread with a compose box, and books get the same curved-tab styling as the rest of the app
- nsite sidebar pinning -- pin nsite preview links from a post's "More" menu; clicking the sidebar item auto-launches the preview, complete with the site's favicon and title
- Run nsites as logged in -- nsite previews now inject a Nostr signer into the sandboxed site, with a shield-icon permission manager that remembers per-site choices for sign, encrypt, and decrypt requests
- Birdex chorus button -- play every recorded song for a species in sequence, straight from the species page

### Changed
- Zap dialog redesigned -- both on-chain and Lightning tabs lead with a big editable dollar amount, a shared preset row, and a single `Send $X` button. Lightning presets now start at $0.10 for tip-sized sends, the $100 two-tap confirmation applies to both flows, and insufficient-balance shows directly on the amount and button
- Share button removed from the post action bar -- share lives in the post "More" menu instead, leaving reply, repost, react, and zap front and center

### Fixed
- Sing-to-Blobbi mic access works on Android and preview playback works on iOS
- Blobbi sleepy-eye animation no longer breaks when the same Blobbi appears in multiple places on screen
- Search dropdown highlight icons now have enough contrast to read against the selected row

## [2.12.2] - 2026-05-04

### Added
- Blobbi vomit escalation -- shake your Blobbi past the dizzy threshold and it'll throw up, with puddles that linger in the room until you clean them up
- Articles now render Nostr mentions, quoted notes, links, hashtags, and custom emoji inline instead of showing them as raw text, matching how regular notes already behave
- Remote signer login now shows live handshake progress so you can see when your signer has connected instead of staring at a blank dialog

### Changed
- Personal relay list is now off by default -- fresh installs and new accounts use the app's default relays until you opt in via Settings > Network
- Page-load screens show a neutral spinner instead of a feed-shaped skeleton, so non-feed pages no longer flash the wrong layout

### Fixed
- Short-form videos now play with sound when autoplay is turned off and you tap to play, instead of staying silent
- Egg tap-to-wiggle works again on the Blobbi page
- Blobbi evolution progress no longer resets when activity state changes mid-flight
- Shake reaction is more stable -- dizzy eyes stay animated, stacked shakes register correctly, and the debug bypass is gone

## [2.12.1] - 2026-05-01

### Changed
- The right widget sidebar now appears on iPad-landscape (1024px) viewports, and both sidebars scale fluidly with the window instead of snapping at fixed widths
- Hashtags with internal hyphens like `#bitcoin-conference` and `#70-706` now render as a single tag instead of being cut off at the dash

### Fixed
- Comments on country, book, and Bitcoin transaction/address pages now load correctly instead of showing an empty thread

## [2.12.0] - 2026-04-30

### Added
- Bitcoin wallet -- a new Wallet tab in the sidebar shows your balance in USD with BTC underneath, a transaction history that collapses when empty, and a 3-step send flow with a two-tap confirmation for amounts over $100
- Bitcoin zaps -- send on-chain Bitcoin directly to anyone on Nostr as a native alternative to Lightning, with an automatic QR-code fallback when your signer does not support Bitcoin
- Detail pages for Bitcoin transactions and addresses, with the block explorer URL configurable per deployment
- Evolve ceremony -- Blobbis now transform from baby to adult through an immersive full-screen animation with energy particles, a flash-to-reveal, and a typewriter reveal text
- Birdex life lists -- a compact species tile strip in feeds and a full responsive grid on the post-detail page, so visitors can browse an author's whole collection
- Bird-song recordings play inline on Wikipedia species pages, with an emerald play button next to the title and a credit link in the footer

### Changed
- Display names now use a consistent `name` then `display_name` fallback everywhere, so the same user renders the same way across the whole UI
- Hatching ceremony reveal background is now tinted by the baby Blobbi's color instead of a hardcoded blue, with a vignette overlay so the blobbi pops against same-hue backgrounds
- Bird Detection cards prefer the authoritative scientific name tag published by Birdstar, so cards stay labeled even when the post's alt text is generic

### Fixed
- "Discover people to follow" now lands on a populated Global tab instead of another empty Follows view
- Blobbi daily bounty progress is no longer wiped by profile writes, and persists reliably across page refreshes and app restarts
- Blobbi profile content (name, avatar, custom fields) is preserved across every profile update instead of being silently dropped by some write paths
- Blobbi hatch and evolve mission progress no longer resets from concurrent writes racing against each other

## [2.11.2] - 2026-04-28

### Fixed
- Unsupported event kinds no longer leak opaque identifiers or raw post content into previews and hover cards -- when an author-written description is missing, the card shows the "not supported" tombstone instead of an internal lookup string

## [2.11.1] - 2026-04-28

### Fixed
- Unsupported event kinds now show a clean fallback card with the author's description (or a "not supported" tombstone) instead of rendering raw JSON or empty content through the text-note parser -- applies in feeds, post detail, embedded quotes, reply context, compose previews, notifications, and inline nostr: mentions

## [2.11.0] - 2026-04-28

### Added
- Birdstar bird detections and hand-drawn constellations now render inline in feeds -- species cards with Wikipedia summaries, and gnomonic star maps backed by the Hipparcos catalog, with a "View on Birdstar" deep-link and a Discuss button that routes species comments to the shared Wikidata identifier
- Magic: The Gathering cards render from Gatherer URLs -- card art with a 3D mouse tilt and specular glare, face toggle for double-faced cards, lightbox, and hover-card previews across comments, detail pages, and external content
- Touch support for the Magic card 3D tilt -- press and drag to rock the card on mobile
- Wikidata entity URLs on the external content page render the entity's English Wikipedia article, falling back to a generic link preview when no article exists
- Webxdc embeds now render as a tilted Game Boy-style cartridge tinted by the app icon's dominant color, with the launch icon centered on the label
- Segmented Blobbi stat rings -- babies show 4 bars and adults show 10, so progress is visible at a glance instead of as a continuous sweep, and the ring gaps are now symmetrical
- Sleep is now restorative for Blobbis -- energy regenerates faster, hunger, happiness, and hygiene decay at a fraction of their awake rates, and health stops degrading entirely while asleep
- Blobbi rooms and carousel focus are remembered per-Blobbi across refreshes and Blobbi switches
- Action and fridge previews show segment impact alongside raw stat changes, so it's clear how much a bar will fill
- Profile recovery now shows follow-list snapshots as avatar stacks with the newest follows first, making different historical versions distinguishable at a glance
- Google Play and App Store listings are declared in the web manifest so browsers can surface the native apps

### Changed
- The "Follow Packs" feed toggle is now called "People Lists" and its description explains that it also covers follow lists and people sets
- Blobbi care thresholds are aligned to the new segment model -- attention and urgent states fire on clear bar boundaries instead of arbitrary numbers, and the care badge triggers when any stat is urgent or multiple stats need attention
- Awake decay rates rebalanced so growing up feels like increased resilience -- babies hit their first "okay" stat around 2.7 hours and adults around 5-6 hours
- Item effects rebalanced around the segment model -- basic items restore roughly one baby bar, medium items offer meaningful upgrades, and premium items deliver strong multi-stat effects

### Fixed
- Profile feeds now filter out deprecated follow sets, unlisted decks, hidden treasures, and empty emoji packs before rendering, matching the main feed's behavior
- Onboarding no longer clobbers a returning user's feed preferences with a hardcoded preset when their encrypted settings fetch comes back empty

## [2.10.5] - 2026-04-25

### Added
- Blobbi eye tracking -- your companion's eyes follow content on your feed and post detail pages, including touch support on mobile
- Blobbi overstimulation reaction -- tap your Blobbi too many times and it zooms in with a shockwave, blocking interactions until it calms down
- Shake-to-dizzy reaction -- shake your phone to make your Blobbi go woozy with a nausea fill effect
- Blobbi route-transition reactions -- your companion glances at where you tapped before looking at new content when navigating
- Guided care flow -- low-status indicators glow to get your attention, and tapping any stat icon walks you to the right room to help
- Drag-to-clean shovel -- swipe poop away instead of tapping a button, with poops now visible across all rooms
- Pandi color customizer with tinted-white body and dark-tinted patches
- Vines now appear in feeds -- short videos render inline with volume control
- Infinite scroll pagination on the search page
- Right-to-left text support expanded to articles, compose box, and letters

### Changed
- Blobbi colors are now generated from the seed instead of fixed palettes, giving every Blobbi a unique look
- Adult Blobbi type is now derived from the seed for fully deterministic visual identity

### Fixed
- Content warnings were not applied on the video and vine feed pages -- videos with sensitive tags played without blur or filtering
- Compose textarea lost its expanded height when toggling the markdown preview on and off
- Crysti Blobbi was missing sparkle animations, had a broken pink facet path, and mismatched sleeping opacities
- Adopting another Blobbi could create a duplicate egg due to a race condition in the hatching ceremony

## [2.10.4] - 2026-04-23

### Added
- Right-to-left text support for Arabic, Hebrew, and other RTL languages across posts, bios, and direct messages
- Blobbis now close their eyes when falling asleep and open them when waking up with smooth one-shot animations

### Changed
- Eye color and secondary color now apply consistently across all adult Blobbi forms
- Blobbi mission progress is now tracked per-Blobbi instead of per-account, so evolving multiple Blobbis no longer conflicts

### Fixed
- Swiping to dismiss a full-screen image could leave the controls flickering or locked in place
- Sleeping Blobbis appeared with open eyes in the Blobbies tab grid
- Catti reaction mouths rendered off-center instead of aligned with the face
- Catti whiskers disappeared when showing a reaction mouth
- Pandi eye tracking could lock onto ear patches instead of actual eyes
- Adult Blobbi eyebrows floated away from the eyes on certain body shapes
- Some adult Blobbi body shapes were not detected correctly for visual effects
- Poll and spoiler menu in the compose modal was clipped off-screen on mobile
- Duplicate Blobbis could appear when the legacy-to-new-format migration ran more than once

## [2.10.3] - 2026-04-20

### Added
- Music discovery page with a curated Discover tab, artist profiles, playlist detail pages with full playback, genre browsing, and hot/top/new sorting
- Swipe-to-dismiss gesture on full-screen image lightboxes -- flick up or down to close instead of reaching for the X button
- Autoplay videos setting in Content preferences (off by default) that plays videos muted in feeds and profiles
- Replies are now delivered to tagged users' inbox relays so they're more likely to see your response

### Fixed
- Status bar text could appear unreadable on light themes
- Envelope cards in the Letters inbox were hard to tap on mobile
- Wall compose box kept showing the previous post's text after submitting from the modal

## [2.10.2] - 2026-04-18

### Fixed
- Sleep and wake actions on Blobbis no longer wipe out evolution progress, and existing Blobbis that got stuck are recovered automatically
- Pages no longer crash when a post contains a malformed blurhash; a placeholder is shown instead
- External content links (books, locations, and other identifiers) and relay pages no longer crash on unusual or malformed URLs
- Custom profile themes with invalid color values no longer break the page

## [2.10.1] - 2026-04-17

### Fixed
- QR codes, copy-link actions, and remote-login callbacks on the iOS and Android apps now produce real shareable URLs instead of broken `capacitor://localhost` ones

## [2.10.0] - 2026-04-17

### Added
- Follow lists, follow sets, and follow packs now share a unified detail view with Feed, Members, and Comments tabs, plus infinite scroll through posts from everyone on the list
- Follow All button lets you follow everyone on someone's list or pack in a single tap, and a Save button copies any list to your own account
- Tapping the "Following" count on a profile now opens a proper shareable page for that follow list instead of a modal

### Changed
- Quote posts, replies, and hover cards now show rich previews when someone shares a follow list or pack
- Blobbi care actions in your feed now read as "cared for their Blobbi" instead of "updated their Blobbi"

### Fixed
- Stuck pinch-to-zoom on iOS that could lock the app in a zoomed-out state after a stray gesture
- Profile and follow-list links that point at legacy replaceable events now resolve correctly instead of showing a "not found" state

## [2.9.0] - 2026-04-17

### Added
- Compose box overhaul: emoji, GIF, and sticker pickers now appear inline right where you're typing, drafts autosave so you never lose a post mid-thought, and the box guards against accidental dismissal
- Badge awards now appear inline in your home, profile, and Badges feeds with a one-tap accept button
- Reaction, repost, zap, and poll-vote detail views now show the full list of who interacted, not just a count

### Changed
- Hatching and evolving Blobbis no longer requires posting -- focus on the care actions that matter

## [2.8.0] - 2026-04-16

### Added
- Back up your secret key right from Profile settings -- reveal, copy, and save it to iCloud Keychain, Android Credential Manager, or a local file
- Blobbi mission progress now persists across page refreshes, so your hatching and evolution journey picks up right where you left off

### Changed
- AI chat has been overhauled with a cleaner layout, the Dork mascot across empty states, and a clear path to grab Shakespeare credits when you run out
- Friendly error banners now explain when you've hit the rate limit or run out of AI credits, instead of cryptic failures

### Fixed
- Avatar shape selection during signup now actually saves to your profile
- Blobbi interaction missions now tally correctly the moment you start incubating or evolving
- Blobbi task progress displays the right numbers immediately on page load instead of showing 0 until everything catches up

## [2.7.1] - 2026-04-16

### Added
- Tap the Home tab while already on Home to scroll to the top and refresh your feed
- Blobbi hatch and evolve missions now count your existing posts, themes, and color moments retroactively -- no need to start from scratch
- New Blobbis begin incubating and evolving immediately after adoption, so every care action counts toward your next milestone

### Changed
- Signup's save-key step is clearer: the button now reads "Save Key", shows a spinner while saving, and warns you before the key is revealed on screen
- On de-Googled Android devices without a password manager, your key now safely falls back to a file in the app's Documents folder
- Wallet connections and device keys are now stored in the iOS Keychain and Android KeyStore for stronger at-rest protection
- Android's automatic cloud backup now excludes your wallet credentials

### Fixed
- Scroll position is preserved when you navigate back from a post, profile, or any other page -- no more getting bounced to the top of your feed
- Custom saved feeds now cache content and support infinite scroll like the Home, Ditto, and Global feeds
- Various security hardening across themes, letters, profile banners, direct messages, and sandboxed apps to protect against malformed data

## [2.7.0] - 2026-04-14

### Added
- Customizable widget sidebar -- drag, drop, and rearrange widgets on your feed including Trending, Hot Posts, Bluesky, AI Chat, Blobbi, Music, Photos, Wikipedia, and more
- Blobbi rooms -- swipe between living spaces, clean up after your pet, and earn XP from daily care routines
- Native push notifications on iOS with author names, content previews, and smart grouping by category
- Haptic feedback throughout the app -- taps, buzzes, and pulses when you react, zap, repost, pull to refresh, play games, and interact with your Blobbi
- Hot Posts widget showing the most popular posts from your feed at a glance

### Changed
- Sidebar widgets are now clickable links that take you to their full pages
- Blobbi widget shows live stats with circular ring indicators and quick action buttons

### Fixed
- Zaps embedded in posts now render as proper inline cards instead of blank space
- Quote posts display media and Blobbi companions correctly
- Deep linking on Google Play works again
- Game controller buttons no longer trigger text selection on long-press on iOS

## [2.6.6] - 2026-04-12

### Fixed
- Emoji and mention autocomplete dropdowns no longer get clipped by the compose box
- Emoji shortcodes now render as color emoji instead of plain text glyphs
- Dialogs and input fields on Android are no longer obscured by the virtual keyboard
- Signing requests on Android are more reliable and no longer silently fail after switching apps

## [2.6.5] - 2026-04-11

### Changed
- Apps and games load significantly faster on Android with smarter prefetching and server affinity
- Native loading spinners replace HTML-based ones on iOS and Android for a smoother experience

### Fixed
- External API requests on Android no longer fail due to hostname restrictions
- iOS App Store compliance issues resolved

## [2.6.4] - 2026-04-11

### Added
- iCloud Keychain integration on iOS -- your login credentials are now saved and restored automatically across devices

### Changed
- Empty feeds show a friendlier state with a discover button to help you find people to follow
- Signup flow simplified -- cleaner profile step with a single Continue button

### Fixed
- Avatar fallback now shows the user's initial instead of a question mark
- Android 16+ devices no longer have content hidden behind system bars
- Signup dialog background clears properly when switching between light and dark themes
- Sticky compose button stays anchored to the bottom even on empty feeds

## [2.6.3] - 2026-04-10

### Added
- Lightning invoices embedded in posts now render as tappable payment cards
- Blobbi companions in the feed reflect their current condition and projected health

### Changed
- Profile headers are cleaner -- lightning addresses and verification badges moved out of the way, and website URLs no longer show a trailing slash
- Login credentials are saved to your browser's built-in password manager for easier sign-in across sessions
- "Request to Vanish" renamed to "Delete Account" for clarity

### Fixed
- Badge image uploads now show a recommended 1:1 aspect ratio hint so your badges don't get cropped unexpectedly
- Security hardening for URLs and styles sourced from the network

## [2.6.2] - 2026-04-08

### Added
- Share follow packs and follow sets via link -- recipients see an immersive preview with member avatars, a "Follow All" button, and a combined feed from everyone in the pack
- Curated home feed with a mix of photos, short videos, livestreams, and music -- content types are spaced out so your timeline stays fresh and varied
- "Write a letter" option on profile menus for a more personal way to reach out
- Push vs persistent notification delivery option on Android

### Changed
- Webxdc games and apps always open fullscreen for a more immersive experience
- Login credentials are now stored in the device's secure keychain on iOS and Android instead of plain local storage
- Profile fields now appear inline instead of in a separate right sidebar
- Trending hashtags removed from the logged-out homepage for a cleaner first impression

### Fixed
- Webxdc and nsites work natively on iOS and Android without relying on browser sandboxing tricks
- File downloads now save directly to Documents on iOS and Android instead of silently failing
- Mobile search no longer scrolls the page behind it and properly hides the bottom navigation bar
- iOS swipe-back navigation works correctly throughout the app
- Blobbi companions appear reliably on profiles instead of sometimes going missing
- IndexedDB no longer crashes on devices with Lockdown Mode enabled

## [2.6.1] - 2026-04-06

### Added
- Manage your interest tabs (hashtags and locations) from the settings page
- Edit button on custom profile tabs so you can tweak them without recreating from scratch
- Follow packs and follow sets now show author info and action headers in the feed
- Posts now show whether they were created or updated, so you can tell when something's been edited

### Changed
- Webxdc games and apps run in a more secure sandbox with stricter content policies and private subdomains
- Nsite previews now use the same secure sandbox as webxdc apps
- Blobbi items work as instant abilities instead of consumable inventory -- no more fiddly quantity pickers

### Fixed
- Desktop tab bar no longer overflows when you have lots of tabs -- scroll arrows appear automatically
- Mobile compose box no longer randomly collapses or becomes unclickable
- Profile avatar and banner lightbox no longer hides behind the right sidebar
- Infinite scroll on custom profile tab feeds no longer reloads the same content
- Reaction emoji are now visible on each row in the interactions modal
- Missing bottom border on collapsed thread expand button restored

## [2.6.0] - 2026-04-05

### Added
- Follow links and QR codes -- share a link or scannable code that lets anyone follow you with one tap, complete with your themed profile preview and recent posts
- Immersive Blobbi hatching ceremony -- crack your egg through cinematic stages with shaking animations, a burst of light, sparkles, typewriter dialog, and a naming moment

### Changed
- Footer links redesigned as compact icon chips for a cleaner look
- Custom emoji now render crisp at small sizes with pixel-perfect scaling

### Fixed
- Custom themes now apply correctly when logging in on a new device
- Settings and preferences sync reliably across devices
- Mobile sidebar links no longer clip into the safe area
- Blobbi page background overlay now appears properly on custom themes
- Blobbi companion state no longer resets unexpectedly from stale cache data
- Letter compose picker no longer gets hidden behind the top navigation arc

## [2.5.2] - 2026-04-04

### Added
- See who voted on each poll option -- tap the vote count to open a voters list with avatar stacks and per-option filter tabs
- Poll votes now appear as activity cards in feeds and on detail pages

### Fixed
- Threads and replies load more reliably by following relay and author hints when fetching parent events

## [2.5.1] - 2026-04-03

### Fixed
- Lightbox now reliably appears above all content, not just when opened from photo galleries

## [2.5.0] - 2026-04-03

### Added
- Run nsites and web apps directly inside Ditto -- hit the "Run" button on any nsite or app card to preview it in an overlay without leaving your feed
- File uploads in the poll composer -- attach images and media to your polls
- Blobbi posts now appear in the homepage feed

### Changed
- Profile media sidebar fills remaining slots with photos from text posts when there aren't enough dedicated media posts
- App cards now show banner images and improved layout

### Fixed
- Lightbox no longer appears behind the right sidebar
- Compose box corners are properly rounded
- Clicking buttons or links inside a post card no longer accidentally navigates to the post detail page

## [2.4.1] - 2026-04-02

### Added
- Rich cards for Zapstore app releases and assets -- see download links, version info, platform badges, and hashes right in your feed

### Fixed
- First-hatch tour now shows for accounts that were onboarded before the tour existed, so no one misses the hatching moment

## [2.4.0] - 2026-04-02

### Added
- First-hatch tour: a guided experience for hatching your very first Blobbi egg, with progressive crack animations, an inline card flow, and a reveal moment
- Customizable bottom bar: rearrange or hide any item in the navigation bar to make Ditto feel like yours
- Mission surface card in the feed that surfaces your active quests at a glance

### Changed
- Missions redesigned as a quest board with collapsible cards and a lighter aesthetic
- "Edit Profile" mission now completes when you update any profile field, not just wall-specific edits
- Media tab on profiles now shows only photos, videos, and other media -- not plain text posts
- Blobbi onboarding state now syncs to your profile so it follows you across devices

### Fixed
- Notification dot no longer reappears after you've already marked notifications as read
- Dialogs no longer fly up when the mobile keyboard opens

## [2.3.1] - 2026-04-02

### Changed
- Drafts now save instantly to your device and sync to relays in the background, with a cloud sync indicator so you always know the status

### Fixed
- Dialogs stay visible above the keyboard on mobile instead of getting hidden behind it
- Editing an existing article no longer incorrectly warns about a duplicate slug
- Switching between rich text and markdown source mode no longer clears your content
- Fix crash when editing in markdown source mode

## [2.3.0] - 2026-04-02

### Added
- In-app article editor with a rich text toolbar, image uploads, auto-saving drafts, and a "My Articles" tab to manage drafts and published articles

### Fixed
- Custom emoji no longer stretch to fill their container
- Mobile drawer now closes when tapping footer links like Changelog or Privacy
- Logged-out users now default to the global tab on content feeds instead of seeing an empty follows tab

## [2.2.11] - 2026-04-02

### Fixed
- Fix crash caused by the "What's new" toast firing outside the router

## [2.2.10] - 2026-04-02

### Added
- App cards for Nostr apps now display in feeds and detail pages with hero images, icons, and quick-launch buttons
- "What's new" toast appears after an app update with a changelog preview and link to the full changelog

### Changed
- Changelog page redesigned with a hero section for the latest release, collapsible older entries, and category icons inline with each item

### Fixed
- Compose box now fully resets to its collapsed state after posting, including poll options and media trays

## [2.2.9] - 2026-04-01

### Added
- Emoji pack creator and editor with drag-and-drop image upload, auto-generated identifiers, and description field
- Blobbi companions now appear in feeds and post detail pages

### Changed
- Blobbi shop redesigned with a tile layout and instant buy -- no more categories or accessory tabs
- Emoji packs without any valid emojis are now hidden from feeds
- Custom emoji shortcode collisions across packs are automatically resolved with pack-prefixed names

## [2.2.8] - 2026-04-01

### Added
- Full threaded reply trees on post detail pages with collapsible deep branches and "Show X more replies" for sibling threads
- Broadcast button in the Event JSON dialog to re-publish any event to your relays

### Changed
- My Badges tab overhauled with drag-and-drop reordering, a scrollable list, and a showcase-style carousel for pending badges
- Encrypted letter envelopes now show the mailing side first (sender and recipient), then flip to reveal the wax seal
- Blobbi companions are more expressive -- richer status reactions, sleeping visuals, and body effects like dirt and hunger cues

### Fixed
- Notification dot not clearing after marking notifications as read
- Followers/following modal staying open after navigating to a profile

## [2.2.7] - 2026-03-31

### Fixed
- Nushu script in encrypted letters now renders correctly on Android and iOS

## [2.2.6] - 2026-03-31

### Added
- Encrypted letters now appear as interactive 3D envelopes with Nushu script -- flip and open them to reveal the secret writing inside
- Zap receipts and profile metadata events now render in feeds and detail pages
- Remote signer callback page for login flows with Amber, Primal, and other signing apps

### Changed
- Post action buttons extracted into a reusable PostActionBar component
- Badge detail page streamlined with unified tab bar

### Fixed
- Hashtags now support accented and Unicode characters
- Letter compose opens correctly from notifications and the letters page
- Letter font picker loads fonts so each option previews in the correct typeface
- Zap comment positioned inside the right column instead of floating with offset
- Safe-area padding on pinned SubHeaderBar only applies when scrolled to top

## [2.2.5] - 2026-03-30

### Fixed
- Crash when dragging profile tabs to reorder them

## [2.2.4] - 2026-03-30

### Changed
- Profiles now have an emoji reaction button instead of a zap button -- express yourself with any emoji or custom emoji right on someone's profile
- Zap moved to the profile overflow menu so it's still one tap away

### Fixed
- Crash on the notifications page caused by malformed badge award tags
- Deleting a badge now also deletes all awards you issued for it
- Custom emoji reactions missing their image tag no longer render as broken shortcodes
- Deletion requests for addressable events now include both `e` and `a` tags for broader relay compatibility
- Profile reactions no longer collapse into a single grouped notification
- Oversized reaction emoji in comment context headers

## [2.2.3] - 2026-03-30

### Added
- Letters now have an overflow menu, reply button, and a grid layout for browsing
- Independent feed toggles for comments and generic reposts in content settings
- Sidebar items are now visible to logged-out users so newcomers can explore everything

### Changed
- Compose textarea expands smoothly as you type instead of snapping to a new height
- Blobbi stickers auto-shrink near card edges and clip cleanly at rounded boundaries

### Fixed
- Feed gaps when replies are disabled no longer cause missing posts
- Avatar shape no longer flashes on load
- Top bar arc no longer flickers during navigation transitions
- Letter drawing-only sends, sticker drag bounds, and theme event preservation
- Notification rendering for badges and letters
- Duplicate React keys in content settings
- Layout rendering warning when switching views

## [2.2.2] - 2026-03-29

### Added
- Dedicated photo upload flow for sharing photos
- Pull-to-refresh on all feed pages
- 3D tilt effect on badge images -- hover over badges to see them pop
- Multi-select badge awarding with indicators for already-sent badges
- Badge list recovery dialog for restoring profile badge lists
- Compact badge row preview in embedded profile badges events
- Custom emoji usage tracking so your most-used custom emojis appear in the quick-react bar
- Release notes now included in Zapstore publishing
- Changelog link in the app footer

### Changed
- "Vines" renamed to "Divines" everywhere in the app
- Custom emojis appear first in the emoji picker, right after recent
- Threaded comment view now shows the parent event as a NoteCard with kind action headers

### Fixed
- Delete post dialog no longer freezes the feed on desktop
- Amber login on Android now properly retries when returning from the background
- Key downloads on Android save to the correct location
- Custom emoji SVGs render correctly in the emoji-mart picker
- Double-tap reactions now properly show the emoji on the post
- Emoji shortcode autocomplete text and highlight colors
- Profile skeleton no longer flickers for brand-new users with no metadata
- Event links now route correctly for all event types
- Badge notifications are now clickable
- Custom profile tab form no longer retains fields from a previously edited tab
- Double line under profile tabs in edit mode
- Inconsistent use of "geocache" vs "treasures" terminology
- Search page "N new posts" pill no longer shows unfiltered count
- Stale-cache overwrites in replaceable event mutations
- Click-through on delete confirmation and note menu items

## [2.2.1] - 2026-03-28

### Fixed
- New posts no longer cause scroll jumps -- they buffer while you're reading and appear with a tap
- Mobile header no longer shows double-layered backgrounds on notched devices
- Pinned tabs stay properly positioned when scrolling on mobile
- Signer approval toasts no longer fire in rapid succession on unstable connections
- Toasts are easier to swipe away on mobile
- Content warnings now blur thumbnails in the media grid

## [2.2.0] - 2026-03-28

### Added
- Blobbi virtual pets -- adopt an egg, hatch it, evolve it into one of 16 adult forms, and care for it with feeding, cleaning, medicine, music, and singing
- Blobbi companion that follows you around the app, tracks your cursor, blinks, expresses emotions, and reacts to what you're doing
- Blobbi shop and inventory system with items that affect your pet's stats
- Daily missions with reroll, care streaks, and stage-based rewards
- Immersive full-screen divines experience on both mobile and desktop with floating controls
- Relay information panel on the network settings page
- Link preview cards now display inside quoted posts instead of raw URLs
- Nsec paste guard warns you before accidentally pasting private keys outside the login field
- Remote signer UX improvements for Amber users on Android
- Badge awards now trigger push notifications
- Badges display in profile bio section with a "Give badge" option in the profile menu

### Changed
- Notification "Mentions" tab now shows only pure mentions, filtering out replies
- Notification preferences ("only from people I follow") now properly apply to push notifications, native Android notifications, and the unread dot
- Upgraded from React 18 to React 19
- Reduced initial bundle size by ~50% with improved code splitting and lazy loading

### Fixed
- Zapping Primal users no longer produces an error
- Hashtag feeds now match case-insensitively for parity with search results
- Mobile top bar arc no longer lingers on pages without tabs
- Give Badge dialog and profile menu action handlers

## [2.1.1] - 2026-03-27

### Added
- Emoji picker and shortcode autocomplete in zap comment box
- Zap button on badge detail view
- Theme descriptions now display on "updated their theme" posts and detail pages
- Badge thumbnail previews in award notifications
- Letter notifications with envelope card preview
- Kind-specific labels in notification text instead of generic "post"

### Fixed
- Compose modal no longer closes when dismissing emoji picker on mobile
- Compose preview overflow is now scrollable in modal
- Toast notifications swipe up to dismiss on mobile instead of sideways
- File downloads and URL opening work correctly on iOS
- Badges page no longer shows infinite skeleton when logged out

## [2.1.0] - 2026-03-26

### Added
- Letters -- a Wii Mail-inspired inbox for sending decorated letters to friends, complete with custom stationery, hand-drawn stickers, emoji stickers, fonts, and a send animation with envelope and wax seal
- Attach a color moment or theme to your letter as a gift -- recipients can tap to apply it instantly
- Stationery picker pulls from your color moments, followed users' themes, and built-in presets
- Freehand drawing canvas for creating one-of-a-kind sticker doodles
- Letters page added to the sidebar with a custom mailbox icon

## [2.0.1] - 2026-03-26

### Added
- Tap the version number in settings to see what's new

## [2.0.0] - 2026-03-26

Initial release of Ditto 2.0 -- a complete rewrite of Ditto.
