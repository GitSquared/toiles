<p align="center"><img src="docs/images/trame.svg" width="56" height="56" alt=""></p>

<h1 align="center">Toiles</h1>

<p align="center">A different painting on your Mac every day.</p>

<p align="center">
  <a href="https://toiles.gaby.dev/"><img src="docs/images/toiles-social.jpg" alt="Toiles: Curated art every day. Pale cliffs above a luminous blue sea." width="900"></a>
</p>

<p align="center"><a href="https://toiles.gaby.dev/">Toile of the day</a> · <a href="https://toiles.gaby.dev/collection">Explore the collection</a></p>

Toiles is a little macOS menu bar app that puts a full-resolution painting on your desktop. It follows the **Toile of the day** on the website, so there’s something new to come back to tomorrow. Or keep the one you love.

## Install

Toiles requires **macOS 13 or later**. Download the signed DMG from the [latest GitHub release](https://github.com/GitSquared/toiles/releases/latest), open it, and drag **Toiles** into **Applications**.

To try it now on a Mac with Swift installed, run `./macos/build.sh` from a checkout. Move the resulting `macos/.build/bundle/Toiles.app` to **Applications** and open it. This is a local development build, not the signed download.

## In the menu bar

- **Follow the Toile of the day.** The app refreshes at midnight in Paris or catches up when your Mac wakes or reconnects. If a refresh fails, your last wallpaper stays put.
- **Pin current Toile** keeps the painting on your desktop until you’re ready to follow the daily pick again.
- **Learn more** takes you to the artwork, its credits, and the museum’s original record.
- **Launch at Login** is optional. No Toiles account is needed.
- **Update available** appears when there’s a newer Mac release. It opens GitHub; the app doesn’t download or install updates itself.

## Meet the Curator

Each week, the Curator looks through open-access museum collections for paintings that work on a desktop: landscapes with room to breathe, unusual light, and details worth coming back to. The collection grows a little at a time. Every artwork page credits its artist and museum and links back to the original.

## Development

See the [macOS build and test guide](macos/README.md), [artwork sources](docs/sources.md), and [website operations](docs/operations.md). To browse a sample collection locally, use Node.js 26 and run `npm ci` followed by `npm run dev`. No storage or model credentials are needed for the sample.

## Website analytics

The production website uses [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy) for cookieless pageview counts. Toiles strips query strings and fragments and sends no custom events or account identifiers. The macOS app and preview deployments don’t include Web Analytics.

## License and credits

The source code is [MIT licensed](LICENSE). Artwork and museum marks aren’t covered by that license; see each work’s rights statement. [Museum marks](docs/museum-marks.md) identify sources and don’t imply endorsement.

Header artwork: [*View of Sommerspiret, the Cliffs of Møn*](https://toiles.gaby.dev/paintings/nga-199285), Georg Emil Libert, 1846. National Gallery of Art, Washington (public domain).

---

###### © 2026 [Gabriel Saillard](https://gaby.dev/)
