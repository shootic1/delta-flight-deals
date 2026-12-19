# Delta Air Lines flight deals landing page

A landing page for Delta Air Lines call ads on Google and Bing.
It is a plain website with no frameworks and nothing to install.

## Put it live with GitHub and Vercel

1. On github.com, create a new, empty repository named `delta-flight-deals`. Do this before you push.
2. Push this folder to it:

   ```
   cd ~/Desktop/delta-flight-deals
   git init
   git add .
   git commit -m "Delta Air Lines flight deals landing page"
   git branch -M main
   git remote add origin https://github.com/YOUR-GITHUB-USERNAME/delta-flight-deals.git
   git push -u origin main
   ```

3. On vercel.com, choose "Add New" > "Project" and import that repository.
4. Leave every setting as it is and press "Deploy". Vercel reads `vercel.json`, runs `node build.js` and serves the `dist` folder.

After that, every change you push to GitHub goes live in about a minute.

## Change the phone number, call hours or fares

Edit `site.config.json`. You can do this on GitHub with the pencil button.

| Setting | What it does |
| --- | --- |
| `brand` | Business name shown on the page. It must match the name in your ads and the name agents say on calls. |
| `legalName` | Company shown as "operated by". |
| `phone` | The number behind every call button, for example `(888) 910-0597`. |
| `callHours` | Shown as "Phone lines open ...". Leave as `""` to hide it. Example: `"8 AM to 11 PM ET, every day"`. |
| `supportEmail` | Email shown in the help and about sections. Leave as `""` to hide it. |
| `accentColor` | Colour of the call buttons. |
| `accentOnLightColor` | Optional. A different colour for the call and search buttons that sit on white or pale backgrounds. Leave it out to use `accentColor` everywhere. |
| `theme` | Colour theme of the whole page: `navy`, `teal`, `forest`, `royal`, `midnight`, `ink`, `delta-ref` or `jal-ref`. The pictures in `src/images` are not recoloured, so swap them too if you change this. |
| `resultsSite` | Site that search results and deal links open on. |
| `privacyUrl`, `termsUrl` | Where the Privacy Policy and Terms links go. |
| `siteUrl` | The canonical public HTTPS origin used in page metadata, `robots.txt` and `sitemap.xml`. Update it if the site moves to a custom domain. |
| `airline` | The airline this page is about: its name, short name, website and loyalty program. `routesText` and `areaText` are the words used for where it flies, for example "on routes between the U.S. and Japan". |
| `popularAirports` | Airport codes suggested first in the search boxes. |
| `destinations` | The four destination tiles: airport `code`, `city`, a line of `text` and a picture from `src/images`. |
| `hideFromSearchEngines` | `true` keeps the page out of Google and Bing search results (ads still work). Set to `false` only when you want public indexing and the page's fare information is accurate and current. |
| `callToBookOnPhonesAndTablets` | `true`: on phones and tablets, Search shows a "Call to get this deal" message with a call button instead of opening the results site, and the "View online" deal links are hidden. `false`: phones and tablets work the same as computers. |
| `deals.found` | Date the fares were checked, as `YYYY-MM-DD`. Shown on the page. |
| `deals.depart`, `deals.return` | Travel dates the fares are for. |
| `deals.fares` | One line per deal: `from` and `to` airport codes and the round-trip `price` per person. |

Update the fares often. The page shows the date they were found, and it hides the deals by itself once the departure date has passed. For lasting SEO, prefer a custom business domain; if the public address changes, update `siteUrl` so the canonical, Open Graph URL, robots sitemap reference and sitemap all point to that same origin.
If a setting is wrong, the Vercel build stops and its log says what to fix. The old version stays live until then.

## Airport autocomplete

The search boxes include active airports with scheduled service and three-letter IATA codes, including international airports such as PUJ. The current list is bundled locally, so autocomplete does not need a third-party request when a traveler searches. Data comes from [OurAirports](https://ourairports.com/data/), which releases its data to the public domain and notes that it carries no guarantee of accuracy. To refresh the list, run `python3 scripts/update-airports.py`, then `node build.js`. The updater writes `src/airports.json`; the build publishes it as `dist/airports.js`.

## Phones and tablets

With `callToBookOnPhonesAndTablets` set to `true`, people on a phone or tablet can still fill in the search form. When they press Search they see a "Call to get this deal" message with their trip and a call button. They are not sent to the results site. Computers are not affected, even in a narrow window.

To see the phone version on your Mac, add `?preview=phone` to the end of the page address.

## Before you run ads

- Put the page on your own domain in Vercel (Project > Settings > Domains), for example `deals.yourdomain.com`. Google checks the phone number on the same website the ad points to.
- Use the same phone number in the ads as in `site.config.json`.
- Agents need to answer calls with the business name shown in the ad.
- Check the fares against the airline's own website before calling them deals.

## Change the wording or design

- `src/template.html` holds the page text and layout. Words in `{{ double braces }}` are filled in from the settings.
- `src/styles.css` holds the design.
- `src/images/` holds the pictures. They are generated sky images; replace them with your own licensed photos using the same file names.
- `src/logic.js` runs the search form, calendar and deals. `src/runtime.js` is plumbing and does not need editing.

## Preview on your Mac

Open `dist/index.html` in a browser. To rebuild after a change, run `node build.js` in this folder (needs Node installed).
